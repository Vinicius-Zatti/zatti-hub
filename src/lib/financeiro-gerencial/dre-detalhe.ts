import { somarValores } from "./parcelas";
import type { BaixaBase, Lancamento } from "./tipos";

/** Detalhe de uma conta da DRE (Vinícius, 08/12/2026): clicar em "Aluguel 5.750" mostra
 * quais lançamentos formam o valor, com data, fornecedor, parcelas e quando foram pagas.
 * Mesma regra do motor (`somarPorCategoria` em dre.ts): competência no mês, parcela
 * cancelada fora, liquidação de provisão fora. Função pura, sem React. */

export type ParcelaDetalhe = {
  numero: number;
  totalParcelas: number;
  valor: number;
  vencimento: string;
  status: string;
  /** Data da última baixa da parcela (null = sem baixa). */
  pagaEm: string | null;
};

export type LancamentoDetalhe = {
  id: string;
  tipo: Lancamento["tipo"];
  categoriaId: string;
  descricao: string;
  competencia: string;
  valor: number;
  fornecedor: string | null;
  documentoNumero: string | null;
  recorrente: boolean;
  parcelas: ParcelaDetalhe[];
};

/** Lançamentos do ano no formato enxuto que vai para a tela da DRE. */
export function lancamentosParaDetalhe(lancamentos: Lancamento[], baixas: BaixaBase[], ano: number): LancamentoDetalhe[] {
  const ultimaBaixa = new Map<string, string>();
  for (const b of baixas) {
    if (b.tipo !== "baixa") continue;
    const atual = ultimaBaixa.get(b.parcelaId);
    if (!atual || b.data > atual) ultimaBaixa.set(b.parcelaId, b.data);
  }
  return lancamentos
    .filter((l) => l.dataCompetencia.startsWith(`${ano}-`) && l.origem !== "liquidacao_provisao")
    .map((l) => {
      const parcelas = l.parcelas.filter((p) => p.status !== "cancelado");
      return {
        id: l.id,
        tipo: l.tipo,
        categoriaId: l.categoriaId,
        descricao: l.descricao,
        competencia: l.dataCompetencia,
        valor: somarValores(parcelas.map((p) => p.valor)),
        fornecedor: l.contraparteNome ?? null,
        documentoNumero: l.documentoNumero ?? null,
        recorrente: !!l.recorrenciaId,
        parcelas: parcelas
          .sort((a, b) => a.numero - b.numero)
          .map((p) => ({
            numero: p.numero,
            totalParcelas: p.totalParcelas,
            valor: p.valor,
            vencimento: p.dataPrevista,
            status: p.status,
            pagaEm: p.status === "aberto" ? null : (ultimaBaixa.get(p.id) ?? null),
          })),
      };
    })
    .filter((l) => l.parcelas.length > 0);
}

/** Lançamentos de uma conta nos meses pedidos (0 = janeiro), do mais antigo ao mais novo. */
export function lancamentosDaConta(lancamentos: LancamentoDetalhe[], categoriaId: string, ano: number, meses: number[]): LancamentoDetalhe[] {
  const competencias = new Set(meses.map((m) => `${ano}-${String(m + 1).padStart(2, "0")}`));
  return lancamentos
    .filter((l) => l.categoriaId === categoriaId && competencias.has(l.competencia.slice(0, 7)))
    .sort((a, b) => (a.competencia === b.competencia ? a.descricao.localeCompare(b.descricao) : a.competencia < b.competencia ? -1 : 1));
}

function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Ids que parecem lançados duas vezes: mesmo mês de competência e mesmo valor, e mesmo
 * fornecedor ou mesma descrição. É só um aviso para conferir, nunca bloqueia nada. */
export function possiveisDuplicados(lancamentos: LancamentoDetalhe[]): Set<string> {
  const ids = new Set<string>();
  for (let i = 0; i < lancamentos.length; i++) {
    for (let j = i + 1; j < lancamentos.length; j++) {
      const a = lancamentos[i];
      const b = lancamentos[j];
      if (a.competencia.slice(0, 7) !== b.competencia.slice(0, 7) || Math.abs(a.valor - b.valor) > 0.009) continue;
      const mesmoFornecedor = !!a.fornecedor && !!b.fornecedor && normalizar(a.fornecedor) === normalizar(b.fornecedor);
      if (mesmoFornecedor || normalizar(a.descricao) === normalizar(b.descricao)) {
        ids.add(a.id);
        ids.add(b.id);
      }
    }
  }
  return ids;
}

/** Ids de conta da DRE que abrem detalhe: só contas-folha de plano de contas (as linhas
 * calculadas, como estoque do CMV e provisões, não vêm de lançamento). */
export function contasDetalhaveis(linhas: { id: string; filhos?: { id: string; filhos?: unknown[] }[] }[], idsCategoriasLancaveis: Set<string>): Set<string> {
  const ids = new Set<string>();
  const visitar = (lista: { id: string; filhos?: unknown[] }[]) => {
    for (const l of lista) {
      if (l.filhos && l.filhos.length > 0) visitar(l.filhos as { id: string; filhos?: unknown[] }[]);
      else if (idsCategoriasLancaveis.has(l.id)) ids.add(l.id);
    }
  };
  visitar(linhas);
  return ids;
}
