import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ErroPublico } from "@/lib/erros";
import { buscarTudo } from "@/lib/banco/paginacao";
import { erroDeNegocio } from "@/lib/banco/financeiro-gerencial";
import { montarPayloadDocumento, type DocumentoEntrada } from "@/lib/banco/financeiro-documentos";
import { BUCKET_CAIXA_ENTRADA } from "@/lib/caixa-entrada/processar";
import type { ExtracaoDocumento, Sugestao } from "@/lib/caixa-entrada/extracao";
import type { EntradaComVencimentos } from "@/lib/financeiro-gerencial/notas-vencendo";

// Caixa de Entrada (Financeiro V2): leituras pela sessão (RLS) e ações pelas RPCs.

export type SituacaoEntrada = "recebido" | "lendo" | "lido" | "falhou" | "lancado" | "anexado" | "descartado";

export type EntradaCaixa = {
  id: string;
  canal: "upload" | "whatsapp" | "drive" | "sefaz" | "email";
  remetente: string | null;
  nomeArquivo: string;
  mime: string;
  situacao: SituacaoEntrada;
  erroCodigo: string | null;
  extracao: (ExtracaoDocumento & { sugestao: Sugestao; contraparteId: string | null }) | null;
  documentoId: string | null;
  lancamentoId: string | null;
  descarteMotivo: string | null;
  recebidoEm: string;
};

export async function listarEntradas(unidadeId: string, filtro: "pendentes" | "tratadas"): Promise<EntradaCaixa[]> {
  const supabase = await createClient();
  const situacoes = filtro === "pendentes" ? ["recebido", "lendo", "lido", "falhou"] : ["lancado", "anexado", "descartado"];
  type Row = {
    id: string;
    canal: EntradaCaixa["canal"];
    remetente: string | null;
    nome_arquivo: string;
    mime: string;
    situacao: SituacaoEntrada;
    erro_codigo: string | null;
    extracao: EntradaCaixa["extracao"];
    documento_id: string | null;
    lancamento_id: string | null;
    descarte_motivo: string | null;
    recebido_em: string;
  };
  const linhas = await buscarTudo<Row>((de, ate) =>
    supabase
      .from("fin_caixa_entrada")
      .select("id, canal, remetente, nome_arquivo, mime, situacao, erro_codigo, extracao, documento_id, lancamento_id, descarte_motivo, recebido_em")
      .eq("unidade_id", unidadeId)
      .in("situacao", situacoes)
      .order("recebido_em", { ascending: false })
      .order("id")
      .range(de, ate),
  );
  return linhas.map((r) => ({
    id: r.id,
    canal: r.canal,
    remetente: r.remetente,
    nomeArquivo: r.nome_arquivo,
    mime: r.mime,
    situacao: r.situacao,
    erroCodigo: r.erro_codigo,
    extracao: r.extracao,
    documentoId: r.documento_id,
    lancamentoId: r.lancamento_id,
    descarteMotivo: r.descarte_motivo,
    recebidoEm: r.recebido_em,
  }));
}

/** Link temporário (5 min) para ver o original. Confere antes, pela sessão, que a entrada é da unidade. */
/** Notas da Sefaz ainda não lançadas, com a leitura (duplicatas), para o aviso de vencimento em
 * Contas a pagar e receber (14/12/2026). Só o necessário: canal sefaz e situação pendente. */
export async function listarNotasSefazPendentes(unidadeId: string): Promise<EntradaComVencimentos[]> {
  const supabase = await createClient();
  const linhas = await buscarTudo<{ id: string; canal: string; situacao: string; extracao: EntradaComVencimentos["extracao"] }>((de, ate) =>
    supabase
      .from("fin_caixa_entrada")
      .select("id, canal, situacao, extracao")
      .eq("unidade_id", unidadeId)
      .eq("canal", "sefaz")
      .in("situacao", ["recebido", "lendo", "lido", "falhou"])
      .order("recebido_em", { ascending: false })
      .order("id")
      .range(de, ate),
  );
  return linhas;
}

/** Chave por unidade das parcelas a conferir (15/12/2026). Sem linha ou sem a tabela = desligada. */
export async function parcelasAConferirLigada(unidadeId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.from("fin_parcelas_a_conferir_config").select("ligado").eq("unidade_id", unidadeId).maybeSingle();
  return (data as { ligado: boolean } | null)?.ligado === true;
}

export async function ligarParcelasAConferir(unidadeId: string, ligado: boolean): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("fin_parcelas_a_conferir_ligar", { p_unidade: unidadeId, p_ligado: ligado });
  if (error) throw erroDeNegocio(error);
}

export async function linkDoOriginal(unidadeId: string, entradaId: string): Promise<string> {
  return assinarOriginal(unidadeId, entradaId);
}

/** Mesmo link, sem fixar a unidade aberta (link "Abrir documento", 21/12/2026). A RLS só devolve a
 * entrada de unidade em que a pessoa pode ver o Financeiro (`unidades_financeiro_acessiveis`). */
