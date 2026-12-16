import { createClient } from "@/lib/supabase/server";
import { ErroPublico } from "@/lib/erros";
import { buscarTudo, buscarTudoEmLotes } from "@/lib/banco/paginacao";
import { CATEGORIAS_PAI_PERMITIDAS } from "@/lib/financeiro-gerencial/categorias";
import { calcularSaldoAberto, numerarParcelasManuais, somarValores } from "@/lib/financeiro-gerencial/parcelas";
import {
  agruparOcorrencias,
  gerarCompetenciasRecorrencia,
  gerarOcorrenciasRecorrencia,
  planejarEdicaoRecorrencia,
  type FimRecorrencia,
  type ModeloRecorrencia,
  type OcorrenciaRecorrencia,
  type PlanoEdicaoRecorrencia,
} from "@/lib/financeiro-gerencial/recorrencia";
import { linhasDaOcorrencia, problemaDoRateio, type LinhaRateio } from "@/lib/financeiro-gerencial/recorrencia-rateio";
import { PAPEIS_DRE_SOMENTE_PROVISAO } from "@/lib/financeiro-gerencial/tipos";
import type {
  Baixa,
  CategoriaFinanceira,
  ContaFinanceira,
  ContaFinanceiraComSaldos,
  EstoqueMensal,
  Lancamento,
  OrigemLancamento,
  Parcela,
  ParcelaManualEntrada,
  Recorrencia,
  SaidaSemReceita,
  StatusParcela,
  TipoBaixa,
  TipoContaFinanceira,
  TipoLancamento,
  TipoSaidaSemReceita,
} from "@/lib/financeiro-gerencial/tipos";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

/** Erros de negócio levantados pelos gatilhos de `fin_parcelas`/`fin_baixas`
 * (`proteger_parcela_financeira`, `proteger_baixa_financeira`) chegam aqui
 * como erro do Postgres, com o SQLSTATE que cada `raise exception ... using
 * errcode` declarou - nunca um texto interno vazando, a mensagem já é
 * pensada pra tela. Qualquer outro código é erro inesperado (fica genérico
 * pra quem chama, via `mensagemErroPublica`). */
const SQLSTATE_ERRO_DE_NEGOCIO = new Set(["42501", "23514"]);

export function erroDeNegocio(error: { code?: string; message: string }): Error {
  if (error.code && SQLSTATE_ERRO_DE_NEGOCIO.has(error.code)) return new ErroPublico(error.message);
  return new Error(error.message);
}

export async function nomesPorUserId(supabase: SupabaseClient, userIds: string[]): Promise<Map<string, string>> {
  const idsUnicos = Array.from(new Set(userIds));
  if (idsUnicos.length === 0) return new Map();
  // Sem perfil = fallback "Usuário"; leitura que falha = erro (nunca nome errado).
  // Em lotes: a lista de lançamentos pode trazer muitos autores.
  const perfis = await buscarTudoEmLotes<{ id: string; nome: string | null }>(idsUnicos, (lote, de, ate) =>
    supabase.from("perfis").select("id, nome").in("id", lote).order("id").range(de, ate),
  );
  const mapa = new Map<string, string>();
  for (const p of perfis) {
    mapa.set(p.id, p.nome?.trim() || "Usuário");
  }
  // Agente financeiro (Eliandro) não tem perfil visível pela equipe: nome vem de fin_nomes_agentes.
  // Se a função falhar, o autor segue "Usuário" (genérico, nunca nome errado).
  const semNome = idsUnicos.filter((id) => !mapa.has(id) || mapa.get(id) === "Usuário");
  if (semNome.length > 0) {
    try {
      const { data } = await supabase.rpc("fin_nomes_agentes", { p_user_ids: semNome });
      for (const a of (data ?? []) as { user_id: string; nome: string }[]) mapa.set(a.user_id, a.nome);
    } catch {
      // Sem a função (banco sem a migração): segue "Usuário".
    }
  }
  return mapa;
}

// ── Contas financeiras ──────────────────────────────────────────────────

const COLUNAS_CONTA_FINANCEIRA =
  "id, nome, tipo, saldo_inicial, data_saldo_inicial, ativo, banco_codigo, agencia, numero_conta, dia_fechamento, dia_vencimento, conta_pagadora_id";

type ContaFinanceiraRow = {
  id: string;
  nome: string;
  tipo: TipoContaFinanceira;
  saldo_inicial: number;
  data_saldo_inicial: string;
  ativo: boolean;
  banco_codigo: string | null;
  agencia: string | null;
  numero_conta: string | null;
  dia_fechamento: number | null;
  dia_vencimento: number | null;
  conta_pagadora_id: string | null;
};

function contaFinanceiraDaLinha(row: ContaFinanceiraRow): ContaFinanceira {
  return {
    id: row.id,
    nome: row.nome,
    tipo: row.tipo,
    saldoInicial: Number(row.saldo_inicial),
    dataSaldoInicial: row.data_saldo_inicial,
    ativo: row.ativo,
    bancoCodigo: row.banco_codigo ?? null,
    agencia: row.agencia ?? null,
    numeroConta: row.numero_conta ?? null,
    diaFechamento: row.dia_fechamento ?? null,
    diaVencimento: row.dia_vencimento ?? null,
    contaPagadoraId: row.conta_pagadora_id ?? null,
  };
}

export async function listarContasFinanceiras(unidadeId: string, somenteAtivas = false): Promise<ContaFinanceira[]> {
  const supabase = await createClient();
  let query = supabase
    .from("fin_contas_financeiras")
    .select(COLUNAS_CONTA_FINANCEIRA)
    .eq("unidade_id", unidadeId)
    .order("nome");
  if (somenteAtivas) query = query.eq("ativo", true);

  // Sem conferir o erro, uma falha virava "nenhuma conta" na tela.
  const { data, error } = await query;
  if (error) throw new Error(`Não foi possível carregar as contas financeiras: ${error.message}`);
  return ((data as ContaFinanceiraRow[] | null) ?? []).map(contaFinanceiraDaLinha);
}

export async function criarContaFinanceira(params: {
  unidadeId: string;
  nome: string;
  tipo: TipoContaFinanceira;
  saldoInicial: number;
  dataSaldoInicial: string;
  bancoCodigo?: string | null;
  agencia?: string | null;
  numeroConta?: string | null;
  diaFechamento?: number | null;
  diaVencimento?: number | null;
  contaPagadoraId?: string | null;
  criadoPor: string;
}): Promise<ContaFinanceira> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_contas_financeiras")
    .insert({
      unidade_id: params.unidadeId,
      nome: params.nome,
      tipo: params.tipo,
      saldo_inicial: params.saldoInicial,
      data_saldo_inicial: params.dataSaldoInicial,
      banco_codigo: params.bancoCodigo ?? null,
      agencia: params.agencia ?? null,
      numero_conta: params.numeroConta ?? null,
      dia_fechamento: params.diaFechamento ?? null,
      dia_vencimento: params.diaVencimento ?? null,
      conta_pagadora_id: params.contaPagadoraId ?? null,
      criado_por: params.criadoPor,
    })
    .select(COLUNAS_CONTA_FINANCEIRA)
    .single();

  if (error || !data) throw new Error(error?.message ?? "Falha ao criar conta financeira");
  return contaFinanceiraDaLinha(data as ContaFinanceiraRow);
}

/** Contas financeiras com saldo atual (saldo inicial + baixas realizadas
 * nessa conta) e projetado (saldo atual + saldo em aberto das parcelas
 * atribuídas a ela) - só pro cartão de Conta Financeira, mais caro que
 * `listarContasFinanceiras` (2 queries extras), por isso é uma função à
 * parte em vez de sempre calcular. Parcela sem `conta_financeira_id` (item 5:
 * conta financeira opcional no lançamento) nunca entra na projeção de conta
 * nenhuma - é exatamente por não ter `conta_financeira_id` que ela some do
 * filtro abaixo. */
