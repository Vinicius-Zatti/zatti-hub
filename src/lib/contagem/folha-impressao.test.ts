import { describe, expect, it } from "vitest";
import { contarEm, gruposDosSemPosicao, montarSecoesFolha } from "./folha-impressao";

const item = (sku: string, grupo: string) => ({
  sku,
  nome: `Item ${sku}`,
  grupo,
  unidadeBase: "UN",
  posicao: null,
  precoUnitario: 9.9,
});

describe("folha de contagem para imprimir", () => {
  it("mantém a ordem da tela: com posição, grupos sem posição e avulsos", () => {
    const secoes = montarSecoesFolha({
      comPosicao: [item("B2", "BEB"), item("A1", "PRO")],
      semPosicao: [item("L1", "LIM"), item("P1", "PRO"), item("X1", "XYZ"), item("P2", "PRO")],
      avulsos: [item("PENDENTE-gelo", "CUSTOM")],
    });
    expect(secoes.map((s) => [s.titulo, s.itens.map((i) => i.sku)])).toEqual([
      ["Ordem de contagem", ["B2", "A1"]],
      ["Proteínas", ["P1", "P2"]],
      ["Limpeza", ["L1"]],
      ["XYZ", ["X1"]],
      ["Itens adicionados", ["PENDENTE-gelo"]],
    ]);
  });

  it("numera a folha inteira em sequência, passando de um grupo para o outro", () => {
    const secoes = montarSecoesFolha({
      comPosicao: [item("A", "PRO"), item("B", "PRO")],
      semPosicao: [item("C", "LIM")],
      avulsos: [item("D", "CUSTOM")],
    });
    expect(secoes.flatMap((s) => s.itens.map((i) => i.numero))).toEqual([1, 2, 3, 4]);
  });

  it("leva só nome e unidade: nada de preço nem quantidade", () => {
    const [secao] = montarSecoesFolha({ comPosicao: [item("A1", "PRO")], semPosicao: [], avulsos: [] });
    expect(secao.itens[0]).toEqual({ sku: "A1", nome: "Item A1", unidadeBase: "UN", numero: 1 });
  });

  it("escreve a unidade por extenso e mantém a que não conhece", () => {
    expect(["KG", "UN", "LT", "CX"].map(contarEm)).toEqual(["kg", "unidade", "litro", "CX"]);
  });

  it("não cria seção vazia", () => {
    expect(montarSecoesFolha({ comPosicao: [], semPosicao: [], avulsos: [] })).toEqual([]);
    expect(gruposDosSemPosicao([])).toEqual([]);
  });
});