export async function linkDoDocumento(entradaId: string): Promise<string> {
  return assinarOriginal(null, entradaId);
}

async function assinarOriginal(unidadeId: string | null, entradaId: string): Promise<string> {
  const supabase = await createClient();
  let consulta = supabase.from("fin_caixa_entrada").select("caminho_arquivo").eq("id", entradaId);
  if (unidadeId !== null) consulta = consulta.eq("unidade_id", unidadeId);
  const { data } = await consulta.maybeSingle();
  const caminho = (data as { caminho_arquivo: string } | null)?.caminho_arquivo;
  if (!caminho) throw new ErroPublico("Documento não encontrado.");
  const { data: assinado, error } = await createAdminClient().storage.from(BUCKET_CAIXA_ENTRADA).createSignedUrl(caminho, 300);
  if (error || !assinado) throw new ErroPublico("Não foi possível abrir o arquivo agora.");
  return assinado.signedUrl;
}

export async function lancarEntrada(entradaId: string, documento: DocumentoEntrada): Promise<string> {
  const supabase = await createClient();
  const payload = montarPayloadDocumento({ ...documento, origem: "caixa_entrada" });
  const { unidade: _unidade, ...semUnidade } = payload;
  void _unidade;
  const { data, error } = await supabase.rpc("fin_caixa_entrada_lancar", { p_entrada: entradaId, p_documento: semUnidade });
  if (error) {
    if (error.code === "P0001") {
      throw new ErroPublico(
        error.message.includes("sendo lida")
          ? "Este documento ainda está sendo lido. Espere terminar (até 2 minutos)."
          : "Este documento já foi tratado por outra pessoa. Atualize a página.",
      );
    }
    if (error.code === "23505") throw new ErroPublico("Este documento já foi salvo com outro conteúdo. Atualize a página.");
    throw erroDeNegocio(error);
  }
  return data as string;
}

/** Situação atual de uma entrada da unidade (leitura pela sessão, RLS). null = não existe. */
export async function situacaoDaEntrada(unidadeId: string, entradaId: string): Promise<SituacaoEntrada | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_caixa_entrada")
    .select("situacao")
    .eq("unidade_id", unidadeId)
    .eq("id", entradaId)
    .maybeSingle();
  if (error) throw erroDeNegocio(error);
  return (data as { situacao: SituacaoEntrada } | null)?.situacao ?? null;
}

/** Original e nome de uma entrada da unidade (23/11/2026, mandar extrato para a Conciliação). A
 * entrada é conferida pela sessão (RLS) antes de o servidor baixar o arquivo com o service role. */
export async function originalDaEntrada(unidadeId: string, entradaId: string): Promise<{ bytes: Uint8Array; nome: string; situacao: SituacaoEntrada }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_caixa_entrada")
    .select("nome_arquivo, caminho_arquivo, situacao")
    .eq("unidade_id", unidadeId)
    .eq("id", entradaId)
    .maybeSingle();
  if (error) throw erroDeNegocio(error);
  const e = data as { nome_arquivo: string; caminho_arquivo: string; situacao: SituacaoEntrada } | null;
  if (!e) throw new ErroPublico("Documento não encontrado. Atualize a página.");
  const arquivo = await createAdminClient().storage.from(BUCKET_CAIXA_ENTRADA).download(e.caminho_arquivo);
  if (arquivo.error || !arquivo.data) throw new ErroPublico("Não consegui abrir o arquivo original.");
  return { bytes: new Uint8Array(await arquivo.data.arrayBuffer()), nome: e.nome_arquivo, situacao: e.situacao };
}

export async function tratarEntrada(entradaId: string, acao: "anexar" | "descartar", lancamentoId: string | null, motivo: string | null): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("fin_caixa_entrada_tratar", {
    p_entrada: entradaId,
    p_acao: acao,
    p_lancamento: lancamentoId,
    p_motivo: motivo,
  });
  if (error) {
    if (error.code === "P0001") {
      throw new ErroPublico(
        error.message.includes("sendo lida")
          ? "Este documento ainda está sendo lido. Espere terminar (até 2 minutos)."
          : "Este documento já foi tratado por outra pessoa. Atualize a página.",
      );
    }
    throw erroDeNegocio(error);
  }
}

export type ConfigCaixa = {
  remetentes: { id: string; telefone: string; nome: string }[];
  pasta: { situacao: "solicitada" | "ativa" | "desligada"; link: string | null; emailCompartilhar: string | null } | null;
  /** null = canal de e-mail desligado (sem CAIXA_EMAIL_BASE no servidor). */
  email: { endereco: string | null; autorizados: { id: string; email: string; nome: string }[] } | null;
  /** Grupos de WhatsApp (02/12/2026): os autorizados nesta unidade e, só para o master, a lista geral dos grupos em
   * que o Vini está (tem grupos de outros clientes; Gestão nunca recebe). */
  grupos: { autorizados: { id: string; grupoId: string; nome: string }[]; doVini: { grupoId: string; nome: string }[] | null };
  /** Parcelas a conferir da Sefaz em Contas a pagar (15/12/2026). Só o master vê e muda; null para os outros. */
  parcelasAConferir: boolean | null;
};

