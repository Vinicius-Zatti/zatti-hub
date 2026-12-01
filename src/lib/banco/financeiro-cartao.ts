// Cartão de crédito (Financeiro V2, F3): leitura das faturas e chamadas às RPCs
// `fin_fatura_pagar` e `fin_fatura_alterar_vencimento` (migração 20261011154000).
import { createClient } from "@/lib/supabase/server";
import { buscarTudo, buscarTudoEmLotes } from "@/lib/banco/paginacao";
import { criarCategoriaPersonalizada, erroDeNegocio } from "@/lib/banco/financeiro-gerencial";
import { ErroPublico } from "@/lib/erros";
import { NOME_CONTA_ARRASTE, type ParcelaNoCartao } from "@/lib/financeiro-gerencial/conciliar-fatura";
import { hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";
import { situacaoFatura, totaisFatura, type Fatura, type ItemFatura, type PagamentoFatura } from "@/lib/financeiro-gerencial/cartao";
import type { StatusParcela, TipoBaixa } from "@/lib/financeiro-gerencial/tipos";

type FaturaRow = { id: string; conta_cartao_id: string; referencia: string; fechamento: string; vencimento: string };

type ParcelaFaturaRow = {
  id: string;
  fatura_id: string;
  numero: number;
  total_parcelas: number;
  valor: number;
  status: StatusParcela;
  fin_lancamentos: {
    id: string;
    descricao: string;
    data_competencia: string;
    criado_em: string;
    fin_categorias: { nome: string } | null;
  };
};

type PagamentoRow = { id: string; fatura_id: string; conta_financeira_id: string; valor: number; data: string };

/** Faturas do cartão (ou de todos os cartões), da mais recente para a mais antiga, com compras,
 * pagamentos, totais e situação. Parcela cancelada não aparece nem soma. */
export async function listarFaturas(unidadeId: string, contaCartaoId?: string): Promise<Fatura[]> {
  const supabase = await createClient();
  const faturas = await buscarTudo<FaturaRow>((de, ate) => {
    let query = supabase
      .from("fin_faturas_cartao")
      .select("id, conta_cartao_id, referencia, fechamento, vencimento")
      .eq("unidade_id", unidadeId);
    if (contaCartaoId) query = query.eq("conta_cartao_id", contaCartaoId);
    return query.order("referencia", { ascending: false }).order("id").range(de, ate);
  });
  if (faturas.length === 0) return [];
  const ids = faturas.map((f) => f.id);

  const [parcelas, pagamentos] = await Promise.all([
    buscarTudoEmLotes<ParcelaFaturaRow>(ids, (lote, de, ate) =>
      supabase
        .from("fin_parcelas")
        .select(
          "id, fatura_id, numero, total_parcelas, valor, status, fin_lancamentos!inner(id, descricao, data_competencia, criado_em, fin_categorias(nome))",
        )
        .eq("unidade_id", unidadeId)
        .in("fatura_id", lote)
        .neq("status", "cancelado")
        .order("id")
        .range(de, ate),
    ),
    buscarTudoEmLotes<PagamentoRow>(ids, (lote, de, ate) =>
      supabase
        .from("fin_fatura_pagamentos")
        .select("id, fatura_id, conta_financeira_id, valor, data")
        .eq("unidade_id", unidadeId)
        .in("fatura_id", lote)
        .order("id")
        .range(de, ate),
    ),
  ]);

  const baixas = await buscarTudoEmLotes<{ parcela_id: string; valor: number; tipo: TipoBaixa }>(
    parcelas.map((p) => p.id),
    (lote, de, ate) =>
      supabase.from("fin_baixas").select("id, parcela_id, valor, tipo").eq("unidade_id", unidadeId).in("parcela_id", lote).order("id").range(de, ate),
  );
  const pagoPorParcela = new Map<string, number>();
  for (const b of baixas) {
    const sinal = b.tipo === "estorno" ? -1 : 1;
    pagoPorParcela.set(b.parcela_id, (pagoPorParcela.get(b.parcela_id) ?? 0) + sinal * Math.round(Number(b.valor) * 100));
  }

  const itensPorFatura = new Map<string, ItemFatura[]>();
  const criadoEmPorParcela = new Map<string, string>();
  for (const p of parcelas) {
    const lista = itensPorFatura.get(p.fatura_id) ?? [];
    lista.push({
      parcelaId: p.id,
      lancamentoId: p.fin_lancamentos.id,
      dataCompra: p.fin_lancamentos.data_competencia,
      descricao: p.fin_lancamentos.descricao,
      planoDeContas: p.fin_lancamentos.fin_categorias?.nome ?? "-",
      numero: p.numero,
      totalParcelas: p.total_parcelas,
      valor: Number(p.valor),
      pago: (pagoPorParcela.get(p.id) ?? 0) / 100,
      status: p.status,
    });
    criadoEmPorParcela.set(p.id, p.fin_lancamentos.criado_em);
    itensPorFatura.set(p.fatura_id, lista);
  }

  const pagamentosPorFatura = new Map<string, PagamentoFatura[]>();
  for (const pg of pagamentos) {
    const lista = pagamentosPorFatura.get(pg.fatura_id) ?? [];
    lista.push({ id: pg.id, contaFinanceiraId: pg.conta_financeira_id, valor: Number(pg.valor), data: pg.data });
    pagamentosPorFatura.set(pg.fatura_id, lista);
  }

  const hoje = hojeIsoBrasil();
  return faturas.map((f) => {
    // Mesma ordem em que o pagamento baixa: compra mais antiga primeiro.
    const criadoEm = (i: ItemFatura) => criadoEmPorParcela.get(i.parcelaId) ?? "";
    const itens = (itensPorFatura.get(f.id) ?? []).sort(
      (a, b) => a.dataCompra.localeCompare(b.dataCompra) || criadoEm(a).localeCompare(criadoEm(b)) || a.parcelaId.localeCompare(b.parcelaId),
    );
    const totais = totaisFatura(itens);
    return {
      id: f.id,
      contaCartaoId: f.conta_cartao_id,
      referencia: f.referencia,
      fechamento: f.fechamento,
      vencimento: f.vencimento,
      ...totais,
      situacao: situacaoFatura({ fechamento: f.fechamento, vencimento: f.vencimento, ...totais }, hoje),
      itens,
      pagamentos: (pagamentosPorFatura.get(f.id) ?? []).sort((a, b) => a.data.localeCompare(b.data)),
    };
  });
}

/** Paga a fatura (total ou parcial) pela conta bancária: o banco baixa as compras da mais antiga
 * para a mais nova. A chave idempotente impede pagar duas vezes no reenvio. */
export async function pagarFatura(params: {
  unidadeId: string;
  faturaId: string;
  contaFinanceiraId: string;
  data: string;
  valor: number;
  chave: string;
}): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fin_fatura_pagar", {
    p: {
      unidade: params.unidadeId,
      fatura_id: params.faturaId,
      conta_financeira_id: params.contaFinanceiraId,
      data: params.data,
      valor: Math.round(params.valor * 100),
      chave: params.chave,
    },
  });
  if (error) throw erroDeNegocio(error);
  return data as string;
}

