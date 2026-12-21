import "server-only";
import { createHash } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { ErroPublico } from "@/lib/erros";
import { buscarTudo, buscarTudoEmLotes } from "@/lib/banco/paginacao";
import { erroDeNegocio } from "@/lib/banco/financeiro-gerencial";
import { ratearDocumento } from "@/lib/financeiro-gerencial/rateio";
import type { TipoLancamento } from "@/lib/financeiro-gerencial/tipos";

// Financeiro V2 (11/10/2026): contrapartes e documento com rateio em vários Plano de Contas.
// A gravação é uma RPC só (`fin_documento_criar`, security invoker): RLS e gatilhos do usuário
// valem e nada fica pela metade.

export type TipoContraparte = "fornecedor" | "cliente" | "ambos";

export type FormaPagamento = "boleto" | "pix" | "cartao" | "transferencia" | "dinheiro";

export type Contraparte = {
  id: string;
  nome: string;
  documento: string | null;
  tipo: TipoContraparte;
  /** Dias entre a emissão e o pagamento (01/12/2026): prevê o vencimento de nota sem duplicata. */
  prazoDias?: number | null;
  formaPagamento?: FormaPagamento | null;
};

const COLUNAS_CONTRAPARTE = "id, nome, documento, tipo, prazo_dias, forma_pagamento";
type ContraparteRow = { id: string; nome: string; documento: string | null; tipo: TipoContraparte; prazo_dias: number | null; forma_pagamento: FormaPagamento | null };
function contraparteDaLinha(r: ContraparteRow): Contraparte {
  return { id: r.id, nome: r.nome, documento: r.documento, tipo: r.tipo, prazoDias: r.prazo_dias ?? null, formaPagamento: r.forma_pagamento ?? null };
}

export type OrigemDocumento = "manual" | "conciliacao" | "caixa_entrada" | "importacao_planilha";

export type LinhaDocumentoEntrada = { categoriaId: string; descricao: string; valorCentavos: number };
export type VencimentoDocumentoEntrada = { dataPrevista: string; valorCentavos: number };

export type DocumentoEntrada = {
  unidadeId: string;
  chave: string;
  tipo: TipoLancamento;
  contraparteId: string | null;
  numero: string;
  descricao: string;
  dataEmissao: string | null;
  dataCompetencia: string;
  contaFinanceiraId: string | null;
  observacao: string;
  origem: OrigemDocumento;
  linhas: LinhaDocumentoEntrada[];
  vencimentos: VencimentoDocumentoEntrada[];
};

/** Só dígitos; aceita 11 (CPF) ou 14 (CNPJ). Vazio vira null. */
export function normalizarDocumentoPessoa(valor: string | null | undefined): string | null {
  const digitos = (valor ?? "").replace(/\D/g, "");
  if (digitos.length === 0) return null;
  if (digitos.length !== 11 && digitos.length !== 14) {
    throw new ErroPublico("CPF precisa ter 11 dígitos e CNPJ 14.");
  }
  return digitos;
}

export async function listarContrapartes(unidadeId: string): Promise<Contraparte[]> {
  const supabase = await createClient();
  const linhas = await buscarTudo<ContraparteRow>(
    (de, ate) =>
      supabase
        .from("fin_contrapartes")
        .select(COLUNAS_CONTRAPARTE)
        .eq("unidade_id", unidadeId)
        .eq("ativo", true)
        .order("nome")
        .order("id")
        .range(de, ate),
  );
  return linhas.map(contraparteDaLinha);
}

/** Prazo e forma de pagamento do fornecedor (01/12/2026). Só Gestão/master: a política de update da
 * tabela barra o resto (nenhuma linha volta). */
