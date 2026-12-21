import { describe, expect, it } from "vitest";
import { idDoDocumento, separarDocumentos } from "./documentos";

const ID = "11111111-2222-4333-8444-555555555555";

describe("documentos do item do painel", () => {
  it("tira as linhas de documento do texto e devolve um botão para cada", () => {
    const r = separarDocumentos(
      `Boleto da Contrei, 526,28.\n\nVence 05/01.\n\nDocumento: [Abrir o boleto](/abrir/documento/${ID})\nDocumento: [Abrir a nota](https://exemplo.com/n.pdf)`,
    );
    expect(r.texto).toBe("Boleto da Contrei, 526,28.\n\nVence 05/01.");
    expect(r.documentos).toEqual([
      { rotulo: "Abrir o boleto", link: `/abrir/documento/${ID}` },
      { rotulo: "Abrir a nota", link: "https://exemplo.com/n.pdf" },
    ]);
  });
  it("contexto sem documento fica igual, com as quebras de linha", () => {
    const texto = "Oi, tudo bem?\nDocumento: segue em anexo\n";
    expect(separarDocumentos(texto)).toEqual({ texto, documentos: [] });
  });
  it("não vira botão: javascript, //outro-site e http", () => {
    for (const link of ["javascript:alert(1)", "//mal.com/a", "http://mal.com"]) {
      expect(separarDocumentos(`Documento: [Abrir](${link})`).documentos).toEqual([]);
    }
  });
  it("documento repetido aparece uma vez", () => {
    const l = `Documento: [Abrir](/abrir/documento/${ID})`;
    expect(separarDocumentos(`${l}\n${l}`).documentos).toHaveLength(1);
  });
  it("só o link de arquivo do Hub tem id", () => {
    expect(idDoDocumento(`/abrir/documento/${ID}`)).toBe(ID);
    expect(idDoDocumento(`/abrir/documento?conta=${ID}`)).toBeNull();
    expect(idDoDocumento(`https://mal.com/abrir/documento/${ID}`)).toBeNull();
  });
});
