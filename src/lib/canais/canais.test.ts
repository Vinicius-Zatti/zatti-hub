import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { chaveCanalSchema, lerRespostaCanais, rotuloCanal } from "@/lib/canais/canais";
import { lerCanais, mudarChaveCanal } from "@/lib/canais/vini";
import { AVISO_VINI_FORA } from "@/lib/operacao/vini";

const canal = (extra: Record<string, unknown> = {}) => ({
  id: "bt-beto",
  cliente: "Betones",
  sigla: "BT",
  pessoa: "Beto",
  tipo: "privado",
  nome: "privado do Beto",
  secao: "clientes",
  atende: "Vini e Eliandro (financeiro)",
  ler: true,
  guardar: false,
  guardarPadrao: false,
  quarentenaTheHouse: false,
  situacao: "ativo",
  ultimaMensagemEm: "2026-12-07T12:58:00.000Z",
  outrasGuardas: [],
  ...extra,
});

describe("leitura do quadro de canais", () => {
  it("lê o canal no contrato", () => {
    const r = lerRespostaCanais({ canais: [canal()] });
    expect(r?.ignorados).toBe(0);
    expect(r?.canais[0]).toMatchObject({ id: "bt-beto", ler: true, guardar: false, tipo: "privado", situacao: "ativo" });
  });

  it("canal malformado sai e é contado, sem derrubar o quadro", () => {
    const r = lerRespostaCanais({ canais: [canal(), canal({ ler: "sim" }), canal({ id: "ID COM ESPACO" }), null] });
    expect(r?.canais).toHaveLength(1);
    expect(r?.ignorados).toBe(3);
  });

  it("data inválida vira sem data; situação desconhecida vira ativo", () => {
    const r = lerRespostaCanais({ canais: [canal({ ultimaMensagemEm: "ontem", situacao: "xyz" })] });
    expect(r?.canais[0].ultimaMensagemEm).toBeNull();
    expect(r?.canais[0].situacao).toBe("ativo");
  });

  it("canal inativo (pessoa saiu do cliente) chega como inativo", () => {
    const r = lerRespostaCanais({ canais: [canal({ situacao: "inativo" })] });
    expect(r?.canais[0].situacao).toBe("inativo");
  });

  it("resposta sem lista não é aceita", () => {
    expect(lerRespostaCanais({ itens: [] })).toBeNull();
    expect(lerRespostaCanais(null)).toBeNull();
  });
});

describe("rótulo da coluna Canal", () => {
  it("dois grupos com a mesma pessoa aparecem com nomes diferentes (Visconde, 14/12/2026)", () => {
    const grupo = (nome: string) => rotuloCanal({ nome, pessoa: "Davide", tipo: "grupo" });
    expect(grupo("grupo Visconde | Consultoria")).toEqual({ titulo: "grupo Visconde | Consultoria", detalhe: "Grupo · Davide" });
    expect(grupo("grupo Visconde | Financeiro").titulo).toBe("grupo Visconde | Financeiro");
  });

  it("não repete a pessoa quando o nome já a traz, nem quando não há pessoa", () => {
    expect(rotuloCanal({ nome: "privado do Beto", pessoa: "Beto", tipo: "privado" })).toEqual({ titulo: "privado do Beto", detalhe: "Privado" });
    expect(rotuloCanal({ nome: "grupo X", pessoa: "", tipo: "grupo" }).detalhe).toBe("Grupo");
  });
});

describe("entrada da chave", () => {
  it("aceita só ler ou guardar, com valor booleano e id do cadastro", () => {
    expect(chaveCanalSchema.safeParse({ id: "bt-beto", campo: "guardar", valor: true }).success).toBe(true);
    expect(chaveCanalSchema.safeParse({ id: "bt-beto", campo: "apagar", valor: true }).success).toBe(false);
    expect(chaveCanalSchema.safeParse({ id: "bt-beto", campo: "ler", valor: "true" }).success).toBe(false);
    expect(chaveCanalSchema.safeParse({ id: "../x", campo: "ler", valor: true }).success).toBe(false);
    expect(chaveCanalSchema.safeParse({ id: "bt-beto", campo: "ler", valor: true, destino: "5511" }).success).toBe(false);
  });
});

describe("cliente do Vini para o quadro", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const resposta = (status: number, corpo: unknown) =>
    new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.VINI_URL = "https://vini.exemplo";
    process.env.ZATTI_HUB_OPERACAO_TOKEN = "tok";
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete process.env.VINI_URL;
    delete process.env.ZATTI_HUB_OPERACAO_TOKEN;
  });

  it("lê com o token do Hub, sem cache", async () => {
    fetchMock.mockResolvedValue(resposta(200, { canais: [canal()] }));
    const r = await lerCanais();
    expect(r.ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://vini.exemplo/zatti-hub/canais");
    expect(init).toMatchObject({ method: "GET", cache: "no-store", redirect: "manual" });
    expect(init.headers["x-envio-token"]).toBe("tok");
  });

  it("Vini fora do ar avisa sem quebrar", async () => {
    fetchMock.mockResolvedValue(resposta(500, {}));
    expect(await lerCanais()).toEqual({ ok: false, mensagem: AVISO_VINI_FORA });
  });

  it("muda a chave pela rota do quadro e repassa a recusa do Vini", async () => {
    fetchMock.mockResolvedValueOnce(resposta(200, { ok: true }));
    expect(await mudarChaveCanal({ id: "bt-beto", campo: "guardar", valor: true })).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://vini.exemplo/zatti-hub/canais/chave");
    expect(JSON.parse(init.body)).toEqual({ id: "bt-beto", campo: "guardar", valor: true });
    fetchMock.mockResolvedValueOnce(resposta(404, { ok: false, erro: "Canal não encontrado. Recarregue o quadro." }));
    expect(await mudarChaveCanal({ id: "x-y", campo: "ler", valor: false })).toEqual({
      ok: false,
      mensagem: "Canal não encontrado. Recarregue o quadro.",
    });
  });
});

