import { describe, expect, it } from "vitest";
import { dataIsoValida, destinoSeguro } from "./destino-seguro";

describe("destino depois do login", () => {
  it("aceita caminho interno com busca", () => {
    expect(destinoSeguro("/abrir/contas?u=abc&d=2026-12-15")).toBe("/abrir/contas?u=abc&d=2026-12-15");
  });
  it("recusa outro site, barra invertida, quebra de linha e o próprio login", () => {
    for (const v of ["//mal.com", "/\\mal.com", "https://mal.com", "/a\\b", "/a\nb", "/login", "/login?voltar=/x", "", null, undefined, "/" + "a".repeat(600)]) {
      expect(destinoSeguro(v)).toBeNull();
    }
  });
  it("data só no formato e no calendário", () => {
    expect(dataIsoValida("2026-12-15")).toBe("2026-12-15");
    expect(dataIsoValida("2026-02-30")).toBeNull();
    expect(dataIsoValida("15/12/2026")).toBeNull();
    expect(dataIsoValida(null)).toBeNull();
  });
});
