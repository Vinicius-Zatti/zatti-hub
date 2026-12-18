import { describe, expect, it } from "vitest";
import type { ConsolidadoVenda } from "@/lib/types";
import { resumirVendasDashboard, serieAcumuladaDoMes, somarConsolidados, somarDiasIso } from "./consolidado-resumo";

const dia = (data: string, salao = 100, deliveryProprio = 50, ifood = 30, food99 = 20) =>
  ({ data, salao, deliveryProprio, ifood, food99, faturamentoTotal: salao + deliveryProprio + ifood + food99 }) as ConsolidadoVenda;

/** Todos os dias entre `de` e `ate`, menos os de `pular`. */
function periodo(de: string, ate: string, pular: (d: string) => boolean = () => false) {
  const out: ConsolidadoVenda[] = [];
  for (let d = de; d <= ate; d = somarDiasIso(d, 1)) if (!pular(d)) out.push(dia(d));
  return out;
}
const segunda = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay() === 1;

describe("somarConsolidados", () => {
  it("soma os quatro canais e o faturamento total", () => {
    expect(somarConsolidados([dia("2026-12-01"), dia("2026-12-02", 10, 0, 0, 0)])).toEqual({
      dias: 2,
      faturamentoTotal: 210,
      salao: 110,
      deliveryProprio: 50,
      ifood: 30,
      food99: 20,
    });
  });
});

describe("resumirVendasDashboard", () => {
  it("mês até ontem, mesmo período do mês anterior e 7 dias", () => {
    const r = resumirVendasDashboard(periodo("2026-11-01", "2026-12-18"), "2026-12-18")!;
    expect(r.mes).toMatchObject({ de: "2026-12-01", ate: "2026-12-17" });
    expect(r.mes.soma.faturamentoTotal).toBe(17 * 200);
    expect(r.mesAnterior).toMatchObject({ de: "2026-11-01", ate: "2026-11-17" });
    expect(r.variacao).toBe(0);
    expect(r.semana).toMatchObject({ de: "2026-12-11", ate: "2026-12-17" });
    expect(r.semana.soma.salao).toBe(700);
  });

  it("segunda sem lançamento há 8 semanas é folga; dia esquecido conta", () => {
    const lista = periodo("2026-10-01", "2026-12-17", (d) => segunda(d) || d === "2026-12-09");
    const r = resumirVendasDashboard(lista, "2026-12-18")!;
    expect(r.folgas).toEqual([0]);
    expect(r.diasSemLancamento).toEqual(["2026-12-09"]);
  });

  it("loja nova (menos de 8 semanas lançando) não tem folga", () => {
    const r = resumirVendasDashboard(periodo("2026-12-02", "2026-12-17"), "2026-12-18")!;
    expect(r.folgas).toEqual([]);
    expect(r.diasSemLancamento).toEqual(["2026-12-01"]);
  });

  it("dia 1 ainda não tem dia fechado no mês", () => {
    expect(resumirVendasDashboard(periodo("2026-10-01", "2026-11-30"), "2026-12-01")).toBeNull();
  });

  it("dia 31 compara com o último dia do mês anterior mais curto", () => {
    const meio = resumirVendasDashboard(periodo("2027-02-01", "2027-03-31"), "2027-03-31")!;
    expect(meio.mesAnterior).toMatchObject({ de: "2027-02-01", ate: "2027-02-28" });
    expect(meio.variacao).toBeCloseTo(30 / 28 - 1);
  });

  it("sem venda no mês anterior: variação nula", () => {
    expect(resumirVendasDashboard(periodo("2026-12-01", "2026-12-17"), "2026-12-18")!.variacao).toBeNull();
  });
});

describe("serieAcumuladaDoMes", () => {
  it("acumula até ontem, marca folga e dia sem lançamento e vai até o fim do mês", () => {
    const lista = periodo("2026-10-01", "2026-12-17", (d) => segunda(d) || d === "2026-12-09");
    const r = resumirVendasDashboard(lista, "2026-12-18")!;
    const s = serieAcumuladaDoMes(lista, r);
    expect(s).toHaveLength(31);
    expect(s[16].acumulado).toBe(r.mes.soma.faturamentoTotal);
    expect(s[17]).toMatchObject({ situacao: "futuro", acumulado: null });
    expect(s[6]).toMatchObject({ data: "2026-12-07", situacao: "folga" });
    expect(s[8]).toMatchObject({ data: "2026-12-09", situacao: "sem_lancamento", valorDia: null });
    expect(s[16].acumuladoAnterior).toBe(r.mesAnterior.soma.faturamentoTotal);
    expect(s[30].acumuladoAnterior).toBeNull();
  });
});
