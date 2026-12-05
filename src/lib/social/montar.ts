import type { DadosDashboard } from "@/components/social/painel-dashboard";
import type { ItemFila, LeituraAnalytics } from "@/lib/publicacoes/tipos";
import { diasDoPeriodo, formatosDoPeriodo, kpisDashboard, publicacoesPorDia, totaisRede } from "@/lib/social/dados";
import { CONTA_COM_DADOS, contasDoFiltro, filtroTemDados, type ConfigSocial, type Filtros } from "@/lib/social/tipos";

/** Monta o Dashboard para o filtro. Hoje só o Instagram do @viniciusczanetti tem números (token do Vini);
 * filtro sem essa conta mostra a tela vazia com o motivo, nunca número inventado. */
export function montarDashboard(config: ConfigSocial, f: Filtros, l: LeituraAnalytics | null, fila: ItemFila[], agoraMs: number, avisoLeitura: string | null): DadosDashboard {
  const contas = contasDoFiltro(config, f).filter((c) => c.conectada).length;
  const ok = !!l && filtroTemDados(config, f);
  const vazio: LeituraAnalytics = { atualizadoEm: null, seguidores: null, periodos: { 7: null, 30: null, 90: null }, alcance90Somado: false, porDia: [], posts: [] };
  const base = ok && l ? l : { ...vazio, porDia: (l?.porDia ?? []).map((d) => ({ dia: d.dia, alcance: null, interacoes: null, views: null, seguidoresNovos: null })) };
  const dias = diasDoPeriodo(base, f.dias);
  const ig = totaisRede(ok ? l : null, f.dias, agoraMs);
  const conectadaIG = config.contas.find((c) => c.id === CONTA_COM_DADOS)?.conectada ?? false;
  return {
    comDados: ok,
    contas,
    aviso: avisoLeitura ?? (ok ? null : contas === 0 ? "nenhuma conta conectada neste filtro. Conecte em Contas sociais." : "as contas deste filtro ainda não trazem números para o painel."),
    dias: dias.map((d) => d.dia),
    kpis: kpisDashboard(base, f.dias, agoraMs),
    evolucao: {
      alcance: dias.map((d) => d.alcance),
      engajamento: dias.map((d) => d.interacoes),
      instagram: dias.map((d) => d.alcance),
      facebook: dias.map(() => null),
    },
    formatos: ok ? formatosDoPeriodo(base, fila, f.dias, agoraMs) : [],
    perfis: config.perfis.map((perfil) => {
      const temIG = perfil.id === config.contas.find((c) => c.id === CONTA_COM_DADOS)?.perfil && conectadaIG;
      return { perfil, alcance: temIG && l ? (l.periodos[f.dias]?.atual.alcance ?? null) : null, conectado: config.contas.some((c) => c.perfil === perfil.id && c.conectada) };
    }),
    redes: { instagram: ig, facebook: { alcance: null, interacoes: null, publicacoes: null, seguidores: null } },
    porDia: publicacoesPorDia(base, f.dias),
    periodo: f.dias,
    busca: new URLSearchParams(Object.entries({ rede: f.rede === "todas" ? "" : f.rede, dias: f.dias === "30" ? "" : f.dias }).filter(([, v]) => v)).toString(),
  };
}
