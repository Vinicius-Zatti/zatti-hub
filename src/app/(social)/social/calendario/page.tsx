import { Calendario } from "@/components/social/calendario";
import { Aviso } from "@/components/social/ui";
import { requireEscritorio } from "@/lib/acesso";
import { hojeSP, itensCalendario } from "@/lib/social/dados";
import { analyticsSocial, configSocial, filaSocial } from "@/lib/social/leitura";
import { CONTA_COM_DADOS, filtroTemDados, lerFiltros } from "@/lib/social/tipos";

export default async function CalendarioSocial({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireEscritorio();
  const [config, fila, analytics, sp] = await Promise.all([configSocial(), filaSocial(), analyticsSocial(), searchParams]);
  if (!config.ok) return <Aviso tom="erro">{config.mensagem}</Aviso>;
  const f = lerFiltros(sp);
  const hoje = hojeSP();
  const mes = typeof sp.mes === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes) ? sp.mes : hoje.slice(0, 7);
  // A fila e os posts são todos do Instagram do @viniciusczanetti: entram só quando o filtro inclui essa conta.
  const entra = filtroTemDados(config.config, f);
  const itens = entra ? itensCalendario(fila.ok ? fila.itens : [], analytics.ok ? analytics.dados.posts : []) : [];
  const conta = config.config.contas.find((c) => c.id === CONTA_COM_DADOS)?.nome ?? "@viniciusczanetti";
  return (
    <div className="flex flex-col gap-3">
      {!fila.ok && <Aviso tom="erro">{fila.mensagem}</Aviso>}
      {!entra && <Aviso>As contas deste filtro ainda não têm publicações ligadas ao painel. Hoje o publicador posta no Instagram {conta}.</Aviso>}
      <Calendario key={mes} itens={itens} mes={mes} hoje={hoje} conta={conta} />
    </div>
  );
}
