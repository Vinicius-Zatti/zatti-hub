import { PainelDashboard } from "@/components/social/painel-dashboard";
import { Aviso } from "@/components/social/ui";
import { requireEscritorio } from "@/lib/acesso";
import { analyticsDoFiltro, configSocial, filaSocial } from "@/lib/social/leitura";
import { montarDashboard } from "@/lib/social/montar";
import { CONTA_COM_DADOS, contasDoFiltro, lerFiltros } from "@/lib/social/tipos";

export default async function DashboardSocial({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireEscritorio();
  const [config, fila, sp] = await Promise.all([configSocial(), filaSocial(), searchParams]);
  if (!config.ok) return <Aviso tom="erro">{config.mensagem}</Aviso>;
  const f = lerFiltros(sp);
  const analytics = await analyticsDoFiltro(config.config, f);
  const agora = analytics.ok ? analytics.lidoEm : 0;
  // Formatos do período contam só as publicações das contas do filtro.
  const ids = new Set(contasDoFiltro(config.config, f).map((c) => c.id));
  const daFila = (fila.ok ? fila.itens : []).filter((i) => ids.has(i.conta ?? CONTA_COM_DADOS));
  // O alcance por perfil vem de todas as contas (o cartão "por perfil" mostra todos, não só os do filtro).
  const todas = f.perfil === "todos" && f.rede === "todas" ? analytics : await analyticsDoFiltro(config.config, { ...f, perfil: "todos", rede: "todas" });
  const dados = montarDashboard(config.config, f, analytics.ok ? analytics.dados : null, daFila, agora, analytics.ok ? null : analytics.mensagem, todas.ok ? todas.porConta : {});
  return <PainelDashboard d={dados} />;
}