export async function listarContasFinanceirasComSaldos(unidadeId: string): Promise<ContaFinanceiraComSaldos[]> {
  const supabase = await createClient();
  const contas = await listarContasFinanceiras(unidadeId);
  if (contas.length === 0) return [];

  // Leituras completas (sem o teto de 1.000 linhas do PostgREST), ordenadas
  // por `id` só para a paginação não pular nem repetir linha.
  const [baixasData, parcelasAbertasData] = await Promise.all([
    // Toda baixa realizada, pela conta que o dinheiro de fato usou
    // (`fin_baixas.conta_financeira_id`, escolhida na hora da baixa - pode
    // divergir da conta prevista na parcela) - isso é o saldo atual.
    buscarTudo<{
      conta_financeira_id: string;
      valor: number;
      tipo: TipoBaixa;
      fin_parcelas: { fin_lancamentos: { tipo: TipoLancamento } };
    }>((de, ate) =>
      supabase
        .from("fin_baixas")
        .select("id, conta_financeira_id, valor, tipo, fin_parcelas!inner(fin_lancamentos!inner(tipo))")
        .eq("unidade_id", unidadeId)
        .order("id")
        .range(de, ate),
    ),
    // Parcelas ainda em aberto/parcial com conta prevista definida - isso
    // vira saldo projetado. Sem conta prevista (item 5: conta financeira
    // opcional) nunca compõe projeção de conta nenhuma.
    buscarTudo<{ id: string; conta_financeira_id: string; valor: number; fin_lancamentos: { tipo: TipoLancamento } }>(
      (de, ate) =>
        supabase
          .from("fin_parcelas")
          .select("id, conta_financeira_id, valor, fin_lancamentos!inner(tipo)")
          .eq("unidade_id", unidadeId)
          .not("conta_financeira_id", "is", null)
          .in("status", ["aberto", "parcial"])
          .order("id")
          .range(de, ate),
    ),
  ]);

  const saldoAtualPorConta = new Map<string, number>();
  for (const b of baixasData) {
    const sinalTipo = b.fin_parcelas.fin_lancamentos.tipo === "receita" ? 1 : -1;
    const sinalEstorno = b.tipo === "estorno" ? -1 : 1;
    const atual = saldoAtualPorConta.get(b.conta_financeira_id) ?? 0;
    saldoAtualPorConta.set(b.conta_financeira_id, atual + sinalTipo * sinalEstorno * Number(b.valor));
  }

  // Financeiro V2: transferência entre contas próprias mexe no saldo das duas pontas.
  const transferencias = await buscarTudo<{ conta_origem_id: string; conta_destino_id: string; valor: number }>((de, ate) =>
    supabase
      .from("fin_transferencias")
      .select("id, conta_origem_id, conta_destino_id, valor")
      .eq("unidade_id", unidadeId)
      .is("cancelada_em", null)
      .order("id")
      .range(de, ate),
  );
  for (const t of transferencias) {
    saldoAtualPorConta.set(t.conta_origem_id, (saldoAtualPorConta.get(t.conta_origem_id) ?? 0) - Number(t.valor));
    saldoAtualPorConta.set(t.conta_destino_id, (saldoAtualPorConta.get(t.conta_destino_id) ?? 0) + Number(t.valor));
  }

  const idsParcelasAbertas = parcelasAbertasData.map((p) => p.id);
  // `.in()` em lotes de ids, cada lote paginado (poucas parcelas podem ter
  // muitas baixas).
  const baixasDasAbertasData = await buscarTudoEmLotes<{ parcela_id: string; valor: number; tipo: TipoBaixa }>(
    idsParcelasAbertas,
    (lote, de, ate) =>
      supabase.from("fin_baixas").select("id, parcela_id, valor, tipo").in("parcela_id", lote).order("id").range(de, ate),
  );
  const valorBaixadoPorParcela = new Map<string, number>();
  for (const b of baixasDasAbertasData) {
    const sinal = b.tipo === "estorno" ? -1 : 1;
    valorBaixadoPorParcela.set(b.parcela_id, (valorBaixadoPorParcela.get(b.parcela_id) ?? 0) + sinal * Number(b.valor));
  }

  const saldoAbertoPorConta = new Map<string, number>();
  for (const p of parcelasAbertasData) {
    const sinalTipo = p.fin_lancamentos.tipo === "receita" ? 1 : -1;
    const saldoAberto = calcularSaldoAberto(Number(p.valor), valorBaixadoPorParcela.get(p.id) ?? 0);
    const atual = saldoAbertoPorConta.get(p.conta_financeira_id) ?? 0;
    saldoAbertoPorConta.set(p.conta_financeira_id, atual + sinalTipo * saldoAberto);
  }

  return contas.map((conta) => {
    const saldoAtual = conta.saldoInicial + (saldoAtualPorConta.get(conta.id) ?? 0);
    const saldoProjetado = saldoAtual + (saldoAbertoPorConta.get(conta.id) ?? 0);
    return { ...conta, saldoAtual, saldoProjetado };
  });
}

export async function editarContaFinanceira(params: {
  unidadeId: string;
  id: string;
  nome: string;
  tipo: TipoContaFinanceira;
  saldoInicial: number;
  dataSaldoInicial: string;
  bancoCodigo?: string | null;
  agencia?: string | null;
  numeroConta?: string | null;
  diaFechamento?: number | null;
  diaVencimento?: number | null;
  contaPagadoraId?: string | null;
  ativo: boolean;
}): Promise<ContaFinanceira> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_contas_financeiras")
    .update({
      nome: params.nome,
      tipo: params.tipo,
      saldo_inicial: params.saldoInicial,
      data_saldo_inicial: params.dataSaldoInicial,
      // Ausente (undefined) não entra no update: preserva o cadastrado.
      ...(params.bancoCodigo !== undefined ? { banco_codigo: params.bancoCodigo } : {}),
      ...(params.agencia !== undefined ? { agencia: params.agencia } : {}),
      ...(params.numeroConta !== undefined ? { numero_conta: params.numeroConta } : {}),
      ...(params.diaFechamento !== undefined ? { dia_fechamento: params.diaFechamento } : {}),
      ...(params.diaVencimento !== undefined ? { dia_vencimento: params.diaVencimento } : {}),
      ...(params.contaPagadoraId !== undefined ? { conta_pagadora_id: params.contaPagadoraId } : {}),
      ativo: params.ativo,
    })
    .eq("unidade_id", params.unidadeId)
    .eq("id", params.id)
    .select(COLUNAS_CONTA_FINANCEIRA)
    .single();

  if (error || !data) throw new Error(error?.message ?? "Falha ao editar conta financeira");
  return contaFinanceiraDaLinha(data as ContaFinanceiraRow);
}

const ONDE_A_CONTA_E_USADA: Record<string, string> = {
  fin_lancamentos: "lançamentos",
  fin_parcelas: "lançamentos",
  fin_baixas: "pagamentos",
  fin_importacoes: "extrato importado",
  fin_transferencias: "transferências",
  fin_fatura_pagamentos: "pagamento de fatura",
  fin_contas_financeiras: "um cartão que é pago por ela",
  freela_configuracoes: "a configuração de Freelancers",
};

/** Exclui conta ou cartão nunca usado (16/12/2026). Com qualquer uso o banco não apaga nada e diz onde. */
export async function excluirContaFinanceira(unidadeId: string, id: string): Promise<void> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fin_conta_financeira_excluir", { p_unidade: unidadeId, p_conta: id });
  if (error) throw erroDeNegocio(error);
  if (data === "excluida") return;
  if (typeof data === "string" && data.startsWith("em_uso:")) {
    const onde = ONDE_A_CONTA_E_USADA[data.slice(7)] ?? "outros registros";
    throw new ErroPublico(`Não dá para excluir: já tem ${onde}. Para tirar das listas, desmarque "Ativa" e salve.`);
  }
  throw new ErroPublico("Conta não encontrada. Atualize a página.");
}

// ── Categorias (plano de contas) ────────────────────────────────────────

type CategoriaRow = {
  id: string;
  parent_id: string | null;
  nivel: CategoriaFinanceira["nivel"];
  papel_dre: CategoriaFinanceira["papelDre"];
  nome: string;
  codigo_sistema: string | null;
  padrao: boolean;
  ordem: number;
  arquivado: boolean;
};

function categoriaDaLinha(row: CategoriaRow): CategoriaFinanceira {
  return {
    id: row.id,
    parentId: row.parent_id,
    nivel: row.nivel,
    papelDre: row.papel_dre,
    nome: row.nome,
    codigoSistema: row.codigo_sistema,
    padrao: row.padrao,
    ordem: row.ordem,
    arquivado: row.arquivado,
  };
}

export async function listarCategorias(unidadeId: string): Promise<CategoriaFinanceira[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("fin_categorias")
    .select("id, parent_id, nivel, papel_dre, nome, codigo_sistema, padrao, ordem, arquivado")
    .eq("unidade_id", unidadeId)
    .order("ordem");
  return ((data as CategoriaRow[] | null) ?? []).map(categoriaDaLinha);
}

/** Cria conta própria dentro de um grupo/subgrupo permitido - o `papelDre`
 * nunca vem do formulário, é resolvido a partir do pai (ver
 * `CATEGORIAS_PAI_PERMITIDAS`), pra uma conta customizada nunca cair no
 * bucket errado da DRE. */