export async function editarCondicaoContraparte(params: {
  unidadeId: string;
  contraparteId: string;
  prazoDias: number | null;
  formaPagamento: FormaPagamento | null;
}): Promise<Contraparte> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_contrapartes")
    .update({ prazo_dias: params.prazoDias, forma_pagamento: params.formaPagamento })
    .eq("unidade_id", params.unidadeId)
    .eq("id", params.contraparteId)
    .select(COLUNAS_CONTRAPARTE);
  if (error) throw erroDeNegocio(error);
  const linha = (data as ContraparteRow[] | null)?.[0];
  if (!linha) throw new ErroPublico("Só quem é da Gestão altera o prazo do fornecedor.");
  return contraparteDaLinha(linha);
}

/** Corrige data e conta de pagamentos já registrados (23/11/2026): estorna e regrava, mesmo valor,
 * numa transação (RPC). Só Gestão/master; pagamento da Conciliação é recusado pelo banco. */
export async function corrigirPagamento(unidadeId: string, baixaIds: string[], data: string, contaFinanceiraId: string): Promise<number> {
  const supabase = await createClient();
  const { data: qtd, error } = await supabase.rpc("fin_corrigir_pagamento", {
    p_unidade: unidadeId,
    p_baixas: baixaIds,
    p_data: data,
    p_conta: contaFinanceiraId,
  });
  if (error) {
    if (error.code === "P0001") throw new ErroPublico("Este pagamento veio da Conciliação. Para corrigir, desfaça a conciliação dele na tela Conciliação.");
    throw erroDeNegocio(error);
  }
  return (qtd as number | null) ?? 0;
}

/** Troca o fornecedor/cliente de uma conta já lançada (23/11/2026). Conta de nota troca a nota
 * inteira (documento e todos os lançamentos dela). Só Gestão/master; a barreira é a RPC. */
export async function trocarContraparte(unidadeId: string, lancamentoId: string, contraparteId: string | null): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fin_trocar_contraparte", {
    p_unidade: unidadeId,
    p_lancamento: lancamentoId,
    p_contraparte: contraparteId,
  });
  if (error) throw erroDeNegocio(error);
  return (data as number | null) ?? 0;
}

export async function criarContraparte(params: {
  unidadeId: string;
  nome: string;
  documento: string | null;
  tipo: TipoContraparte;
  criadoPor: string;
}): Promise<Contraparte> {
  const supabase = await createClient();
  const documento = normalizarDocumentoPessoa(params.documento);
  if (documento) {
    const { data: existente } = await supabase
      .from("fin_contrapartes")
      .select(COLUNAS_CONTRAPARTE)
      .eq("unidade_id", params.unidadeId)
      .eq("documento", documento)
      .maybeSingle();
    if (existente) return contraparteDaLinha(existente as ContraparteRow);
  }
  const { data, error } = await supabase
    .from("fin_contrapartes")
    .insert({
      unidade_id: params.unidadeId,
      nome: params.nome.trim(),
      documento,
      tipo: params.tipo,
      criado_por: params.criadoPor,
    })
    .select(COLUNAS_CONTRAPARTE)
    .single();
  if (error || !data) {
    if (error) throw erroDeNegocio(error);
    throw new Error("Falha ao criar contraparte");
  }
  return contraparteDaLinha(data as ContraparteRow);
}

/** Monta o payload da RPC com o rateio já fechado ao centavo. Exportada para teste. */
export function montarPayloadDocumento(entrada: DocumentoEntrada) {
  if (entrada.linhas.length === 0) throw new ErroPublico("Informe pelo menos uma linha de Plano de Contas.");
  if (entrada.vencimentos.length === 0) throw new ErroPublico("Informe pelo menos um vencimento.");
  const totalLinhas = entrada.linhas.reduce((a, l) => a + l.valorCentavos, 0);
  const totalVencimentos = entrada.vencimentos.reduce((a, v) => a + v.valorCentavos, 0);
  if (totalLinhas !== totalVencimentos) {
    throw new ErroPublico("A soma das linhas precisa ser igual à soma dos vencimentos.");
  }
  const matriz = ratearDocumento(
    entrada.linhas.map((l) => l.valorCentavos),
    entrada.vencimentos.map((v) => v.valorCentavos),
  );
  const conteudo = {
    tipo: entrada.tipo,
    contraparte_id: entrada.contraparteId,
    numero: entrada.numero.trim(),
    descricao: entrada.descricao.trim(),
    data_emissao: entrada.dataEmissao,
    data_competencia: entrada.dataCompetencia,
    conta_financeira_id: entrada.contaFinanceiraId,
    observacao: entrada.observacao,
    origem: entrada.origem,
    vencimentos: entrada.vencimentos.map((v) => v.dataPrevista),
    linhas: entrada.linhas.map((l, i) => ({
      categoria_id: l.categoriaId,
      descricao: l.descricao.trim(),
      valor: l.valorCentavos,
      celulas: matriz[i],
    })),
  };
  const digest = createHash("sha256").update(JSON.stringify(conteudo), "utf8").digest("hex");
  return { unidade: entrada.unidadeId, chave: entrada.chave, digest, ...conteudo };
}

