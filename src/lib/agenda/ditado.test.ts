import { describe, expect, it } from "vitest";
import { juntarTextoDitado, mensagemErroDitado } from "./ditado";

describe("juntarTextoDitado", () => {
  it("campo vazio recebe a fala com maiúscula", () => {
    expect(juntarTextoDitado("", "pode enviar amanhã")).toBe("Pode enviar amanhã");
  });

  it("acrescenta com espaço ao que já estava escrito", () => {
    expect(juntarTextoDitado("ok", "mas manda às dez")).toBe("ok mas manda às dez");
  });

  it("depois de ponto, começa com maiúscula", () => {
    expect(juntarTextoDitado("Aprovado.", "manda hoje")).toBe("Aprovado. Manda hoje");
  });

  it("fala vazia mantém o campo como estava", () => {
    expect(juntarTextoDitado("texto ", "   ")).toBe("texto ");
  });

  it("limpa espaços repetidos da fala", () => {
    expect(juntarTextoDitado("", "  sim   pode ")).toBe("Sim pode");
  });
});

describe("mensagemErroDitado", () => {
  it("parada pelo próprio usuário não mostra erro", () => {
    expect(mensagemErroDitado("aborted")).toBeNull();
  });

  it("microfone bloqueado explica como liberar", () => {
    expect(mensagemErroDitado("not-allowed")).toMatch(/cadeado/);
  });

  it("erro desconhecido ainda dá saída", () => {
    expect(mensagemErroDitado("qualquer")).toMatch(/digite/);
  });
});