export async function criarCategoriaPersonalizada(params: {
  unidadeId: string;
  parentId: string;
  nome: string;
}): Promise<CategoriaFinanceira> {
  const supabase = await createClient();
  const { data: pai } = await supabase
    .from("fin_categorias")
    .select("id, codigo_sistema, arquivado")
    .eq("unidade_id", params.unidadeId)
    .eq("id", params.parentId)
    .maybeSingle();

  const paiRow = pai as { id: string; codigo_sistema: string | null; arquivado: boolean } | null;
  const papelDre = paiRow?.codigo_sistema ? CATEGORIAS_PAI_PERMITIDAS[paiRow.codigo_sistema] : undefined;
  if (!paiRow || paiRow.arquivado || !papelDre) {
    throw new ErroPublico("Não é permitido criar conta nesse grupo de contas.");
  }

  const { data, error } = await supabase
    .from("fin_categorias")
    .insert({
      unidade_id: params.unidadeId,
      parent_id: params.parentId,
      nivel: "conta",
      papel_dre: papelDre,
      nome: params.nome,
      codigo_sistema: null,
      padrao: false,
      ordem: 999,
    })
    .select("id, parent_id, nivel, papel_dre, nome, codigo_sistema, padrao, ordem, arquivado")
    .single();

  if (error || !data) throw new Error(error?.message ?? "Falha ao criar categoria");
  return categoriaDaLinha(data as CategoriaRow);
}

/** Renomeia uma conta do plano, padrão ou própria (desde 20/10/2026). Grupo de contas não muda: a RLS
 * (`nivel = 'conta'`) e o gatilho `proteger_categoria_financeira` (só nome e arquivado mudam) barram o
 * resto na base, esta função só evita a viagem ao banco pra descobrir depois. */
export async function editarCategoriaPersonalizada(params: {
  unidadeId: string;
  id: string;
  nome: string;
}): Promise<CategoriaFinanceira> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_categorias")
    .update({ nome: params.nome })
    .eq("unidade_id", params.unidadeId)
    .eq("id", params.id)
    .eq("nivel", "conta")
    .select("id, parent_id, nivel, papel_dre, nome, codigo_sistema, padrao, ordem, arquivado")
    .single();

  if (error || !data) throw new Error(error?.message ?? "Falha ao editar categoria");
  return categoriaDaLinha(data as CategoriaRow);
}

/** Tira ou devolve uma conta ao plano (padrão ou própria). Arquivada some da lista de lançar, mas o
 * histórico continua na DRE. Conta dos cálculos (`contaEssencial`) não sai: o gatilho
 * `proteger_categoria_financeira` recusa. */
export async function arquivarCategoriaPersonalizada(params: {
  unidadeId: string;
  id: string;
  arquivado: boolean;
}): Promise<CategoriaFinanceira> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_categorias")
    .update({ arquivado: params.arquivado })
    .eq("unidade_id", params.unidadeId)
    .eq("id", params.id)
    .eq("nivel", "conta")
    .select("id, parent_id, nivel, papel_dre, nome, codigo_sistema, padrao, ordem, arquivado")
    .single();

  if (error) throw new ErroPublico(error.code === "42501" ? "Essa conta é usada nos cálculos do app: pode renomear, não remover." : "Falha ao arquivar a conta.");
  if (!data) throw new Error("Falha ao arquivar categoria");
  return categoriaDaLinha(data as CategoriaRow);
}

/** "Remover" da tela (20/10/2026): conta própria nunca usada é apagada; conta padrão (a semeadura a
 * recriaria) ou já usada (lançamento, recorrência, regra) é arquivada e o histórico fica. */
export async function removerCategoria(params: { unidadeId: string; id: string }): Promise<"apagada" | "arquivada"> {
  const supabase = await createClient();
  const { data: conta } = await supabase
    .from("fin_categorias")
    .select("id, padrao, nivel")
    .eq("unidade_id", params.unidadeId)
    .eq("id", params.id)
    .maybeSingle();
  const linha = conta as { id: string; padrao: boolean; nivel: string } | null;
  if (!linha || linha.nivel !== "conta") throw new ErroPublico("Conta não encontrada no Plano de Contas.");
  if (!linha.padrao) {
    const { data: apagadas, error } = await supabase
      .from("fin_categorias")
      .delete()
      .eq("unidade_id", params.unidadeId)
      .eq("id", params.id)
      .select("id");
    if (!error && apagadas?.length) return "apagada";
    // 23503 = conta já usada em algum registro: arquiva para não perder o histórico
    if (error && error.code !== "23503") throw new Error(error.message);
  }
  await arquivarCategoriaPersonalizada({ ...params, arquivado: true });
  return "arquivada";
}

// ── Lançamentos, parcelas e baixas ──────────────────────────────────────

type LancamentoRow = {
  id: string;
  tipo: TipoLancamento;
  categoria_id: string;
  descricao: string;
  data_competencia: string;
  conta_financeira_id: string | null;
  observacao: string;
  origem: OrigemLancamento;
  recorrencia_id: string | null;
  criado_por: string;
  criado_em: string;
  fin_categorias: { nome: string } | null;
  documento_id?: string | null;
  contraparte_id?: string | null;
  fin_contrapartes?: { nome: string; documento: string | null } | null;
  fin_documentos?: { numero: string | null } | null;
};

// Fornecedor e nota entram para a busca e para editar a nota inteira (01/12/2026).
const COLUNAS_LANCAMENTO =
  "id, tipo, categoria_id, descricao, data_competencia, conta_financeira_id, observacao, origem, recorrencia_id, criado_por, criado_em, documento_id, contraparte_id, fin_categorias(nome), fin_contrapartes(nome, documento), fin_documentos(numero)";

type ParcelaRow = {
  id: string;
  lancamento_id: string;
  numero: number;
  total_parcelas: number;
  valor: number;
  data_prevista: string;
  conta_financeira_id: string | null;
  status: Parcela["status"];
  vencimento_documento: number | null;
};

async function montarParcelas(supabase: SupabaseClient, lancamentoIds: string[]): Promise<Map<string, Parcela[]>> {
  const porLancamento = new Map<string, Parcela[]>();
  if (lancamentoIds.length === 0) return porLancamento;

  // Leitura completa em lotes de ids, cada lote paginado. Todas as parcelas
  // de um lançamento caem no mesmo lote, então a ordem por `numero` dentro
  // do lançamento continua a mesma (`id` só desempata a paginação).
  const parcelas = await buscarTudoEmLotes<ParcelaRow>(lancamentoIds, (lote, de, ate) =>
    supabase
      .from("fin_parcelas")
      .select("id, lancamento_id, numero, total_parcelas, valor, data_prevista, conta_financeira_id, status, vencimento_documento")
      .in("lancamento_id", lote)
      .order("numero")
      .order("id")
      .range(de, ate),
  );

  const parcelaIds = parcelas.map((p) => p.id);
  const baixasData = await buscarTudoEmLotes<{ parcela_id: string; valor: number; tipo: TipoBaixa }>(
    parcelaIds,
    (lote, de, ate) =>
      supabase.from("fin_baixas").select("id, parcela_id, valor, tipo").in("parcela_id", lote).order("id").range(de, ate),
  );
  const baixadoPorParcela = new Map<string, number>();
  for (const b of baixasData) {
    const delta = b.tipo === "estorno" ? -Number(b.valor) : Number(b.valor);
    baixadoPorParcela.set(b.parcela_id, (baixadoPorParcela.get(b.parcela_id) ?? 0) + delta);
  }

  for (const p of parcelas) {
    const lista = porLancamento.get(p.lancamento_id) ?? [];
    lista.push({
      id: p.id,
      lancamentoId: p.lancamento_id,
      numero: p.numero,
      totalParcelas: p.total_parcelas,
      valor: Number(p.valor),
      dataPrevista: p.data_prevista,
      contaFinanceiraId: p.conta_financeira_id,
      status: p.status,
      valorBaixado: baixadoPorParcela.get(p.id) ?? 0,
      vencimentoDocumento: p.vencimento_documento,
    });
    porLancamento.set(p.lancamento_id, lista);
  }
  return porLancamento;
}

function lancamentoDaLinha(row: LancamentoRow, parcelas: Parcela[], nomeCriador: string): Lancamento {
  return {
    id: row.id,
    tipo: row.tipo,
    categoriaId: row.categoria_id,
    categoriaNome: row.fin_categorias?.nome ?? "",
    descricao: row.descricao,
    dataCompetencia: row.data_competencia,
    contaFinanceiraId: row.conta_financeira_id,
    observacao: row.observacao,
    origem: row.origem,
    recorrenciaId: row.recorrencia_id,
    criadoPorNome: nomeCriador,
    criadoEm: row.criado_em,
    parcelas,
    documentoId: row.documento_id ?? null,
    documentoNumero: row.fin_documentos?.numero ?? null,
    contraparteId: row.contraparte_id ?? null,
    contraparteNome: row.fin_contrapartes?.nome ?? null,
    contraparteDocumento: row.fin_contrapartes?.documento ?? null,
  };
}

