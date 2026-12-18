import { describe, expect, it } from "vitest";
import { errosDeSalvar } from "./aviso-erro-salvar";

describe("errosDeSalvar", () => {
  it("lista só as linhas com erro, com o rótulo do item", () => {
    const r = errosDeSalvar(
      {
        PROBPO001: { tipo: "erro", msg: "Sem permissão para editar Cadastros." },
        BAL001: { tipo: "ok" },
        X: undefined,
        Y: { tipo: "erro" },
      },
      (sku) => (sku === "PROBPO001" ? "barriga de porco (PROBPO001)" : sku),
    );
    expect(r).toEqual([
      { chave: "PROBPO001", item: "barriga de porco (PROBPO001)", msg: "Sem permissão para editar Cadastros." },
      { chave: "Y", item: "Y", msg: "Não foi possível salvar." },
    ]);
  });

  it("sem erro, lista vazia", () => {
    expect(errosDeSalvar({ A: { tipo: "ok" }, B: { tipo: "salvando" } })).toEqual([]);
  });
});
