import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { conferirToken, respostaDeRecusa } from "@/lib/integracao/token";
import { DONO_PASSAGEM_VINI, passagemDaPessoa } from "@/lib/caixa-entrada/envio";
import { lerEntrada, receberArquivo, receberDaPassagem } from "@/lib/caixa-entrada/processar";
import { remetenteDoWhatsapp } from "@/lib/caixa-entrada/remetente-whatsapp";
import { chaveDaNfe } from "@/lib/caixa-entrada/nfe-xml";
import { ErroPublico } from "@/lib/erros";

// Entrada de notas, boletos e recibos vinda do Vini (WhatsApp de número cadastrado, pasta do
// Drive da unidade ou, desde 23/11/2026, e-mail encaminhado por remetente autorizado para
// conta+apelido da unidade) e, desde 30/10/2026, o XML que o robô da SEFAZ baixou (canal "sefaz", token
// próprio). Só guarda e lê; quem lança é uma pessoa na tela da Caixa de Entrada.
// Corpo limitado pela Vercel (4,5 MB): o arquivo vai em base64 até ~3 MB; do WhatsApp, maior que isso (até 10 MB) sobe pela rota `passagem`.

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const entrada = z.discriminatedUnion("canal", [
  z.object({
    canal: z.literal("whatsapp"),
    // No grupo o telefone de quem mandou pode não vir (o WhatsApp esconde em alguns grupos); no privado é obrigatório.
    telefone: z.string().regex(/^\d{10,13}$/).optional(),
    // Arquivo mandado num grupo autorizado (02/12/2026): a unidade sai do grupo, o telefone é de quem mandou.
    grupoId: z.string().regex(/^[0-9A-Za-z@._-]{6,120}$/).optional(),
    nomeArquivo: z.string().min(1).max(200),
    base64: z.string().min(4).optional(),
    // Arquivo de 3 a 10 MB (01/01/2027): já subiu pela rota `passagem`, aqui vem só o caminho.
    caminho: z.string().max(300).optional(),
  }).strict().refine((e) => Boolean(e.base64) !== Boolean(e.caminho)),
  z.object({
    canal: z.literal("drive"),
    unidadeId: z.string().min(1).max(80),
    pastaId: z.string().regex(/^[A-Za-z0-9_-]{10,100}$/),
    nomeArquivo: z.string().min(1).max(200),
    base64: z.string().min(4),
  }).strict(),
  z.object({
    canal: z.literal("email"),
    apelido: z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/),
    remetenteEmail: z.string().trim().toLowerCase().email().max(120),
    nomeArquivo: z.string().min(1).max(200),
    base64: z.string().min(4),
  }).strict(),
  z.object({
    canal: z.literal("sefaz"),
    certificadoId: z.string().uuid(),
    chave: z.string().regex(/^\d{44}$/),
    nomeArquivo: z.string().min(1).max(200),
    base64: z.string().min(4),
  }).strict(),
]);

