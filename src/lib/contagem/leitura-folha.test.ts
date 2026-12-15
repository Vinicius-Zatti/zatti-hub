import { describe, expect, it } from "vitest";
import {
  aplicarLeitura,
  casarLeitura,
  interpretarRespostaFolha,
  leituraFolhaLiberada,
  quantidadeDoPapel,
  type LinhaLidaIa,
} from "./leitura-folha";

const itens = [
  { sku: "A", numero: 1, nome: "Coca-Cola Lata 350 ml", unidadeBase: "UN" },
  { sku: "B", numero: 2, nome: "Açúcar refinado", unidadeBase: "KG" },
  { sku: "C1", numero: 3, nome: "Gelo", unidadeBase: "KG" },
  { sku: "C2", numero: 4, nome: "Gelo", unidadeBase: "UN" },
];
const linha = (numero: number, nome: string, quantidade: string, duvida = false, observacao = ""): LinhaLidaIa => ({
  numero,
  nome,
  quantidade,
  observacao,
  duvida,
});
const casar = (...linhas: LinhaLidaIa[]) => casarLeitura({ folhaDeContagem: true, data: "15/12/2026", linhas }, itens);

describe("leitura da folha de contagem", () => {
  it("só a The House; na Adega (teste), só o master", () => {
    const liberada = (organizacaoId: string, role: string) => leituraFolhaLiberada({ organizacaoId, role });
    expect(["operacional", "gestao", "master"].map((r) => liberada("the-house-food-fun", r))).toEqual([true, true, true]);
    expect(["operacional", "gestao", "master"].map((r) => liberada("adega-alemao", r))).toEqual([false, false, true]);
    expect(["operacional", "gestao", "master"].map((r) => liberada("dom-quixote", r))).toEqual([false, false, false]);
  });

  it("entende o número do papel e recusa o ambíguo", () => {
    const ler = (unidade: string, ...textos: string[]) => textos.map((t) => quantidadeDoPapel(t, unidade));
    expect(ler("UN", "12", "3,5", "3.5", "0", "1.250,5", "8 un")).toEqual(["12", "3,5", "3,5", "0", "1250,5", "8"]);
    expect(ler("UN", "1.250", "1,250", "12+3", "-", "2 cx", "", "-4")).toEqual([null, null, null, null, null, null, null]);
    // Folha real da The House (08/12/2026): três casas em quilo são gramas, não milhar.
    expect(ler("KG", "0,960", "7.300", "3,904", "5 kg")).toEqual(["0,96", "7,3", "3,904", "5"]);
    expect(ler("KG", "5 bandejas", "12 porções", "2 un", "5300", "0,180g")).toEqual([null, null, null, null, null]);
  });

  it("o nome manda sobre o número: lista que mudou de ordem não troca item", () => {
    expect(casar(linha(1, "acucar refinado", "7")).lidos).toEqual([{ sku: "B", nome: "Açúcar refinado", quantidade: "7" }]);
  });

  it("nome repetido só casa com o número certo", () => {
    expect(casar(linha(4, "Gelo", "2")).lidos[0].sku).toBe("C2");
    expect(casar(linha(9, "Gelo", "2")).lidos).toEqual([]);
  });

  it("dúvida, item fora da lista e linha lida duas vezes não preenchem", () => {
    const r = casar(
      linha(1, "Coca-Cola Lata 350 ml", "10", true),
      linha(7, "Item de outra folha", "4"),
      linha(2, "Açúcar refinado", "1"),
      linha(2, "Açúcar refinado", "7"),
    );
    expect(r.lidos).toEqual([]);
    expect(r.duvidosos.map((d) => d.lido)).toEqual(["10", "4", "1 e 7"]);
  });

  it("observação e outra embalagem vão para a pessoa decidir; linha em branco nunca vira zero", () => {
    const r = casar(
      linha(1, "Coca-Cola Lata 350 ml", "2", false, "fardos"),
      linha(2, "Açúcar refinado", "", false, "12 porções"),
      linha(3, "Gelo", ""),
    );
    expect(r.lidos).toEqual([]);
    expect(r.duvidosos).toEqual([
      { nome: "Coca-Cola Lata 350 ml", lido: "2", observacao: "fardos" },
      { nome: "Açúcar refinado", lido: "", observacao: "12 porções" },
    ]);
  });

  it("não troca o que já foi digitado ou confirmado", () => {
    const lidos = [
      { sku: "A", nome: "A", quantidade: "5" },
      { sku: "B", nome: "B", quantidade: "3,5" },
      { sku: "C1", nome: "C1", quantidade: "8" },
      { sku: "C2", nome: "C2", quantidade: "0" },
    ];
    expect(aplicarLeitura(lidos, { A: "4", B: "3.5", C2: " " }, { C1: 9 })).toEqual({
      novos: { C2: "0" },
      diferentes: [
        { nome: "A", naTela: "4", lido: "5" },
        { nome: "C1", naTela: "9", lido: "8" },
      ],
    });
  });

  it("duas fotos com valores diferentes para o mesmo item: fica o primeiro e avisa", () => {
    const lidos = [
      { sku: "A", nome: "A", quantidade: "5" },
      { sku: "A", nome: "A", quantidade: "6" },
    ];
    expect(aplicarLeitura(lidos, {}, {})).toEqual({
      novos: { A: "5" },
      diferentes: [{ nome: "A", naTela: "5", lido: "6" }],
    });
  });

  it("resposta fora do esquema vira null", () => {
    expect(interpretarRespostaFolha("oi")).toBeNull();
    expect(interpretarRespostaFolha('{"folha_de_contagem":true,"data":"","linhas":[{"numero":1}]}')).toBeNull();
    expect(interpretarRespostaFolha('{"folha_de_contagem":false,"data":"","linhas":[]}')?.linhas).toEqual([]);
  });
});
