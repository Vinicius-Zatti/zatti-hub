import { interacoesPost } from "@/lib/publicacoes/analytics";
import type { ItemFila, LeituraAnalytics, PostAnalytics, TotaisPeriodo } from "@/lib/publicacoes/tipos";
import type { Periodo } from "@/lib/social/tipos";

/** Contas do Social (Dashboard, Analytics, Calendário): funções puras sobre a leitura do Vini e a fila do publicador. */

const DIA = 24 * 3600 * 1000;

export type Kpi = { rotulo: string; atual: number | null; anterior: number | null; rodape: string; serie: (number | null)[] };

export function diasDoPeriodo(l: LeituraAnalytics, p: Periodo) {
  return l.porDia.slice(-Number(p));
}

/** Os 4 cartões do Dashboard: alcance, interações (com taxa), novos seguidores e publicações feitas. */
export function kpisDashboard(l: LeituraAnalytics, p: Periodo, agoraMs: number): Kpi[] {
  const per = l.periodos[p];
  const dias = diasDoPeriodo(l, p);
  const n = Number(p);
  const posts = (de: number, ate: number) => l.posts.filter((x) => x.quando != null && x.quando >= agoraMs - de * DIA && x.quando < agoraMs - ate * DIA);
  const atuais = posts(n, 0);
  const alcance = per?.atual.alcance ?? null;
  const inter = per?.atual.interacoes ?? null;
  const taxa = alcance && inter != null ? Math.round((inter / alcance) * 1000) / 10 : null;
  const porDiaPosts = dias.map((d) => atuais.filter((x) => isoSP(x.quando as number) === d.dia).length);
  return [
    { rotulo: "Alcance total", atual: alcance, anterior: per?.anterior?.alcance ?? null, rodape: `últimos ${n} dias`, serie: dias.map((d) => d.alcance) },
    { rotulo: "Interações", atual: inter, anterior: per?.anterior?.interacoes ?? null, rodape: taxa == null ? "taxa sem dado" : `taxa de ${taxa.toLocaleString("pt-BR")}%`, serie: dias.map((d) => d.interacoes) },
    {
      rotulo: "Novos seguidores",
      atual: per?.atual.seguidoresNovos ?? null,
      anterior: per?.anterior?.seguidoresNovos ?? null,
      rodape: l.seguidores == null ? "total sem dado" : `${l.seguidores.toLocaleString("pt-BR")} no total`,
      serie: dias.map((d) => d.seguidoresNovos),
    },
    // Só compara se os posts lidos cobrem o período anterior inteiro; senão a variação seria inventada.
    { rotulo: "Publicações realizadas", atual: atuais.length, anterior: cobreAnterior(l.posts, agoraMs, n) ? posts(2 * n, n).length : null, rodape: "feed e reels, sem stories", serie: porDiaPosts },
  ];
}

function cobreAnterior(lista: LeituraAnalytics["posts"], agoraMs: number, n: number): boolean {
  const datas = lista.map((x) => x.quando).filter((q): q is number => q != null);
  return datas.length > 0 && Math.min(...datas) <= agoraMs - 2 * n * DIA;
}

/** Hoje (AAAA-MM-DD) em São Paulo, lido na hora do pedido. */
export function hojeSP(): string {
  return isoSP(Date.now());
}

/** Dia (AAAA-MM-DD) em São Paulo. */
export function isoSP(ms: number): string {
  return new Date(ms - 3 * 3600 * 1000).toISOString().slice(0, 10);
}

export const COR_FORMATO: Record<string, string> = { Foto: "var(--s-destaque)", Feed: "var(--s-destaque)", Carrossel: "var(--s-roxo)", Reels: "var(--s-face)", Vídeo: "var(--s-tiktok)", Stories: "var(--s-insta)" };

/** Rosca "Formatos de conteúdo": posts do período (Meta) + Stories que o publicador soltou no período. */
export function formatosDoPeriodo(l: LeituraAnalytics, fila: ItemFila[], p: Periodo, agoraMs: number) {
  const desde = agoraMs - Number(p) * DIA;
  const contagem = new Map<string, number>();
  for (const x of l.posts) if (x.quando != null && x.quando >= desde) contagem.set(x.formato, (contagem.get(x.formato) ?? 0) + 1);
  const stories = fila.filter((i) => i.status === "publicado" && i.formato === "stories" && i.horario >= desde).length;
  if (stories) contagem.set("Stories", stories);
  return [...contagem.entries()].map(([nome, valor]) => ({ nome, valor, cor: COR_FORMATO[nome] ?? "var(--s-suave)" })).sort((a, b) => b.valor - a.valor);
}

/** Barras "Publicações por período": quantas saíram por dia. */
export function publicacoesPorDia(l: LeituraAnalytics, p: Periodo): number[] {
  const dias = diasDoPeriodo(l, p);
  return dias.map((d) => l.posts.filter((x) => x.quando != null && isoSP(x.quando) === d.dia).length);
}

export function postsDoPeriodo(posts: PostAnalytics[], p: Periodo, agoraMs: number) {
  return posts.filter((x) => x.quando != null && x.quando >= agoraMs - Number(p) * DIA);
}

