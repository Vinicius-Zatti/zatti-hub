import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { destinoSeguro } from "@/lib/destino-seguro";
import { middleware } from "../../../middleware";

const getClaims = vi.hoisted(() => vi.fn());
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getClaims } }) }));

const ID = "11111111-2222-4333-8444-555555555555";

describe("Abrir documento sem sessão", () => {
  beforeEach(() => {
    getClaims.mockReset();
  });

  it.each([`/abrir/documento/${ID}`, `/abrir/documento?conta=${ID}`])("%s vai ao login e volta para o mesmo lugar", async (caminho) => {
    getClaims.mockResolvedValue({ data: null });
    const r = await middleware(new NextRequest(`https://hub.exemplo${caminho}`));
    const login = new URL(r.headers.get("location") as string);
    expect(login.pathname).toBe("/login");
    expect(destinoSeguro(login.searchParams.get("voltar"))).toBe(caminho);
  });

  it("com sessão segue direto", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "x" } } });
    const r = await middleware(new NextRequest(`https://hub.exemplo/abrir/documento/${ID}`));
    expect(r.headers.get("location")).toBeNull();
  });
});
