import { describe, expect, it } from "vitest";
import { linhaIncompleta, pendenciasDaNota, pendenciasDasLinhas } from "./pendencias";

const linha = (descricao: string, categoriaId = "a", valor: number | null = 10) => ({ descricao, categoriaId, valor });
const nota = {
  descricao: "Nota",
  dataCompetencia: "2026-12-16",
  linhas: [linha("Carne"), linha("Pão")],
  vencimentos: [{ dataPrevista: "2026-12-20", valor: 20 as number | null }],
  rotuloData: "Data de Pagamento",
};

describe("o que falta para salvar a nota", () => {
  it("nota completa não tem pendência", () => {
    expect(pendenciasDaNota(nota)).toEqual([]);
  });

  it("diz quais itens estão sem Plano de Contas (caso de 16/12)", () => {
    const linhas = [linha("Carne"), linha("Guardanapo", ""), linha("", "")];
    expect(pendenciasDaNota({ ...nota, linhas, vencimentos: [{ dataPrevista: "2026-12-20", valor: 30 }] })).toEqual([
      "Escolher o Plano de Contas: linha 2 (Guardanapo), linha 3",
    ]);
  });

  it("nota com muitos itens resume a lista", () => {
    const linhas = Array.from({ length: 8 }, () => linha("", ""));
    expect(pendenciasDasLinhas(linhas)[0]).toBe("Escolher o Plano de Contas: linha 1, linha 2, linha 3, linha 4, linha 5 e mais 3");
  });

  it("formulário vazio lista os campos, sem repetir o valor do vencimento", () => {
    expect(
      pendenciasDaNota({
        ...nota,
        descricao: " ",
        dataCompetencia: "",
        linhas: [linha("", "", null)],
        vencimentos: [{ dataPrevista: "", valor: 0 }],
      }),
    ).toEqual([
      "Preencher a Descrição",
      "Preencher a Data de Competência",
      "Escolher o Plano de Contas",
      "Informar o valor",
      "Definir o vencimento (Data de Pagamento)",
    ]);
  });

  it("parcela sem data e parcela sem valor", () => {
    const vencimentos = [{ dataPrevista: "2026-12-20", valor: 20 }, { dataPrevista: "", valor: null }];
    expect(pendenciasDaNota({ ...nota, vencimentos })).toEqual([
      "Definir o vencimento (Data de Pagamento) das parcelas 2/2",
      "Informar o valor das parcelas 2/2",
    ]);
  });

  it("diferença entre itens e vencimentos, para menos e para mais", () => {
    expect(pendenciasDaNota({ ...nota, vencimentos: [{ dataPrevista: "2026-12-20", valor: 15 }] })[0]).toContain("R$ 5,00 a menos");
    expect(pendenciasDaNota({ ...nota, vencimentos: [{ dataPrevista: "2026-12-20", valor: 25 }] })[0]).toContain("R$ 5,00 a mais");
  });

  it("linha incompleta é a que fica destacada", () => {
    expect(linhaIncompleta(linha("x"))).toBe(false);
    expect(linhaIncompleta(linha("x", ""))).toBe(true);
    expect(linhaIncompleta(linha("x", "a", 0))).toBe(true);
  });
});
