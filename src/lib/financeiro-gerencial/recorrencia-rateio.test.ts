import { describe, expect, it } from "vitest";
import { dividirPorRateio, linhasDaOcorrencia, problemaDoRateio, somaPercentuais } from "./recorrencia-rateio";
import { agruparOcorrencias, planejarEdicaoRecorrencia } from "./recorrencia";

const aluguel = [
  { categoriaId: "aluguel", percentual: 35 },
  { categoriaId: "tex", percentual: 65 },
];

describe("rateio da conta recorrente (Betones e Tex)", () => {
  it("aluguel de R$ 8.064,98: 35% Betones e 65% Tex, fechando ao centavo", () => {
    const partes = dividirPorRateio(806498, aluguel);
    expect(partes).toEqual([282275, 524223]);
    expect(partes[0] + partes[1]).toBe(806498);
  });

  it("o resto do arredondamento vai para a 1ª linha", () => {
    expect(dividirPorRateio(1001, [{ categoriaId: "a", percentual: 50 }, { categoriaId: "b", percentual: 50 }])).toEqual([501, 500]);
    expect(dividirPorRateio(100, [{ categoriaId: "a", percentual: 33.33 }, { categoriaId: "b", percentual: 33.33 }, { categoriaId: "c", percentual: 33.34 }])).toEqual([34, 33, 33]);
  });

  it("Winterhalter 10/90 e água 50/50", () => {
    expect(dividirPorRateio(99600, [{ categoriaId: "w", percentual: 10 }, { categoriaId: "tex", percentual: 90 }])).toEqual([9960, 89640]);
    expect(dividirPorRateio(25102, [{ categoriaId: "agua", percentual: 50 }, { categoriaId: "tex", percentual: 50 }])).toEqual([12551, 12551]);
  });

  it("sem rateio: um Plano de Contas só, como sempre foi", () => {
    expect(linhasDaOcorrencia(249, "software", null)).toEqual([{ categoriaId: "software", valorCentavos: 24900 }]);
    expect(linhasDaOcorrencia(80.64, "x", aluguel)).toEqual([
      { categoriaId: "aluguel", valorCentavos: 2823 },
      { categoriaId: "tex", valorCentavos: 5241 },
    ]);
  });

  it("aponta o que falta no rateio", () => {
    expect(problemaDoRateio(aluguel)).toBeNull();
    expect(problemaDoRateio([{ categoriaId: "a", percentual: 100 }])).toMatch(/pelo menos 2/);
    expect(problemaDoRateio([{ categoriaId: "a", percentual: 35 }, { categoriaId: "", percentual: 65 }])).toMatch(/Escolha/);
    expect(problemaDoRateio([{ categoriaId: "a", percentual: 35 }, { categoriaId: "a", percentual: 65 }])).toMatch(/duas vezes/);
    expect(problemaDoRateio([{ categoriaId: "a", percentual: 35 }, { categoriaId: "b", percentual: 60 }])).toMatch(/somam 95%/);
    expect(somaPercentuais([{ categoriaId: "a", percentual: 33.33 }, { categoriaId: "b", percentual: 66.67 }])).toBe(100);
  });
});

describe("editar recorrente com rateio", () => {
  const base = { competencia: "2026-12-01", dataPrevista: "2026-12-25", descricao: "Aluguel", contaFinanceiraId: null, status: "aberto" as const, valorBaixado: 0 };
  const linhas = [
    { ...base, lancamentoId: "l1", parcelaId: "p1", valor: 2822.74, categoriaId: "aluguel", documentoId: "d1" },
    { ...base, lancamentoId: "l2", parcelaId: "p2", valor: 5242.24, categoriaId: "tex", documentoId: "d1" },
    { ...base, competencia: "2027-01-01", dataPrevista: "2027-01-25", lancamentoId: "l3", parcelaId: "p3", valor: 8064.98, categoriaId: "aluguel", documentoId: null },
  ];

  it("junta os lançamentos do mesmo documento numa ocorrência, com o valor cheio", () => {
    const [dez, jan] = agruparOcorrencias(linhas);
    expect(dez.valor).toBe(8064.98);
    expect(dez.lancamentoIds).toEqual(["l1", "l2"]);
    expect(dez.parcelaIds).toEqual(["p1", "p2"]);
    expect(dez.categorias).toEqual(["aluguel", "tex"]);
    expect(jan.lancamentoIds).toBeUndefined();
  });

  it("ocorrência sem pagamento é regravada inteira; paga com Plano de Contas diferente vira aviso", () => {
    const pagas = agruparOcorrencias(linhas.map((l) => (l.documentoId ? { ...l, status: "quitado" as const, valorBaixado: l.valor } : l)));
    const plano = planejarEdicaoRecorrencia(pagas, {
      categoriaId: "aluguel",
      descricao: "Aluguel",
      contaFinanceiraId: null,
      valor: 8064.98,
      dataCompetencia: "2026-12-01",
      dataPrimeiroVencimento: "2026-12-25",
      fim: { modo: "quantidade", quantidadeOcorrencias: 2 },
      rateio: [
        { categoriaId: "aluguel", percentual: 35 },
        { categoriaId: "tex", percentual: 65 },
      ],
    });
    expect(plano.conflitos).toEqual([]);
    expect(plano.atualizar).toEqual([{ lancamentoId: "l3", parcelaId: "p3", competencia: "2027-01-01", dataPrevista: "2027-01-25", lancamentoIds: undefined }]);
    const semTex = planejarEdicaoRecorrencia(pagas, {
      categoriaId: "aluguel", descricao: "Aluguel", contaFinanceiraId: null, valor: 8064.98,
      dataCompetencia: "2026-12-01", dataPrimeiroVencimento: "2026-12-25", fim: { modo: "quantidade", quantidadeOcorrencias: 2 },
    });
    expect(semTex.conflitos[0].motivo).toMatch(/plano de contas/);
  });
});
