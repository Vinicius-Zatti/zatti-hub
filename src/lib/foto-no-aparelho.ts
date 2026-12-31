import { dimensoesReduzidas } from "@/lib/foto-ficha";

/** Tela de uma cor só: o aparelho ficou sem memória e "desenhou" nada. */
function emBranco(tela: HTMLCanvasElement): boolean {
  const amostra = document.createElement("canvas");
  amostra.width = amostra.height = 64;
  const ctx = amostra.getContext("2d");
  if (!ctx) return false;
  ctx.drawImage(tela, 0, 0, 64, 64);
  const px = ctx.getImageData(0, 0, 64, 64).data;
  let min = 255;
  let max = 0;
  for (let i = 0; i < px.length; i += 4) {
    const v = (px[i] + px[i + 1] + px[i + 2]) / 3;
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  return max - min < 12;
}

/** Foto grande demais para o envio vira um JPEG legível no próprio aparelho. null = o navegador não abre este formato. */
export async function reduzirFotoGrande(arquivo: File, limite: number): Promise<File | null> {
  const url = URL.createObjectURL(arquivo);
  try {
    const imagem = new Image();
    imagem.src = url;
    await imagem.decode();
    for (const [lado, qualidade] of [[3000, 0.86], [2400, 0.82], [1800, 0.75]]) {
      const { largura, altura } = dimensoesReduzidas(imagem.naturalWidth, imagem.naturalHeight, lado);
      const tela = document.createElement("canvas");
      tela.width = largura;
      tela.height = altura;
      const ctx = tela.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, largura, altura);
      ctx.drawImage(imagem, 0, 0, largura, altura);
      const jpeg = emBranco(tela) ? null : await new Promise<Blob | null>((ok) => tela.toBlob(ok, "image/jpeg", qualidade));
      tela.width = tela.height = 0; // devolve a memória na hora (Safari)
      if (jpeg && jpeg.size <= limite) return new File([jpeg], arquivo.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
    }
    return null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
