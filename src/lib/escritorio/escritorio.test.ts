import { describe, expect, it } from "vitest";
import { buscarPorAssunto, montarEscritorio } from "./escritorio";
import { ESTADO } from "./estado";
import { POSICOES, SALAS } from "./estrutura";
import { ARQUETIPOS, OCUPANTES } from "./ocupantes";
import { RESPONSABILIDADES } from "./responsabilidades";

const porId = new Map(POSICOES.map((p) => [p.id, p]));
const salaDe = (id: string) => SALAS.find((s) => s.id === porId.get(id)?.salaId);

describe("estrutura do Time de IA", () => {
  it("toda posição tem sala, responsabilidades e estado, e ids não se repetem", () => {
    expect(porId.size).toBe(POSICOES.length);
    for (const p of POSICOES) {
      expect(salaDe(p.id), p.id).toBeDefined();
      expect(RESPONSABILIDADES[p.id], p.id).toBeDefined();
      expect(ESTADO[p.id], p.id).toBeDefined();
      if (p.reportaA) expect(porId.has(p.reportaA), p.id).toBe(true);
      if (p.arquetipoId) expect(ARQUETIPOS[p.arquetipoId], p.id).toBeDefined();
    }
  });

  it("vaga não tem ocupante nem nível, e situação de alerta exige motivo", () => {
    for (const p of POSICOES) {
      const estado = ESTADO[p.id];
      expect(estado.situacao === "vaga", p.id).toBe(p.ocupanteId === null);
      if (p.ocupanteId === null) expect(estado.nivel, p.id).toBeNull();
      if (estado.situacao === "aguardando-vinicius" || estado.situacao === "com-problema") {
        expect(estado.motivo, p.id).toBeTruthy();
      }
    }
  });

  it.each(["horizzon", "verato", "karol"] as const)("%s não responde a posição de outra empresa", (empresa) => {
    const posicoes = POSICOES.filter((x) => salaDe(x.id)?.empresa === empresa);
    expect(posicoes.length).toBeGreaterThan(0);
    for (const p of posicoes) {
      if (p.reportaA) expect(salaDe(p.reportaA)?.empresa, p.id).toBe(empresa);
    }
  });

  it("vendas da Zatti e vendas do restaurante ficam em times diferentes", () => {
    const { salas } = montarEscritorio();
    const achados = buscarPorAssunto(salas, "vendas").map((p) => p.id);
    expect(achados).toEqual(expect.arrayContaining(["dir-vendas", "vendas-restaurante"]));
    expect(salaDe("dir-vendas")?.grupo).toBe("empresa");
    expect(salaDe("vendas-restaurante")?.grupo).toBe("clientes");
    for (const p of POSICOES.filter((x) => x.reportaA === "autoridade-tecnica")) {
      expect(p.ocupanteId, p.id).toBe("vinicius");
    }
  });

  it("conteúdo do Instagram fica com o Afonso, abaixo do Marketing", () => {
    const { salas } = montarEscritorio();
    expect(buscarPorAssunto(salas, "conteudo").map((p) => p.id)).toContain("conteudo");
    expect(porId.get("conteudo")?.ocupanteId).toBe("afonso");
    expect(porId.get("conteudo")?.reportaA).toBe("marketing");
  });

  it("busca por assunto ignora acento e caixa", () => {
    const { salas } = montarEscritorio();
    expect(buscarPorAssunto(salas, "CONCILIACAO").map((p) => p.id)).toContain("bpo-financeiro");
  });

  // 08/12/2026, Vinícius: "por que o Eliandro não aparece no Escritório?". Posição de agente sem nome
  // próprio (ou com nome genérico) não passa mais.
  it("todo agente tem nome próprio, nunca genérico", () => {
    for (const p of POSICOES.filter((x) => x.ocupanteId)) {
      const o = OCUPANTES[p.ocupanteId!];
      expect(o, p.id).toBeDefined();
      expect(o.nome.trim().length, p.id).toBeGreaterThan(1);
      expect(o.nome, p.id).not.toMatch(/^(agente|usu[aá]rio|ia)/i);
      expect(o.descricao.trim().length, p.id).toBeGreaterThan(10);
    }
    const { salas } = montarEscritorio();
    for (const p of salas.flatMap((s) => s.posicoes).filter((x) => x.ocupanteId)) {
      expect(p.ocupante?.nome, p.id).toBeTruthy();
    }
  });

  it.each([
    ["eliandro", "bpo-execucao"],
    ["financeiro", "bpo-execucao"],
    ["helena", "design"],
    ["ifood", "delivery"],
    ["the house", "cs-th"],
    ["lauro", "vrt-agente"],
    ["bianca", "lv-projetos"],
  ])('"quem cuida de %s" acha %s', (termo, id) => {
    const { salas } = montarEscritorio();
    expect(buscarPorAssunto(salas, termo).map((p) => p.id)).toContain(id);
  });

  it("agentes com comando estão nas salas certas", () => {
    const sala = (oc: string) => salaDe(POSICOES.find((p) => p.ocupanteId === oc)!.id)?.id;
    expect(sala("eliandro")).toBe("clientes");
    expect(sala("bruno-trafego")).toBe("horizzon");
    expect(sala("lauro")).toBe("verato");
    expect(sala("bianca")).toBe("karol");
    expect(sala("anderson")).toBe("produto");
  });
});
