"use client";

import { escalaMaxima, recorteFeed, recorteProporcao } from "@/lib/publicacoes/midia";
import type { Formato } from "@/lib/publicacoes/tipos";

/** Foto vira JPEG antes de subir (a Meta não aceita PNG no feed). Feed e carrossel cortam no centro para
 * caber entre 4:5 e 1,91:1; Stories e Reels mantêm a proporção. Vídeo sobe como está. */
/** Proporção (largura/altura) que a foto teria depois do recorte do feed; null para vídeo. */
export async function proporcaoFeed(arquivo: File): Promise<number | null> {
  if (arquivo.type.startsWith("video/")) return null;
  const imagem = await createImageBitmap(arquivo);
  const r = recorteFeed(imagem.width, imagem.height);
  imagem.close();
  return r.largura / r.altura;
}

/** `proporcao`: no carrossel, a da primeira foto (o Instagram força todas a ela). */
export async function prepararMidia(arquivo: File, formato: Formato, proporcao: number | null = null): Promise<Blob> {
  if (arquivo.type.startsWith("video/")) return arquivo;
  const imagem = await createImageBitmap(arquivo);
  const r =
    formato === "carrossel" && proporcao
      ? recorteProporcao(imagem.width, imagem.height, proporcao)
      : formato === "feed" || formato === "carrossel"
        ? recorteFeed(imagem.width, imagem.height)
        : { x: 0, y: 0, largura: imagem.width, altura: imagem.height };
  const escala = escalaMaxima(r.largura, r.altura);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(r.largura * escala);
  canvas.height = Math.round(r.altura * escala);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Seu navegador não conseguiu preparar a foto.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(imagem, r.x, r.y, r.largura, r.altura, 0, 0, canvas.width, canvas.height);
  imagem.close();
  return await new Promise<Blob>((ok, falha) =>
    canvas.toBlob((b) => (b ? ok(b) : falha(new Error("Não consegui converter a foto."))), "image/jpeg", 0.9),
  );
}

/** Envia direto ao Vini pela URL com bilhete. XHR para mostrar o progresso (fetch não mostra o envio). */
export function enviarMidia(url: string, corpo: Blob, tipo: string, aoProgredir: (p: number) => void): Promise<string> {
  return new Promise((ok, falha) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("content-type", tipo);
    xhr.upload.onprogress = (e) => e.lengthComputable && aoProgredir(Math.round((e.loaded / e.total) * 100));
    xhr.onerror = () => falha(new Error("A conexão caiu no envio. Tente de novo."));
    xhr.onload = () => {
      let json: { midia?: unknown; error?: unknown } = {};
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        json = {};
      }
      if (xhr.status === 200 && typeof json.midia === "string") return ok(json.midia);
      const motivo =
        xhr.status === 413 ? "Arquivo acima de 300 MB." : xhr.status === 429 ? "Outro envio em andamento. Tente em instantes." : xhr.status === 507 ? "O espaço de mídia do Vini está cheio." : "O Vini recusou o arquivo.";
      falha(new Error(motivo));
    };
    xhr.send(corpo);
  });
}
