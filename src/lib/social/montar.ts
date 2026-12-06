import type { DadosDashboard } from "@/components/social/painel-dashboard";
import type { ItemFila, LeituraAnalytics } from "@/lib/publicacoes/tipos";
import { diasDoPeriodo, formatosDoPeriodo, kpisDashboard, publicacoesPorDia, somarLeituras, totaisRede } from "@/lib/social/dados";
import { contasDoFiltro, type ConfigSocial, type Filtros } from "@/lib/social/tipos";

/** Monta o Dashboard para o filtro. `l` é a soma dos Instagrams conectados do filtro (analyticsDoFiltro); `porConta`
 * dá o alcance de cada perfil. Filtro sem conta com números mostra a tela vazia com o motivo, nunca número inventado. */
export function montarDashboard(
  config: ConfigSocial,
  f: Filtros,
  l: LeituraAnalytics | null,
  fila: ItemFila[],
  agoraMs: number,
  avisoLeitura: string | null,
  porConta: Record<string, LeituraAnalytics> = {},
): DadosDashboard {
  const contas = contasDoFiltro(config, f).filter((c) => c.conectada).length;
  const ok = !!l;
  const vazio: LeituraAnalytics = { atualizadoEm: null, seguidores: null, periodos: { 7: null, 30: null, 90: null }, alcance90Somado: false, porDia: [], posts: [] };
  // Sem leitura: os 90 dias em branco, para os gráficos manterem o eixo (nunca número inventado).
  const diasVazios = Array.from({ length: 90 }, (_, i) => new Date(agoraMs - 3 * 3600 * 1000 - (90 - i) * 86400000).toISOString().slice(0, 10));
  const base = l ?? { ...vazio, porDia: diasVazios.map((dia) => ({ dia, alcance: null, interacoes: null, views: null, seguidoresNovos: null })) };
  const dias = diasDoPeriodo(base, f.dias);
  // Instagram × Facebook (06/12/2026): cada rede soma só as próprias contas; sem porConta (leitura antiga), tudo é Instagram.
  const daRede = (rede: "instagram" | "facebook") => {
    // porConta traz todas as contas (o "Desempenho por perfil" usa): aqui só as do filtro.
    const ls = contasDoFiltro(config, f).filter((c) => c.rede === rede && porConta[c.id]).map((c) => ({ conta: c.id, l: porConta[c.id] }));
    return ls.length ? somarLeituras(ls) : null;
  };
  const semPorConta = !Object.keys(porConta).length;
  const lIG = ok ? (semPorConta ? l : daRede("instagram")) : null;
  const lFB = ok && !semPorConta ? daRede("facebook") : null;
  const serie = (x: LeituraAnalytics | null) => (x ? diasDoPeriodo(x, f.dias).map((d) => d.alcance) : dias.map(() => null));
  const ig = totaisRede(lIG, f.dias, agoraMs);
  return {
    comDados: ok,
    contas,
    aviso: avisoLeitura ?? (ok ? null : contas === 0 ? "nenhuma conta conectada neste filtro. Conecte em Contas sociais." : "as contas deste filtro ainda não trazem números para o painel."),
    dias: dias.map((d) => d.dia),
    kpis: kpisDashboard(base, f.dias, agoraMs),
    evolucao: {
      alcance: dias.map((d) => d.alcance),
      engajamento: dias.map((d) => d.interacoes),
      instagram: serie(lIG),
      facebook: serie(lFB),
    },
    formatos: ok ? formatosDoPeriodo(base, fila, f.dias, agoraMs) : [],
    perfis: config.perfis.map((perfil) => {
      const leituras = config.contas.filter((c) => c.perfil === perfil.id && porConta[c.id]).map((c) => porConta[c.id]);
      const alcances = leituras.map((x) => x.periodos[f.dias]?.atual.alcance ?? null);
      const alcance = alcances.length && alcances.every((a) => typeof a === "number") ? (alcances as number[]).reduce((a, b) => a + b, 0) : null;
      return { perfil, alcance, conectado: config.contas.some((c) => c.perfil === perfil.id && c.conectada) };
    }),
    // Posts da Página ainda não são lidos (falta a permissão pages_read_user_content no app): publicações = sem dado.
    redes: { instagram: ig, facebook: { ...totaisRede(lFB, f.dias, agoraMs), publicacoes: lFB?.posts.length ? totaisRede(lFB, f.dias, agoraMs).publicacoes : null } },
    porDia: publicacoesPorDia(base, f.dias),
    periodo: f.dias,
    busca: new URLSearchParams(Object.entries({ rede: f.rede === "todas" ? "" : f.rede, dias: f.dias === "30" ? "" : f.dias }).filter(([, v]) => v)).toString(),
  };
}