export async function listarLancamentos(
  unidadeId: string,
  filtro?: { tipo?: TipoLancamento; de?: string; ate?: string },
): Promise<Lancamento[]> {
  const supabase = await createClient();
  // Leitura completa (sem o teto de 1.000 linhas do PostgREST), mesma ordem
  // de antes - `id` só desempata a paginação dentro da mesma competência.
  const linhas = await buscarTudo<LancamentoRow>((de, ate) => {
    let query = supabase.from("fin_lancamentos").select(COLUNAS_LANCAMENTO).eq("unidade_id", unidadeId);
    if (filtro?.tipo) query = query.eq("tipo", filtro.tipo);
    if (filtro?.de) query = query.gte("data_competencia", filtro.de);
    if (filtro?.ate) query = query.lte("data_competencia", filtro.ate);
    return query.order("data_competencia", { ascending: false }).order("id").range(de, ate);
  });
  if (linhas.length === 0) return [];

  const [parcelasPorLancamento, nomes] = await Promise.all([
    montarParcelas(supabase, linhas.map((l) => l.id)),
    nomesPorUserId(supabase, linhas.map((l) => l.criado_por)),
  ]);

  return linhas.map((linha) =>
    lancamentoDaLinha(linha, parcelasPorLancamento.get(linha.id) ?? [], nomes.get(linha.criado_por) ?? "Usuário"),
  );
}

export async function obterLancamento(unidadeId: string, id: string): Promise<Lancamento | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("fin_lancamentos")
    .select(COLUNAS_LANCAMENTO)
    .eq("unidade_id", unidadeId)
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;

  const linha = data as unknown as LancamentoRow;
  const [parcelasPorLancamento, nomes] = await Promise.all([
    montarParcelas(supabase, [linha.id]),
    nomesPorUserId(supabase, [linha.criado_por]),
  ]);
  return lancamentoDaLinha(linha, parcelasPorLancamento.get(linha.id) ?? [], nomes.get(linha.criado_por) ?? "Usuário");
}

/** Confere que a categoria existe, é folha lançável (não grupo/subgrupo, não
 * arquivada, não uma das 3 só-de-provisão) e que o tipo bate com o papel_dre
 * dela (só a conta "receita" é receita, todo o resto é sempre despesa) -
 * mesma regra pra lançamento comum e pra recorrência, então vive numa função
 * só. O gatilho `proteger_lancamento_financeiro` repete essa checagem no
 * banco (defesa em profundidade), isto aqui é só pra falhar cedo com
 * mensagem amigável. */
/** Devolve se a conta é uma das 3 de provisão (Férias, 13º salário, Provisão
 * de multa do FGTS). Elas só aceitam despesa de liquidação de provisão -
 * `permitirProvisao` diz se o fluxo que chamou aceita esse caso (lançamento
 * comum de despesa sim; recorrência e receita nunca). */
async function validarCategoriaParaLancamento(
  supabase: SupabaseClient,
  unidadeId: string,
  categoriaId: string,
  tipo: TipoLancamento,
  permitirProvisao = false,
): Promise<{ ehProvisao: boolean }> {
  const { data: categoria } = await supabase
    .from("fin_categorias")
    .select("id, nivel, papel_dre, arquivado")
    .eq("unidade_id", unidadeId)
    .eq("id", categoriaId)
    .maybeSingle();
  const categoriaRow = categoria as { id: string; nivel: string; papel_dre: string | null; arquivado: boolean } | null;
  if (!categoriaRow || categoriaRow.nivel !== "conta" || categoriaRow.arquivado) {
    throw new ErroPublico("Conta do Plano de Contas inválida para lançamento manual.");
  }
  const ehProvisao = !!categoriaRow.papel_dre && PAPEIS_DRE_SOMENTE_PROVISAO.includes(categoriaRow.papel_dre as never);
  if (ehProvisao && (!permitirProvisao || tipo !== "despesa")) {
    throw new ErroPublico("Férias, 13º salário e Provisão de multa do FGTS só aceitam despesa avulsa de liquidação de provisão (sem recorrência).");
  }
  const ehCategoriaDeReceita = categoriaRow.papel_dre === "receita";
  if ((tipo === "receita") !== ehCategoriaDeReceita) {
    throw new ErroPublico("Conta do Plano de Contas não corresponde ao tipo do lançamento.");
  }
  return { ehProvisao };
}

export async function criarLancamento(params: {
  unidadeId: string;
  tipo: TipoLancamento;
  categoriaId: string;
  descricao: string;
  dataCompetencia: string;
  contaFinanceiraId: string | null;
  observacao: string;
  parcelas: ParcelaManualEntrada[];
  criadoPor: string;
}): Promise<Lancamento> {
  const supabase = await createClient();
  const { ehProvisao } = await validarCategoriaParaLancamento(supabase, params.unidadeId, params.categoriaId, params.tipo, true);

  const { data: lancamentoInserido, error: erroLancamento } = await supabase
    .from("fin_lancamentos")
    .insert({
      unidade_id: params.unidadeId,
      tipo: params.tipo,
      // Conta de provisão = guia paga (liquidação): caixa sim, DRE não.
      origem: ehProvisao ? "liquidacao_provisao" : "comum",
      categoria_id: params.categoriaId,
      descricao: params.descricao,
      data_competencia: params.dataCompetencia,
      conta_financeira_id: params.contaFinanceiraId,
      observacao: params.observacao,
      criado_por: params.criadoPor,
    })
    .select("id")
    .single();

  if (erroLancamento || !lancamentoInserido) {
    if (erroLancamento) throw erroDeNegocio(erroLancamento);
    throw new Error("Falha ao criar lançamento");
  }

  const parcelasGeradas = numerarParcelasManuais(params.parcelas);
  const { error: erroParcelas } = await supabase.from("fin_parcelas").insert(
    parcelasGeradas.map((p) => ({
      unidade_id: params.unidadeId,
      lancamento_id: lancamentoInserido.id,
      numero: p.numero,
      total_parcelas: p.totalParcelas,
      valor: p.valor,
      data_prevista: p.dataPrevista,
      conta_financeira_id: params.contaFinanceiraId,
    })),
  );
  if (erroParcelas) throw new Error(erroParcelas.message);

  const salvo = await obterLancamento(params.unidadeId, lancamentoInserido.id);
  if (!salvo) throw new Error("Lançamento criado mas não encontrado na releitura");
  return salvo;
}

/** Edita os campos do lançamento (Plano de Contas, descrição, competência,
 * conta financeira, observação) e o valor/data/conta de cada parcela já
 * existente - restrito a Gestão/master pela RLS `fin_lancamentos_update_gestao`
 * e, pro lado da parcela, pelo próprio gatilho `proteger_parcela_financeira`
 * (migração `20260825140000_...sql`), não checado de novo aqui. Nunca
 * adiciona/remove parcela (número e total continuam fixos - reestruturar o
 * parcelamento é excluir e lançar de novo) nem muda o valor de uma parcela
 * pra menos do que já foi baixado nela (mesmo gatilho). `tipo` também não
 * muda (uma receita não vira despesa depois de criada) - a categoria nova só
 * precisa continuar batendo com o tipo já existente do lançamento. */
export async function editarLancamento(params: {
  unidadeId: string;
  id: string;
  categoriaId: string;
  descricao: string;
  dataCompetencia: string;
  contaFinanceiraId: string | null;
  observacao: string;
  parcelas: { id: string; valor: number; dataPrevista: string; contaFinanceiraId: string | null }[];
}): Promise<Lancamento> {
  const supabase = await createClient();

  const { data: existente } = await supabase
    .from("fin_lancamentos")
    .select("tipo, origem")
    .eq("unidade_id", params.unidadeId)
    .eq("id", params.id)
    .maybeSingle();
  const existenteRow = existente as { tipo: TipoLancamento; origem: OrigemLancamento } | null;
  const tipo = existenteRow?.tipo;
  if (!tipo) throw new ErroPublico("Lançamento não encontrado.");

  const ehLiquidacao = existenteRow.origem === "liquidacao_provisao";
  const { ehProvisao } = await validarCategoriaParaLancamento(supabase, params.unidadeId, params.categoriaId, tipo, ehLiquidacao);
  if (ehLiquidacao !== ehProvisao) {
    throw new ErroPublico("Liquidação de provisão e despesa comum não se trocam na edição - exclua e lance de novo.");
  }

  const { error } = await supabase
    .from("fin_lancamentos")
    .update({
      categoria_id: params.categoriaId,
      descricao: params.descricao,
      data_competencia: params.dataCompetencia,
      conta_financeira_id: params.contaFinanceiraId,
      observacao: params.observacao,
    })
    .eq("unidade_id", params.unidadeId)
    .eq("id", params.id);
  if (error) throw erroDeNegocio(error);

  for (const parcela of params.parcelas) {
    const { error: erroParcela } = await supabase
      .from("fin_parcelas")
      .update({
        valor: parcela.valor,
        data_prevista: parcela.dataPrevista,
        conta_financeira_id: parcela.contaFinanceiraId,
      })
      .eq("unidade_id", params.unidadeId)
      .eq("lancamento_id", params.id)
      .eq("id", parcela.id);
    if (erroParcela) throw erroDeNegocio(erroParcela);
  }

  const salvo = await obterLancamento(params.unidadeId, params.id);
  if (!salvo) throw new Error("Lançamento editado mas não encontrado na releitura");
  return salvo;
}