/** Nota já lançada, para reabrir no formulário da Caixa de Entrada (24/11/2026). `travado` = já
 * teve pagamento ou conciliação: valores e vencimentos não mudam (o banco confere de novo). */
export type DocumentoParaEdicao = {
  documentoId: string;
  tipo: TipoLancamento;
  contraparteId: string | null;
  /** Empresa que paga (16/12/2026); preenchida pela action. */
  empresaId?: string | null;
  numero: string;
  descricao: string;
  dataEmissao: string | null;
  dataCompetencia: string;
  contaFinanceiraId: string | null;
  observacao: string;
  linhas: { categoriaId: string; descricao: string; valor: number }[];
  vencimentos: { dataPrevista: string; valor: number }[];
  travado: boolean;
  arquivos: { entradaId: string; nome: string; mime: string }[];
};

export async function obterDocumentoParaEdicao(unidadeId: string, documentoId: string): Promise<DocumentoParaEdicao | null> {
  const supabase = await createClient();
  const { data: doc } = await supabase
    .from("fin_documentos")
    .select("id, tipo, contraparte_id, numero, descricao, data_emissao")
    .eq("unidade_id", unidadeId)
    .eq("id", documentoId)
    .maybeSingle();
  if (!doc) return null;
  const d = doc as { id: string; tipo: TipoLancamento; contraparte_id: string | null; numero: string | null; descricao: string; data_emissao: string | null };
  const { data: lancs, error } = await supabase
    .from("fin_lancamentos")
    .select("id, categoria_id, descricao, data_competencia, conta_financeira_id, observacao, criado_em, fin_parcelas(id, valor, data_prevista, vencimento_documento)")
    .eq("unidade_id", unidadeId)
    .eq("documento_id", documentoId)
    .order("criado_em")
    .order("id");
  if (error) throw new Error(error.message);
  type L = {
    id: string;
    categoria_id: string;
    descricao: string;
    data_competencia: string;
    conta_financeira_id: string | null;
    observacao: string;
    fin_parcelas: { id: string; valor: number | string; data_prevista: string; vencimento_documento: number | null }[];
  };
  const linhas = (lancs ?? []) as unknown as L[];
  if (linhas.length === 0) return null;
  const centavos = (v: number | string) => Math.round(Number(v) * 100);
  // Vencimento k do documento: data e soma de todas as linhas.
  const porVencimento = new Map<number, { data: string; centavos: number }>();
  for (const l of linhas) {
    for (const pa of l.fin_parcelas) {
      const k = pa.vencimento_documento ?? 1;
      const atual = porVencimento.get(k) ?? { data: pa.data_prevista, centavos: 0 };
      atual.centavos += centavos(pa.valor);
      porVencimento.set(k, atual);
    }
  }
  const parcelaIds = linhas.flatMap((l) => l.fin_parcelas.map((p) => p.id));
  const lancIds = linhas.map((l) => l.id);
  const [{ count: pagamentos }, { data: arquivos }] = await Promise.all([
    parcelaIds.length
      ? supabase.from("fin_baixas").select("id", { count: "exact", head: true }).in("parcela_id", parcelaIds)
      : Promise.resolve({ count: 0 }),
    supabase
      .from("fin_caixa_entrada")
      .select("id, nome_arquivo, mime, recebido_em")
      .eq("unidade_id", unidadeId)
      .or(`documento_id.eq.${documentoId},lancamento_id.in.(${lancIds.join(",")})`)
      .order("recebido_em"),
  ]);
  const primeira = linhas[0];
  return {
    documentoId: d.id,
    tipo: d.tipo,
    contraparteId: d.contraparte_id,
    numero: d.numero ?? "",
    descricao: d.descricao,
    dataEmissao: d.data_emissao,
    dataCompetencia: primeira.data_competencia,
    contaFinanceiraId: primeira.conta_financeira_id,
    observacao: primeira.observacao ?? "",
    linhas: linhas.map((l) => ({
      categoriaId: l.categoria_id,
      descricao: l.descricao === d.descricao ? "" : l.descricao,
      valor: l.fin_parcelas.reduce((a, p) => a + centavos(p.valor), 0) / 100,
    })),
    vencimentos: [...porVencimento.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => ({ dataPrevista: v.data, valor: v.centavos / 100 })),
    travado: (pagamentos ?? 0) > 0,
    arquivos: ((arquivos ?? []) as { id: string; nome_arquivo: string; mime: string }[]).map((a) => ({ entradaId: a.id, nome: a.nome_arquivo, mime: a.mime })),
  };
}

