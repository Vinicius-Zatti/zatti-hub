import { montarPrecosPorCanal } from "@/lib/fichas-tecnicas";
import type { FichaTecnicaResumo, Pedido } from "@/lib/types";

/** Números do cartão Cardápio do Dashboard (18/12/2026). Funções puras: a
 * margem usa `montarPrecosPorCanal`, a mesma conta da Tabela de Precificação. */

export type ParametrosMargem = {
  margemNecessaria: number | null;
  margemPontoEquilibrio: number | null;
  deducoesSalao: number;
  deducoesIfood: number;
  deducoes99Food: number;
};

export type FichaAbaixo = { nome: string; canais: string[] };

/** Fichas de Venda ativas com algum canal de preço praticado abaixo da Margem
 * Ideal ("Abaixo do Lucro" ou "Prejuízo" na Tabela de Precificação). `null`
 * quando a Margem Ideal ainda não foi preenchida (sem régua para comparar). */
export function fichasAbaixoDaMargem(fichas: readonly FichaTecnicaResumo[], p: ParametrosMargem): FichaAbaixo[] | null {
  if (p.margemNecessaria === null || p.margemPontoEquilibrio === null) return null;
  const abaixo: FichaAbaixo[] = [];
  for (const f of fichas) {
    if (f.camada !== "VEN" || f.status !== "ativa") continue;
    const canais = montarPrecosPorCanal({
      custoBase: f.custo.custoPorUnidade,
      custoComEmbalagem: f.custoComEmbalagem?.custoPorUnidade ?? null,
      precoVendaSalao: f.precoVenda,
      precoVendaDeliveryProprio: f.precoVendaDeliveryProprio,
      precoVendaIfood: f.precoVendaIfood,
      precoVenda99Food: f.precoVenda99Food,
      ...p,
    }).filter((c) => c.classificacao === "abaixo_do_lucro" || c.classificacao === "prejuizo");
    if (canais.length > 0) abaixo.push({ nome: f.nome, canais: canais.map((c) => c.label) });
  }
  return abaixo;
}

/** Fichas (rascunho ou ativa, pré-preparo ou venda) com algum insumo sem
 * preço: o custo delas fica incompleto. */
export function fichasComInsumoSemPreco(fichas: readonly FichaTecnicaResumo[]): string[] {
  return fichas.filter((f) => f.status !== "inativa" && !f.custo.completo).map((f) => f.nome);
}

export type InsumoQueSubiu = { nome: string; precoAntigo: number; precoNovo: number; variacao: number };

/** Para cada insumo, a cotação mais recente com preço confirmado: subiu quando
 * o preço da cotação passou do preço anterior. `null` sem cotação confirmada
 * (o cartão não mostra o número). Ordenado do maior aumento para o menor. */
export function insumosQueSubiram(pedidos: readonly Pedido[]): InsumoQueSubiu[] | null {
  const ordenados = [...pedidos].sort((a, b) => (a.criadoEm < b.criadoEm ? 1 : -1));
  const vistos = new Set<string>();
  const subiram: InsumoQueSubiu[] = [];
  for (const pedido of ordenados) {
    for (const item of pedido.itens) {
      if (!item.precoConfirmado || item.precoAtualizado === null || vistos.has(item.sku)) continue;
      vistos.add(item.sku);
      if (item.precoAntigo !== null && item.precoAntigo > 0 && item.precoAtualizado > item.precoAntigo)
        subiram.push({
          nome: item.nome,
          precoAntigo: item.precoAntigo,
          precoNovo: item.precoAtualizado,
          variacao: item.precoAtualizado / item.precoAntigo - 1,
        });
    }
  }
  if (vistos.size === 0) return null;
  return subiram.sort((a, b) => b.variacao - a.variacao);
}
