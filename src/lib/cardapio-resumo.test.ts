import { describe, expect, it } from "vitest";
import type { FichaTecnicaResumo, Pedido } from "@/lib/types";
import { fichasAbaixoDaMargem, fichasComInsumoSemPreco, insumosQueSubiram } from "./cardapio-resumo";

const ficha = (nome: string, extra: Partial<FichaTecnicaResumo> = {}) =>
  ({
    nome,
    camada: "VEN",
    status: "ativa",
    precoVenda: 100,
    precoVendaDeliveryProprio: null,
    precoVendaIfood: null,
    precoVenda99Food: null,
    custo: { custoTotal: 30, custoPorUnidade: 30, completo: true },
    custoComEmbalagem: null,
    ...extra,
  }) as FichaTecnicaResumo;

// Margem necessária 50%, ponto de equilíbrio 30%, deduções 10%: CMV de até 40% bate a meta.
const p = { margemNecessaria: 0.5, margemPontoEquilibrio: 0.3, deducoesSalao: 0.1, deducoesIfood: 0.3, deducoes99Food: 0.2 };

describe("fichasAbaixoDaMargem", () => {
  it("conta a ficha ativa com canal abaixo da Margem Ideal, com os canais", () => {
    const fichas = [
      ficha("Bate a meta"),
      ficha("Abaixo", { custo: { custoTotal: 50, custoPorUnidade: 50, completo: true } }),
      ficha("Prejuízo inativa", { status: "inativa", custo: { custoTotal: 80, custoPorUnidade: 80, completo: true } }),
      ficha("Pré-preparo", { camada: "PRE", custo: { custoTotal: 80, custoPorUnidade: 80, completo: true } }),
    ];
    expect(fichasAbaixoDaMargem(fichas, p)).toEqual([{ nome: "Abaixo", canais: ["Salão"] }]);
  });

  it("sem Margem Ideal preenchida não há régua", () => {
    expect(fichasAbaixoDaMargem([ficha("X")], { ...p, margemNecessaria: null })).toBeNull();
  });
});

describe("fichasComInsumoSemPreco", () => {
  it("lista fichas com custo incompleto, fora as inativas", () => {
    const incompleto = { custoTotal: 10, custoPorUnidade: 10, completo: false };
    expect(
      fichasComInsumoSemPreco([ficha("A"), ficha("B", { custo: incompleto }), ficha("C", { custo: incompleto, status: "inativa" })]),
    ).toEqual(["B"]);
  });
});

const item = (sku: string, precoAntigo: number | null, precoAtualizado: number | null, precoConfirmado = true) => ({
  sku,
  nome: sku,
  precoAntigo,
  precoAtualizado,
  precoConfirmado,
});
const pedido = (criadoEm: string, itens: ReturnType<typeof item>[]) => ({ criadoEm, itens }) as unknown as Pedido;

describe("insumosQueSubiram", () => {
  it("usa só a cotação confirmada mais recente de cada insumo", () => {
    const r = insumosQueSubiram([
      pedido("2026-12-07T10:00:00Z", [item("carne", 30, 40), item("pao", 2, 2.5)]),
      pedido("2026-12-14T10:00:00Z", [item("carne", 40, 40), item("queijo", 50, 60), item("bacon", 20, 30, false)]),
    ]);
    expect(r?.map((i) => i.nome)).toEqual(["pao", "queijo"]);
    expect(r?.[0].variacao).toBeCloseTo(0.25);
  });

  it("sem cotação confirmada: sem número", () => {
    expect(insumosQueSubiram([pedido("2026-12-14T10:00:00Z", [item("x", 1, 2, false)])])).toBeNull();
  });
});
