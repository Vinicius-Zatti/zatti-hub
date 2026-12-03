import { describe, expect, it } from "vitest";
import type { Lancamento, Parcela } from "@/lib/financeiro-gerencial/tipos";
import { partesDasNotas, type LinhaLancamento } from "./partes-da-nota";

// Despesas (03/12/2026): nota da Nova Mega G Atacadista (R$ 1.491,78) em dois Plano de Contas.
function linha(id: string, valor: number, documentoId: string | null, vencimento = 1): LinhaLancamento {
  const parcela: Parcela = {
    id,
    lancamentoId: `l-${id}`,
    numero: vencimento,
    totalParcelas: 1,
    valor,
    dataPrevista: "2026-12-10",
    contaFinanceiraId: null,
    status: "aberto",
    valorBaixado: 0,
    vencimentoDocumento: documentoId ? vencimento : null,
  };
  const lancamento: Lancamento = {
    id: `l-${id}`,
    tipo: "despesa",
    categoriaId: `cat-${id}`,
    categoriaNome: "Plano",
    descricao: "Itens",
    dataCompetencia: "2026-12-01",
    contaFinanceiraId: null,
    observacao: "",
    origem: "comum",
    recorrenciaId: null,
    criadoPorNome: "Teste",
    criadoEm: "2026-12-01T10:00:00Z",
    parcelas: [parcela],
    documentoId,
    documentoNumero: documentoId ? "5741608" : null,
  };
  return { lancamento, parcela };
}

describe("partes da nota em Despesas", () => {
  it("nota dividida em 2 Plano de Contas: parte 1 de 2 e 2 de 2 com o total da nota", () => {
    const partes = partesDasNotas([linha("a", 370.05, "doc-1"), linha("b", 1121.73, "doc-1"), linha("c", 50, null)]);
    expect(partes.get("a")).toEqual({ parte: 1, partes: 2, totalNota: 1491.78 });
    expect(partes.get("b")).toEqual({ parte: 2, partes: 2, totalNota: 1491.78 });
    expect(partes.has("c")).toBe(false);
  });

  it("nota com um Plano de Contas só não ganha marcação; vencimentos diferentes não se misturam", () => {
    const partes = partesDasNotas([linha("a", 100, "doc-1", 1), linha("b", 100, "doc-1", 2), linha("c", 10, "doc-2")]);
    expect(partes.size).toBe(0);
  });
});