/** Datas reais de uma fatura (01/12/2026, Gestão/master): o fechamento gravado passa a decidir em que
 * fatura cai cada compra; parcelas em aberto sem pagamento mudam de fatura junto. `vencimento` nulo
 * mantém o atual. Devolve quantas parcelas mudaram e quantas não puderam mudar. */
export async function gravarDatasFatura(params: {
  unidadeId: string;
  cartaoId: string;
  referencia: string;
  fechamento: string;
  vencimento: string | null;
}): Promise<{ reatribuidas: number; travadas: number }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fin_fatura_gravar_datas", {
    p_unidade: params.unidadeId,
    p_cartao: params.cartaoId,
    p_referencia: params.referencia,
    p_fechamento: params.fechamento,
    p_vencimento: params.vencimento,
  });
  if (error) throw erroDeNegocio(error);
  const r = (data ?? {}) as { reatribuidas?: number; travadas?: number };
  return { reatribuidas: Number(r.reatribuidas ?? 0), travadas: Number(r.travadas ?? 0) };
}

/** Corrige o vencimento real da fatura: a fatura e as parcelas dela mudam juntas (Gestão/master). */
export async function alterarVencimentoFatura(params: { unidadeId: string; faturaId: string; vencimento: string }): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("fin_fatura_alterar_vencimento", {
    p_unidade: params.unidadeId,
    p_fatura: params.faturaId,
    p_vencimento: params.vencimento,
  });
  if (error) throw erroDeNegocio(error);
}

