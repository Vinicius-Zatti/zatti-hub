import "server-only";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { ErroPublico } from "@/lib/erros";
import { chamarIa, MODELO_IA_CONCILIACAO, VERSAO_TABELA_PRECOS, type RegistroUsoIa } from "@/lib/conciliacao/ia-chamada";
import { criarPrazo } from "@/lib/conciliacao/prazo";
import { hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";
import {
  codigosDosItens,
  ESQUEMA_CAIXA,
  ESQUEMA_ITENS,
  extracaoDaIa,
  sugerirDocumento,
  SISTEMA_CAIXA_ENTRADA,
  SISTEMA_ITENS,
  type ExtracaoDocumento,
} from "./extracao";
import { analisarBonificacao, avisoDaNatureza, itensVendidos } from "./bonificacao";
import { chaveDaNfe, lerNfeXml, pareceNfeXml } from "./nfe-xml";
import { chaveNoTexto, cnpjDaChave } from "./chave-acesso";
import {
  aplicarRegrasDeCompra,
  chaveDeNotaDeMercadoria,
  contasDeCompra,
  embutirDespesasAcessorias,
  linhaDoPlano,
  type ContaClassificavel,
} from "./classificacao";

import { ehHeic, fotoParaLeitura, heicParaJpeg } from "./foto-servidor";

// Caixa de Entrada (Financeiro V2, 11/10/2026): guardar o arquivo e ler. Usa o service role SÓ para
// isso (o bucket é privado e a entrada pode vir do Vini, sem sessão). Nunca lança nem baixa nada:
// quem lança é uma pessoa, pela RPC `fin_caixa_entrada_lancar` com a sessão dela.

export const BUCKET_CAIXA_ENTRADA = "fin-caixa-entrada";
export const TAMANHO_MAXIMO_CAIXA = 10 * 1024 * 1024;

const VALE_PASSAGEM_MS = 2 * 60 * 60 * 1000; // o mesmo tempo que o bilhete do Supabase vale

/** Bilhetes para o navegador subir arquivos grandes direto. Aproveita para tirar o que a pessoa deixou pela metade. */
export async function abrirPassagens(pasta: string, ids: string[]): Promise<{ caminho: string; token: string; url: string }[]> {
  const bucket = createAdminClient().storage.from(BUCKET_CAIXA_ENTRADA);
  const { data: sobras } = await bucket.list(pasta, { limit: 100 });
  const vencidas = (sobras ?? []).filter((a) => a.id && Date.now() - Date.parse(a.created_at ?? "") > VALE_PASSAGEM_MS).map((a) => `${pasta}/${a.name}`);
  if (vencidas.length > 0) await apagarDaPassagem(vencidas);
  return Promise.all(
    ids.map(async (id) => {
      const caminho = `${pasta}/${id}`;
      const { data, error } = await bucket.createSignedUploadUrl(caminho);
      if (error || !data) throw new Error("caixa_entrada_passagem_falhou");
      return { caminho, token: data.token, url: data.signedUrl };
    }),
  );
}

async function apagarDaPassagem(caminhos: string[]): Promise<void> {
  const { error } = await createAdminClient().storage.from(BUCKET_CAIXA_ENTRADA).remove(caminhos);
  if (error) console.error("caixa_entrada_passagem_nao_apagou", { quantos: caminhos.length, mensagem: error.message });
}

/** Entrega os bytes que o navegador subiu e só depois apaga da passagem: a cópia definitiva já está guardada. */
export async function receberDaPassagem<T>(caminho: string, receber: (bytes: Uint8Array) => Promise<T>): Promise<T> {
  const { data, error } = await createAdminClient().storage.from(BUCKET_CAIXA_ENTRADA).download(caminho);
  if (error || !data) throw new ErroPublico("O arquivo não chegou inteiro. Confira a internet e mande de novo.");
  try {
    return await receber(new Uint8Array(await data.arrayBuffer()));
  } finally {
    await apagarDaPassagem([caminho]);
  }
}

export type MimeCaixa = "application/pdf" | "image/jpeg" | "image/png" | "image/webp" | "application/xml";

/** Tipo real pelo conteúdo (assinatura), nunca pelo nome ou pelo que o remetente declarou. */
export function detectarMime(bytes: Uint8Array): MimeCaixa | null {
  const b = bytes;
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return "application/pdf";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  const inicio = new TextDecoder("utf-8", { fatal: false }).decode(b.slice(0, 4096)).replace(/^﻿/, "").trimStart();
  if (inicio.startsWith("<") && pareceNfeXml(new TextDecoder("utf-8", { fatal: false }).decode(b))) return "application/xml";
  return null;
}

export type Recebimento = { id: string; novo: boolean; situacao: string; unidadeNome?: string };

/** Guarda o arquivo e registra a entrada (mesmo arquivo na mesma unidade reaproveita a entrada). */
export async function receberArquivo(params: {
  unidadeId: string;
  canal: "upload" | "whatsapp" | "drive" | "sefaz" | "email";
  remetente: string | null;
  nomeArquivo: string;
  bytes: Uint8Array;
  criadoPor: string | null;
}): Promise<Recebimento> {
  if (params.bytes.length === 0 || params.bytes.length > TAMANHO_MAXIMO_CAIXA) {
    throw new ErroPublico("Arquivo vazio ou maior que 10 MB.");
  }
  // Repetido se reconhece pelo arquivo que a pessoa mandou, antes de qualquer conversão.
  const sha256 = createHash("sha256").update(params.bytes).digest("hex");
  if (ehHeic(params.bytes)) {
    const jpeg = await heicParaJpeg(params.bytes);
    if (!jpeg) throw new ErroPublico("Não consegui abrir esta foto do iPhone (HEIC). Mande em JPG ou tire um print da nota.");
    params = { ...params, bytes: jpeg, nomeArquivo: params.nomeArquivo.replace(/\.hei[cf]$/i, "") + ".jpg" };
  }
  const mime = detectarMime(params.bytes);
  if (!mime) throw new ErroPublico("Formato não aceito. Envie PDF, foto (JPG, PNG, WEBP ou HEIC) ou o XML da nota.");
  // XML de NF-e real tem poucas centenas de KB; acima de 1 MB a leitura por texto fica cara demais.
  if (mime === "application/xml" && params.bytes.length > 1024 * 1024) throw new ErroPublico("XML maior que 1 MB não parece uma NF-e.");
  // Captura pela SEFAZ (30/10/2026): a chave de acesso trava a mesma nota vinda por dois caminhos.
  const chave = mime === "application/xml" ? chaveDaNfe(new TextDecoder("utf-8", { fatal: false }).decode(params.bytes)) : null;
  const admin = createAdminClient();
  const nome = params.nomeArquivo.replace(/[\u0000-\u001f\u007f/\\]/g, " ").trim().slice(0, 160) || "documento";
  const { data, error } = await admin.rpc("fin_caixa_entrada_registrar", {
    p_unidade: params.unidadeId,
    p_canal: params.canal,
    p_remetente: params.remetente,
    p_nome: nome,
    p_mime: mime,
    p_tamanho: params.bytes.length,
    p_sha256: sha256,
    p_criado_por: params.criadoPor,
    p_chave: chave,
  });
  if (error?.message?.includes("Limite diario")) {
    throw new ErroPublico(
      params.canal === "sefaz"
        ? "A captura da SEFAZ chegou ao teto diário desta unidade; o resto entra amanhã."
        : "Esta unidade já recebeu 80 documentos nas últimas 24 horas. Tente de novo amanhã ou fale com a Zatti.",
    );
  }
  if (error?.message?.includes("Nota ja esta na Caixa de Entrada")) {
    throw new ErroPublico("Esta nota já está na Caixa de Entrada (mesma chave de acesso).");
  }
  if (error || !data) {
    console.error("caixa_entrada_registro_falhou", { codigo: error?.code ?? null });
    throw new Error("caixa_entrada_registro_falhou");
  }
  const r = data as { id: string; novo: boolean; caminho: string; arquivo_gravado: boolean; situacao: string };
  if (!r.arquivo_gravado) {
    const envio = await admin.storage.from(BUCKET_CAIXA_ENTRADA).upload(r.caminho, params.bytes, { contentType: mime, upsert: true });
    if (envio.error) {
      console.error("caixa_entrada_upload_falhou", { mensagem: envio.error.message });
      throw new Error("caixa_entrada_upload_falhou");
    }
    const { error: erroMarca } = await admin
      .from("fin_caixa_entrada")
      .update({ arquivo_gravado: true, atualizado_em: new Date().toISOString() })
      .eq("id", r.id);
    if (erroMarca) throw new Error("caixa_entrada_marca_falhou");
  }
  return { id: r.id, novo: r.novo, situacao: r.situacao };
}

function registroIa(unidadeId: string, criadoPor: string | null): RegistroUsoIa {
  const admin = createAdminClient();
  return {
    iniciar: async (chave) => {
      const { error } = await admin.from("fin_ia_chamadas").insert({
        unidade_id: unidadeId,
        chave_idempotencia: chave,
        finalidade: "caixa_entrada",
        modelo: MODELO_IA_CONCILIACAO,
        tabela_precos_versao: VERSAO_TABELA_PRECOS,
        situacao: "iniciada",
        criado_por: criadoPor,
      });
      if (error) throw new Error("caixa_entrada_ia_registro");
    },
    finalizar: async (chave, d) => {
      await admin
        .from("fin_ia_chamadas")
        .update({
          situacao: d.situacao,
          resultado_codigo: d.resultadoCodigo,
          tokens_entrada: d.tokensEntrada,
          tokens_saida: d.tokensSaida,
          tokens_cache_leitura: d.tokensCacheLeitura,
          tokens_cache_escrita: d.tokensCacheEscrita,
          custo_estimado_usd: d.custoUsd,
          finalizada_em: new Date().toISOString(),
        })
        .eq("chave_idempotencia", chave);
    },
  };
}

async function contasDeDespesa(unidadeId: string): Promise<ContaClassificavel[]> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("fin_categorias")
    .select("id, parent_id, nome, nivel, papel_dre, arquivado, codigo_sistema")
    .eq("unidade_id", unidadeId)
    .limit(1000);
  type Row = { id: string; parent_id: string | null; nome: string; nivel: string; papel_dre: string | null; arquivado: boolean; codigo_sistema: string | null };
  const linhas = (data as Row[] | null) ?? [];
  const porId = new Map(linhas.map((c) => [c.id, c]));
  const caminho = (c: Row) => {
    const partes: string[] = [];
    for (let a: Row | undefined = c; a && partes.length < 6; a = a.parent_id ? porId.get(a.parent_id) : undefined) partes.unshift(a.nome);
    return partes.join(" > ");
  };
  const provisao = new Set(["cmo_ferias", "cmo_decimo_terceiro", "cmo_multa_fgts", "receita"]);
  return linhas
    .filter((c) => c.nivel === "conta" && !c.arquivado && c.papel_dre && !provisao.has(c.papel_dre))
    .map((c) => ({ id: c.id, nome: c.nome, caminho: caminho(c), papelDre: c.papel_dre as string, codigoSistema: c.codigo_sistema }));
}

