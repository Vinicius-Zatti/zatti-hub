import { describe, expect, it } from "vitest";
import type { EntradaCaixa } from "@/lib/banco/caixa-entrada";
import { combinaBusca } from "./busca-lancamentos";
import { itensAchados, itensPesquisaveis, textoBuscaEntrada } from "./busca-caixa-entrada";

const PLANOS: Record<string, string> = { emb: "Compras de embalagens", prot: "Custo com proteínas" };
const entrada = {
  id: "1",
  canal: "email",
  remetente: "fornecedor@exemplo.com",
  nomeArquivo: "danfe-438112.pdf",
  mime: "application/pdf",
  situacao: "lido",
  erroCodigo: null,
  documentoId: null,
  lancamentoId: null,
  descarteMotivo: null,
  recebidoEm: "2026-12-16T15:00:00Z",
  extracao: {
    tipoDocumento: "nota_fiscal",
    contraparteNome: "Açougue São João",
    contraparteDocumento: "12345678000190",
    numero: "438112",
    dataEmissao: "2026-12-15",
    valorTotalCentavos: 125000,
    vencimentos: [{ data: "2026-12-30", valorCentavos: 125000 }],
    itens: [
      { descricao: "COPO DE VIDRO 300ML", valorCentavos: 5000, planoContasCodigo: "emb" },
      { descricao: "PICANHA KG", valorCentavos: 119000, planoContasCodigo: "prot" },
      { descricao: "LUVA LATEX", valorCentavos: 1000, planoContasCodigo: null },
    ],
    fonte: "ia",
    observacao: null,
    sugestao: { linhas: [], vencimentos: [] },
    contraparteId: null,
  },
} as unknown as EntradaCaixa;
const itens = itensPesquisaveis(entrada, (id) => PLANOS[id] ?? null);
const texto = textoBuscaEntrada(entrada, ["E-mail", "Lido"], itens);

describe("busca da Caixa de Entrada", () => {
  it.each(["acougue", "438112", "12.345.678/0001-90", "12345678000190", "1.250,00", "30/12/2026", "15/12", "danfe", "e-mail", "picanha", "copo embalagens", "proteinas", "sem plano de contas"])(
    "acha por %s",
    (termo) => expect(combinaBusca(texto, termo)).toBe(true),
  );
  it("não acha o que não está no documento", () => {
    expect(combinaBusca(texto, "refrigerante")).toBe(false);
    expect(combinaBusca(texto, "copo refrigerante")).toBe(false);
  });
  it("documento ainda sem leitura é achado pelo arquivo", () => {
    const semLeitura = { ...entrada, extracao: null };
    expect(combinaBusca(textoBuscaEntrada(semLeitura, ["E-mail"], itensPesquisaveis(semLeitura, () => null)), "danfe")).toBe(true);
  });
  it("mostra o item que explica o resultado", () => {
    expect(itensAchados(itens, "copo embalagens")).toEqual(["COPO DE VIDRO 300ML - Compras de embalagens - R$ 50,00"]);
    expect(itensAchados(itens, "sem plano")).toEqual(["LUVA LATEX - Sem Plano de Contas - R$ 10,00"]);
    expect(itensAchados(itens, "acougue")).toEqual([]);
    expect(itensAchados(itens, "")).toEqual([]);
  });
});
