import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { ehHeic, fotoParaLeitura, heicParaJpeg } = await import("./foto-servidor");

const caixa = (marca: string) => new Uint8Array([0, 0, 0, 24, ...Buffer.from(`ftyp${marca}`), 0, 0, 0, 0]);

describe("foto recebida no servidor", () => {
  it("reconhece HEIC pelo conteúdo", () => {
    expect(ehHeic(caixa("heic"))).toBe(true);
    expect(ehHeic(caixa("mif1"))).toBe(true);
    expect(ehHeic(caixa("avif"))).toBe(false);
    expect(ehHeic(new Uint8Array([0xff, 0xd8, 0xff]))).toBe(false);
  });
  it("HEIC estragado não derruba o envio", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await heicParaJpeg(caixa("heic"))).toBeNull();
  });
  it("foto leve vai para a leitura como chegou; a pesada vai menor", async () => {
    const leve = new Uint8Array(await sharp({ create: { width: 800, height: 600, channels: 3, background: "#fff" } }).jpeg().toBuffer());
    expect((await fotoParaLeitura(leve, "image/jpeg")).bytes).toBe(leve);
    const ruido = Buffer.alloc(3200 * 2400 * 3);
    for (let i = 0; i < ruido.length; i++) ruido[i] = (i * 2654435761) >>> 24;
    const pesada = new Uint8Array(await sharp(ruido, { raw: { width: 3200, height: 2400, channels: 3 } }).png({ compressionLevel: 0 }).toBuffer());
    const r = await fotoParaLeitura(pesada, "image/png");
    expect(r.mime).toBe("image/jpeg");
    expect((await sharp(r.bytes).metadata()).width).toBe(3000);
  });
});
