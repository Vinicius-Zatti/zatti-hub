import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));

import { linhasDaContagemLegada } from "./estoque";
import type { Produto } from "@/lib/types";

describe("envio legado da contagem: lote com colunas iguais", () => {
  it("item avulso e item do cadastro saem com as mesmas colunas (X-Tudo 06/12)", () => {
    const produto = { sku: "CAR-001", grupo: "CAR", nome: "Carne", unidadeBase: "KG", precoUnitario: 10 } as unknown as Produto;
    const linhas = linhasDaContagemLegada(
      "c1",
      [
        { sku: "CAR-001", quantidade: 2 },
        { sku: "PENDENTE-pao-1", quantidade: 5, nomeAvulso: "Pão", unidadeAvulso: "UN" },
      ],
      new Map([["CAR-001", produto]]),
    );
    const [cadastro, avulso] = linhas;
    expect(Object.keys(cadastro).sort()).toEqual(Object.keys(avulso).sort());
    expect(cadastro.avulso).toBe(false);
    expect(avulso.avulso).toBe(true);
    expect(avulso.grupo).toBe("");
    expect(cadastro.total).toBe(20);
    for (const linha of linhas) {
      for (const coluna of ["grupo", "nome", "unidade_base", "alerta", "avulso"] as const) {
        expect(linha[coluna]).not.toBeNull();
        expect(linha[coluna]).not.toBeUndefined();
      }
    }
  });
});