export async function POST(request: NextRequest) {
  const caixa = await conferirToken(request, "caixa_entrada");
  const sefaz = caixa === "valido" ? "negado" : await conferirToken(request, "sefaz");
  if (caixa !== "valido" && sefaz !== "valido") {
    return respostaDeRecusa(caixa === "indisponivel" || sefaz === "indisponivel" ? "indisponivel" : "negado");
  }
  const tokenSefaz = sefaz === "valido";
  let corpo: z.infer<typeof entrada>;
  try {
    corpo = entrada.parse(await request.json());
  } catch {
    return NextResponse.json({ erro: "entrada_invalida" }, { status: 400 });
  }
  // Cada token só serve o seu canal.
  if ((corpo.canal === "sefaz") !== tokenSefaz) return NextResponse.json({ erro: "nao_autorizado" }, { status: 401 });
  const admin = createAdminClient();
  let unidadeId: string;
  let remetente: string;
  if (corpo.canal === "whatsapp") {
    if (!corpo.grupoId && !corpo.telefone) return NextResponse.json({ erro: "entrada_invalida" }, { status: 400 });
    // Grupo não autorizado responde igual a número não cadastrado: não revela o que existe.
    const r = await remetenteDoWhatsapp(admin, corpo);
    if (!r) return NextResponse.json({ erro: "remetente_nao_cadastrado" }, { status: 404 });
    ({ unidadeId, remetente } = r);
  } else if (corpo.canal === "email") {
    // Apelido desconhecido e remetente fora da lista respondem igual: não revela o que existe.
    const { data: end } = await admin.from("fin_caixa_entrada_enderecos").select("unidade_id").eq("apelido", corpo.apelido).maybeSingle();
    const u = (end as { unidade_id: string } | null)?.unidade_id;
    const { data } = u
      ? await admin
          .from("fin_caixa_entrada_emails")
          .select("nome")
          .eq("unidade_id", u)
          .eq("email", corpo.remetenteEmail)
          .eq("ativo", true)
          .maybeSingle()
      : { data: null };
    const r = data as { nome: string } | null;
    if (!u || !r) return NextResponse.json({ erro: "remetente_nao_cadastrado" }, { status: 404 });
    unidadeId = u;
    remetente = `${r.nome} (${corpo.remetenteEmail})`;
  } else if (corpo.canal === "sefaz") {
    const { data } = await admin.from("fin_sefaz_certificados").select("unidade_id, cnpj").eq("id", corpo.certificadoId).eq("ativo", true).maybeSingle();
    const c = data as { unidade_id: string; cnpj: string } | null;
    if (!c) return NextResponse.json({ erro: "certificado_nao_cadastrado" }, { status: 404 });
    // O XML tem de ser a nota anunciada; o leitor confere a chave de novo ao registrar.
    if (chaveDaNfe(Buffer.from(corpo.base64, "base64").toString("utf8")) !== corpo.chave) {
      return NextResponse.json({ erro: "chave_nao_confere" }, { status: 422 });
    }
    unidadeId = c.unidade_id;
    remetente = `SEFAZ (CNPJ final ${c.cnpj.slice(-6)})`;
  } else {
    const { data } = await admin
      .from("fin_caixa_entrada_pastas")
      .select("unidade_id")
      .eq("unidade_id", corpo.unidadeId)
      .eq("pasta_id", corpo.pastaId)
      .eq("situacao", "ativa")
      .maybeSingle();
    if (!data) return NextResponse.json({ erro: "pasta_nao_cadastrada" }, { status: 404 });
    unidadeId = corpo.unidadeId;
    remetente = "Pasta do Google Drive";
  }
  const { data: un } = await admin.from("unidades").select("nome").eq("id", unidadeId).single();
  const receber = (bytes: Uint8Array) => receberArquivo({ unidadeId, canal: corpo.canal, remetente, nomeArquivo: corpo.nomeArquivo, bytes, criadoPor: null });
  const caminho = corpo.canal === "whatsapp" ? corpo.caminho : undefined;
  if (caminho && !passagemDaPessoa(caminho, unidadeId, DONO_PASSAGEM_VINI)) return NextResponse.json({ erro: "entrada_invalida" }, { status: 400 });
  try {
    const r = caminho ? await receberDaPassagem(caminho, receber) : await receber(new Uint8Array(Buffer.from(corpo.base64 ?? "", "base64")));
    if (r.novo || r.situacao === "recebido") after(() => lerEntrada(r.id, null).catch(() => undefined));
    return NextResponse.json(
      { ok: true, novo: r.novo, unidadeNome: (un as { nome: string } | null)?.nome ?? "" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (erro) {
    // Teto diário da SEFAZ é passageiro (429): o robô para e tenta amanhã sem perder a nota.
    if (erro instanceof ErroPublico && corpo.canal === "sefaz" && erro.message.includes("teto diário")) {
      return NextResponse.json({ erro: "limite_diario", mensagem: erro.message }, { status: 429 });
    }
    if (erro instanceof ErroPublico) return NextResponse.json({ erro: "arquivo_recusado", mensagem: erro.message }, { status: 422 });
    return NextResponse.json({ erro: "indisponivel" }, { status: 503 });
  }
}
