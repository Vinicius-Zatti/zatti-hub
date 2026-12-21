import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { linkDoDocumento } from "@/lib/banco/caixa-entrada";
import { GET } from "./route";

vi.mock("@/lib/banco/caixa-entrada", () => ({ linkDoDocumento: vi.fn() }));

const ID = "11111111-2222-4333-8444-555555555555";
const abrir = (id: string) => GET(new NextRequest(`https://hub.exemplo/abrir/documento/${id}`), { params: Promise.resolve({ id }) });

describe("link que abre o documento", () => {
  beforeEach(() => {
    // Com chaves: devolver o mock faria o Vitest chamá-lo de novo como limpeza.
    vi.mocked(linkDoDocumento).mockReset();
  });

  it("manda para o link temporário, sem guardar em cache nem trocar a empresa aberta", async () => {
    vi.mocked(linkDoDocumento).mockResolvedValue("https://exemplo.supabase.co/storage/v1/object/sign/x?token=t");
    const r = await abrir(ID);
    expect(linkDoDocumento).toHaveBeenCalledWith(ID);
    expect(r.headers.get("location")).toBe("https://exemplo.supabase.co/storage/v1/object/sign/x?token=t");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("set-cookie")).toBeNull();
  });

  it("documento sem acesso ou inexistente cai no mesmo aviso", async () => {
    vi.mocked(linkDoDocumento).mockRejectedValue(new Error("Documento não encontrado."));
    expect((await abrir(ID)).headers.get("location")).toBe("https://hub.exemplo/abrir/documento");
  });

  it("id inválido nem consulta o banco", async () => {
    expect((await abrir("69870da6")).headers.get("location")).toBe("https://hub.exemplo/abrir/documento");
    expect(linkDoDocumento).not.toHaveBeenCalled();
  });
});
