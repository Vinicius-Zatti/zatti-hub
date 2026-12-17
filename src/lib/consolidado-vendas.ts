import { createClient } from "@/lib/supabase/server";
import { buscarTudo, buscarTudoEmLotes } from "@/lib/banco/paginacao";
import type { ConsolidadoVenda } from "@/lib/types";
import type { Role } from "@/lib/acesso";
import { janelaLancamento, type JanelaLancamento } from "@/lib/consolidado-data";
import type { EntregasDia } from "@/lib/consolidado-entregas";
import { hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";

export type EntradaConsolidado = {
  credito: number;
  debito: number;
  pix: number;
  dinheiro: number;
  valeAlimentacao: number;
  salao: number;
  deliveryProprio: number;
  ifood: number;
  food99: number;
};

export type TotaisConsolidado = {
  totalFormasPagamento: number;
  totalCanais: number;
  totalMarketplaces: number;
  faturamentoTotal: number;
  diferenca: number;
  status: "conferido" | "divergente";
};

function paraCentavos(v: number): number {
  return Math.round(v * 100);
}

/** Único lugar que decide se um lançamento bate ou não - a Server Action
 * chama isso primeiro pra saber se mostra o aviso de divergência antes de
 * gravar, e `criarConsolidado`/`editarConsolidado` chamam de novo antes de
 * persistir, nunca confiando em total pronto vindo de fora. Soma em centavos
 * pra não pegar erro de arredondamento de float comparando reais direto
 * (0.1 + 0.2 !== 0.3 em ponto flutuante). */
export function calcularTotais(valores: EntradaConsolidado): TotaisConsolidado {
  const formasCents =
    paraCentavos(valores.credito) +
    paraCentavos(valores.debito) +
    paraCentavos(valores.pix) +
    paraCentavos(valores.dinheiro) +
    paraCentavos(valores.valeAlimentacao);
  const canaisCents = paraCentavos(valores.salao) + paraCentavos(valores.deliveryProprio);
  const marketplacesCents = paraCentavos(valores.ifood) + paraCentavos(valores.food99);
  const diferencaCents = Math.abs(formasCents - canaisCents);
  return {
    totalFormasPagamento: formasCents / 100,
    totalCanais: canaisCents / 100,
    totalMarketplaces: marketplacesCents / 100,
    faturamentoTotal: (canaisCents + marketplacesCents) / 100,
    diferenca: diferencaCents / 100,
    status: diferencaCents === 0 ? "conferido" : "divergente",
  };
}

type ConsolidadoRow = {
  id: string;
  data: string;
  credito: number;
  debito: number;
  pix: number;
  dinheiro: number;
  vale_alimentacao: number;
  salao: number;
  delivery_proprio: number;
  ifood: number;
  food99: number;
  entregas_quantidade?: number | null;
  entregas_valor_pago?: number | null;
  total_formas_pagamento: number;
  total_canais: number;
  total_marketplaces: number;
  faturamento_total: number;
  diferenca: number;
  status: "conferido" | "divergente";
  criado_por: string;
  criado_em: string;
  atualizado_por: string | null;
  atualizado_em: string;
};

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

/** Resolve user_id -> nome via `perfis`, com fallback pra quem ainda não tem
 * nome cadastrado (convite recente) - nunca deixa a tela quebrar por falta de
 * perfil preenchido. */
async function nomesPorUserId(supabase: SupabaseClient, userIds: string[]): Promise<Map<string, string>> {
  const idsUnicos = Array.from(new Set(userIds));
  if (idsUnicos.length === 0) return new Map();
  // Sem perfil = fallback "Usuário"; leitura que falha = erro (nunca nome errado).
  const perfis = await buscarTudoEmLotes<{ id: string; nome: string | null }>(idsUnicos, (lote, de, ate) =>
    supabase.from("perfis").select("id, nome").in("id", lote).order("id").range(de, ate),
  );
  const mapa = new Map<string, string>();
  for (const p of perfis) {
    mapa.set(p.id, p.nome?.trim() || "Usuário");
  }
  return mapa;
}

function rowToConsolidado(row: ConsolidadoRow, nomes: Map<string, string>): ConsolidadoVenda {
  return {
    id: row.id,
    data: row.data,
    credito: Number(row.credito),
    debito: Number(row.debito),
    pix: Number(row.pix),
    dinheiro: Number(row.dinheiro),
    valeAlimentacao: Number(row.vale_alimentacao),
    salao: Number(row.salao),
    deliveryProprio: Number(row.delivery_proprio),
    ifood: Number(row.ifood),
    food99: Number(row.food99),
    entregasQuantidade: row.entregas_quantidade ?? null,
    entregasValorPago: row.entregas_valor_pago == null ? null : Number(row.entregas_valor_pago),
    totalFormasPagamento: Number(row.total_formas_pagamento),
    totalCanais: Number(row.total_canais),
    totalMarketplaces: Number(row.total_marketplaces),
    faturamentoTotal: Number(row.faturamento_total),
    diferenca: Number(row.diferenca),
    status: row.status,
    criadoPorNome: nomes.get(row.criado_por) ?? "Usuário",
    criadoEm: row.criado_em,
    atualizadoPorNome: row.atualizado_por ? (nomes.get(row.atualizado_por) ?? "Usuário") : null,
    atualizadoEm: row.atualizado_em,
  };
}

function valoresToRow(valores: EntradaConsolidado, totais: TotaisConsolidado) {
  return {
    credito: valores.credito,
    debito: valores.debito,
    pix: valores.pix,
    dinheiro: valores.dinheiro,
    vale_alimentacao: valores.valeAlimentacao,
    salao: valores.salao,
    delivery_proprio: valores.deliveryProprio,
    ifood: valores.ifood,
    food99: valores.food99,
    total_formas_pagamento: totais.totalFormasPagamento,
    total_canais: totais.totalCanais,
    total_marketplaces: totais.totalMarketplaces,
    faturamento_total: totais.faturamentoTotal,
    diferenca: totais.diferenca,
    status: totais.status,
  };
}

/** Só entra na gravação quando a unidade usa o quadro de entregas: assim editar o
 * dia com o quadro desligado não apaga o que já estava informado, e o app segue
 * salvando enquanto a migração 20261217170000 não rodar. */
function entregasToRow(entregas: EntregasDia | undefined) {
  if (!entregas) return {};
  return { entregas_quantidade: entregas.entregasQuantidade, entregas_valor_pago: entregas.entregasValorPago };
}

/** Quadro "Entregas do dia" ligado na unidade (`consolidado_entregas_habilitado`).
 * Coluna ainda não criada no banco = desligado; outra falha sobe como erro. */
export async function lerEntregasHabilitado(unidadeId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("unidades")
    .select("consolidado_entregas_habilitado")
    .eq("id", unidadeId)
    .maybeSingle();
  if (error) {
    if (error.code === "42703") return false;
    throw new Error(error.message);
  }
  return (data as { consolidado_entregas_habilitado?: boolean } | null)?.consolidado_entregas_habilitado === true;
}

/** Datas que a pessoa pode lançar agora. O mês fechado vem da função do banco
 * (`consolidado_mes_fechado`) e não de `fin_fechamentos`, que o acesso sem
 * Financeiro não lê. Enquanto a migração 20261217110000 não rodar, a função não
 * existe e os dois meses contam como abertos. `get: true`: é só leitura, e assim o cliente tenta de novo
 * sozinho numa queda passageira. */
export async function carregarJanelaLancamento(unidadeId: string, role: Role): Promise<JanelaLancamento> {
  const hoje = hojeIsoBrasil();
  if (role === "master") return janelaLancamento(role, hoje, new Set());
  const supabase = await createClient();
  const [ano, mes] = hoje.split("-").map(Number);
  const mesAnterior = mes === 1 ? `${ano - 1}-12` : `${ano}-${String(mes - 1).padStart(2, "0")}`;
  const meses = [mesAnterior, hoje.slice(0, 7)];
  const respostas = await Promise.all(
    meses.map((m) =>
      supabase.rpc("consolidado_mes_fechado", { p_unidade_id: unidadeId, p_data: `${m}-01` }, { get: true }),
    ),
  );
  const falha = respostas.find((r) => r.error && r.error.code !== "PGRST202" && r.error.code !== "42883");
  if (falha?.error) throw new Error(falha.error.message);
  return janelaLancamento(role, hoje, new Set(meses.filter((_, i) => respostas[i].data === true)));
}

/** Dias já lançados (data -> id) a partir de `de`, para a tela avisar antes de
 * a pessoa digitar os valores. */
export async function listDiasLancados(unidadeId: string, de: string | null): Promise<Record<string, string>> {
  const supabase = await createClient();
  const linhas = await buscarTudo<{ id: string; data: string }>((inicio, fim) => {
    let query = supabase.from("consolidados_vendas").select("id, data").eq("unidade_id", unidadeId);
    if (de) query = query.gte("data", de);
    return query.order("data", { ascending: false }).order("id").range(inicio, fim);
  });
  return Object.fromEntries(linhas.map((l) => [l.data, l.id]));
}

/** Lançamento já salvo pra essa data, se existir - base do aviso de "já
 * existe" na criação e da tela de edição. */
export async function getConsolidadoPorData(unidadeId: string, data: string): Promise<ConsolidadoVenda | null> {
  const supabase = await createClient();
  const { data: row, error } = await supabase
    .from("consolidados_vendas")
    .select("*")
    .eq("unidade_id", unidadeId)
    .eq("data", data)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) return null;
  const nomes = await nomesPorUserId(supabase, [row.criado_por, row.atualizado_por].filter(Boolean) as string[]);
  return rowToConsolidado(row as ConsolidadoRow, nomes);
}

