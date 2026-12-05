import { Historico } from "@/components/social/historico";
import { NovaPublicacaoSocial } from "@/components/social/nova-publicacao";
import { Aviso } from "@/components/social/ui";
import { requireEscritorio } from "@/lib/acesso";
import { hojeSP } from "@/lib/social/dados";
import { analyticsDoFiltro, configSocial, filaSocial } from "@/lib/social/leitura";
import { CONTA_COM_DADOS, lerFiltros, nomesDasContas } from "@/lib/social/tipos";

// "Sugerir legenda" e o estudo da IA levam alguns segundos no Vini.
export const maxDuration = 120;

export default async function PublicacoesSocial({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireEscritorio();
  const [config, fila, sp] = await Promise.all([configSocial(), filaSocial(), searchParams]);
  if (!config.ok) return <Aviso tom="erro">{config.mensagem}</Aviso>;
  const analytics = await analyticsDoFiltro(config.config, { ...lerFiltros(sp), perfil: "todos", rede: "todas" });
  const dia = typeof sp.dia === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.dia) && sp.dia >= hojeSP() ? sp.dia : null;
  const conta = config.config.contas.find((c) => c.id === CONTA_COM_DADOS)?.nome ?? "@viniciusczanetti";
  return (
    <div className="mx-auto flex max-w-[944px] flex-col gap-4">
      <NovaPublicacaoSocial config={config.config} diaInicial={dia} />
      <Historico fila={fila.ok ? fila.itens : []} posts={analytics.ok ? (analytics.dados?.posts ?? []) : []} conta={conta} nomes={nomesDasContas(config.config)} aviso={fila.ok ? null : fila.mensagem} />
    </div>
  );
}