/** Exclui o lançamento (e as parcelas dele, por `on delete cascade`) - só
 * enquanto nenhuma parcela tiver baixa registrada, barrado pela trigger
 * `impedir_exclusao_lancamento_com_baixa` (migração
 * `20260825160000_...sql`) e restrito a Gestão/master pela RLS
 * `fin_lancamentos_delete_gestao`. Lançamento errado sem baixa nenhuma:
 * exclui e lança de novo. Com baixa: corrige por estorno, nunca some do
 * histórico. */
export async function excluirLancamento(params: { unidadeId: string; id: string }): Promise<void> {
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("fin_lancamentos")
    .delete({ count: "exact" })
    .eq("unidade_id", params.unidadeId)
    .eq("id", params.id);
  if (error) throw erroDeNegocio(error);
  if (!count) throw new ErroPublico("Lançamento não encontrado.");
}

// ── Recorrências ─────────────────────────────────────────────────────────

type RecorrenciaRow = {
  id: string;
  tipo: TipoLancamento;
  categoria_id: string;
  descricao: string;
  valor: number;
  dia_vencimento: number;
  data_inicio: string;
  data_fim: string | null;
  quantidade_ocorrencias: number | null;
  ativa: boolean;
  criado_em: string;
  rateio?: { categoria_id: string; percentual: number | string }[] | null;
  fin_categorias: { nome: string } | null;
};

function recorrenciaDaLinha(row: RecorrenciaRow): Recorrencia {
  return {
    id: row.id,
    tipo: row.tipo,
    categoriaId: row.categoria_id,
    categoriaNome: row.fin_categorias?.nome ?? "",
    descricao: row.descricao,
    valor: Number(row.valor),
    diaVencimento: row.dia_vencimento,
    dataInicio: row.data_inicio,
    dataFim: row.data_fim,
    quantidadeOcorrencias: row.quantidade_ocorrencias,
    ativa: row.ativa,
    criadoEm: row.criado_em,
    rateio: Array.isArray(row.rateio) ? row.rateio.map((l) => ({ categoriaId: l.categoria_id, percentual: Number(l.percentual) })) : null,
  };
}

/** Grava ocorrências de recorrência com rateio (01/12/2026) numa transação só: cada uma vira um documento
 * com um lançamento por Plano de Contas; `lancamentos` reaproveita os de uma ocorrência sem pagamento. */
async function gravarOcorrenciasRateio(
  supabase: SupabaseClient,
  params: {
    unidadeId: string;
    recorrenciaId: string;
    descricao: string;
    contaFinanceiraId: string | null;
    ocorrencias: { lancamentos: string[]; competencia: string; dataPrevista: string; linhas: { categoriaId: string; valorCentavos: number }[] }[];
  },
): Promise<string[]> {
  if (params.ocorrencias.length === 0) return [];
  const { data, error } = await supabase.rpc("fin_recorrencia_ocorrencias_gravar", {
    p: {
      unidade: params.unidadeId,
      recorrencia_id: params.recorrenciaId,
      descricao: params.descricao,
      conta_financeira_id: params.contaFinanceiraId,
      ocorrencias: params.ocorrencias.map((o) => ({
        lancamentos: o.lancamentos,
        competencia: o.competencia,
        data_prevista: o.dataPrevista,
        linhas: o.linhas.map((l) => ({ categoria_id: l.categoriaId, valor: l.valorCentavos })),
      })),
    },
  });
  if (error) {
    if (error.code === "P0001") throw new ErroPublico("Uma das ocorrências já tem pagamento e não pode mudar. Atualize a página.");
    throw erroDeNegocio(error);
  }
  return (data as string[] | null) ?? [];
}

function rateioParaBanco(rateio: LinhaRateio[] | null | undefined) {
  return rateio && rateio.length >= 2 ? rateio.map((l) => ({ categoria_id: l.categoriaId, percentual: l.percentual })) : null;
}

/** Cria a recorrência e já gera de uma vez todo lançamento/parcela futuro
 * (1 lançamento + 1 parcela por ocorrência, `origem = 'recorrencia'`) - sem
 * job/cron nesta fase, por isso `fim` é sempre obrigatório (nunca "pra
 * sempre", ver `MAXIMO_OCORRENCIAS_RECORRENCIA`). Baixar uma dessas parcelas
 * depois segue `registrarBaixa` normal - como cada ocorrência já nasce como
 * lançamento próprio (sua própria competência), a baixa nunca duplica nada
 * na DRE, só move DFC/caixa. 3 idas ao banco (recorrência, N lançamentos, N
 * parcelas) em vez de N sequenciais - depende da ordem de `RETURNING` num
 * único `INSERT ... VALUES` bater com a ordem de entrada, garantida pelo
 * Postgres pra uma única instrução (nunca inserida linha a linha). */
export async function criarRecorrencia(params: {
  unidadeId: string;
  tipo: TipoLancamento;
  categoriaId: string;
  descricao: string;
  valor: number;
  diaVencimento: number;
  dataInicio: string;
  dataCompetencia?: string;
  fim: FimRecorrencia;
  criadoPor: string;
  rateio?: LinhaRateio[] | null;
}): Promise<{ recorrencia: Recorrencia; ocorrenciasGeradas: number; primeiroLancamentoId: string }> {
  const supabase = await createClient();
  const rateio = params.rateio && params.rateio.length >= 2 ? params.rateio : null;
  if (rateio) {
    const problema = problemaDoRateio(rateio);
    if (problema) throw new ErroPublico(problema);
    for (const l of rateio) await validarCategoriaParaLancamento(supabase, params.unidadeId, l.categoriaId, params.tipo);
  } else {
    await validarCategoriaParaLancamento(supabase, params.unidadeId, params.categoriaId, params.tipo);
  }
  const categoriaPrincipal = rateio ? rateio[0].categoriaId : params.categoriaId;

  const datas = gerarOcorrenciasRecorrencia({
    diaVencimento: params.diaVencimento,
    dataInicio: params.dataInicio,
    fim: params.fim,
  });
  const competencias = gerarCompetenciasRecorrencia(datas, params.dataCompetencia);

  const { data: recorrenciaInserida, error: erroRecorrencia } = await supabase
    .from("fin_recorrencias")
    .insert({
      unidade_id: params.unidadeId,
      tipo: params.tipo,
      categoria_id: categoriaPrincipal,
      rateio: rateioParaBanco(rateio),
      descricao: params.descricao,
      valor: params.valor,
      dia_vencimento: params.diaVencimento,
      data_inicio: params.dataInicio,
      data_fim: params.fim.modo === "data" ? params.fim.dataFim : null,
      quantidade_ocorrencias: params.fim.modo === "quantidade" ? params.fim.quantidadeOcorrencias : null,
      criado_por: params.criadoPor,
    })
    .select("id, tipo, categoria_id, descricao, valor, dia_vencimento, data_inicio, data_fim, quantidade_ocorrencias, ativa, criado_em, rateio, fin_categorias(nome)")
    .single();
  if (erroRecorrencia || !recorrenciaInserida) {
    throw new Error(erroRecorrencia?.message ?? "Falha ao criar recorrência");
  }

  if (rateio) {
    const linhas = linhasDaOcorrencia(params.valor, categoriaPrincipal, rateio);
    const primeiros = await gravarOcorrenciasRateio(supabase, {
      unidadeId: params.unidadeId,
      recorrenciaId: recorrenciaInserida.id as string,
      descricao: params.descricao,
      contaFinanceiraId: null,
      ocorrencias: datas.map((data, i) => ({ lancamentos: [], competencia: competencias[i], dataPrevista: data, linhas })),
    });
    return {
      recorrencia: recorrenciaDaLinha(recorrenciaInserida as unknown as RecorrenciaRow),
      ocorrenciasGeradas: datas.length,
      primeiroLancamentoId: primeiros[0],
    };
  }

  const { data: lancamentosInseridos, error: erroLancamentos } = await supabase
    .from("fin_lancamentos")
    .insert(
      datas.map((_, indice) => ({
        unidade_id: params.unidadeId,
        tipo: params.tipo,
        categoria_id: params.categoriaId,
        descricao: params.descricao,
        data_competencia: competencias[indice],
        conta_financeira_id: null,
        observacao: "",
        origem: "recorrencia",
        recorrencia_id: recorrenciaInserida.id,
        criado_por: params.criadoPor,
      })),
    )
    .select("id");
  if (erroLancamentos || !lancamentosInseridos || lancamentosInseridos.length !== datas.length) {
    throw new Error(erroLancamentos?.message ?? "Falha ao criar lançamentos da recorrência");
  }

  const { error: erroParcelas } = await supabase.from("fin_parcelas").insert(
    lancamentosInseridos.map((lancamento, indice) => ({
      unidade_id: params.unidadeId,
      lancamento_id: lancamento.id,
      numero: 1,
      total_parcelas: 1,
      valor: params.valor,
      data_prevista: datas[indice],
      conta_financeira_id: null,
    })),
  );
  if (erroParcelas) throw new Error(erroParcelas.message);

  return {
    recorrencia: recorrenciaDaLinha(recorrenciaInserida as unknown as RecorrenciaRow),
    ocorrenciasGeradas: datas.length,
    // O insert devolve na ordem enviada: o primeiro é a 1ª ocorrência (Caixa de Entrada anexa nela).
    primeiroLancamentoId: lancamentosInseridos[0].id as string,
  };
}

