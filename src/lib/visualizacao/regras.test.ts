import { describe, expect, it } from "vitest";
import { caminhoSeguro, deveAmpliarJanela, ehComputador, lerModo, tamanhoJanelaPc } from "./regras";

const UA_WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const UA_ANDROID =
  "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const UA_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const UA_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

describe("lerModo", () => {
  it("sem escolha salva, o padrão é PC", () => {
    expect(lerModo(null)).toBe("pc");
    expect(lerModo("qualquer")).toBe("pc");
    expect(lerModo("celular")).toBe("celular");
  });
});

describe("ehComputador", () => {
  it("Windows com mouse é computador", () => {
    expect(ehComputador(UA_WINDOWS, 0, true)).toBe(true);
  });
  it("Windows com tela de toque e mouse continua computador", () => {
    expect(ehComputador(UA_WINDOWS, 10, true)).toBe(true);
  });
  it("celular nunca é computador, mesmo com mouse ligado", () => {
    expect(ehComputador(UA_ANDROID, 5, true)).toBe(false);
    expect(ehComputador(UA_IPHONE, 5, false)).toBe(false);
  });
  it("iPad (se apresenta como Mac, com toque) não é computador; Mac é", () => {
    expect(ehComputador(UA_MAC, 5, true)).toBe(false);
    expect(ehComputador(UA_MAC, 0, true)).toBe(true);
  });
  it("sem ponteiro fino não é computador", () => {
    expect(ehComputador(UA_WINDOWS, 10, false)).toBe(false);
  });
});

describe("deveAmpliarJanela", () => {
  const base = { computador: true, instalado: true, modo: "pc" as const, larguraJanela: 516 };
  it("caso real de 11/12: app instalado no PC com janela de 516 px", () => {
    expect(deveAmpliarJanela(base)).toBe(true);
  });
  it("não mexe com janela já larga, no navegador comum, no modo celular ou no celular", () => {
    expect(deveAmpliarJanela({ ...base, larguraJanela: 1024 })).toBe(false);
    expect(deveAmpliarJanela({ ...base, instalado: false })).toBe(false);
    expect(deveAmpliarJanela({ ...base, modo: "celular" })).toBe(false);
    expect(deveAmpliarJanela({ ...base, computador: false })).toBe(false);
  });
});

describe("tamanhoJanelaPc", () => {
  it("cabe na tela de 1366 x 728 do notebook e fica na posição dela", () => {
    expect(tamanhoJanelaPc({ largura: 1366, altura: 728, esquerda: 0, topo: 0 })).toEqual({
      largura: 1366,
      altura: 728,
      esquerda: 0,
      topo: 0,
    });
  });
  it("centraliza no monitor de 1920 x 1032 à esquerda", () => {
    expect(tamanhoJanelaPc({ largura: 1920, altura: 1032, esquerda: -1920, topo: -37 })).toEqual({
      largura: 1366,
      altura: 900,
      esquerda: -1920 + 277,
      topo: -37 + 66,
    });
  });
});

describe("caminhoSeguro", () => {
  it("aceita só caminho do próprio app", () => {
    expect(caminhoSeguro("/estoque?aba=1")).toBe("/estoque?aba=1");
    expect(caminhoSeguro("//site.com")).toBe("/");
    expect(caminhoSeguro("https://site.com")).toBe("/");
    expect(caminhoSeguro(null)).toBe("/");
  });
});
