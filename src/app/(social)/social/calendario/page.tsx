import { Calendario } from "@/components/social/calendario";
import { Aviso } from "@/components/social/ui";
import { requireEscritorio } from "@/lib/acesso";
import { hojeSP, itensCalendario } from "@/lib/social/dados";
import { analyticsSocial, configSocial, filaSocial } from "@/lib/social/leitura";
import { CONTA_COM_DADOS, contasDoFiltro, lerFiltros, nomesDasContas } from "@/lib/social/tipos";

export default async function CalendarioSocial({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireEscritorio();
  const [config, fila, analytics, sp] = await Promise.all([configSocial(), filaSocial(), analyticsSocial(), searchParams]);
  if (!config.ok) return <Aviso tom="erro">{config.mensagem}</Aviso>;
  const f = lerFiltros(sp);
  const hoje = hojeSP();
  const mes = typeof sp.mes === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes) ? sp.mes : hoje.slice(0, 7);
  // Cada item da fila entra pela própria conta (05/12/2026, @vinicius.zatti); os posts lidos da rede são do @viniciusczanetti.
  const ids = new Set(contasDoFiltro(config.config, f).filter((c) => c.conectada).map((c) => c.id));
  const entra = ids.size > 0;
  const daFila = (fila.ok ? fila.itens : []).filter((i) => ids.has(i.conta ?? CONTA_COM_DADOS));
  const itens = itensCalendario(daFila, ids.has(CONTA_COM_DADOS) && analytics.ok ? analytics.dados.posts : []);
  const conta = config.config.contas.find((c) => c.id === CONTA_COM_DADOS)?.nome ?? "@viniciusczanetti";
  return (
    <div className="flex flex-col gap-3">
      {!fila.ok && <Aviso tom="erro">{fila.mensagem}</Aviso>}
      {!entra && <Aviso>Nenhuma conta deste filtro está conectada ainda. Conecte em Contas sociais.</Aviso>}
      <Calendario key={mes} itens={itens} mes={mes} hoje={hoje} conta={conta} nomes={nomesDasContas(config.config)} />
    </div>
  );
}
