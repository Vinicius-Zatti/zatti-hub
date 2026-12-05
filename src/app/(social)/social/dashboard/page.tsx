import { PainelDashboard } from "@/components/social/painel-dashboard";
import { Aviso } from "@/components/social/ui";
import { requireEscritorio } from "@/lib/acesso";
import { analyticsSocial, configSocial, filaSocial } from "@/lib/social/leitura";
import { montarDashboard } from "@/lib/social/montar";
import { lerFiltros } from "@/lib/social/tipos";

export default async function DashboardSocial({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireEscritorio();
  const [config, fila, analytics, sp] = await Promise.all([configSocial(), filaSocial(), analyticsSocial(), searchParams]);
  if (!config.ok) return <Aviso tom="erro">{config.mensagem}</Aviso>;
  const agora = analytics.ok ? analytics.lidoEm : 0;
  const dados = montarDashboard(config.config, lerFiltros(sp), analytics.ok ? analytics.dados : null, fila.ok ? fila.itens : [], agora, analytics.ok ? null : analytics.mensagem);
  return <PainelDashboard d={dados} />;
}
