import { PainelAnalytics } from "@/components/social/painel-analytics";
import { Aviso } from "@/components/social/ui";
import { requireEscritorio } from "@/lib/acesso";
import { cartoes, porFormato, serieComparada, topPosts } from "@/lib/publicacoes/analytics";
import { postsDoPeriodo } from "@/lib/social/dados";
import { analyticsSocial, configSocial } from "@/lib/social/leitura";
import { CONTA_COM_DADOS, contasDoFiltro, filtroTemDados, lerFiltros } from "@/lib/social/tipos";

export default async function AnalyticsSocial({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireEscritorio();
  const [config, analytics, sp] = await Promise.all([configSocial(), analyticsSocial(), searchParams]);
  if (!config.ok) return <Aviso tom="erro">{config.mensagem}</Aviso>;
  const f = lerFiltros(sp);
  const ok = analytics.ok && filtroTemDados(config.config, f);
  const l = analytics.ok ? analytics.dados : null;
  const contas = contasDoFiltro(config.config, f).filter((c) => c.conectada).length;
  const posts = ok && l ? postsDoPeriodo(l.posts, f.dias, analytics.ok ? analytics.lidoEm : 0) : [];
  const vazio = { atualizadoEm: null, seguidores: null, periodos: { 7: null, 30: null, 90: null }, alcance90Somado: false, porDia: [], posts: [] };
  return (
    <PainelAnalytics
      d={{
        comDados: ok,
        contas,
        aviso: analytics.ok ? (ok ? null : contas === 0 ? "nenhuma conta conectada neste filtro. Conecte em Contas sociais." : "as contas deste filtro ainda não trazem números.") : analytics.mensagem,
        atualizadoEm: ok && l ? l.atualizadoEm : null,
        periodo: f.dias,
        cartoes: cartoes(ok && l ? l : vazio, f.dias),
        serie: ok && l ? serieComparada(l.porDia, f.dias) : [],
        formatos: porFormato(posts),
        top: topPosts(posts, 10),
        conta: config.config.contas.find((c) => c.id === CONTA_COM_DADOS)?.nome ?? "@viniciusczanetti",
      }}
    />
  );
}