/** Recorrência inteira pra tela "Editar pagamento recorrente" (25/09): o
 * modelo e todas as ocorrências já geradas, com o quanto cada uma já teve de
 * baixa (baixa soma, estorno subtrai). */
export async function obterRecorrenciaParaEdicao(
  unidadeId: string,
  recorrenciaId: string,
): Promise<{ recorrencia: Recorrencia; ocorrencias: OcorrenciaRecorrencia[] }> {
  const supabase = await createClient();
  const { data: recorrenciaRow } = await supabase
    .from("fin_recorrencias")
    .select("id, tipo, categoria_id, descricao, valor, dia_vencimento, data_inicio, data_fim, quantidade_ocorrencias, ativa, criado_em, rateio, fin_categorias(nome)")
    .eq("unidade_id", unidadeId)
    .eq("id", recorrenciaId)
    .maybeSingle();
  if (!recorrenciaRow) throw new ErroPublico("Recorrência não encontrada.");

  const lancamentosRows = await buscarTudo<unknown>((de, ate) =>
    supabase
      .from("fin_lancamentos")
      .select("id, categoria_id, descricao, data_competencia, documento_id, criado_em, fin_parcelas(id, valor, data_prevista, conta_financeira_id, status)")
      .eq("unidade_id", unidadeId)
      .eq("recorrencia_id", recorrenciaId)
      .order("id")
      .range(de, ate),
  );

  type LinhaOcorrencia = {
    id: string;
    categoria_id: string;
    descricao: string;
    data_competencia: string;
    documento_id?: string | null;
    criado_em?: string;
    fin_parcelas: { id: string; valor: number; data_prevista: string; conta_financeira_id: string | null; status: StatusParcela }[];
  };
  // Dentro do documento, a ordem dos lançamentos é a das linhas do rateio (criação).
  const linhas = (lancamentosRows as LinhaOcorrencia[]).sort(
    (a, b) => (a.criado_em ?? "").localeCompare(b.criado_em ?? "") || a.id.localeCompare(b.id),
  );
  const idsParcelas = linhas.flatMap((l) => l.fin_parcelas.map((p) => p.id));
  const baixado = new Map<string, number>();
  // `.in()` em lotes de 100 (até 360 ocorrências), cada lote paginado.
  const baixas = await buscarTudoEmLotes<{ parcela_id: string; valor: number; tipo: TipoBaixa }>(
    idsParcelas,
    (lote, de, ate) =>
      supabase
        .from("fin_baixas")
        .select("parcela_id, valor, tipo")
        .eq("unidade_id", unidadeId)
        .in("parcela_id", lote)
        .order("id")
        .range(de, ate),
  );
  for (const b of baixas) {
    baixado.set(b.parcela_id, somarValores([baixado.get(b.parcela_id) ?? 0, (b.tipo === "estorno" ? -1 : 1) * Number(b.valor)]));
  }

  const porLancamento = linhas.flatMap((l) =>
    l.fin_parcelas.map((p) => ({
      lancamentoId: l.id,
      parcelaId: p.id,
      competencia: l.data_competencia,
      dataPrevista: p.data_prevista,
      valor: Number(p.valor),
      categoriaId: l.categoria_id,
      descricao: l.descricao,
      contaFinanceiraId: p.conta_financeira_id,
      status: p.status,
      valorBaixado: baixado.get(p.id) ?? 0,
      documentoId: l.documento_id ?? null,
    })),
  );
  const ocorrencias: OcorrenciaRecorrencia[] = agruparOcorrencias(porLancamento);
  ocorrencias.sort((a, b) => a.competencia.localeCompare(b.competencia) || a.dataPrevista.localeCompare(b.dataPrevista));
  return { recorrencia: recorrenciaDaLinha(recorrenciaRow as unknown as RecorrenciaRow), ocorrencias };
}

/** Reescreve a recorrência inteira pelo modelo novo (25/09): atualiza as
 * ocorrências sem baixa, cria as que faltam, cancela (cancelamento lógico,
 * nunca DELETE - migração 20260925150000) as que sobram sem baixa e nunca
 * toca ocorrência paga ou recebida. O plano vem de
 * `planejarEdicaoRecorrencia`, a mesma conta que a tela usa pra avisar os
 * conflitos antes de salvar. */
export async function editarRecorrencia(params: {
  unidadeId: string;
  recorrenciaId: string;
  modelo: ModeloRecorrencia;
  criadoPor: string;
}): Promise<PlanoEdicaoRecorrencia> {
  const supabase = await createClient();
  const { recorrencia, ocorrencias } = await obterRecorrenciaParaEdicao(params.unidadeId, params.recorrenciaId);
  const rateio = params.modelo.rateio && params.modelo.rateio.length >= 2 ? params.modelo.rateio : null;
  const modelo: ModeloRecorrencia = { ...params.modelo, categoriaId: rateio ? rateio[0].categoriaId : params.modelo.categoriaId, rateio };
  if (rateio) {
    const problema = problemaDoRateio(rateio);
    if (problema) throw new ErroPublico(problema);
    for (const l of rateio) await validarCategoriaParaLancamento(supabase, params.unidadeId, l.categoriaId, recorrencia.tipo);
  } else {
    await validarCategoriaParaLancamento(supabase, params.unidadeId, modelo.categoriaId, recorrencia.tipo);
  }
  const plano = planejarEdicaoRecorrencia(ocorrencias, modelo);

  // Rateio (01/12/2026): com rateio no modelo novo ou ocorrência que já é documento, cada ocorrência é
  // regravada inteira pela RPC (um lançamento por Plano de Contas). Sem nada disso, segue o caminho antigo.
  if (rateio || ocorrencias.some((o) => o.documentoId)) {
    const linhas = linhasDaOcorrencia(modelo.valor, modelo.categoriaId, rateio);
    await gravarOcorrenciasRateio(supabase, {
      unidadeId: params.unidadeId,
      recorrenciaId: params.recorrenciaId,
      descricao: modelo.descricao,
      contaFinanceiraId: modelo.contaFinanceiraId,
      ocorrencias: [
        ...plano.atualizar.map((item) => ({
          lancamentos: item.lancamentoIds ?? [item.lancamentoId],
          competencia: item.competencia,
          dataPrevista: item.dataPrevista,
          linhas,
        })),
        ...plano.criar.map((item) => ({ lancamentos: [], competencia: item.competencia, dataPrevista: item.dataPrevista, linhas })),
      ],
    });
    const cancelar = plano.cancelar.flatMap((item) => item.parcelaIds ?? [item.parcelaId]);
    if (cancelar.length > 0) {
      const { error } = await supabase.from("fin_parcelas").update({ status: "cancelado" }).eq("unidade_id", params.unidadeId).in("id", cancelar);
      if (error) throw erroDeNegocio(error);
    }
    const { error: erroModelo } = await supabase
      .from("fin_recorrencias")
      .update({
        categoria_id: modelo.categoriaId,
        rateio: rateioParaBanco(rateio),
        descricao: modelo.descricao,
        valor: modelo.valor,
        dia_vencimento: Number(modelo.dataPrimeiroVencimento.slice(8, 10)),
        data_inicio: modelo.dataPrimeiroVencimento,
        data_fim: modelo.fim.modo === "data" ? modelo.fim.dataFim : null,
        quantidade_ocorrencias: modelo.fim.modo === "quantidade" ? modelo.fim.quantidadeOcorrencias : null,
      })
      .eq("unidade_id", params.unidadeId)
      .eq("id", params.recorrenciaId);
    if (erroModelo) throw erroDeNegocio(erroModelo);
    return plano;
  }

  for (const item of plano.atualizar) {
    const { error } = await supabase
      .from("fin_lancamentos")
      .update({
        categoria_id: modelo.categoriaId,
        descricao: modelo.descricao,
        data_competencia: item.competencia,
        conta_financeira_id: modelo.contaFinanceiraId,
      })
      .eq("unidade_id", params.unidadeId)
      .eq("id", item.lancamentoId);
    if (error) throw erroDeNegocio(error);
    const { error: erroParcela } = await supabase
      .from("fin_parcelas")
      .update({ valor: modelo.valor, data_prevista: item.dataPrevista, conta_financeira_id: modelo.contaFinanceiraId })
      .eq("unidade_id", params.unidadeId)
      .eq("id", item.parcelaId);
    if (erroParcela) throw erroDeNegocio(erroParcela);
  }

  for (const item of plano.cancelar) {
    const { error } = await supabase.from("fin_parcelas").update({ status: "cancelado" }).eq("unidade_id", params.unidadeId).eq("id", item.parcelaId);
    if (error) throw erroDeNegocio(error);
  }

  if (plano.criar.length > 0) {
    const { data: criados, error } = await supabase
      .from("fin_lancamentos")
      .insert(
        plano.criar.map((item) => ({
          unidade_id: params.unidadeId,
          tipo: recorrencia.tipo,
          categoria_id: modelo.categoriaId,
          descricao: modelo.descricao,
          data_competencia: item.competencia,
          conta_financeira_id: modelo.contaFinanceiraId,
          observacao: "",
          origem: "recorrencia",
          recorrencia_id: params.recorrenciaId,
          criado_por: params.criadoPor,
        })),
      )
      .select("id");
    if (error || !criados || criados.length !== plano.criar.length) {
      throw new Error(error?.message ?? "Falha ao criar ocorrências da recorrência");
    }
    const { error: erroParcelas } = await supabase.from("fin_parcelas").insert(
      criados.map((lancamento, indice) => ({
        unidade_id: params.unidadeId,
        lancamento_id: lancamento.id,
        numero: 1,
        total_parcelas: 1,
        valor: modelo.valor,
        data_prevista: plano.criar[indice].dataPrevista,
        conta_financeira_id: modelo.contaFinanceiraId,
      })),
    );
    if (erroParcelas) throw erroDeNegocio(erroParcelas);
  }

  const { error: erroModelo } = await supabase
    .from("fin_recorrencias")
    .update({
      categoria_id: modelo.categoriaId,
      rateio: null,
      descricao: modelo.descricao,
      valor: modelo.valor,
      dia_vencimento: Number(modelo.dataPrimeiroVencimento.slice(8, 10)),
      data_inicio: modelo.dataPrimeiroVencimento,
      data_fim: modelo.fim.modo === "data" ? modelo.fim.dataFim : null,
      quantidade_ocorrencias: modelo.fim.modo === "quantidade" ? modelo.fim.quantidadeOcorrencias : null,
    })
    .eq("unidade_id", params.unidadeId)
    .eq("id", params.recorrenciaId);
  if (erroModelo) throw erroDeNegocio(erroModelo);

  return plano;
}

