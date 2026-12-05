import type { LeituraAnalytics, PostAnalytics, TotaisPeriodo } from "@/lib/publicacoes/tipos";

/** Funções puras do painel de analytics (igual ao do LK Social). `null` continua "sem dado", nunca 0. */

export type PeriodoAnalytics = "7" | "30" | "90";

export type Cartao = { chave: string; rotulo: string; atual: number | null; anterior: number | null; dica: string };

const CARTOES: { chave: keyof TotaisPeriodo; rotulo: string; dica: string }[] = [
  { chave: "alcance", rotulo: "Alcance", dica: "Contas diferentes que viram algo seu no período (Meta)." },
  { chave: "views", rotulo: "Visualizações", dica: "Vezes que seus conteúdos foram vistos no período, contando repetição (Meta)." },
  { chave: "interacoes", rotulo: "Interações", dica: "Curtidas, comentários, salvamentos, compartilhamentos e respostas no período (Meta)." },
  { chave: "curtidas", rotulo: "Curtidas", dica: "Curtidas no período (Meta)." },
  { chave: "comentarios", rotulo: "Comentários", dica: "Comentários no período (Meta)." },
  { chave: "compartilhamentos", rotulo: "Compartilhamentos", dica: "Vezes que mandaram seu conteúdo para alguém no período (Meta)." },
  { chave: "salvamentos", rotulo: "Salvamentos", dica: "Vezes que salvaram seu conteúdo no período (Meta)." },
  { chave: "seguidoresNovos", rotulo: "Novos seguidores", dica: "Seguidores ganhos no período. A Meta fecha esse número com até 2 dias de atraso." },
];

/** Os 9 cartões: seguidores (sem comparação) + os 8 totais do período contra o período anterior. */
export function cartoes(leitura: LeituraAnalytics, periodo: PeriodoAnalytics): Cartao[] {
  const p = leitura.periodos[periodo];
  return [
    { chave: "seguidores", rotulo: "Seguidores", atual: leitura.seguidores, anterior: null, dica: "Seguidores do perfil na última leitura." },
    ...CARTOES.map((c) => ({
      chave: c.chave,
      rotulo: c.rotulo,
      atual: p?.atual[c.chave] ?? null,
      anterior: p?.anterior?.[c.chave] ?? null,
      dica: periodo === "90" && c.chave === "alcance" && leitura.alcance90Somado ? `${c.dica} Em 90 dias é a soma de 3 blocos de 30: a mesma pessoa pode contar mais de uma vez.` : c.dica,
    })),
  ];
}

/** Interações de um post: soma do que a Meta devolveu; nada devolvido = null. */
export function interacoesPost(p: PostAnalytics): number | null {
  const v = [p.curtidas, p.comentarios, p.salvamentos, p.compartilhamentos].filter((x): x is number => x != null);
  return v.length ? v.reduce((s, x) => s + x, 0) : null;
}

/** "Posts com mais interações": só os que têm número, do maior ao menor. */
export function topPosts(posts: PostAnalytics[], n = 10): PostAnalytics[] {
  return posts
    .filter((p) => interacoesPost(p) != null)
    .sort((a, b) => (interacoesPost(b) ?? 0) - (interacoesPost(a) ?? 0))
    .slice(0, n);
}

/** Interações por formato (Reels, Carrossel, Foto...), do formato que mais engaja ao que menos. */
export function porFormato(posts: PostAnalytics[]): { formato: string; posts: number; interacoes: number; mediaPorPost: number }[] {
  const mapa = new Map<string, { posts: number; interacoes: number }>();
  for (const p of posts) {
    const i = interacoesPost(p);
    if (i == null) continue;
    const atual = mapa.get(p.formato) ?? { posts: 0, interacoes: 0 };
    mapa.set(p.formato, { posts: atual.posts + 1, interacoes: atual.interacoes + i });
  }
  return [...mapa.entries()]
    .map(([formato, v]) => ({ formato, ...v, mediaPorPost: Math.round(v.interacoes / v.posts) }))
    .sort((a, b) => b.mediaPorPost - a.mediaPorPost);
}

/** Linha do alcance por dia: período atual contra o anterior, dia a dia. O Vini manda 90 dias:
 * em 90 não existe o anterior. */
export function serieComparada(
  porDia: LeituraAnalytics["porDia"],
  periodo: PeriodoAnalytics,
): { dia: string; atual: number | null; anterior: number | null }[] {
  const n = Number(periodo);
  const atual = porDia.slice(-n);
  const anterior = porDia.length >= 2 * n ? porDia.slice(-2 * n, -n) : [];
  return atual.map((d, i) => ({ dia: d.dia, atual: d.alcance, anterior: anterior[i]?.alcance ?? null }));
}

/** Só os posts dos últimos `dias` (o que os títulos da tela prometem). Post sem data fica de fora. */
export function postsRecentes(posts: PostAnalytics[], agoraMs: number, dias = 30): PostAnalytics[] {
  return posts.filter((p) => p.quando != null && p.quando >= agoraMs - dias * 24 * 3600 * 1000);
}