/** Totais de uma rede para o duelo do Dashboard. */
export function totaisRede(l: LeituraAnalytics | null, p: Periodo, agoraMs: number) {
  if (!l) return { alcance: null, interacoes: null, publicacoes: null, seguidores: null };
  const per = l.periodos[p];
  return { alcance: per?.atual.alcance ?? null, interacoes: per?.atual.interacoes ?? null, publicacoes: postsDoPeriodo(l.posts, p, agoraMs).length, seguidores: per?.atual.seguidoresNovos ?? null };
}

/** Itens do calendário: o que passou pelo publicador ("pelo painel") e o que foi feito direto na rede. */
export type ItemCalendario = {
  id: string;
  quando: number;
  status: "agendado" | "publicado" | "teste" | "erro" | "processando" | "cancelado";
  formato: string;
  texto: string;
  capa: string | null;
  link: string | null;
  origem: "painel" | "rede";
  fila: ItemFila | null;
  post: PostAnalytics | null;
};

export function itensCalendario(fila: ItemFila[], posts: PostAnalytics[]): ItemCalendario[] {
  const doPainel: ItemCalendario[] = fila
    .filter((i) => i.status !== "cancelado")
    .map((i) => ({
      id: `f-${i.id}`,
      quando: i.horario,
      status: i.formato === "teste" && i.status !== "erro" ? "teste" : i.status,
      formato: i.formato === "teste" ? "Reel de teste" : i.formato[0].toUpperCase() + i.formato.slice(1),
      texto: i.titulo || i.legenda || "Sem legenda",
      capa: i.previa,
      link: i.link,
      origem: "painel",
      fila: i,
      post: null,
    }));
  const links = new Set(fila.map((i) => i.link).filter(Boolean));
  const naRede: ItemCalendario[] = posts
    .filter((p) => p.quando != null && !(p.link && links.has(p.link)))
    .map((p) => ({ id: `p-${p.id}`, quando: p.quando as number, status: "publicado", formato: p.formato, texto: p.legenda || "Sem legenda", capa: p.capa, link: p.link, origem: "rede", fila: null, post: p }));
  return [...doPainel, ...naRede].sort((a, b) => a.quando - b.quando);
}

/** Grade do mês como no LK: 6 semanas de segunda a domingo, com os dias de fora do mês para fechar a grade. */
export function gradeMes(ano: number, mes: number): string[][] {
  const primeiro = new Date(Date.UTC(ano, mes - 1, 1));
  const recuo = (primeiro.getUTCDay() + 6) % 7;
  const inicio = primeiro.getTime() - recuo * DIA;
  return Array.from({ length: 6 }, (_, s) => Array.from({ length: 7 }, (_, d) => new Date(inicio + (s * 7 + d) * DIA).toISOString().slice(0, 10)));
}

export { interacoesPost };

// ── Mais de uma conta (05/12/2026, @vinicius.zatti) ──────────────────────────
/** Soma de números: se alguma conta não tem o dado, o total também não tem (nunca meia soma). */
const somaOuNada = (vs: (number | null | undefined)[]) => (vs.every((v) => typeof v === "number") ? (vs as number[]).reduce((a, b) => a + b, 0) : null);
function somarTotais(ts: TotaisPeriodo[]): TotaisPeriodo {
  const chaves = Object.keys(ts[0]) as (keyof TotaisPeriodo)[];
  return Object.fromEntries(chaves.map((k) => [k, somaOuNada(ts.map((t) => t[k]))])) as TotaisPeriodo;
}

/** Junta as leituras das contas do filtro numa só: totais e dias somados, posts juntos com a conta de cada um. */
export function somarLeituras(leituras: { conta: string; l: LeituraAnalytics }[]): LeituraAnalytics | null {
  if (!leituras.length) return null;
  const posts = leituras.flatMap(({ conta, l }) => l.posts.map((p) => ({ ...p, conta }))).sort((a, b) => (b.quando ?? 0) - (a.quando ?? 0));
  if (leituras.length === 1) return { ...leituras[0].l, posts };
  const ls = leituras.map((x) => x.l);
  const periodos = Object.fromEntries((["7", "30", "90"] as const).map((n) => {
    const ps = ls.map((l) => l.periodos[n]);
    if (ps.some((p) => !p)) return [n, null];
    const atual = somarTotais(ps.map((p) => p!.atual));
    const anteriores = ps.map((p) => p!.anterior);
    return [n, { atual, anterior: anteriores.every(Boolean) ? somarTotais(anteriores as TotaisPeriodo[]) : null }];
  })) as LeituraAnalytics["periodos"];
  const dias = [...new Set(ls.flatMap((l) => l.porDia.map((d) => d.dia)))].sort();
  const porDia = dias.map((dia) => {
    const ds = ls.map((l) => l.porDia.find((d) => d.dia === dia));
    const campo = (k: "alcance" | "interacoes" | "views" | "seguidoresNovos") => somaOuNada(ds.map((d) => d?.[k]));
    return { dia, alcance: campo("alcance"), interacoes: campo("interacoes"), views: campo("views"), seguidoresNovos: campo("seguidoresNovos") };
  });
  const quandos = ls.map((l) => l.atualizadoEm);
  return {
    atualizadoEm: quandos.every((q) => q != null) ? Math.min(...(quandos as number[])) : null,
    seguidores: somaOuNada(ls.map((l) => l.seguidores)),
    periodos,
    alcance90Somado: ls.some((l) => l.alcance90Somado),
    porDia,
    posts,
  };
}
