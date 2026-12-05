import { z } from "zod";
import { num } from "@/lib/instagram/validacao";
import { paraMs } from "@/lib/operacao/validacao";
import {
  FORMATOS,
  LIMITE_COLABORADORES,
  LIMITE_HASHTAGS,
  LIMITE_LEGENDA,
  type ItemFila,
  type LeituraAnalytics,
  type PostAnalytics,
  type StatusFila,
  type TotaisPeriodo,
} from "@/lib/publicacoes/tipos";

/** Entrada das actions (estrita, zod) e leitura das respostas do Vini (tolerante: registro
 * estranho sai da tela e é contado, nunca derruba a página). */

const CONTROLES = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
/** Nome que o Vini devolve no upload: 32 hexadecimais + extensão. */
export const NOME_MIDIA = /^[0-9a-f]{32}\.(mp4|mov|jpg|png)$/;
const USUARIO = /^[a-z0-9._]{1,30}$/;

export function contarHashtags(texto: string): number {
  return (texto.match(/#[\p{L}\p{N}_]+/gu) ?? []).length;
}

/** "@Fulano.Silva, beltrano" -> ["fulano.silva", "beltrano"] (sem repetidos). */
export function lerColaboradores(texto: string): string[] {
  return [
    ...new Set(
      texto
        .split(/[\s,;]+/)
        .map((c) => c.trim().replace(/^@/, "").toLowerCase())
        .filter(Boolean),
    ),
  ];
}

export const agendarSchema = z
  .object({
    formato: z.enum(FORMATOS),
    midias: z.array(z.string().regex(NOME_MIDIA, { message: "Envie a mídia de novo" })).min(1).max(10),
    legenda: z
      .string()
      .max(LIMITE_LEGENDA, { message: `A legenda passa de ${LIMITE_LEGENDA} caracteres` })
      .refine((v) => !CONTROLES.test(v), { message: "Legenda com caractere inválido" })
      .refine((v) => contarHashtags(v) <= LIMITE_HASHTAGS, { message: `No máximo ${LIMITE_HASHTAGS} hashtags` }),
    titulo: z.string().trim().max(80),
    colaboradores: z
      .array(z.string().regex(USUARIO, { message: "Colaborador inválido (use o @ do perfil)" }))
      .max(LIMITE_COLABORADORES, { message: `No máximo ${LIMITE_COLABORADORES} colaboradores` }),
    tambemStory: z.boolean(),
    /** Conta do Instagram (ig-vinicius, ig-zatti). Sem ela, o Vini usa ig-vinicius. */
    conta: z.string().regex(/^[a-z0-9-]{1,40}$/, { message: "Conta inválida" }).optional(),
    /** "agora" ou data e hora de São Paulo no formato do input (AAAA-MM-DDTHH:MM). */
    quando: z.union([z.literal("agora"), z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, { message: "Data e hora inválidas" })]),
  })
  .strict();
export type EntradaAgendar = z.infer<typeof agendarSchema>;

export const legendaSchema = z
  .object({
    formato: z.enum(FORMATOS),
    assunto: z.string().trim().max(1500),
    legendaAtual: z.string().max(LIMITE_LEGENDA),
  })
  .strict();

export const cancelarSchema = z.object({ id: z.string().regex(/^[0-9a-f]{8}$/) }).strict();

/** Reagendar pela Fila (05/12/2026): mesmo formato do input de data e hora de Brasília. */
export const reagendarSchema = z
  .object({
    id: z.string().regex(/^[0-9a-f]{8}$/),
    quando: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, { message: "Data e hora inválidas" }),
  })
  .strict();

/** Instante -> valor do input de data e hora em Brasília ("2026-12-06T18:30"). */
export function paraInputSaoPaulo(ms: number): string {
  return new Date(ms - 3 * 3600 * 1000).toISOString().slice(0, 16);
}

/** "2026-12-06T12:00" em São Paulo (UTC-3, sem horário de verão) -> ISO em UTC. */
export function horarioSaoPaulo(local: string): string {
  return new Date(`${local}:00-03:00`).toISOString();
}

// ── Leitura tolerante ──────────────────────────────────────────────────────

type Obj = Record<string, unknown>;
const ehObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const linkHttps = (v: unknown): string | null => {
  const s = str(v, 1000);
  try {
    return s && new URL(s).protocol === "https:" ? s : null;
  } catch {
    return null;
  }
};
const STATUS: StatusFila[] = ["agendado", "processando", "publicado", "erro", "cancelado"];
const FORMATOS_FILA = [...FORMATOS, "teste"] as const;