export async function getConsolidadoPorId(unidadeId: string, id: string): Promise<ConsolidadoVenda | null> {
  const supabase = await createClient();
  const { data: row, error } = await supabase
    .from("consolidados_vendas")
    .select("*")
    .eq("unidade_id", unidadeId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) return null;
  const nomes = await nomesPorUserId(supabase, [row.criado_por, row.atualizado_por].filter(Boolean) as string[]);
  return rowToConsolidado(row as ConsolidadoRow, nomes);
}

/** Cria um lançamento novo. O chamador (`criarConsolidadoAction`) já deve ter
 * checado `getConsolidadoPorData` antes pra decidir a mensagem certa por
 * perfil - a constraint `unique(unidade_id, data)` aqui é só a rede de
 * segurança final contra corrida (duas pessoas salvando a mesma data ao
 * mesmo tempo). */
export async function criarConsolidado(params: {
  unidadeId: string;
  data: string;
  valores: EntradaConsolidado;
  /** Ausente = unidade sem o quadro de entregas. */
  entregas?: EntregasDia;
  criadoPor: string;
}): Promise<{ ok: true; consolidado: ConsolidadoVenda } | { ok: false; erro: "ja_existe" }> {
  const supabase = await createClient();
  const totais = calcularTotais(params.valores);

  const { data: novo, error } = await supabase
    .from("consolidados_vendas")
    .insert({
      unidade_id: params.unidadeId,
      data: params.data,
      ...valoresToRow(params.valores, totais),
      ...entregasToRow(params.entregas),
      criado_por: params.criadoPor,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") return { ok: false, erro: "ja_existe" };
    throw new Error(error.message);
  }
  if (!novo) throw new Error("Lançamento criado mas não encontrado na releitura");

  const salvo = await getConsolidadoPorId(params.unidadeId, novo.id);
  if (!salvo) throw new Error("Lançamento salvo mas não encontrado na releitura");
  return { ok: true, consolidado: salvo };
}

/** Só chamado atrás de `requireGestao()` na Server Action - recalcula tudo de
 * novo a partir dos valores brutos recebidos. `novaData` só vem quando o
 * master troca a data (a action confere o papel; o gatilho do banco confere
 * de novo). A constraint `unique(unidade_id, data)` devolve "ja_existe" em
 * vez de sobrescrever o dia de destino. */
export async function editarConsolidado(params: {
  unidadeId: string;
  id: string;
  valores: EntradaConsolidado;
  /** Ausente = não mexe no que já estava informado. */
  entregas?: EntregasDia;
  atualizadoPor: string;
  novaData?: string;
}): Promise<{ ok: true; consolidado: ConsolidadoVenda } | { ok: false; erro: "ja_existe" }> {
  const supabase = await createClient();
  const totais = calcularTotais(params.valores);

  const { error } = await supabase
    .from("consolidados_vendas")
    .update({
      ...valoresToRow(params.valores, totais),
      ...entregasToRow(params.entregas),
      ...(params.novaData ? { data: params.novaData } : {}),
      atualizado_por: params.atualizadoPor,
      atualizado_em: new Date().toISOString(),
    })
    .eq("id", params.id)
    .eq("unidade_id", params.unidadeId);

  if (error) {
    if (error.code === "23505") return { ok: false, erro: "ja_existe" };
    throw new Error(error.message);
  }

  const salvo = await getConsolidadoPorId(params.unidadeId, params.id);
  if (!salvo) throw new Error("Lançamento editado mas não encontrado na releitura");
  return { ok: true, consolidado: salvo };
}

/** Base do Histórico (com filtro) e do Dashboard (sem filtro de status,
 * período amplo). Mais recente primeiro. */
export async function listConsolidados(
  unidadeId: string,
  filtro?: { de?: string; ate?: string; status?: "conferido" | "divergente" }
): Promise<ConsolidadoVenda[]> {
  const supabase = await createClient();
  // Um lançamento por dia: passa de 1.000 em menos de 3 anos - leitura
  // completa, mesma ordem (`id` só desempata a paginação).
  const lista = await buscarTudo<ConsolidadoRow>((de, ate) => {
    let query = supabase.from("consolidados_vendas").select("*").eq("unidade_id", unidadeId);
    if (filtro?.de) query = query.gte("data", filtro.de);
    if (filtro?.ate) query = query.lte("data", filtro.ate);
    if (filtro?.status) query = query.eq("status", filtro.status);
    return query.order("data", { ascending: false }).order("id").range(de, ate);
  });
  if (lista.length === 0) return [];

  const idsUsuarios = lista.flatMap((r) => [r.criado_por, r.atualizado_por].filter(Boolean) as string[]);
  const nomes = await nomesPorUserId(supabase, idsUsuarios);
  return lista.map((r) => rowToConsolidado(r, nomes));
}
