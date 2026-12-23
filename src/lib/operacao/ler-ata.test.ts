import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const lerOperacao = vi.fn();
vi.mock("@/lib/operacao/vini", () => ({ lerOperacao: () => lerOperacao() }));

import { lerAta } from "./ler-ata";

const ata = { tipo: "ata", codigo: "ATA-048", detalhe: { tipo: "ata" } };

describe("leitura da ata (página direta e por cima do painel)", () => {
  beforeEach(() => lerOperacao.mockReset());

  it("acha a ata pelo código, sem ligar para maiúscula", async () => {
    lerOperacao.mockResolvedValue({ ok: true, dados: { itens: [ata] } });
    expect(await lerAta("ata-048")).toEqual({ ok: true, ata });
  });

  it("código inválido nem chega ao Vini", async () => {
    expect(await lerAta("../operacao")).toMatchObject({ ok: false, motivo: "codigo" });
    expect(lerOperacao).not.toHaveBeenCalled();
  });

  it("separa Vini fora do ar de ata que saiu da lista", async () => {
    lerOperacao.mockResolvedValueOnce({ ok: false, mensagem: "Vini fora" });
    expect(await lerAta("ATA-048")).toEqual({ ok: false, motivo: "vini", mensagem: "Vini fora" });
    lerOperacao.mockResolvedValueOnce({ ok: true, dados: { itens: [] } });
    expect(await lerAta("ATA-048")).toMatchObject({ ok: false, motivo: "nao_achada" });
  });
});
