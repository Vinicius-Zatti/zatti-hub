/** Despesas e Receitas (Vinícius, 03/12/2026): nota rateada em vários Plano de Contas grava um
 * lançamento por Plano de Contas e a tabela mostra uma linha por Plano de Contas (está certo). O que
 * faltava era deixar claro que as linhas são partes da mesma nota: "parte 1 de 2" e o total da nota.
 * Soma em centavos inteiros, para o total bater com a soma das partes. */

import type { Lancamento, Parcela } from "@/lib/financeiro-gerencial/tipos";

export type LinhaLancamento = { lancamento: Lancamento; parcela: Parcela };

export type ParteDaNota = { parte: number; partes: number; totalNota: number };

/** Mesma nota e mesmo vencimento = partes da mesma conta. Sem nota, não tem chave. */
export function chaveDaNota({ lancamento, parcela }: LinhaLancamento): string | null {
  if (!lancamento.documentoId) return null;
  return `${lancamento.documentoId}:${parcela.vencimentoDocumento ?? parcela.numero}`;
}

/** Parte de cada linha (por id da parcela), só para nota dividida em 2 ou mais Plano de Contas.
 * Calcula sobre todas as linhas (sem filtro), para "parte 1 de 2" não mudar ao filtrar. A ordem das
 * partes segue a ordem em que as linhas chegam. */
export function partesDasNotas(linhas: LinhaLancamento[]): Map<string, ParteDaNota> {
  const porNota = new Map<string, LinhaLancamento[]>();
  for (const linha of linhas) {
    const chave = chaveDaNota(linha);
    if (!chave) continue;
    const lista = porNota.get(chave);
    if (lista) lista.push(linha);
    else porNota.set(chave, [linha]);
  }
  const saida = new Map<string, ParteDaNota>();
  for (const lista of porNota.values()) {
    if (lista.length < 2) continue;
    const totalC = lista.reduce((a, l) => a + Math.round(l.parcela.valor * 100), 0);
    lista.forEach((l, i) => saida.set(l.parcela.id, { parte: i + 1, partes: lista.length, totalNota: totalC / 100 }));
  }
  return saida;
}
