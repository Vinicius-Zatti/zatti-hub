// Envio pela tela da Caixa de Entrada (31/12/2026). A hospedagem aceita até 4,5 MB por pedido, mas a Caixa aceita 10 MB:
// arquivo maior que isso sobe direto do navegador para o armazenamento, numa pasta de passagem, e o servidor recebe de lá.

const MB = 1024 * 1024;
/** Limite do corpo das Server Actions (next.config: 4.4 MB) com folga para o envelope do envio. */
export const LIMITE_POR_ENVIO = 4 * MB;
export const LIMITE_POR_ARQUIVO = 10 * MB;
export const EXTENSOES_CAIXA = /\.(pdf|jpe?g|png|webp|heic|heif|xml)$/i;
const FOTO = /\.(jpe?g|png|webp|heic|heif)$/i;
const HEIC = /\.(heic|heif)$/i;

const PASTA = "passagem";
export type TipoPassagem = "application/pdf" | "image/jpeg" | "image/png" | "image/webp";

export function tipoPelaExtensao(nome: string): TipoPassagem | null {
  const ext = nome.toLowerCase().split(".").pop();
  // O armazenamento não conhece HEIC: na passagem vai declarado como JPEG, e o servidor reconhece pelo conteúdo e converte.
  if (ext === "heic" || ext === "heif") return "image/jpeg";
  if (ext === "pdf") return "application/pdf";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  return ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : null;
}

/** Dono da pasta de passagem do que chega pelo WhatsApp (não há pessoa logada). */
export const DONO_PASSAGEM_VINI = "vini-whatsapp";
export const pastaDePassagem = (unidadeId: string, usuarioId: string) => `${PASTA}/${unidadeId}/${usuarioId}`;

/** Só o que a própria pessoa acabou de subir, na unidade aberta. */
export function passagemDaPessoa(caminho: string, unidadeId: string, usuarioId: string): boolean {
  const inicio = `${pastaDePassagem(unidadeId, usuarioId)}/`;
  return caminho.startsWith(inicio) && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(caminho.slice(inicio.length));
}

export type Destino = "junto" | "direto" | "reduzir" | "grande";

/** Por onde vai cada arquivo. HEIC grande tenta virar JPEG no aparelho; se ele não abre o
 * formato (Chrome no Windows), sobe como está. */
export function destinoDoArquivo(a: { name: string; size: number }): Destino {
  if (a.size <= LIMITE_POR_ENVIO) return "junto";
  if (HEIC.test(a.name)) return "reduzir";
  if (a.size <= LIMITE_POR_ARQUIVO) return tipoPelaExtensao(a.name) ? "direto" : "grande";
  return FOTO.test(a.name) ? "reduzir" : "grande";
}