/** "notas.zattihub@gmail.com" + "betones" -> "notas.zattihub+betones@gmail.com". */
export function enderecoCaixaEmail(base: string | undefined, apelido: string | null): string | null {
  const m = /^([^@\s+]+)@([^@\s]+)$/.exec((base ?? "").trim());
  if (!m || !apelido) return null;
  return `${m[1]}+${apelido}@${m[2]}`;
}

export async function lerConfigCaixa(unidadeId: string, { master = false }: { master?: boolean } = {}): Promise<ConfigCaixa> {
  const supabase = await createClient();
  const base = process.env.CAIXA_EMAIL_BASE;
  const [rem, pasta, emails, endereco, grupos, gruposVini, aConferir] = await Promise.all([
    supabase.from("fin_caixa_entrada_remetentes").select("id, telefone, nome").eq("unidade_id", unidadeId).eq("ativo", true).order("nome"),
    supabase.from("fin_caixa_entrada_pastas").select("situacao, link, email_compartilhar").eq("unidade_id", unidadeId).maybeSingle(),
    supabase.from("fin_caixa_entrada_emails").select("id, email, nome").eq("unidade_id", unidadeId).eq("ativo", true).order("nome"),
    supabase.from("fin_caixa_entrada_enderecos").select("apelido").eq("unidade_id", unidadeId).maybeSingle(),
    supabase.from("fin_caixa_entrada_grupos").select("id, grupo_id, nome").eq("unidade_id", unidadeId).eq("ativo", true).order("nome"),
    master ? supabase.from("fin_caixa_entrada_grupos_vini").select("grupo_id, nome").order("nome") : Promise.resolve({ data: null }),
    master ? parcelasAConferirLigada(unidadeId) : Promise.resolve(null),
  ]);
  const p = pasta.data as { situacao: "solicitada" | "ativa" | "desligada"; link: string | null; email_compartilhar: string | null } | null;
  return {
    remetentes: (rem.data as ConfigCaixa["remetentes"] | null) ?? [],
    pasta: p ? { situacao: p.situacao, link: p.link, emailCompartilhar: p.email_compartilhar } : null,
    // Sem a conta de notas configurada (ou com valor fora do formato) o bloco nem aparece.
    email: enderecoCaixaEmail(base, "teste")
      ? {
          endereco: enderecoCaixaEmail(base, (endereco.data as { apelido: string } | null)?.apelido ?? null),
          autorizados: (emails.data as { id: string; email: string; nome: string }[] | null) ?? [],
        }
      : null,
    grupos: {
      autorizados: ((grupos.data as { id: string; grupo_id: string; nome: string }[] | null) ?? []).map((g) => ({ id: g.id, grupoId: g.grupo_id, nome: g.nome })),
      doVini: master ? ((gruposVini.data as { grupo_id: string; nome: string }[] | null) ?? []).map((g) => ({ grupoId: g.grupo_id, nome: g.nome })) : null,
    },
    parcelasAConferir: aConferir,
  };
}

export async function configurarCaixa(unidadeId: string, config: Record<string, unknown>): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("fin_caixa_entrada_configurar", { p_unidade: unidadeId, p_config: config });
  if (error) {
    if (error.code === "23505") {
      throw new ErroPublico(
        config.acao === "adicionar_email"
          ? "Este e-mail já está autorizado nesta unidade."
          : config.acao === "adicionar_grupo"
            ? "Este grupo já está autorizado em uma unidade."
            : "Este número já está cadastrado em uma unidade.",
      );
    }
    throw erroDeNegocio(error);
  }
}

/** `telefone`: número com 55 ou id de grupo de WhatsApp (16/12/2026). */
export type DestinatarioAlerta = { id: string; telefone: string; nome: string };

export async function listarDestinatariosAlerta(unidadeId: string): Promise<DestinatarioAlerta[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("fin_alerta_destinatarios")
    .select("id, telefone, nome")
    .eq("unidade_id", unidadeId)
    .eq("ativo", true)
    .order("nome");
  return (data as DestinatarioAlerta[] | null) ?? [];
}

export async function configurarAlerta(unidadeId: string, config: Record<string, unknown>): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("fin_alerta_configurar", { p_unidade: unidadeId, p_config: config });
  if (error) {
    if (error.code === "23505") throw new ErroPublico(config.acao === "adicionar_grupo" ? "Este grupo já recebe o alerta desta unidade." : "Este número já recebe o alerta desta unidade.");
    throw erroDeNegocio(error);
  }
}