/** Releitura pós-escrita de uma parcela - o `valorBaixado` vem de somar
 * `fin_baixas` (baixa soma, estorno subtrai), o `status` já vem pronto do
 * banco (gatilho `proteger_parcela_financeira`), nunca recalculado aqui. */
async function obterParcela(unidadeId: string, parcelaId: string): Promise<Parcela | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("fin_parcelas")
    .select("id, lancamento_id, numero, total_parcelas, valor, data_prevista, conta_financeira_id, status")
    .eq("unidade_id", unidadeId)
    .eq("id", parcelaId)
    .maybeSingle();
  if (!data) return null;
  const linha = data as ParcelaRow;

  const baixasData = await buscarTudo<{ valor: number; tipo: TipoBaixa }>((de, ate) =>
    supabase.from("fin_baixas").select("valor, tipo").eq("parcela_id", parcelaId).order("id").range(de, ate),
  );
  const valorBaixado = somarValores(
    baixasData.map((b) =>
      b.tipo === "estorno" ? -Number(b.valor) : Number(b.valor),
    ),
  );

  return {
    id: linha.id,
    lancamentoId: linha.lancamento_id,
    numero: linha.numero,
    totalParcelas: linha.total_parcelas,
    valor: Number(linha.valor),
    dataPrevista: linha.data_prevista,
    contaFinanceiraId: linha.conta_financeira_id,
    status: linha.status,
    valorBaixado,
  };
}

/** Registra pagamento/recebimento total ou parcial. O `insert` é a única
 * escrita feita aqui - saldo em aberto, unidade da conta financeira/parcela
 * e recálculo de status são todos garantidos pelos gatilhos
 * `proteger_baixa_financeira`/`recalcular_parcela_apos_baixa` (ver migração
 * `20260824090000_financeiro_gerencial_fundamentos.sql`), não mais checados
 * aqui em duas viagens separadas ao banco (a versão anterior lia o saldo,
 * decidia em JS e só depois escrevia - uma corrida entre duas baixas
 * simultâneas na mesma parcela podia passar as duas). */
export async function registrarBaixa(params: {
  unidadeId: string;
  parcelaId: string;
  contaFinanceiraId: string;
  valor: number;
  data: string;
  observacao: string;
  criadoPor: string;
}): Promise<Parcela> {
  const supabase = await createClient();

  const { error } = await supabase.from("fin_baixas").insert({
    unidade_id: params.unidadeId,
    parcela_id: params.parcelaId,
    tipo: "baixa",
    conta_financeira_id: params.contaFinanceiraId,
    valor: params.valor,
    data: params.data,
    observacao: params.observacao,
    criado_por: params.criadoPor,
  });
  if (error) throw erroDeNegocio(error);

  const parcela = await obterParcela(params.unidadeId, params.parcelaId);
  if (!parcela) throw new Error("Baixa registrada mas parcela não encontrada na releitura");
  return parcela;
}

/** Estorna uma baixa por completo (nunca parcial) - registra uma linha nova
 * em `fin_baixas` com `tipo = 'estorno'` referenciando a original, nunca
 * edita nem apaga a baixa errada. Restrito a Gestão/master pelo gatilho
 * `proteger_baixa_financeira`, não checado de novo aqui. */
export async function estornarBaixa(params: {
  unidadeId: string;
  baixaId: string;
  observacao: string;
  criadoPor: string;
}): Promise<Parcela> {
  const supabase = await createClient();

  const { data: original } = await supabase
    .from("fin_baixas")
    .select("id, parcela_id, conta_financeira_id, valor")
    .eq("unidade_id", params.unidadeId)
    .eq("id", params.baixaId)
    .eq("tipo", "baixa")
    .maybeSingle();
  const originalRow = original as { id: string; parcela_id: string; conta_financeira_id: string; valor: number } | null;
  if (!originalRow) throw new ErroPublico("Baixa inválida para estorno.");

  const { error } = await supabase.from("fin_baixas").insert({
    unidade_id: params.unidadeId,
    parcela_id: originalRow.parcela_id,
    tipo: "estorno",
    estorno_de_baixa_id: originalRow.id,
    conta_financeira_id: originalRow.conta_financeira_id,
    valor: originalRow.valor,
    data: new Date().toISOString().slice(0, 10),
    observacao: params.observacao,
    criado_por: params.criadoPor,
  });
  if (error) throw erroDeNegocio(error);

  const parcela = await obterParcela(params.unidadeId, originalRow.parcela_id);
  if (!parcela) throw new Error("Estorno registrado mas parcela não encontrada na releitura");
  return parcela;
}

export async function listarBaixasDaParcela(unidadeId: string, parcelaId: string): Promise<Baixa[]> {
  const supabase = await createClient();
  // Leitura completa com erro checado, mesma ordem (`data`); `criado_em` e
  // `id` só desempatam a paginação.
  const linhas = await buscarTudo<{
    id: string;
    parcela_id: string;
    tipo: TipoBaixa;
    estorno_de_baixa_id: string | null;
    conta_financeira_id: string;
    valor: number;
    data: string;
    observacao: string;
    criado_por: string;
    criado_em: string;
  }>((de, ate) =>
    supabase
      .from("fin_baixas")
      .select("id, parcela_id, tipo, estorno_de_baixa_id, conta_financeira_id, valor, data, observacao, criado_por, criado_em")
      .eq("unidade_id", unidadeId)
      .eq("parcela_id", parcelaId)
      .order("data")
      .order("criado_em")
      .order("id")
      .range(de, ate),
  );
  if (linhas.length === 0) return [];

  const nomes = await nomesPorUserId(supabase, linhas.map((l) => l.criado_por));
  return linhas.map((l) => ({
    id: l.id,
    parcelaId: l.parcela_id,
    tipo: l.tipo,
    estornoDeBaixaId: l.estorno_de_baixa_id,
    contaFinanceiraId: l.conta_financeira_id,
    valor: Number(l.valor),
    data: l.data,
    observacao: l.observacao,
    criadoPorNome: nomes.get(l.criado_por) ?? "Usuário",
    criadoEm: l.criado_em,
  }));
}

// ── Estoque mensal (CMV/DRE) ────────────────────────────────────────────

type EstoqueMensalRow = {
  id: string;
  competencia: string;
  receita_vendas_produtos: number;
  estoque_inicial_mercadorias: number;
  estoque_inicial_embalagens: number;
  estoque_final_mercadorias: number;
  estoque_final_embalagens: number;
  criado_por: string;
  atualizado_em: string;
};

