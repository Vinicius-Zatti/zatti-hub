import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Arquivo grande pelo WhatsApp (01/01/2027): o Vini sobe direto no armazenamento e manda só o caminho.
const m = vi.hoisted(() => ({ recebidos: [] as { unidadeId: string; remetente: string; bytes: number }[], baixados: [] as string[], token: true }));
vi.mock("server-only", () => ({}));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async () => ({ data: m.token, error: null }),
    from: (tabela: string) => {
      const filtros: Record<string, unknown> = {};
      const c = {
        select: () => c,
        eq: (k: string, v: unknown) => { filtros[k] = v; return c; },
        single: async () => ({ data: { nome: "Loja A" } }),
        maybeSingle: async () => ({
          data:
            tabela === "fin_caixa_entrada_remetentes" && filtros.telefone === "5511900000001" ? { unidade_id: "loja-a", nome: "Dono" }
            : tabela === "fin_caixa_entrada_grupos" && filtros.grupo_id === "grupo-1" ? { unidade_id: "loja-b", nome: "Grupo B" } : null,
        }),
      };
      return c;
    },
  }),
}));
vi.mock("@/lib/caixa-entrada/processar", () => ({
  lerEntrada: async () => "lido",
  abrirPassagens: async (pasta: string, ids: string[]) => ids.map((id) => ({ caminho: `${pasta}/${id}`, token: "t", url: `https://arquivos.exemplo/${pasta}/${id}?token=t` })),
  receberArquivo: async (p: { unidadeId: string; remetente: string; bytes: Uint8Array }) => {
    m.recebidos.push({ unidadeId: p.unidadeId, remetente: p.remetente, bytes: p.bytes.length });
    return { id: "e1", novo: true, situacao: "recebido" };
  },
  receberDaPassagem: async (caminho: string, receber: (b: Uint8Array) => Promise<unknown>) => { m.baixados.push(caminho); return receber(new Uint8Array(9)); },
}));
import { POST as entrar } from "@/app/api/financeiro/caixa-entrada/route";
import { POST as passagem } from "@/app/api/financeiro/caixa-entrada/passagem/route";

const pedir = (rota: (r: NextRequest) => Promise<Response>, corpo: unknown) =>
  rota(new NextRequest("http://hub.test/x", { method: "POST", headers: { authorization: `Bearer ${"x".repeat(40)}` }, body: JSON.stringify(corpo) }));
const nota = { canal: "whatsapp", telefone: "5511900000001", nomeArquivo: "scan.pdf" };

describe("Caixa de Entrada pelo WhatsApp", () => {
  beforeEach(() => { m.recebidos.length = 0; m.baixados.length = 0; m.token = true; });

  it("arquivo pequeno segue em base64, do número e do grupo", async () => {
    expect((await pedir(entrar, { ...nota, base64: Buffer.from("%PDF-").toString("base64") })).status).toBe(200);
    expect((await pedir(entrar, { ...nota, telefone: undefined, grupoId: "grupo-1", base64: "JVBERi0=" })).status).toBe(200);
    expect(m.recebidos).toEqual([
      { unidadeId: "loja-a", remetente: "Dono (WhatsApp final 0001)", bytes: 5 },
      { unidadeId: "loja-b", remetente: "Grupo Grupo B", bytes: 5 },
    ]);
  });
  it("arquivo grande: pede o endereço, sobe e entra pelo caminho", async () => {
    const vaga = await (await pedir(passagem, { telefone: "5511900000001" })).json();
    expect(vaga.caminho).toMatch(/^passagem\/loja-a\/vini-whatsapp\/[0-9a-f-]{36}$/);
    expect(vaga.url).toContain(vaga.caminho);
    const r = await pedir(entrar, { ...nota, caminho: vaga.caminho });
    expect(await r.json()).toMatchObject({ ok: true, novo: true, unidadeNome: "Loja A" });
    expect(m.baixados).toEqual([vaga.caminho]);
    expect(m.recebidos[0]).toMatchObject({ unidadeId: "loja-a", bytes: 9 });
  });
  it("não retira arquivo de outra unidade, de outra pessoa nem os originais", async () => {
    const id = "0b9f2f3e-1c55-4a5e-9d0e-2f1f5a7c9b10";
    for (const caminho of [`passagem/loja-b/vini-whatsapp/${id}`, `passagem/loja-a/u1/${id}`, "loja-a/original.pdf"]) {
      expect((await pedir(entrar, { ...nota, caminho })).status).toBe(400);
    }
    expect(m.baixados).toEqual([]);
  });
  it("recusa sem token, número não cadastrado, e pedido sem arquivo ou com os dois", async () => {
    expect((await pedir(passagem, { telefone: "5511900000009" })).status).toBe(404);
    expect((await pedir(passagem, {})).status).toBe(400);
    expect((await pedir(entrar, nota)).status).toBe(400);
    expect((await pedir(entrar, { ...nota, base64: "JVBERi0=", caminho: "x" })).status).toBe(400);
    expect((await pedir(entrar, { ...nota, telefone: undefined, base64: "JVBERi0=" })).status).toBe(400);
    m.token = false;
    expect((await pedir(passagem, { telefone: "5511900000001" })).status).toBe(401);
  });
});
