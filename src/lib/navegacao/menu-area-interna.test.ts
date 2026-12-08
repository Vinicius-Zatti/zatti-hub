import { describe, expect, it } from "vitest";
import { cabecalhoDoModulo } from "./abas";
import { buscarEntradas, montarEntradasBusca } from "./busca";
import { escolherAtalhosAreaInterna, montarMenuAreaInterna, SINONIMOS_AREA_INTERNA } from "./menu-area-interna";
import { moduloAtivo } from "./tipos";

const menu = montarMenuAreaInterna();
const entradas = montarEntradasBusca(menu, [], SINONIMOS_AREA_INTERNA);
const primeiro = (termo: string) => buscarEntradas(entradas, termo)[0]?.href;

describe("menu da área do Vinícius (08/12/2026)", () => {
  it("nome único: Escritório, nunca Time de IA", () => {
    const rotulos = menu.map((item) => item.label);
    expect(rotulos).toContain("Escritório");
    expect(rotulos).not.toContain("Time de IA");
  });

  it("três grupos, na ordem do dia a dia", () => {
    expect([...new Set(menu.map((item) => item.grupo))]).toEqual([
      "Dia a dia",
      "Clientes e vendas",
      "Time e configuração",
    ]);
  });

  it("nenhum módulo abre sanfona: o menu cabe sem rolar", () => {
    expect(menu.every((item) => !item.sections || item.linkDireto)).toBe(true);
  });

  it("módulo ativo pelo caminho mais específico", () => {
    expect(moduloAtivo(menu, "/escritorio")).toBe("Escritório");
    expect(moduloAtivo(menu, "/escritorio/canais")).toBe("Clientes");
    expect(moduloAtivo(menu, "/escritorio/clientes/abc/reunioes")).toBe("Clientes");
    expect(moduloAtivo(menu, "/escritorio/comercial/abc")).toBe("Comercial");
    expect(moduloAtivo(menu, "/escritorio/instagram")).toBe("Conteúdo");
    expect(moduloAtivo(menu, "/escritorio/operacao")).toBe("Operação");
    expect(moduloAtivo(menu, "/agenda/semana")).toBe("Agenda");
  });

  it("abas de cima mostram só as telas do módulo atual", () => {
    expect(cabecalhoDoModulo(menu, "/escritorio/canais")?.abas.map((a) => a.label)).toEqual(["Clientes", "Canais"]);
    expect(cabecalhoDoModulo(menu, "/escritorio")?.abas).toEqual([]);
    expect(cabecalhoDoModulo(menu, "/escritorio")?.titulo).toBe("Escritório");
  });

  it("busca acha pelo nome e pelo jeito dele falar", () => {
    expect(primeiro("escritorio")).toBe("/escritorio");
    expect(primeiro("time de ia")).toBe("/escritorio");
    expect(primeiro("canais")).toBe("/escritorio/canais");
    expect(primeiro("guarda arquivos")).toBe("/escritorio/canais");
    expect(primeiro("financeiro")).toBe("/escritorio");
    expect(primeiro("SQL")).toBe("/agenda/painel");
    expect(primeiro("prospecção")).toBe("/escritorio/comercial/prospeccao-fria");
    expect(primeiro("usuarios")).toBe("/acessos/usuarios");
  });

  it("sem termo, a busca sugere as telas (não há atalho de ação)", () => {
    expect(buscarEntradas(entradas, "").length).toBeGreaterThan(5);
  });

  it("barra do celular: Início, Agenda, Operação e Clientes", () => {
    expect(escolherAtalhosAreaInterna(menu).map((a) => a.label)).toEqual(["Início", "Agenda", "Operação", "Clientes"]);
  });
});