/** Conciliar fatura (01/12/2026): parcelas de despesa já lançadas neste cartão nas faturas que
 * fecham até 20 dias antes ou depois do fechamento lido. Parcela cancelada fica de fora. */
export async function parcelasDoCartaoPerto(unidadeId: string, cartaoId: string, fechamento: string): Promise<ParcelaNoCartao[]> {
  const supabase = await createClient();
  const dia = 86_400_000;
  const base = Date.parse(`${fechamento}T00:00:00Z`);
  const de = new Date(base - 20 * dia).toISOString().slice(0, 10);
  const ate = new Date(base + 20 * dia).toISOString().slice(0, 10);
  const { data: faturas, error } = await supabase
    .from("fin_faturas_cartao")
    .select("id")
    .eq("unidade_id", unidadeId)
    .eq("conta_cartao_id", cartaoId)
    .gte("fechamento", de)
    .lte("fechamento", ate);
  if (error) throw erroDeNegocio(error);
  const ids = ((faturas ?? []) as { id: string }[]).map((f) => f.id);
  if (ids.length === 0) return [];
  const { data, error: erroParcelas } = await supabase
    .from("fin_parcelas")
    .select("numero, total_parcelas, valor, status, fin_lancamentos!inner(id, descricao, data_competencia)")
    .eq("unidade_id", unidadeId)
    .in("fatura_id", ids)
    .neq("status", "cancelado")
    .limit(2000);
  if (erroParcelas) throw erroDeNegocio(erroParcelas);
  type Row = { numero: number; total_parcelas: number; valor: number | string; fin_lancamentos: { id: string; descricao: string; data_competencia: string } };
  return ((data ?? []) as unknown as Row[]).map((r) => ({
    lancamentoId: r.fin_lancamentos.id,
    descricao: r.fin_lancamentos.descricao,
    dataCompetencia: r.fin_lancamentos.data_competencia,
    numero: r.numero,
    totalParcelas: r.total_parcelas,
    valorCentavos: Math.round(Number(r.valor) * 100),
  }));
}

/** Conta "Arraste de contas antigas" em Saídas Não Operacionais: devolve a que existe ou cria
 * (Gestão/master, pela RLS de categorias). */
export async function garantirContaArraste(unidadeId: string): Promise<string> {
  const supabase = await createClient();
  const buscar = async () => {
    const { data } = await supabase
      .from("fin_categorias")
      .select("id")
      .eq("unidade_id", unidadeId)
      .eq("nivel", "conta")
      .eq("arquivado", false)
      .eq("papel_dre", "saida_nao_operacional")
      .ilike("nome", NOME_CONTA_ARRASTE)
      .limit(1);
    return ((data ?? []) as { id: string }[])[0]?.id ?? null;
  };
  const existente = await buscar();
  if (existente) return existente;
  const { data: grupo } = await supabase
    .from("fin_categorias")
    .select("id")
    .eq("unidade_id", unidadeId)
    .eq("codigo_sistema", "saidas_nao_operacionais")
    .maybeSingle();
  const grupoId = (grupo as { id: string } | null)?.id;
  if (!grupoId) throw new ErroPublico("Não achei o grupo Saídas Não Operacionais no Plano de Contas desta unidade.");
  try {
    return (await criarCategoriaPersonalizada({ unidadeId, parentId: grupoId, nome: NOME_CONTA_ARRASTE })).id;
  } catch (erro) {
    // Duas pessoas conciliando ao mesmo tempo: a outra já criou.
    const criada = await buscar();
    if (criada) return criada;
    throw erro;
  }
}