/** Mesma nota por dois caminhos (ex.: DANFE em PDF pelo WhatsApp e XML pela SEFAZ, 30/10/2026). Aqui só avisa;
 * quem descarta é a pessoa. Com chave de acesso (24/11/2026) o aviso é certo: mesma chave = mesma nota. Sem
 * outra entrada com a chave, ela fica gravada nesta, e a nota que vier depois pela SEFAZ não entra em dobro. */
async function avisoRepetida(unidadeId: string, entradaId: string, ex: ExtracaoDocumento, chave: string | null, chaveGravada: boolean): Promise<string | null> {
  if (chave) {
    const admin = createAdminClient();
    const { data } = await admin
      .from("fin_caixa_entrada")
      .select("nome_arquivo, situacao, recebido_em")
      .eq("unidade_id", unidadeId)
      .eq("chave_acesso", chave)
      .neq("id", entradaId)
      .neq("situacao", "descartado")
      .limit(1);
    const outra = ((data as { nome_arquivo: string; situacao: string; recebido_em: string }[] | null) ?? [])[0];
    if (outra) {
      const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(new Date(outra.recebido_em));
      const onde = ["lancado", "anexado"].includes(outra.situacao)
        ? "e já foi lançada (está em Contas a Pagar e Receber). Descarte esta cópia."
        : "e ainda está na Caixa de Entrada. Lance só uma e descarte a outra.";
      return `Nota repetida: mesma chave de acesso de ${outra.nome_arquivo.slice(0, 60)}, que entrou em ${dia} ${onde}`;
    }
    if (!chaveGravada) {
      // Corrida com outra leitura da mesma chave: o índice único recusa e segue sem gravar.
      await admin.from("fin_caixa_entrada").update({ chave_acesso: chave }).eq("id", entradaId).is("chave_acesso", null);
    }
  }
  if (!ex.contraparteDocumento || (!ex.numero && !ex.dataEmissao)) return null;
  const { data } = await createAdminClient()
    .from("fin_caixa_entrada")
    .select("nome_arquivo, extracao")
    .eq("unidade_id", unidadeId)
    .neq("id", entradaId)
    .neq("situacao", "descartado")
    .eq("extracao->>contraparteDocumento", ex.contraparteDocumento)
    .limit(50);
  type Linha = { nome_arquivo: string; extracao: { numero: string | null; dataEmissao: string | null; valorTotalCentavos: number } | null };
  const igual = ((data as Linha[] | null) ?? []).find((l) => {
    const o = l.extracao;
    if (!o) return false;
    const numero = (v: string | null) => (v ?? "").replace(/^0+/, "");
    if (ex.numero && o.numero) return numero(ex.numero) === numero(o.numero);
    return o.dataEmissao === ex.dataEmissao && o.valorTotalCentavos === ex.valorTotalCentavos;
  });
  return igual ? `Possível nota repetida: ${igual.nome_arquivo.slice(0, 60)} já está na Caixa de Entrada com o mesmo emitente e número.` : null;
}

