import { describe, expect, it, vi } from "vitest";
import { bloqueioQuantidadeEntregas, custoMedioEntrega, resumirEntregas } from "./consolidado-entregas";
import { consolidadoSchema } from "./validacao";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
const { calcularTotais } = await import("./consolidado-vendas");

const dia = (entregasQuantidade: number | null, entregasValorPago: number | null) => ({ entregasQuantidade, entregasValorPago });

describe("resumo das entregas", () => {
  it("soma o período e calcula o custo médio pelo total, não pela média dos dias", () => {
    expect(resumirEntregas([dia(10, 80), dia(30, 300)])).toEqual({
      quantidade: 40, valorPago: 380, custoMedio: 9.5, diasLancados: 2, diasCompletos: 2,
    });
  });

  it("dia sem informação não vira zero nem entra no custo médio", () => {
    const r = resumirEntregas([dia(10, 80), dia(null, null), dia(null, 500), dia(20, null)]);
    expect(r).toEqual({ quantidade: 30, valorPago: 580, custoMedio: 8, diasLancados: 4, diasCompletos: 1 });
  });

  it("nenhum dia informado fica nulo", () => {
    expect(resumirEntregas([dia(null, null)])).toEqual({
      quantidade: null, valorPago: null, custoMedio: null, diasLancados: 1, diasCompletos: 0,
    });
    expect(resumirEntregas([]).quantidade).toBeNull();
  });

  it("zero informado é zero de verdade e não divide por zero", () => {
    expect(resumirEntregas([dia(0, 0)])).toMatchObject({ quantidade: 0, valorPago: 0, custoMedio: null, diasCompletos: 1 });
    expect(custoMedioEntrega(dia(0, 0))).toBeNull();
  });

  it("soma centavos sem erro de arredondamento", () => {
    expect(resumirEntregas([dia(1, 0.1), dia(1, 0.2)]).valorPago).toBe(0.3);
  });
});

describe("entrada das entregas", () => {
  const base = {
    data: "2026-12-16", confirmarDivergencia: false, credito: 100, debito: 0, pix: 0, dinheiro: 0,
    valeAlimentacao: 0, salao: 100, deliveryProprio: 0, ifood: 0, food99: 0,
  };

  it("aceita vazio, zero e sem os campos (tela aberta antes da atualização)", () => {
    expect(consolidadoSchema.parse({ ...base, ...dia(null, null) })).toMatchObject(dia(null, null));
    expect(consolidadoSchema.parse({ ...base, ...dia(0, 0) })).toMatchObject(dia(0, 0));
    expect(consolidadoSchema.safeParse(base).success).toBe(true);
  });

  it("recusa quantidade quebrada ou negativa e valor negativo", () => {
    expect(consolidadoSchema.safeParse({ ...base, entregasQuantidade: 1.5 }).success).toBe(false);
    expect(consolidadoSchema.safeParse({ ...base, entregasQuantidade: -1 }).success).toBe(false);
    expect(consolidadoSchema.safeParse({ ...base, entregasValorPago: -1 }).success).toBe(false);
    expect(bloqueioQuantidadeEntregas(1.5)).not.toBeNull();
    expect(bloqueioQuantidadeEntregas(null)).toBeNull();
    expect(bloqueioQuantidadeEntregas(12)).toBeNull();
  });

  it("valor pago não mexe no faturamento nem na conferência", () => {
    expect(calcularTotais({ ...base, ...dia(12, 96.5) })).toEqual(calcularTotais(base));
  });
});
