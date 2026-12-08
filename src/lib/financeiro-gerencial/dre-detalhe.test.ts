import { describe, expect, it } from "vitest";
import { contasDetalhaveis, lancamentosDaConta, lancamentosParaDetalhe, possiveisDuplicados, type LancamentoDetalhe } from "./dre-detalhe";
import type { BaixaBase, Lancamento } from "./tipos";

function lanc(parcial: Partial<Lancamento> & { id: string }): Lancamento {
  return {
    tipo: "despesa",
    categoriaId: "aluguel",
    categoriaNome: "Aluguel",
    descricao: "Aluguel loja",
    dataCompetencia: "2026-11-05",
    contaFinanceiraId: null,
    observacao: "",
    origem: "comum",
    recorrenciaId: null,
    criadoPorNome: "Gestão",
    criadoEm: "2026-11-05T10:00:00Z",
    parcelas: [{ id: `${parcial.id}-p1`, lancamentoId: parcial.id, numero: 1, totalParcelas: 1, valor: 2875, dataPrevista: "2026-11-10", contaFinanceiraId: null, status: "quitado", valorBaixado: 2875 }],
    ...parcial,
  };
}

const baixas: BaixaBase[] = [
  { id: "b1", parcelaId: "a-p1", tipo: "baixa", contaFinanceiraId: "c", valor: 2875, data: "2026-11-09" },
  { id: "b2", parcelaId: "a-p1", tipo: "baixa", contaFinanceiraId: "c", valor: 0, data: "2026-11-12" },
  { id: "b3", parcelaId: "a-p1", tipo: "estorno", contaFinanceiraId: "c", valor: 0, data: "2026-11-20" },
];

describe("lancamentosParaDetalhe", () => {
  it("segue a regra do motor: ano, sem cancelada, sem liquidação de provisão, data da última baixa", () => {
    const lista = lancamentosParaDetalhe(
      [
        lanc({ id: "a", contraparteNome: "Imobiliária X" }),
        lanc({ id: "outro-ano", dataCompetencia: "2025-11-05" }),
        lanc({ id: "prov", origem: "liquidacao_provisao" }),
        lanc({ id: "cancelado", parcelas: [{ id: "x", lancamentoId: "cancelado", numero: 1, totalParcelas: 1, valor: 10, dataPrevista: "2026-11-10", contaFinanceiraId: null, status: "cancelado", valorBaixado: 0 }] }),
      ],
      baixas,
      2026,
    );
    expect(lista.map((l) => l.id)).toEqual(["a"]);
    expect(lista[0].fornecedor).toBe("Imobiliária X");
    expect(lista[0].valor).toBe(2875);
    expect(lista[0].parcelas[0].pagaEm).toBe("2026-11-12");
  });
});

function det(parcial: Partial<LancamentoDetalhe> & { id: string }): LancamentoDetalhe {
  return { tipo: "despesa", categoriaId: "aluguel", descricao: "Aluguel", competencia: "2026-11-05", valor: 2875, fornecedor: null, documentoNumero: null, recorrente: false, parcelas: [], ...parcial };
}

describe("lancamentosDaConta", () => {
  it("filtra conta e meses pedidos, em ordem de competência", () => {
    const lista = [det({ id: "nov2", competencia: "2026-11-20" }), det({ id: "out", competencia: "2026-10-05" }), det({ id: "nov1" }), det({ id: "agua", categoriaId: "agua" })];
    expect(lancamentosDaConta(lista, "aluguel", 2026, [10]).map((l) => l.id)).toEqual(["nov1", "nov2"]);
    expect(lancamentosDaConta(lista, "aluguel", 2026, [9, 10]).map((l) => l.id)).toEqual(["out", "nov1", "nov2"]);
  });
});

describe("possiveisDuplicados", () => {
  it("marca mesmo mês e valor com mesma descrição ou fornecedor; não marca valor diferente nem outro mês", () => {
    const ids = possiveisDuplicados([
      det({ id: "a", descricao: "Aluguel  Novembro" }),
      det({ id: "b", descricao: "aluguel novembro" }),
      det({ id: "c", descricao: "Outro", fornecedor: "Imob" }),
      det({ id: "d", descricao: "Mais um", fornecedor: "IMOB" }),
      det({ id: "e", descricao: "Aluguel novembro", valor: 100 }),
      det({ id: "f", descricao: "Aluguel novembro", competencia: "2026-10-05" }),
    ]);
    expect([...ids].sort()).toEqual(["a", "b", "c", "d"]);
  });
});

describe("contasDetalhaveis", () => {
  it("só folhas que são conta lançável (provisão e linhas calculadas ficam de fora)", () => {
    const linhas = [
      { id: "custos_operacionais", filhos: [{ id: "ocupacao", filhos: [{ id: "aluguel" }, { id: "agua" }] }] },
      { id: "cmv", filhos: [{ id: "cmv_estoque_inicial_merc" }] },
      { id: "resultado_liquido" },
    ];
    expect([...contasDetalhaveis(linhas, new Set(["aluguel", "agua", "ocupacao"]))].sort()).toEqual(["agua", "aluguel"]);
  });
});
