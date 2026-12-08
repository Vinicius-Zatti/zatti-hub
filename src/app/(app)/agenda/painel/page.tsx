import { requireAgenda } from "@/lib/acesso";
import { listarItensDoPainel } from "@/lib/banco/agenda-painel";
import { PainelDiarioAgenda } from "@/components/agenda/painel-diario";
import { MENSAGEM_ERRO_CARREGAMENTO } from "@/lib/erros";
import { dataIsoValida } from "@/lib/validacao";

export const dynamic = "force-dynamic";

function hojeBrasilIso(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

/** Painel diário da Agenda (08/12/2026): a sessão de Agenda preenche e
 * Vinícius responde aqui, item a item. Substitui os HTMLs diários. */
export default async function AgendaPainelPage({ searchParams }: { searchParams: Promise<{ data?: string | string[] }> }) {
  const acesso = await requireAgenda();
  const params = await searchParams;
  const pedida = (Array.isArray(params.data) ? params.data[0] : params.data)?.trim();
  const valida = Boolean(pedida) && dataIsoValida(pedida as string);
  const hoje = hojeBrasilIso();
  const data = valida ? (pedida as string) : hoje;

  let itens = null;
  try {
    itens = await listarItensDoPainel(acesso.userId, data);
  } catch {
    itens = null;
  }

  if (itens === null) {
    return <p className="rounded-lg border border-vermelho bg-branco p-3 text-sm text-vermelho">{MENSAGEM_ERRO_CARREGAMENTO}</p>;
  }

  return (
    <PainelDiarioAgenda
      data={data}
      hoje={hoje}
      itens={itens}
      avisoData={pedida && !valida ? `"${pedida}" não é uma data válida. Abri o dia de hoje.` : null}
    />
  );
}