const COLUNAS_ESTOQUE_MENSAL =
  "id, competencia, receita_vendas_produtos, estoque_inicial_mercadorias, estoque_inicial_embalagens, estoque_final_mercadorias, estoque_final_embalagens, criado_por, atualizado_em";

function estoqueMensalDaLinha(row: EstoqueMensalRow, nomeCriador: string): EstoqueMensal {
  return {
    id: row.id,
    competencia: row.competencia,
    receitaVendasProdutos: Number(row.receita_vendas_produtos),
    estoqueInicialMercadorias: Number(row.estoque_inicial_mercadorias),
    estoqueInicialEmbalagens: Number(row.estoque_inicial_embalagens),
    estoqueFinalMercadorias: Number(row.estoque_final_mercadorias),
    estoqueFinalEmbalagens: Number(row.estoque_final_embalagens),
    criadoPorNome: nomeCriador,
    atualizadoEm: row.atualizado_em,
  };
}

export async function listarEstoqueMensal(unidadeId: string): Promise<EstoqueMensal[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("fin_estoque_mensal")
    .select(COLUNAS_ESTOQUE_MENSAL)
    .eq("unidade_id", unidadeId)
    .order("competencia", { ascending: false });
  const linhas = (data as unknown as EstoqueMensalRow[] | null) ?? [];
  if (linhas.length === 0) return [];

  const nomes = await nomesPorUserId(supabase, linhas.map((l) => l.criado_por));
  return linhas.map((l) => estoqueMensalDaLinha(l, nomes.get(l.criado_por) ?? "Usuário"));
}

/** `competencia` sempre "AAAA-MM-01" (dia 1 fixo). `null` quando o mês pedido
 * ainda não foi cadastrado - a DRE trata isso como CMV pendente, nunca como
 * estoque 0. */
export async function obterEstoqueMensal(unidadeId: string, competencia: string): Promise<EstoqueMensal | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("fin_estoque_mensal")
    .select(COLUNAS_ESTOQUE_MENSAL)
    .eq("unidade_id", unidadeId)
    .eq("competencia", competencia)
    .maybeSingle();
  if (!data) return null;

  const linha = data as unknown as EstoqueMensalRow;
  const nomes = await nomesPorUserId(supabase, [linha.criado_por]);
  return estoqueMensalDaLinha(linha, nomes.get(linha.criado_por) ?? "Usuário");
}

/** Cadastra ou edita o estoque mensal de uma competência (Gestão/master - RLS
 * `fin_estoque_mensal_insert_gestao`/`_update_gestao` é a barreira real).
 * Upsert por (unidade_id, competencia): editar um mês já cadastrado sobrescreve
 * os 4 valores e `criado_por` passa a refletir quem salvou por último (a
 * trilha de quem mudou o quê já fica completa em `logs_auditoria` via o
 * gatilho `auditar_escrita`, isso aqui é só o rótulo de exibição). */
export async function salvarEstoqueMensal(params: {
  unidadeId: string;
  competencia: string;
  receitaVendasProdutos: number;
  estoqueInicialMercadorias: number;
  estoqueInicialEmbalagens: number;
  estoqueFinalMercadorias: number;
  estoqueFinalEmbalagens: number;
  criadoPor: string;
}): Promise<EstoqueMensal> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_estoque_mensal")
    .upsert(
      {
        unidade_id: params.unidadeId,
        competencia: params.competencia,
        receita_vendas_produtos: params.receitaVendasProdutos,
        estoque_inicial_mercadorias: params.estoqueInicialMercadorias,
        estoque_inicial_embalagens: params.estoqueInicialEmbalagens,
        estoque_final_mercadorias: params.estoqueFinalMercadorias,
        estoque_final_embalagens: params.estoqueFinalEmbalagens,
        criado_por: params.criadoPor,
      },
      { onConflict: "unidade_id,competencia" },
    )
    .select(COLUNAS_ESTOQUE_MENSAL)
    .single();

  if (error || !data) throw erroDeNegocio(error ?? { message: "Falha ao salvar estoque mensal" });

  const linha = data as unknown as EstoqueMensalRow;
  const nomes = await nomesPorUserId(supabase, [linha.criado_por]);
  return estoqueMensalDaLinha(linha, nomes.get(linha.criado_por) ?? "Usuário");
}

// ── Saídas de Produtos sem Receita (análise gerencial, DRE) ─────────────

type SaidaSemReceitaRow = {
  id: string;
  competencia: string;
  tipo: TipoSaidaSemReceita;
  valor: number;
  criado_por: string;
  atualizado_em: string;
};

const COLUNAS_SAIDA_SEM_RECEITA = "id, competencia, tipo, valor, criado_por, atualizado_em";

function saidaSemReceitaDaLinha(row: SaidaSemReceitaRow, nomeCriador: string): SaidaSemReceita {
  return {
    id: row.id,
    competencia: row.competencia,
    tipo: row.tipo,
    valor: Number(row.valor),
    criadoPorNome: nomeCriador,
    atualizadoEm: row.atualizado_em,
  };
}

export async function listarSaidasSemReceita(unidadeId: string): Promise<SaidaSemReceita[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("fin_saidas_sem_receita")
    .select(COLUNAS_SAIDA_SEM_RECEITA)
    .eq("unidade_id", unidadeId)
    .order("competencia", { ascending: false });
  const linhas = (data as unknown as SaidaSemReceitaRow[] | null) ?? [];
  if (linhas.length === 0) return [];

  const nomes = await nomesPorUserId(supabase, linhas.map((l) => l.criado_por));
  return linhas.map((l) => saidaSemReceitaDaLinha(l, nomes.get(l.criado_por) ?? "Usuário"));
}

/** Cadastra ou edita uma Saída de Produtos sem Receita (Gestão/master - RLS
 * `fin_saidas_sem_receita_insert_gestao`/`_update_gestao` é a barreira real).
 * Upsert por (unidade_id, competencia, tipo) - cada célula da tabela
 * "Saídas de Produtos sem Receita" é uma linha própria. */
export async function salvarSaidaSemReceita(params: {
  unidadeId: string;
  competencia: string;
  tipo: TipoSaidaSemReceita;
  valor: number;
  criadoPor: string;
}): Promise<SaidaSemReceita> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_saidas_sem_receita")
    .upsert(
      {
        unidade_id: params.unidadeId,
        competencia: params.competencia,
        tipo: params.tipo,
        valor: params.valor,
        criado_por: params.criadoPor,
      },
      { onConflict: "unidade_id,competencia,tipo" },
    )
    .select(COLUNAS_SAIDA_SEM_RECEITA)
    .single();

  if (error || !data) throw erroDeNegocio(error ?? { message: "Falha ao salvar saída sem receita" });

  const linha = data as unknown as SaidaSemReceitaRow;
  const nomes = await nomesPorUserId(supabase, [linha.criado_por]);
  return saidaSemReceitaDaLinha(linha, nomes.get(linha.criado_por) ?? "Usuário");
}

/** Transferência entre contas próprias lançada à mão (20/10/2026): sai de uma conta e entra na outra no
 * Fluxo de Caixa e nos saldos, sem passar pela DRE. Cartão de crédito não entra (a fatura é paga em Cartões).
 * Mês fechado o gatilho `bloquear_periodo_fechado_transferencia` recusa. */
export async function criarTransferenciaManual(params: {
  unidadeId: string;
  criadoPor: string;
  contaOrigemId: string;
  contaDestinoId: string;
  valor: number;
  data: string;
  descricao: string;
}): Promise<{ id: string }> {
  const supabase = await createClient();
  const { data: contas } = await supabase
    .from("fin_contas_financeiras")
    .select("id, tipo, ativo")
    .eq("unidade_id", params.unidadeId)
    .in("id", [params.contaOrigemId, params.contaDestinoId]);
  const linhas = (contas as { id: string; tipo: string; ativo: boolean }[] | null) ?? [];
  if (linhas.length !== 2 || linhas.some((c) => !c.ativo)) throw new ErroPublico("Escolha duas contas ativas desta unidade.");
  if (linhas.some((c) => c.tipo === "cartao_credito")) {
    throw new ErroPublico("Cartão de crédito não recebe transferência: a fatura é paga pela tela Cartões.");
  }
  const { data, error } = await supabase
    .from("fin_transferencias")
    .insert({
      unidade_id: params.unidadeId,
      conta_origem_id: params.contaOrigemId,
      conta_destino_id: params.contaDestinoId,
      valor: params.valor,
      data: params.data,
      descricao: params.descricao.trim(),
      origem: "manual",
      criado_por: params.criadoPor,
    })
    .select("id")
    .single();
  if (error || !data) throw error?.code === "42501" ? new ErroPublico("Mês fechado: só Gestão altera esse período.") : new Error(error?.message ?? "Falha ao registrar a transferência");
  return { id: (data as { id: string }).id };
}