/** Arquivos da Caixa de Entrada ligados a um lançamento avulso (anexados a ele), para abrir de novo
 * na edição (01/12/2026). */
export async function arquivosDoLancamento(unidadeId: string, lancamentoId: string): Promise<DocumentoParaEdicao["arquivos"]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_caixa_entrada")
    .select("id, nome_arquivo, mime, recebido_em")
    .eq("unidade_id", unidadeId)
    .eq("lancamento_id", lancamentoId)
    .order("recebido_em");
  if (error) throw new Error(error.message);
  return ((data ?? []) as { id: string; nome_arquivo: string; mime: string }[]).map((a) => ({ entradaId: a.id, nome: a.nome_arquivo, mime: a.mime }));
}

const UUID_ARQUIVO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Arquivos de uma conta (nota, boleto, foto) para ver na lista de contas a pagar, por qualquer
 * perfil do Financeiro (link do alerta diário, 14/12/2026): os da nota e os anexados aos lançamentos. */
export async function arquivosDaConta(unidadeId: string, documentoId: string | null, lancamentoIds: string[]): Promise<DocumentoParaEdicao["arquivos"]> {
  const lancs = [...new Set(lancamentoIds)].filter((id) => UUID_ARQUIVO.test(id)).slice(0, 50);
  const filtros = [
    ...(documentoId && UUID_ARQUIVO.test(documentoId) ? [`documento_id.eq.${documentoId}`] : []),
    ...(lancs.length ? [`lancamento_id.in.(${lancs.join(",")})`] : []),
  ];
  if (filtros.length === 0) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_caixa_entrada")
    .select("id, nome_arquivo, mime, recebido_em")
    .eq("unidade_id", unidadeId)
    .or(filtros.join(","))
    .order("recebido_em");
  if (error) throw new Error(error.message);
  return ((data ?? []) as { id: string; nome_arquivo: string; mime: string }[]).map((a) => ({ entradaId: a.id, nome: a.nome_arquivo, mime: a.mime }));
}

/** Arquivos de uma conta só pelo id do lançamento, sem fixar a unidade aberta (link "Abrir documento",
 * 21/12/2026). A RLS decide se a pessoa vê a conta. null = conta não encontrada para esta pessoa. */
export async function arquivosDaContaPorLink(lancamentoId: string): Promise<DocumentoParaEdicao["arquivos"] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("fin_lancamentos").select("unidade_id, documento_id").eq("id", lancamentoId).maybeSingle();
  if (error) throw new Error(error.message);
  const conta = data as { unidade_id: string; documento_id: string | null } | null;
  return conta ? arquivosDaConta(conta.unidade_id, conta.documento_id, [lancamentoId]) : null;
}

