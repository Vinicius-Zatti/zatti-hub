import { describe, expect, it } from "vitest";
import { contasDoPeriodo, periodoValido, type ParcelaPeriodo } from "./alerta-periodo";
import { inicioDaJanela } from "./alerta-diario";

const parcela = (id: string, valor: number, data: string, extra: Partial<ParcelaPeriodo["fin_lancamentos"]> = {}, fatura: string | null = null): ParcelaPeriodo => ({
  id, valor, data_prevista: data, vencimento_documento: 1, fatura_id: fatura,
  fin_lancamentos: { tipo: "despesa", descricao: "Nota", recorrencia_id: null, documento_id: null, fin_contrapartes: { nome: "SPAL" }, fin_empresas: null, fin_documentos: null, ...extra },
});

describe("alerta de período (PED-062)", () => {
  it("valida período curto", () => {
    expect(periodoValido("2026-12-19", "2026-12-21")).toBe(true);
    expect(periodoValido("2026-12-21", "2026-12-19")).toBe(false);
    expect(periodoValido("2026-12-01", "2026-12-21")).toBe(false);
    expect(periodoValido("x", "2026-12-21")).toBe(false);
  });

  it("traz nota de fornecedor com a empresa, desconta baixa e tira fatura e quitada", () => {
    const contas = contasDoPeriodo(
      [
        parcela("a", 1949.59, "2026-12-21", { fin_documentos: { numero: "2026981", descricao: "NF SPAL", fin_empresas: { nome: "Starks" } }, documento_id: "d1" }),
        parcela("b", 100, "2026-12-19"),
        parcela("c", 50, "2026-12-20", {}, "fat1"),
        parcela("d", 80, "2026-12-20", { recorrencia_id: "r1", fin_contrapartes: { nome: "Receita Federal" } }),
      ],
      [{ parcela_id: "b", valor: 100, tipo: "baixa" }],
    );
    expect(contas).toEqual([
      { vencimento: "2026-12-20", contraparte: "Receita Federal", descricao: "Nota", numero: null, saldoCentavos: 8000, empresa: null, recorrente: true },
      { vencimento: "2026-12-21", contraparte: "SPAL", descricao: "NF SPAL", numero: "2026981", saldoCentavos: 194959, empresa: "Starks", recorrente: false },
    ]);
  });

  it("janela do alerta diário: desde válido até 10 dias, senão hoje", () => {
    expect(inicioDaJanela("2026-12-19", "2026-12-21")).toBe("2026-12-19");
    expect(inicioDaJanela(null, "2026-12-21")).toBe("2026-12-21");
    expect(inicioDaJanela("2026-12-22", "2026-12-21")).toBe("2026-12-21");
    expect(inicioDaJanela("2026-11-01", "2026-12-21")).toBe("2026-12-21");
  });
});
