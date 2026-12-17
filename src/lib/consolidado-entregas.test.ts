import { describe, expect, it, vi } from "vitest";
import { bloqueioEntregasDia, bloqueioQuantidadeEntregas, custoMedioEntrega, resumirEntregas } from "./consolidado-entregas";
import { consolidadoSchema } from "./validacao";

const ref = vi.hoisted(() => ({ cliente: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ref.cliente }));
const { calcularTotais, editarConsolidado, lerEntregasHabilitado } = await import("./consolidado-vendas");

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

describe("preenchimento obrigatório", () => {
  it("lançamento novo exige os dois campos, e zero vale", () => {
    expect(bloqueioEntregasDia(dia(null, null), null)).toContain("coloque 0");
    expect(bloqueioEntregasDia(dia(12, null), null)).toBe("Falta preencher o valor pago aos motoboys. Se não teve entrega, coloque 0.");
    expect(bloqueioEntregasDia(dia(null, 90), null)).toBe("Falta preencher a quantidade de entregas. Se não teve entrega, coloque 0.");
    expect(bloqueioEntregasDia({}, null)).toContain("Atualize a página");
    expect(bloqueioEntregasDia(dia(12, 96.5), null)).toBeNull();
    expect(bloqueioEntregasDia(dia(0, 0), null)).toBeNull();
  });

  it("edição não apaga o que já foi informado, mas dia antigo sem entregas pode ser corrigido", () => {
    expect(bloqueioEntregasDia(dia(null, null), dia(12, 96.5))).not.toBeNull();
    expect(bloqueioEntregasDia(dia(null, null), dia(null, null))).toBeNull();
    expect(bloqueioEntregasDia({}, dia(12, 96.5))).toBeNull();
  });
});

describe("quadro ligado por unidade", () => {
  function responder(resposta: { data: unknown; error: { code?: string; message: string } | null }) {
    const b = { select: () => b, eq: () => b, maybeSingle: async () => resposta };
    ref.cliente = { from: () => b };
  }

  it("segue a chave da unidade e conta como desligado antes de o SQL rodar", async () => {
    responder({ data: { consolidado_entregas_habilitado: true }, error: null });
    expect(await lerEntregasHabilitado("u1")).toBe(true);
    responder({ data: { consolidado_entregas_habilitado: false }, error: null });
    expect(await lerEntregasHabilitado("u1")).toBe(false);
    responder({ data: null, error: { code: "42703", message: "column does not exist" } });
    expect(await lerEntregasHabilitado("u1")).toBe(false);
  });

  it("outra falha de leitura sobe como erro", async () => {
    responder({ data: null, error: { code: "57014", message: "timeout" } });
    await expect(lerEntregasHabilitado("u1")).rejects.toThrow("timeout");
  });

  it("edição sem o quadro não toca nas colunas de entregas; com ele, grava até o vazio", async () => {
    const gravados: Record<string, unknown>[] = [];
    const b = {
      update: (linha: Record<string, unknown>) => (gravados.push(linha), b),
      eq: () => b,
      then: (ok: (r: unknown) => unknown) => Promise.resolve({ error: { code: "23505", message: "para aqui" } }).then(ok),
    };
    ref.cliente = { from: () => b };
    const valores = {
      credito: 100, debito: 0, pix: 0, dinheiro: 0, valeAlimentacao: 0, salao: 100, deliveryProprio: 0, ifood: 0, food99: 0,
    };
    const params = { unidadeId: "u1", id: "1", valores, atualizadoPor: "p" };
    await editarConsolidado(params);
    await editarConsolidado({ ...params, entregas: dia(null, null) });
    expect(gravados[0]).not.toHaveProperty("entregas_quantidade");
    expect(gravados[0]).not.toHaveProperty("entregas_valor_pago");
    expect(gravados[1]).toMatchObject({ entregas_quantidade: null, entregas_valor_pago: null });
  });
});