/** Regrava a nota inteira (24/11/2026). Mesmo rateio de `criarDocumento`; só Gestão/master. */
export async function editarDocumento(documentoId: string, entrada: Omit<DocumentoEntrada, "origem">): Promise<string> {
  const supabase = await createClient();
  const { chave: _chave, digest: _digest, origem: _origem, tipo: _tipo, ...payload } = montarPayloadDocumento({ ...entrada, origem: "manual" });
  void _chave;
  void _digest;
  void _origem;
  void _tipo;
  const { data, error } = await supabase.rpc("fin_documento_editar", { p: { ...payload, documento_id: documentoId } });
  if (error) {
    if (error.code === "P0001") {
      throw new ErroPublico("Esta nota já tem pagamento: valor e vencimentos não mudam. Para mudar, estorne o pagamento antes (Editar conta > Pagamento).");
    }
    if (error.code === "PGRST202" || error.code === "42883") {
      throw new ErroPublico("Editar a nota inteira ainda não está ligado no banco. Avise a Zatti.");
    }
    throw erroDeNegocio(error);
  }
  return data as string;
}

export async function criarDocumento(entrada: DocumentoEntrada): Promise<string> {
  const supabase = await createClient();
  const payload = montarPayloadDocumento(entrada);
  const { data, error } = await supabase.rpc("fin_documento_criar", { p: payload });
  if (error) {
    if (error.code === "23505") {
      throw new ErroPublico("Este documento já foi salvo com outro conteúdo. Recarregue a tela e confira.");
    }
    throw erroDeNegocio(error);
  }
  return data as string;
}

export async function baixarVencimentoDocumento(params: {
  unidadeId: string;
  documentoId: string;
  vencimento: number;
  contaFinanceiraId: string;
  data: string;
  valorCentavos: number;
  observacao: string;
  chave: string;
}): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fin_documento_baixar", {
    p: {
      unidade: params.unidadeId,
      documento_id: params.documentoId,
      vencimento: params.vencimento,
      conta_financeira_id: params.contaFinanceiraId,
      data: params.data,
      valor: params.valorCentavos,
      observacao: params.observacao,
      chave: params.chave,
    },
  });
  if (error) {
    if (error.code === "23505") throw new ErroPublico("Este pagamento já foi enviado com outro valor. Atualize a página.");
    throw erroDeNegocio(error);
  }
  return data as number;
}

// ── Títulos (contas a pagar e a receber) ─────────────────────────────────

export type Titulo = {
  /** Veio de uma conta recorrente (16/12/2026). */
  recorrente?: boolean;
  parcelaId: string;
  lancamentoId: string;
  tipo: TipoLancamento;
  descricao: string;
  categoriaId: string;
  categoriaNome: string;
  contraparteId: string | null;
  contraparteNome: string | null;
  documentoId: string | null;
  documentoNumero: string | null;
  documentoDescricao: string | null;
  vencimentoDocumento: number | null;
  numero: number;
  totalParcelas: number;
  dataPrevista: string;
  dataCompetencia: string;
  contaFinanceiraId: string | null;
  valor: number;
  valorBaixado: number;
  saldo: number;
  status: "aberto" | "parcial" | "quitado" | "cancelado";
  /** Empresa (CNPJ) que paga; só em unidade com mais de um CNPJ (16/12/2026). */
  empresaId?: string | null;
  /** Pagamentos/recebimentos que valem (baixas sem estorno), com data e conta (23/11/2026). */
  pagamentos: { baixaId: string; data: string; contaFinanceiraId: string; valor: number }[];
};