function lerItem(b: unknown): ItemFila | null {
  if (!ehObj(b)) return null;
  const id = str(b.id, 20);
  const horario = paraMs(b.horario);
  const status = STATUS.find((s) => s === b.status);
  const formato = FORMATOS_FILA.find((f) => f === b.formato);
  if (!/^[0-9a-f]{8}$/.test(id) || horario == null || !status || !formato) return null;
  return {
    id,
    formato,
    horario,
    titulo: str(b.titulo, 120),
    legenda: str(b.legenda, LIMITE_LEGENDA),
    status,
    erro: str(b.erro, 300) || null,
    link: linkHttps(b.link),
    colaboradores: lista(b.colaboradores).map((c) => str(c, 30)).filter(Boolean).slice(0, 3),
    midias: num(b.midias) ?? 1,
    junto: /^[0-9a-f]{8}$/.test(str(b.junto, 20)) ? str(b.junto, 20) : null,
    origem: b.origem === "hub" ? "hub" : "base",
    conta: /^[a-z0-9-]{1,40}$/.test(str(b.conta, 40)) ? str(b.conta, 40) : "ig-vinicius",
    // O Vini manda só o nome do arquivo; quem monta a URL é lerFila (vini.ts), com o VINI_URL.
    previa: NOME_MIDIA.test(str(b.previa, 60)) ? str(b.previa, 60) : null,
    previaVideo: /\.(mp4|mov)$/.test(str(b.previa, 60)),
  };
}

export function lerRespostaFila(json: unknown): { itens: ItemFila[]; ignorados: number } | null {
  if (!ehObj(json) || json.ok !== true || !Array.isArray(json.itens)) return null;
  const lidos = json.itens.slice(0, 200).map(lerItem);
  const itens = lidos.filter((x): x is ItemFila => x != null);
  return { itens, ignorados: lidos.length - itens.length };
}

function lerTotais(b: Obj): TotaisPeriodo {
  return {
    alcance: num(b.alcance),
    views: num(b.views),
    interacoes: num(b.interacoes),
    curtidas: num(b.curtidas),
    comentarios: num(b.comentarios),
    compartilhamentos: num(b.compartilhamentos),
    salvamentos: num(b.salvamentos),
    seguidoresNovos: num(b.seguidoresNovos),
  };
}

function lerPost(b: unknown): PostAnalytics | null {
  if (!ehObj(b)) return null;
  const id = str(b.id, 60);
  if (!id) return null;
  return {
    id,
    link: linkHttps(b.link),
    quando: paraMs(b.quando),
    formato: str(b.formato, 30) || "Post",
    legenda: str(b.legenda, 300),
    capa: linkHttps(b.capa),
    views: num(b.views),
    alcance: num(b.alcance),
    curtidas: num(b.curtidas),
    comentarios: num(b.comentarios),
    compartilhamentos: num(b.compartilhamentos),
    salvamentos: num(b.salvamentos),
  };
}

/** Só a parte `metricas` do GET /zatti-hub/instagram (o mesmo que o painel do Instagram V1 lê). */
export function lerRespostaAnalytics(json: unknown): LeituraAnalytics | null {
  if (!ehObj(json) || json.ok !== true || !ehObj(json.metricas)) return null;
  const m = json.metricas;
  const brutos = ehObj(m.periodos) ? m.periodos : {};
  const periodo = (p: unknown) => (ehObj(p) ? { atual: lerTotais(p), anterior: ehObj(p.anterior) ? lerTotais(p.anterior) : null } : null);
  const porDia = lista(m.porDia)
    .slice(0, 120)
    .filter(ehObj)
    .filter((d) => typeof d.dia === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.dia))
    .map((d) => ({ dia: d.dia as string, alcance: num(d.alcance), interacoes: num(d.interacoes), views: num(d.views), seguidoresNovos: num(d.seguidoresNovos) }))
    .sort((a, b) => a.dia.localeCompare(b.dia));
  return {
    atualizadoEm: paraMs(m.atualizadoEm),
    seguidores: ehObj(m.perfil) ? num(m.perfil.seguidores) : null,
    periodos: { "7": periodo(brutos["7"]), "30": periodo(brutos["30"]), "90": periodo(brutos["90"]) },
    alcance90Somado: m.alcance90Somado === true,
    porDia,
    posts: lista(m.posts).slice(0, 200).map(lerPost).filter((p): p is PostAnalytics => p != null),
  };
}

/** Próxima hora cheia em Brasília, no formato do input ("2026-12-05T14:00"): padrão do "Agendar". */
export function proximaHoraCheia(agoraMs: number): string {
  const sp = new Date(agoraMs - 3 * 3600 * 1000);
  sp.setUTCMinutes(0, 0, 0);
  sp.setUTCHours(sp.getUTCHours() + 1);
  return sp.toISOString().slice(0, 16);
}

/** Conferido antes de subir a mídia, para nada subir à toa (o Vini também recusa). */
export function horarioJaPassou(local: string, agoraMs: number): boolean {
  return Date.parse(horarioSaoPaulo(local)) < agoraMs - 60 * 1000;
}
