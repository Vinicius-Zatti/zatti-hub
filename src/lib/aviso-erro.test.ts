import { describe, expect, it, vi } from "vitest";
import { avisarErro, montarAvisoErro } from "./aviso-erro";
import { ErroPublico } from "./erros";

describe("aviso de erro de produção", () => {
  it("monta o aviso com rota-modelo, mensagem curta e código do log", () => {
    const e = Object.assign(new Error("falhou\n  ao ler"), { digest: "123456" });
    expect(montarAvisoErro("zatti-hub", e, "/garante/execucao/[id]", "render")).toEqual({
      app: "zatti-hub", rota: "/garante/execucao/[id]", mensagem: "falhou ao ler", tipo: "render", codigo: "123456",
    });
    expect(montarAvisoErro("zatti-hub", new Error("x".repeat(400)), "/r")?.mensagem).toHaveLength(240);
  });

  it("erro de negócio e sinais do Next não avisam", () => {
    expect(montarAvisoErro("zatti-hub", new ErroPublico("Preencha o valor."), "/r")).toBeNull();
    expect(montarAvisoErro("zatti-hub", Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/login;307;" }), "/r")).toBeNull();
    expect(montarAvisoErro("zatti-hub", Object.assign(new Error("x"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" }), "/r")).toBeNull();
  });

  it("manda ao Vini com o token próprio e nunca lança", async () => {
    const enviar = vi.fn().mockResolvedValue(new Response("{}"));
    const aviso = montarAvisoErro("zatti-hub", new Error("caiu"), "/r");
    await avisarErro(aviso, { VINI_ERROS_URL: "https://vini.exemplo/", VINI_ERROS_TOKEN: "t" }, enviar);
    expect(enviar).toHaveBeenCalledOnce();
    const [url, op] = enviar.mock.calls[0];
    expect(url).toBe("https://vini.exemplo/apps/erro");
    expect(op.headers["x-envio-token"]).toBe("t");
    expect(JSON.parse(op.body).mensagem).toBe("caiu");
    await expect(avisarErro(aviso, { VINI_ERROS_URL: "https://v", VINI_ERROS_TOKEN: "t" }, vi.fn().mockRejectedValue(new Error("rede")))).resolves.toBeUndefined();
  });

  it("sem endereço ou token não faz nada", async () => {
    const enviar = vi.fn();
    await avisarErro(montarAvisoErro("zatti-hub", new Error("x"), "/r"), {}, enviar);
    expect(enviar).not.toHaveBeenCalled();
  });
});
