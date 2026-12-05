import { LIMITE_MIDIA_BYTES, type Formato } from "@/lib/publicacoes/tipos";

/** Regras de mídia da tela Nova publicação, puras (rodam no navegador e nos testes).
 * Foto do feed sai sempre JPEG (a Meta não aceita PNG no feed) e entre 4:5 e 1,91:1 (corta o excesso no centro). */

export const ACEITOS = ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime"] as const;
export const PROPORCAO_MIN = 4 / 5;
export const PROPORCAO_MAX = 1.91;

export const ehVideoTipo = (tipo: string) => tipo.startsWith("video/");

/** Quantas mídias cada formato aceita. */
export function limitesFormato(formato: Formato): { min: number; max: number } {
  return formato === "carrossel" ? { min: 2, max: 10 } : { min: 1, max: 1 };
}

/** Confere a lista antes de subir. Devolve a mensagem do problema ou null. */
export function problemaMidias(formato: Formato, arquivos: { tipo: string; tamanho: number }[]): string | null {
  const { min, max } = limitesFormato(formato);
  if (arquivos.length < min) return formato === "carrossel" ? "Carrossel precisa de pelo menos 2 mídias." : "Escolha a mídia.";
  if (arquivos.length > max) return formato === "carrossel" ? "Carrossel aceita no máximo 10 mídias." : "Este formato leva uma mídia só.";
  if (arquivos.some((a) => !(ACEITOS as readonly string[]).includes(a.tipo))) return "Use foto (JPG, PNG ou WEBP) ou vídeo (MP4 ou MOV).";
  if (arquivos.some((a) => a.tamanho > LIMITE_MIDIA_BYTES)) return "Cada arquivo pode ter até 300 MB.";
  if (formato === "reels" && !ehVideoTipo(arquivos[0].tipo)) return "Reels precisa de um vídeo.";
  return null;
}

/** Recorte central numa proporção exata (largura/altura). O carrossel usa a da primeira foto: o Instagram força todas a ela. */
export function recorteProporcao(largura: number, altura: number, alvo: number): { x: number; y: number; largura: number; altura: number } {
  if (largura / altura > alvo) {
    const w = Math.round(altura * alvo);
    return { x: Math.round((largura - w) / 2), y: 0, largura: w, altura };
  }
  const h = Math.round(largura / alvo);
  return { x: 0, y: Math.round((altura - h) / 2), largura, altura: h };
}

/** Recorte central para caber entre 4:5 e 1,91:1 (feed e carrossel). Stories não corta. */
export function recorteFeed(largura: number, altura: number): { x: number; y: number; largura: number; altura: number } {
  const p = largura / altura;
  if (p < PROPORCAO_MIN) {
    const h = Math.round(largura / PROPORCAO_MIN);
    return { x: 0, y: Math.round((altura - h) / 2), largura, altura: h };
  }
  if (p > PROPORCAO_MAX) {
    const w = Math.round(altura * PROPORCAO_MAX);
    return { x: Math.round((largura - w) / 2), y: 0, largura: w, altura };
  }
  return { x: 0, y: 0, largura, altura };
}

/** Lado maior até 1440 px (o Instagram não usa mais que isso). */
export function escalaMaxima(largura: number, altura: number, max = 1440): number {
  return Math.min(1, max / Math.max(largura, altura));
}
