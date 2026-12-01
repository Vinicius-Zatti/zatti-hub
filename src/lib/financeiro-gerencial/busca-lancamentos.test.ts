import { describe, expect, it } from "vitest";
import { combinaBusca, textoBuscaLancamento } from "./busca-lancamentos";
import type { Lancamento, Parcela } from "./tipos";

const parcela: Parcela = {
  id: "p1",
  lancamentoId: "l1",
  numero: 2,
  totalParcelas: 3,
  valor: 1250.5,
  dataPrevista: "2026-12-15",
  contaFinanceiraId: "c1",
  status: "aberto",
  valorBaixado: 0,
};

const lancamento: Lancamento = {
  id: "l1",
  tipo: "despesa",
  categoriaId: "cat",
  categoriaNome: "Insumos",
  descricao: "Concreto usinado",
  dataCompetencia: "2026-11-28",
  contaFinanceiraId: null,
  observacao: "entrega na obra",
  origem: "comum",
  recorrenciaId: null,
  criadoPorNome: "Vinícius",
  criadoEm: "",
  parcelas: [parcela],
  documentoId: "d1",
  documentoNumero: "4521",
  contraparteId: "f1",
  contraparteNome: "Betones Concreto Ltda",
  contraparteDocumento: "12345678000199",
};

const texto = textoBuscaLancamento(lancamento, parcela, (id) => (id === "c1" ? "Sicredi" : null));
const acha = (termo: string) => combinaBusca(texto, termo);

describe("busca de Despesas e Receitas", () => {
  it("acha pelo fornecedor, sem acento e sem maiúscula", () => {
    expect(acha("betones")).toBe(true);
  });

  it("acha pelo CNPJ com ou sem pontuação", () => {
    expect(acha("12345678000199")).toBe(true);
    expect(acha("12.345.678/0001-99")).toBe(true);
  });

  it("acha pelo número da nota, valor, datas, conta, status, parcela e observação", () => {
    for (const termo of ["4521", "1.250,50", "15/12/2026", "28/11/2026", "sicredi", "em aberto", "2/3", "obra", "vinicius"]) {
      expect(acha(termo), termo).toBe(true);
    }
  });

  it("continua achando pela descrição e pelo Plano de Contas", () => {
    expect(acha("concreto")).toBe(true);
    expect(acha("insumos")).toBe(true);
  });

  it("várias palavras: todas precisam aparecer, em qualquer campo", () => {
    expect(acha("betones 15/12")).toBe(true);
    expect(acha("betones aluguel")).toBe(false);
  });

  it("busca vazia acha tudo", () => {
    expect(acha("   ")).toBe(true);
  });
});
