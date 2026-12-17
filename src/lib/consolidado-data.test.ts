import { describe, expect, it } from "vitest";
import {
  bloqueioDataLancamento,
  bloqueioTrocaDataConsolidado,
  janelaLancamento,
  podeTrocarDataLancada,
} from "./consolidado-data";

const HOJE = "2026-12-17";
const ABERTO = new Set<string>();

describe("data de um lançamento novo", () => {
  it.each(["gestao", "operacional"] as const)("%s lança hoje ou dia anterior, desde o mês anterior", (role) => {
    const janela = janelaLancamento(role, HOJE, ABERTO);
    expect(janela).toEqual({ de: "2026-11-01", ate: HOJE });
    expect(bloqueioDataLancamento(janela, HOJE)).toBeNull();
    expect(bloqueioDataLancamento(janela, "2026-12-15")).toBeNull();
    expect(bloqueioDataLancamento(janela, "2026-11-01")).toBeNull();
    expect(bloqueioDataLancamento(janela, "2026-10-31")).toMatch(/a partir de 01\/11\/2026/);
  });

  it("mês anterior fechado: só o mês corrente", () => {
    expect(janelaLancamento("gestao", HOJE, new Set(["2026-11"])).de).toBe("2026-12-01");
  });

  it("mês corrente já fechado: só o dia de hoje", () => {
    expect(janelaLancamento("operacional", HOJE, new Set(["2026-12"]))).toEqual({ de: HOJE, ate: HOJE });
  });

  it("virada do ano: em 01/01 dá para lançar 31/12", () => {
    const janela = janelaLancamento("operacional", "2027-01-01", ABERTO);
    expect(bloqueioDataLancamento(janela, "2026-12-31")).toBeNull();
  });

  it("master lança qualquer data passada, mesmo com mês fechado", () => {
    const janela = janelaLancamento("master", HOJE, new Set(["2026-11", "2026-12"]));
    expect(bloqueioDataLancamento(janela, "2026-07-01")).toBeNull();
  });

  it.each(["master", "gestao", "operacional"] as const)("data futura é proibida para %s", (role) => {
    expect(bloqueioDataLancamento(janelaLancamento(role, HOJE, ABERTO), "2026-12-18")).toMatch(/ainda não chegou/);
  });
});

describe("troca de data de um dia já lançado", () => {
  it("só o master troca", () => {
    expect(podeTrocarDataLancada("master")).toBe(true);
    expect(podeTrocarDataLancada("gestao")).toBe(false);
    expect(podeTrocarDataLancada("operacional")).toBe(false);
    expect(bloqueioTrocaDataConsolidado("master", "2026-11-06", "2026-11-05", HOJE)).toBeNull();
    expect(bloqueioTrocaDataConsolidado("gestao", "2026-11-06", "2026-11-05", HOJE)).toMatch(/não pode ser trocada/);
    expect(bloqueioTrocaDataConsolidado("operacional", "2026-11-06", "2026-11-05", HOJE)).not.toBeNull();
  });

  it("gestão edita sem trocar a data, como hoje", () => {
    expect(bloqueioTrocaDataConsolidado("gestao", "2026-11-06", "2026-11-06", HOJE)).toBeNull();
  });

  it("nem o master troca para data futura", () => {
    expect(bloqueioTrocaDataConsolidado("master", "2026-12-17", "2026-12-18", HOJE)).toMatch(/ainda não chegou/);
  });
});
