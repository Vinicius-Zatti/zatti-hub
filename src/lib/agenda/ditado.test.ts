import { describe, expect, it } from "vitest";
import { falhaDoDitado, juntarTextoDitado, passosLiberarMicrofone } from "./ditado";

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

const IPHONE_APP = { plataforma: "ios", instalado: true } as const;
const ANDROID_APP = { plataforma: "android", instalado: true } as const;
const COMPUTADOR = { plataforma: "computador", instalado: false } as const;

describe("falhaDoDitado", () => {
  it("parada pelo próprio usuário não mostra erro", () => {
    expect(falhaDoDitado("aborted", IPHONE_APP)).toBeNull();
  });

  it("bloqueado no app do iPhone: teclado, pedir de novo e passo sem cadeado, que lá não existe", () => {
    const f = falhaDoDitado("not-allowed", IPHONE_APP);
    expect(f).toMatchObject({ usarTeclado: true, podePedirDeNovo: true });
    expect(f?.passos.join(" ")).toMatch(/Feche o Zatti Hub/);
    expect(f?.passos.join(" ")).toMatch(/Ajustes do iPhone > Apps > Safari > Microfone/);
    expect(f?.passos.join(" ")).not.toMatch(/endereço/);
  });

  it("ditado desligado no iPhone aponta o ajuste do teclado", () => {
    expect(falhaDoDitado("service-not-allowed", IPHONE_APP)?.passos[0]).toMatch(/Ativar Ditado/);
  });

  it("microfone aberto sem fala (iOS 27) oferece o teclado, sem culpar a permissão", () => {
    expect(falhaDoDitado("surdo", IPHONE_APP)).toMatchObject({ usarTeclado: true, podePedirDeNovo: false, passos: [] });
  });

  it("Android manda ao Chrome; computador não oferece teclado", () => {
    expect(passosLiberarMicrofone(ANDROID_APP)[0]).toMatch(/Chrome/);
    expect(falhaDoDitado("not-allowed", COMPUTADOR)?.usarTeclado).toBe(false);
    expect(falhaDoDitado("service-not-allowed", COMPUTADOR)?.texto).toMatch(/bloqueado/);
  });

  it("erro desconhecido ainda dá saída", () => {
    expect(falhaDoDitado("qualquer", COMPUTADOR)?.texto).toMatch(/digite/);
  });
});
