import { describe, expect, it } from "vitest";
import { observacaoComPrevisto, OBS_VENCIMENTO_PREVISTO, rotuloCondicao, vencimentoPrevisto } from "./prazo-fornecedor";

describe("vencimentoPrevisto (BRF, 01/12/2026)", () => {
  it("emissão 23/11 + 7 dias = 30/11 (o dia em que o Beto pagou)", () => {
    expect(vencimentoPrevisto("2026-11-23", 7)).toBe("2026-11-30");
  });
  it("vira o mês e o ano", () => {
    expect(vencimentoPrevisto("2026-11-30", 7)).toBe("2026-12-07");
    expect(vencimentoPrevisto("2026-12-28", 10)).toBe("2027-01-07");
  });
  it("cai no fim de semana e fica assim (sem ajuste de dia útil)", () => {
    expect(vencimentoPrevisto("2026-11-28", 7)).toBe("2026-12-05");
  });
  it("zero dias é à vista, na emissão", () => {
    expect(vencimentoPrevisto("2026-11-23", 0)).toBe("2026-11-23");
  });
  it("sem emissão ou sem prazo não prevê", () => {
    expect(vencimentoPrevisto(null, 7)).toBeNull();
    expect(vencimentoPrevisto("2026-11-23", null)).toBeNull();
    expect(vencimentoPrevisto("2026-11-23", 181)).toBeNull();
    expect(vencimentoPrevisto("23/11/2026", 7)).toBeNull();
  });
});

describe("rótulo e observação", () => {
  it("mostra prazo e forma", () => {
    expect(rotuloCondicao(7, "boleto")).toBe("7 dias, boleto");
    expect(rotuloCondicao(0, "pix")).toBe("à vista, pix");
    expect(rotuloCondicao(null, null)).toBe("sem prazo cadastrado");
  });
  it("acrescenta o aviso uma vez só", () => {
    expect(observacaoComPrevisto("")).toBe(OBS_VENCIMENTO_PREVISTO);
    expect(observacaoComPrevisto("Nota da BRF")).toBe(`Nota da BRF ${OBS_VENCIMENTO_PREVISTO}`);
    expect(observacaoComPrevisto(`x ${OBS_VENCIMENTO_PREVISTO}`)).toBe(`x ${OBS_VENCIMENTO_PREVISTO}`);
  });
});