/** Todas as parcelas de um tipo (sem as canceladas), com saldo e vínculo de documento. */
export async function listarTitulos(unidadeId: string, tipo: TipoLancamento): Promise<Titulo[]> {
  const supabase = await createClient();
  type Row = {
    id: string;
    lancamento_id: string;
    numero: number;
    total_parcelas: number;
    valor: number | string;
    data_prevista: string;
    conta_financeira_id: string | null;
    status: Titulo["status"];
    vencimento_documento: number | null;
    fin_lancamentos: {
      tipo: TipoLancamento;
      descricao: string;
      categoria_id: string;
      data_competencia: string;
      documento_id: string | null;
      recorrencia_id: string | null;
      contraparte_id: string | null;
      fin_categorias: { nome: string } | null;
      fin_contrapartes: { nome: string } | null;
      fin_documentos: { numero: string | null; descricao: string } | null;
    };
  };
  const parcelas = await buscarTudo<Row>((de, ate) =>
    supabase
      .from("fin_parcelas")
      .select(
        "id, lancamento_id, numero, total_parcelas, valor, data_prevista, conta_financeira_id, status, vencimento_documento, " +
          "fin_lancamentos!inner(tipo, descricao, categoria_id, data_competencia, documento_id, recorrencia_id, contraparte_id, fin_categorias(nome), fin_contrapartes(nome), fin_documentos(numero, descricao))",
      )
      .eq("unidade_id", unidadeId)
      .eq("fin_lancamentos.tipo", tipo)
      .neq("status", "cancelado")
      .order("data_prevista")
      .order("id")
      .range(de, ate),
  );
  const ids = parcelas.map((p) => p.id);
  const baixas = ids.length
    ? await buscarTudoEmLotes<{
        id: string;
        parcela_id: string;
        valor: number | string;
        tipo: "baixa" | "estorno";
        data: string;
        conta_financeira_id: string;
        estorno_de_baixa_id: string | null;
      }>(ids, (lote, de, ate) =>
        supabase
          .from("fin_baixas")
          .select("id, parcela_id, valor, tipo, data, conta_financeira_id, estorno_de_baixa_id")
          .in("parcela_id", lote)
          .order("id")
          .range(de, ate),
      )
    : [];
  const estornadas = new Set(baixas.filter((b) => b.tipo === "estorno").map((b) => b.estorno_de_baixa_id));
  const pagamentos = new Map<string, Titulo["pagamentos"]>();
  for (const b of baixas) {
    if (b.tipo !== "baixa" || estornadas.has(b.id)) continue;
    const lista = pagamentos.get(b.parcela_id) ?? [];
    lista.push({ baixaId: b.id, data: b.data, contaFinanceiraId: b.conta_financeira_id, valor: Number(b.valor) });
    pagamentos.set(b.parcela_id, lista);
  }
  const baixado = new Map<string, number>();
  for (const b of baixas) {
    baixado.set(b.parcela_id, (baixado.get(b.parcela_id) ?? 0) + (b.tipo === "estorno" ? -1 : 1) * Number(b.valor));
  }
  return parcelas.map((p) => {
    const l = p.fin_lancamentos;
    const valor = Number(p.valor);
    const valorBaixado = Math.round((baixado.get(p.id) ?? 0) * 100) / 100;
    return {
      parcelaId: p.id,
      lancamentoId: p.lancamento_id,
      pagamentos: pagamentos.get(p.id) ?? [],
      tipo: l.tipo,
      descricao: l.descricao,
      categoriaId: l.categoria_id,
      categoriaNome: l.fin_categorias?.nome ?? "",
      contraparteId: l.contraparte_id,
      contraparteNome: l.fin_contrapartes?.nome ?? null,
      documentoId: l.documento_id,
      recorrente: l.recorrencia_id !== null,
      documentoNumero: l.fin_documentos?.numero ?? null,
      documentoDescricao: l.fin_documentos?.descricao ?? null,
      vencimentoDocumento: p.vencimento_documento,
      numero: p.numero,
      totalParcelas: p.total_parcelas,
      dataPrevista: p.data_prevista,
      dataCompetencia: l.data_competencia,
      contaFinanceiraId: p.conta_financeira_id,
      valor,
      valorBaixado,
      saldo: Math.round((valor - valorBaixado) * 100) / 100,
      status: p.status,
    };
  });
}