/** Lê a entrada (XML sem IA; PDF/foto com IA) e grava extração e sugestão. Nunca lança. */
export async function lerEntrada(entradaId: string, criadoPor: string | null): Promise<"lido" | "falhou" | "ocupado"> {
  const admin = createAdminClient();
  const { data: travou } = await admin.rpc("fin_caixa_entrada_travar_leitura", { p_id: entradaId });
  if (!travou) return "ocupado";
  // Toda gravação da leitura só vale se a entrada continua nesta mesma trava (achado da revisão:
  // sem isso, a leitura desfazia um Anexar feito enquanto lia).
  const lendoDesde = travou as string;
  try {
    return await lerTravada(entradaId, criadoPor, lendoDesde);
  } catch (erro) {
    console.error("caixa_entrada_leitura_falhou", { mensagem: erro instanceof Error ? erro.message.slice(0, 80) : "desconhecido" });
    await admin
      .from("fin_caixa_entrada")
      .update({ situacao: "falhou", erro_codigo: "erro_interno", atualizado_em: new Date().toISOString() })
      .eq("id", entradaId)
      .eq("situacao", "lendo")
      .eq("lendo_desde", lendoDesde);
    return "falhou";
  }
}

async function lerTravada(entradaId: string, criadoPor: string | null, lendoDesde: string): Promise<"lido" | "falhou"> {
  const admin = createAdminClient();
  const { data: ent } = await admin
    .from("fin_caixa_entrada")
    .select("id, unidade_id, mime, caminho_arquivo, nome_arquivo, chave_acesso")
    .eq("id", entradaId)
    .single();
  if (!ent) throw new Error("entrada_sumiu");
  const entrada = ent as { id: string; unidade_id: string; mime: MimeCaixa | "text/xml"; caminho_arquivo: string; nome_arquivo: string; chave_acesso: string | null };

  const falhar = async (codigo: string) => {
    await admin
      .from("fin_caixa_entrada")
      .update({ situacao: "falhou", erro_codigo: codigo, atualizado_em: new Date().toISOString() })
      .eq("id", entradaId)
      .eq("situacao", "lendo")
      .eq("lendo_desde", lendoDesde);
    return "falhou" as const;
  };

  const arquivo = await admin.storage.from(BUCKET_CAIXA_ENTRADA).download(entrada.caminho_arquivo);
  if (arquivo.error || !arquivo.data) return falhar("arquivo_indisponivel");
  const bytes = new Uint8Array(await arquivo.data.arrayBuffer());

  const contas = await contasDeDespesa(entrada.unidade_id);
  const codigoPorId = new Map(contas.map((c, i) => [c.id, `c${i + 1}`]));
  const idPorCodigo = new Map(contas.map((c, i) => [`c${i + 1}`, c.id]));
  const codigos = new Set(idPorCodigo.keys());
  const listaPlano = contas.map((c) => linhaDoPlano(codigoPorId.get(c.id) as string, c)).join("\n");
  // XML é sempre NF-e/NFC-e de compra: a IA nem vê Deduções e Custos de Venda (03/12/2026).
  const deCompra = contasDeCompra(contas);
  const codigosCompra = new Set(deCompra.map((c) => codigoPorId.get(c.id) as string));
  const listaCompra = deCompra.map((c) => linhaDoPlano(codigoPorId.get(c.id) as string, c)).join("\n");
  const prazo = criarPrazo();
  const registro = registroIa(entrada.unidade_id, criadoPor);

  let extracao: ExtracaoDocumento | null = null;
  if (entrada.mime === "application/xml" || entrada.mime === "text/xml") {
    extracao = lerNfeXml(new TextDecoder("utf-8", { fatal: false }).decode(bytes));
    if (!extracao) return falhar("xml_nao_e_nfe");
    // Item bonificado não tem Plano de Contas: nem vai para a IA.
    const vendidos = itensVendidos(extracao.itens);
    if (vendidos.length > 0 && vendidos.length <= 300 && process.env.ANTHROPIC_API_KEY) {
      const r = await chamarIa({
        sistema: SISTEMA_ITENS,
        conteudo: [{ type: "text", text: `Plano de Contas:\n${listaCompra}\n\nItens (um por linha):\n${vendidos.map((i) => i.descricao).join("\n")}` }],
        esquema: ESQUEMA_ITENS,
        maxTokens: 4000,
        registro,
        tempoMaximoMs: 60_000,
        prazo,
      });
      const cods = r.ok ? codigosDosItens(r.texto, vendidos.length, codigosCompra) : null;
      if (cods) extracao.itens = extracao.itens.map((i) => (i.bonificado ? i : { ...i, planoContasCodigo: cods[vendidos.indexOf(i)] }));
    }
  } else {
    const leitura = entrada.mime === "application/pdf" ? { bytes, mime: entrada.mime } : await fotoParaLeitura(bytes, entrada.mime);
    const base64 = Buffer.from(leitura.bytes).toString("base64");
    const bloco =
      entrada.mime === "application/pdf"
        ? ({ type: "document", source: { type: "base64", media_type: "application/pdf", data: base64 } } as const)
        : ({ type: "image", source: { type: "base64", media_type: leitura.mime as "image/jpeg" | "image/png" | "image/webp", data: base64 } } as const);
    const r = await chamarIa({
      sistema: SISTEMA_CAIXA_ENTRADA,
      conteudo: [bloco, { type: "text", text: `Plano de Contas (use só estes códigos):\n${listaPlano}` }],
      esquema: ESQUEMA_CAIXA,
      maxTokens: 8000,
      registro,
      tempoMaximoMs: 80_000,
      prazo,
    });
    if (!r.ok) return falhar(r.codigo);
    extracao = extracaoDaIa(r.texto, codigos);
    if (!extracao) return falhar("ia_formato_invalido");
  }

  // Códigos curtos -> ids do Plano de Contas da unidade.
  extracao.itens = extracao.itens.map((i) => ({ ...i, planoContasCodigo: i.planoContasCodigo ? (idPorCodigo.get(i.planoContasCodigo) ?? null) : null }));
  if (extracao.fatura) {
    extracao.fatura.linhas = extracao.fatura.linhas.map((l) => ({
      ...l,
      planoContasCodigo: l.planoContasCodigo ? (idPorCodigo.get(l.planoContasCodigo) ?? null) : null,
    }));
  }
  // Chave de acesso: a do XML, a impressa no DANFE ou a do nome do arquivo. O CNPJ do emitente sai dela (a
  // leitura do PDF já trocou emitente por destinatário).
  const chave = entrada.chave_acesso ?? extracao.chaveAcesso ?? chaveNoTexto(entrada.nome_arquivo);
  const cnpjEmitente = chave ? cnpjDaChave(chave) : null;
  if (cnpjEmitente && extracao.tipoDocumento === "nota_fiscal") extracao.contraparteDocumento = cnpjEmitente;
  // Plano de Contas dos itens de nota: o nome do item manda; em NF-e/NFC-e o frete vai ao custo dos itens.
  if (extracao.tipoDocumento === "nota_fiscal") {
    const notaDeCompra = extracao.fonte === "xml_nfe" || chaveDeNotaDeMercadoria(chave);
    if (notaDeCompra && extracao.fonte === "ia") extracao.itens = embutirDespesasAcessorias(extracao.itens);
    extracao.itens = aplicarRegrasDeCompra(extracao.itens, contas, notaDeCompra);
    extracao.bonificacao = analisarBonificacao(extracao);
    extracao.avisoBonificacao = avisoDaNatureza(extracao.naturezaOperacao, extracao.itens);
  }
  const sugestao = sugerirDocumento(extracao, hojeIsoBrasil());
  let contraparteId: string | null = null;
  if (extracao.contraparteDocumento) {
    const { data: cp } = await admin
      .from("fin_contrapartes")
      .select("id")
      .eq("unidade_id", entrada.unidade_id)
      .eq("documento", extracao.contraparteDocumento)
      .maybeSingle();
    contraparteId = (cp as { id: string } | null)?.id ?? null;
  }
  extracao.observacao = (await avisoRepetida(entrada.unidade_id, entradaId, extracao, chave, entrada.chave_acesso !== null)) ?? extracao.observacao;
  const { data: gravado, error: erroGravar } = await admin
    .from("fin_caixa_entrada")
    .update({
      situacao: "lido",
      erro_codigo: null,
      extracao: { ...extracao, sugestao, contraparteId },
      atualizado_em: new Date().toISOString(),
    })
    .eq("id", entradaId)
    .eq("situacao", "lendo")
    .eq("lendo_desde", lendoDesde)
    .select("id");
  if (erroGravar) throw new Error("gravar_extracao_falhou");
  // Nenhuma linha: outra ação mudou a entrada durante a leitura; não anuncia leitura concluída.
  return (gravado ?? []).length > 0 ? "lido" : "falhou";
}
