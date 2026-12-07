import { describe, expect, it } from "vitest";
import {
  contarItensDoRascunho,
  escolherRascunho,
  montarDadosServidor,
  textoRascunhoPendente,
  type RascunhoPendente,
} from "./rascunho";
import { rascunhoContagemSchema } from "@/lib/validacao";

const base: RascunhoPendente = {
  dataISO: "2026-12-02",
  setorChave: "sem-setor",
  setorNome: null,
  autorNome: "Regi",
  meu: true,
  itensPreenchidos: 90,
  itensConfirmados: 87,
  totalItens: 149,
  atualizadoEm: "2026-12-02T15:50:00.000Z",
};

describe("rascunho da contagem no servidor", () => {
  it("conta digitado e confirmado sem repetir o mesmo item", () => {
    expect(
      contarItensDoRascunho({ valores: { A: "2", B: " ", C: "1" }, confirmados: { A: 2, D: 0 } }),
    ).toEqual({ preenchidos: 3, confirmados: 2 });
  });

  it("escolhe o rascunho pela versão do servidor, nunca pelo relógio", () => {
    const servidor = { versao: 5 };
    // Leitura falhou: fica o do aparelho.
    expect(escolherRascunho({ versaoServidor: 2 }, { ok: false })).toEqual({ usar: "local", descartarLocal: false });
    // Enviado ou descartado em outro aparelho: o local que já tinha subido some.
    expect(escolherRascunho({ versaoServidor: 3 }, { ok: true, servidor: null })).toEqual({ usar: null, descartarLocal: true });
    // Local antigo, de antes do rascunho no servidor: vale e sobe.
    expect(escolherRascunho({}, { ok: true, servidor: null })).toEqual({ usar: "local", descartarLocal: false });
    // Mesmo ponto do servidor, com digitação sem conexão por cima: vale o local.
    expect(escolherRascunho({ versaoServidor: 5 }, { ok: true, servidor })).toEqual({ usar: "local", descartarLocal: false });
    // Outro aparelho avançou: vale o do servidor.
    expect(escolherRascunho({ versaoServidor: 3 }, { ok: true, servidor })).toEqual({ usar: "servidor", descartarLocal: false });
    expect(escolherRascunho(null, { ok: true, servidor })).toEqual({ usar: "servidor", descartarLocal: false });
    expect(escolherRascunho(null, { ok: true, servidor: null })).toEqual({ usar: null, descartarLocal: false });
  });

  it("nunca troca a contagem mais completa do aparelho pela menor do servidor (X-Tudo 06/12)", () => {
    const conf = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`S${i}`, i]));
    const val = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`S${i}`, String(i)]));
    const servidor = { versao: 53, dados: { valores: val(35), confirmados: conf(34) } };
    // Tablet com os 149 confirmados, preso numa versão antiga depois do conflito: vale o tablet.
    expect(
      escolherRascunho({ versaoServidor: 12, valores: val(149), confirmados: conf(149) }, { ok: true, servidor }),
    ).toEqual({ usar: "local", descartarLocal: false });
    // Aparelho com menos que o servidor: vale o servidor, como antes.
    expect(
      escolherRascunho({ versaoServidor: 12, valores: val(10), confirmados: conf(10) }, { ok: true, servidor }),
    ).toEqual({ usar: "servidor", descartarLocal: false });
    // Lixo no navegador não derruba a escolha.
    expect(
      escolherRascunho({ versaoServidor: 1, valores: { A: 3 as unknown as string }, confirmados: {} }, { ok: true, servidor }),
    ).toEqual({ usar: "servidor", descartarLocal: false });
  });

  it("itens fora da lista da tela vão intactos ao servidor", () => {
    const dados = montarDadosServidor({
      valores: { A: " 2 ", B: "" },
      confirmados: { A: 2 },
      customItens: [],
      motivoReenvio: "",
      grupos: ["CAR"],
      foraDaLista: { valores: { Z: "9" }, confirmados: { Z: 9 } },
    });
    expect(dados.valores).toEqual({ Z: "9", A: "2" });
    expect(dados.confirmados).toEqual({ Z: 9, A: 2 });
    expect(dados.grupos).toEqual(["CAR"]);
  });

  it("aviso diz a data em DD/MM/AAAA, NÃO enviada e o progresso", () => {
    expect(textoRascunhoPendente(base)).toBe(
      "Contagem de 02/12/2026 NÃO enviada - 87 de 149 itens confirmados e 3 digitados sem confirmar.",
    );
    expect(textoRascunhoPendente({ ...base, meu: false, setorNome: "Bar" })).toBe(
      "Regi: contagem de 02/12/2026 (setor Bar) NÃO enviada - 87 de 149 itens confirmados e 3 digitados sem confirmar.",
    );
    expect(textoRascunhoPendente({ ...base, itensConfirmados: 0, itensPreenchidos: 1, totalItens: 70 })).toBe(
      "Contagem de 02/12/2026 NÃO enviada - 0 de 70 itens confirmados e 1 digitado sem confirmar.",
    );
    expect(textoRascunhoPendente({ ...base, totalItens: 0, itensPreenchidos: 1 })).toBe(
      "Contagem de 02/12/2026 NÃO enviada - 1 item digitado.",
    );
  });

  it("validação aceita o rascunho da tela e recusa setor fora do formato", () => {
    const entrada = {
      dataISO: "2026-12-02",
      setorChave: "sem-setor",
      totalItens: 149,
      dados: {
        valores: { CARHAM001: "2,5" },
        confirmados: { CARHAM001: 2.5 },
        customItens: [{ sku: "PENDENTE-gelo-1", nome: "Gelo", unidadeBase: "KG" }],
        motivoReenvio: "",
        grupos: ["CAR"],
      },
    };
    expect(rascunhoContagemSchema.safeParse(entrada).success).toBe(true);
    expect(rascunhoContagemSchema.safeParse({ ...entrada, setorChave: "x; drop" }).success).toBe(false);
    expect(rascunhoContagemSchema.safeParse({ ...entrada, dataISO: "2026-02-31" }).success).toBe(false);
    expect(
      rascunhoContagemSchema.safeParse({ ...entrada, dados: { ...entrada.dados, confirmados: { A: -1 } } }).success,
    ).toBe(false);
  });
});
