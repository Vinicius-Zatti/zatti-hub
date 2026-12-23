import { createClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { conferirToken, recusaDoToken, tokenAtor } from "@/lib/integracao/token";
import { POST as caixaEntrada } from "@/app/api/financeiro/caixa-entrada/route";
import { ESPERA_REPETICAO_MS, fetchComRepeticao } from "./fetch-repeticao";

const URL_BANCO = "https://exemplo.supabase.co";
const futuro = () => Response.json({ code: "PGRST303", message: "JWT issued at future", details: null, hint: null }, { status: 401 });
const ok = (corpo: unknown) => Response.json(corpo);
const rede = vi.fn<typeof fetch>();

/** Roda a chamada pulando a espera entre as duas tentativas. */
async function rodar<T>(chamada: () => PromiseLike<T>): Promise<T> {
  const promessa = Promise.resolve(chamada());
  await vi.advanceTimersByTimeAsync(ESPERA_REPETICAO_MS * 3);
  return promessa;
}
const banco = () => createClient(URL_BANCO, "chave-de-teste", { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: fetchComRepeticao } });
const pedido = (token = "t".repeat(40)) => new NextRequest("https://hub.teste/api", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: "{}" });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", rede);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", URL_BANCO);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "chave-de-teste");
  vi.spyOn(console, "error").mockImplementation(() => {});
  rede.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("repetição da recusa PGRST303", () => {
  it("leitura recusada pelo relógio é repetida e a tela recebe o dado", async () => {
    rede.mockImplementationOnce(async () => futuro()).mockImplementationOnce(async () => ok([{ id: 1 }]));
    const r = await rodar(() => banco().from("vinculos").select("id"));
    expect(r.error).toBeNull();
    expect(r.data).toEqual([{ id: 1 }]);
    expect(rede).toHaveBeenCalledTimes(2);
  });

  it("repete uma única vez: recusada de novo, devolve o erro", async () => {
    rede.mockImplementation(async () => futuro());
    const r = await rodar(() => banco().from("vinculos").select("id"));
    expect(r.error?.code).toBe("PGRST303");
    expect(rede).toHaveBeenCalledTimes(2);
  });

  it("gravação recusada antes de executar é mandada de novo igual e executa uma vez", async () => {
    let executadas = 0;
    rede.mockImplementationOnce(async () => futuro()).mockImplementation(async () => { executadas++; return new Response(null, { status: 201 }); });
    const r = await rodar(() => banco().from("pedidos").insert({ item: "pão" }));
    expect(r.error).toBeNull();
    expect(executadas).toBe(1);
    expect(rede.mock.calls[1][1]?.body).toBe(rede.mock.calls[0][1]?.body);
    expect(rede.mock.calls[1][1]?.method).toBe("POST");
  });

  it.each([
    ["erro 500", () => Response.json({ code: "XX000", message: "x" }, { status: 500 })],
    ["erro 504", () => new Response("timeout", { status: 504 })],
    ["conflito", () => Response.json({ code: "23505", message: "duplicate" }, { status: 409 })],
    ["token inválido", () => Response.json({ code: "PGRST301", message: "JWSError" }, { status: 401 })],
    ["token vencido", () => Response.json({ code: "PGRST303", message: "JWT expired" }, { status: 401 })],
    ["401 sem JSON", () => new Response("nao", { status: 401 })],
  ])("gravação com %s nunca é repetida", async (_nome, resposta) => {
    rede.mockImplementation(async () => resposta());
    await rodar(() => banco().from("pedidos").insert({ item: "pão" }));
    expect(rede).toHaveBeenCalledTimes(1);
  });

  it("queda de rede numa gravação não é repetida", async () => {
    rede.mockRejectedValue(new TypeError("fetch failed"));
    await rodar(() => banco().from("pedidos").insert({ item: "pão" }));
    expect(rede).toHaveBeenCalledTimes(1);
  });

  it("só vale para a API do banco e para corpo que dá para reenviar", async () => {
    rede.mockImplementation(async () => futuro());
    await rodar(() => fetchComRepeticao(`${URL_BANCO}/auth/v1/user`));
    expect(rede).toHaveBeenCalledTimes(1);
    await rodar(() => fetchComRepeticao(`${URL_BANCO}/rest/v1/x`, { method: "POST", body: new Blob(["a"]) }));
    expect(rede).toHaveBeenCalledTimes(2);
  });
});

describe("token de integração", () => {
  it("token errado de verdade continua 401, sem repetir", async () => {
    rede.mockImplementation(async () => ok(false));
    const r = await rodar(() => recusaDoToken(pedido(), "sefaz"));
    expect(r?.status).toBe(401);
    expect(await r?.json()).toEqual({ erro: "nao_autorizado" });
    expect(rede).toHaveBeenCalledTimes(1);
  });

  it("sem token é 401 sem ir ao banco", async () => {
    expect((await recusaDoToken(pedido("curto"), "sefaz"))?.status).toBe(401);
    expect(rede).not.toHaveBeenCalled();
  });

  it("recusa de relógio uma vez: o token bom passa", async () => {
    rede.mockImplementationOnce(async () => futuro()).mockImplementationOnce(async () => ok(true));
    expect(await rodar(() => recusaDoToken(pedido(), "sefaz"))).toBeNull();
  });

  it("banco falhando é 503, nunca 401", async () => {
    rede.mockImplementation(async () => futuro());
    expect((await rodar(() => recusaDoToken(pedido(), "sefaz")))?.status).toBe(503);
    rede.mockImplementation(async () => Response.json({ code: "XX000", message: "x" }, { status: 500 }));
    expect(await rodar(() => conferirToken(pedido(), "alertas"))).toBe("indisponivel");
  });

  it("token de equipe: ator, 401 e 503 separados", async () => {
    rede.mockImplementation(async () => ok("master-1"));
    expect(await rodar(() => tokenAtor(pedido(), "equipe"))).toEqual({ ator: "master-1" });
    rede.mockImplementation(async () => ok(null));
    expect(await rodar(() => tokenAtor(pedido(), "equipe"))).toEqual({ recusa: "negado" });
    rede.mockImplementation(async () => futuro());
    expect(await rodar(() => tokenAtor(pedido(), "equipe"))).toEqual({ recusa: "indisponivel" });
  });

  it("Caixa de Entrada, que aceita dois tokens: nenhum vale é 401; banco falhando é 503; token bom segue", async () => {
    rede.mockImplementation(async () => ok(false));
    expect((await rodar(() => caixaEntrada(pedido()))).status).toBe(401);
    rede.mockImplementation(async () => futuro());
    expect((await rodar(() => caixaEntrada(pedido()))).status).toBe(503);
    rede.mockImplementation(async () => ok(true));
    expect((await rodar(() => caixaEntrada(pedido()))).status).toBe(400); // passou do token; corpo vazio é entrada inválida
  });
});
