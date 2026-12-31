import { describe, expect, it } from "vitest";
import { destinoDoArquivo, EXTENSOES_CAIXA, passagemDaPessoa, pastaDePassagem, tipoPelaExtensao } from "./envio";

const MB = 1024 * 1024;
const arquivo = (name: string, mb: number) => ({ name, size: mb * MB });

describe("envio pela tela da Caixa de Entrada", () => {
  it("escolhe o caminho pelo tamanho e pelo tipo", () => {
    expect(destinoDoArquivo(arquivo("nota.pdf", 3.9))).toBe("junto");
    expect(destinoDoArquivo(arquivo("nota.pdf", 4.4))).toBe("direto");
    expect(destinoDoArquivo(arquivo("FOTO.JPG", 10))).toBe("direto");
    expect(destinoDoArquivo(arquivo("foto.jpg", 14))).toBe("reduzir");
    expect(destinoDoArquivo(arquivo("scan.pdf", 10.1))).toBe("grande");
    expect(destinoDoArquivo(arquivo("IMG_1.HEIC", 2))).toBe("junto");
    expect(destinoDoArquivo(arquivo("IMG_1.HEIC", 5))).toBe("reduzir");
    expect(destinoDoArquivo(arquivo("nfe.xml", 5))).toBe("grande");
  });
  it("aceita HEIC e recusa o que não é nota", () => {
    expect(EXTENSOES_CAIXA.test("IMG_0001.HEIC")).toBe(true);
    expect(tipoPelaExtensao("IMG_0001.HEIC")).toBe("image/jpeg");
    expect(EXTENSOES_CAIXA.test("planilha.xlsx")).toBe(false);
  });
  it("só retira o que a própria pessoa subiu, na unidade aberta", () => {
    const id = "0b9f2f3e-1c55-4a5e-9d0e-2f1f5a7c9b10";
    const c = `${pastaDePassagem("loja-a", "u1")}/${id}`;
    expect(passagemDaPessoa(c, "loja-a", "u1")).toBe(true);
    expect(passagemDaPessoa(c, "loja-b", "u1")).toBe(false);
    expect(passagemDaPessoa(c, "loja-a", "u2")).toBe(false);
    expect(passagemDaPessoa(`passagem/loja-a/u1/../../loja-b/${id}`, "loja-a", "u1")).toBe(false);
    expect(passagemDaPessoa("loja-a/original.pdf", "loja-a", "u1")).toBe(false);
  });
});
