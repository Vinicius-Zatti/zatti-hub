/** Publicações (05/12/2026, PED-035): tela "Nova publicação" e painel de analytics igual ao do LK Social,
 * dentro do Escritório (só master). O Hub grava a peça e pede; quem publica é o publicador do Vini.
 * Rotas do Vini: /zatti-hub/publicacoes/* e GET /zatti-hub/instagram. Arquivo neutro (sem server-only). */

export const FORMATOS = ["feed", "carrossel", "reels", "stories"] as const;
export type Formato = (typeof FORMATOS)[number];

export const ROTULO_FORMATO: Record<Formato | "teste", string> = {
  feed: "Feed",
  carrossel: "Carrossel",
  reels: "Reels",
  stories: "Stories",
  teste: "Reel de teste",
};

export const AJUDA_FORMATO: Record<Formato, string> = {
  feed: "1 foto ou vídeo no perfil",
  carrossel: "2 a 10 fotos ou vídeos",
  reels: "Vídeo em pé (9:16)",
  stories: "Some em 24 horas",
};

export const LIMITE_LEGENDA = 2200;
export const LIMITE_HASHTAGS = 30;
export const LIMITE_COLABORADORES = 3;
/** O Vini recusa acima disso (publicador-instagram.js). */
export const LIMITE_MIDIA_BYTES = 300 * 1024 * 1024;

export type StatusFila = "agendado" | "processando" | "publicado" | "erro" | "cancelado";

export type ItemFila = {
  id: string;
  formato: Formato | "teste";
  horario: number;
  titulo: string;
  legenda: string;
  status: StatusFila;
  erro: string | null;
  link: string | null;
  colaboradores: string[];
  midias: number;
  /** Story que acompanha o post de id `junto`. */
  junto: string | null;
  origem: "hub" | "base";
  /** Conta do Instagram do item (05/12/2026, Social com dois perfis). Sem ela, ig-vinicius. */
  conta?: string;
  /** URL pública da primeira mídia no Vini (/conteudo/midia), enquanto o arquivo existe; depois, null. */
  previa: string | null;
  previaVideo: boolean;
};

/** Totais de um período (ou do período anterior). `null` = a Meta não devolveu: "sem dado", nunca 0. */
export type TotaisPeriodo = {
  alcance: number | null;
  views: number | null;
  interacoes: number | null;
  curtidas: number | null;
  comentarios: number | null;
  compartilhamentos: number | null;
  salvamentos: number | null;
  seguidoresNovos: number | null;
};

export type PostAnalytics = {
  id: string;
  link: string | null;
  quando: number | null;
  formato: string;
  legenda: string;
  /** Miniatura da CDN da Meta (Social, 05/12). */
  capa: string | null;
  /** Conta do Instagram do post, quando o Social soma mais de uma (05/12). */
  conta?: string;
  views: number | null;
  alcance: number | null;
  curtidas: number | null;
  comentarios: number | null;
  compartilhamentos: number | null;
  salvamentos: number | null;
};

export type LeituraAnalytics = {
  atualizadoEm: number | null;
  seguidores: number | null;
  periodos: Record<"7" | "30" | "90", { atual: TotaisPeriodo; anterior: TotaisPeriodo | null } | null>;
  alcance90Somado: boolean;
  porDia: { dia: string; alcance: number | null; interacoes: number | null; views: number | null; seguidoresNovos: number | null }[];
  posts: PostAnalytics[];
};
