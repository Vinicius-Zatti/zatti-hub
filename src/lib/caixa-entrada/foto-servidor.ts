import "server-only";
import sharp from "sharp";

/** Foto do iPhone (HEIC/HEIF) pelo conteúdo, nunca pelo nome. AVIF usa a mesma caixa e fica de fora. */
export function ehHeic(b: Uint8Array): boolean {
  if (b.length < 12) return false;
  const texto = (i: number) => String.fromCharCode(...b.slice(i, i + 4));
  return texto(4) === "ftyp" && ["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"].includes(texto(8));
}

const PONTOS_MAXIMOS = 60_000_000; // foto de 48 MP do iPhone cabe; mais que isso derruba o servidor

/** HEIC vira JPEG: nem o armazenamento nem a leitura aceitam o formato. null = arquivo estragado. */
export async function heicParaJpeg(bytes: Uint8Array): Promise<Uint8Array | null> {
  try {
    const { default: decodificar } = await import("heic-decode");
    const fotos = await decodificar.all({ buffer: bytes });
    let f;
    try {
      if (fotos[0].width * fotos[0].height > PONTOS_MAXIMOS) throw new Error("foto grande demais");
      f = await fotos[0].decode();
    } finally {
      fotos.dispose();
    }
    const jpeg = await sharp(Buffer.from(f.data.buffer, f.data.byteOffset, f.data.byteLength), { raw: { width: f.width, height: f.height, channels: 4 } })
      .flatten({ background: "#fff" })
      .resize(3000, 3000, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 86 })
      .toBuffer();
    return new Uint8Array(jpeg);
  } catch (erro) {
    console.error("caixa_entrada_heic_nao_abriu", { mensagem: erro instanceof Error ? erro.message.slice(0, 80) : "desconhecido" });
    return null;
  }
}

const LIMITE_LEITURA = 3.5 * 1024 * 1024;
const LADO_LEITURA = 3000;

/** A leitura recusa imagem pesada ou com mais de 8.000 pontos de lado: só a cópia que vai para ela é reduzida.
 * O original guardado não muda. */
export async function fotoParaLeitura<T extends string>(bytes: Uint8Array, mime: T): Promise<{ bytes: Uint8Array; mime: T | "image/jpeg" }> {
  const { width = 0, height = 0 } = await sharp(bytes).metadata().catch(() => ({ width: 0, height: 0 }));
  if (bytes.length <= LIMITE_LEITURA && Math.max(width, height) <= 8000) return { bytes, mime };
  const menor = await sharp(bytes)
    .rotate()
    .resize(LADO_LEITURA, LADO_LEITURA, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#fff" })
    .jpeg({ quality: 86 })
    .toBuffer();
  return { bytes: new Uint8Array(menor), mime: "image/jpeg" };
}
