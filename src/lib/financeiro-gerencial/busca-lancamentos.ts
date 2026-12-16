import { normalizarBusca } from "@/lib/busca";
import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";
import type { Lancamento, Parcela, StatusParcela } from "@/lib/financeiro-gerencial/tipos";

// Busca de Despesas e Receitas (Vinícius, 01/12/2026): "tenho que conseguir pesquisar diante de todas
// as informações que a nota pode ter". Antes só olhava descrição e Plano de Contas.

const STATUS: Record<StatusParcela, string> = { aberto: "Em aberto", parcial: "Parcial", quitado: "Quitado", cancelado: "Cancelado" };

const ORIGEM: Partial<Record<Lancamento["origem"], string>> = {
  recorrencia: "Recorrente",
  liquidacao_provisao: "Liquidação de provisão",
  freelancer: "Freelancer",
};

export function moeda(v: number): string {
  return v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** CNPJ/CPF só com dígitos e também formatado, para achar dos dois jeitos. */
export function documentoNasDuasFormas(doc: string | null | undefined): string {
  const d = (doc ?? "").replace(/\D/g, "");
  if (d.length === 14) return `${d} ${d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")}`;
  if (d.length === 11) return `${d} ${d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4")}`;
  return d;
}

/** Todo o texto pesquisável de uma linha da tabela (uma parcela de um lançamento). */
export function textoBuscaLancamento(lancamento: Lancamento, parcela: Parcela, nomeConta: (id: string | null) => string | null): string {
  const partes = [
    lancamento.descricao,
    lancamento.categoriaNome,
    lancamento.contraparteNome ?? "",
    documentoNasDuasFormas(lancamento.contraparteDocumento),
    lancamento.documentoNumero ?? "",
    lancamento.observacao ?? "",
    ORIGEM[lancamento.origem] ?? "",
    formatarDataBr(lancamento.dataCompetencia),
    formatarDataBr(parcela.dataPrevista),
    moeda(parcela.valor),
    String(parcela.valor),
    `${parcela.numero}/${parcela.totalParcelas}`,
    STATUS[parcela.status],
    nomeConta(parcela.contaFinanceiraId ?? lancamento.contaFinanceiraId) ?? "",
    lancamento.criadoPorNome,
  ];
  return normalizarBusca(partes.join(" | "));
}

/** Cada palavra digitada precisa aparecer em algum campo ("betones 1.250" acha a nota da Betones de R$ 1.250,00). */
export function combinaBusca(texto: string, termo: string): boolean {
  const palavras = normalizarBusca(termo).split(/\s+/).filter(Boolean);
  return palavras.every((p) => texto.includes(p));
}
