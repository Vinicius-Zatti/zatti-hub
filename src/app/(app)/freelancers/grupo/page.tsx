import { redirect } from "next/navigation";
import { requireFreelancers } from "@/lib/freelancers/acesso";
import { carregarConfiguracao, listarCheckins } from "@/lib/freelancers/servidor";
import { listarPagamentosGrupo } from "@/lib/freelancers/grupo-servidor";
import { possiveisRepetidos, saiuSemLancar, totalPagamento } from "@/lib/freelancers/grupo";
import { formatarReais } from "@/lib/freelancers/regras";
import { listarContasFinanceirasComSaldos } from "@/lib/banco/financeiro-gerencial";
import { formatarDataBr, hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";
import { DiaGrupo } from "@/components/freelancers/dia-grupo";
import { DicaCalculo } from "@/components/dica-calculo";

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const ontem = (hoje: string) => new Date(Date.parse(`${hoje}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Dia do grupo: quem trabalhou, o que foi pago e o que falta, lido do WhatsApp. Só a Zatti confere. */
export default async function FreelancersGrupoPage({ searchParams }: { searchParams: Promise<{ dia?: string }> }) {
  const acesso = await requireFreelancers();
  const configuracao = await carregarConfiguracao(acesso);
  if (!configuracao?.grupoDesde) redirect("/freelancers");
  const hoje = hojeIsoBrasil();
  const params = await searchParams;
  const dia = params.dia && DIA.test(params.dia) && params.dia <= hoje ? params.dia : ontem(hoje);
  const ehZatti = acesso.role === "master";
  const [{ checkins }, pagamentos] = await Promise.all([listarCheckins(acesso, dia, dia), listarPagamentosGrupo(acesso, configuracao.grupoDesde)]);
  // Saldo é do Financeiro: só para a Zatti, e a falta de acesso não derruba a tela.
  const contas = ehZatti ? await listarContasFinanceirasComSaldos(acesso.unidadeId).catch(() => []) : [];
  const conta = contas.find((c) => c.id === configuracao.grupoContaPixId);

  const repetidos = ehZatti ? possiveisRepetidos(pagamentos) : [];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-2xl font-bold text-azul-noite">Freelancers de {formatarDataBr(dia)}</h1>
        <p className="text-sm text-cinza-medio">Lido do grupo de freelancers no WhatsApp. O dia de trabalho vira às 5h: a lista mandada de madrugada é do dia anterior.</p>
      </div>
      <form className="flex flex-wrap items-end gap-3" method="get">
        <label className="flex flex-col gap-1 text-sm font-semibold text-azul-noite">
          Dia
          <input type="date" name="dia" defaultValue={dia} max={hoje} className="rounded-md border border-cinza-claro bg-branco px-3 py-2 text-base sm:text-sm" />
        </label>
        <button type="submit" className="rounded-md bg-azul-noite px-4 py-2 text-sm font-semibold text-branco">
          Mostrar este dia
        </button>
      </form>
      {ehZatti && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-cinza-claro bg-branco p-3">
            <p className="text-xs text-cinza-medio">Saldo em {conta?.nome ?? "conta de quem paga"}</p>
            <p className="mt-1 font-display text-xl font-bold text-azul-noite">{conta ? formatarReais(conta.saldoAtual) : "-"}</p>
            {conta && conta.saldoInicial === 0 && (
              <p className="mt-1 text-xs text-ambar">Saldo desde {formatarDataBr(configuracao.grupoDesde)}, sem o valor que já estava com ela.</p>
            )}
          </div>
          <div className="rounded-lg border border-cinza-claro bg-branco p-3">
            <p className="flex items-center gap-1 text-xs text-cinza-medio">
              Saiu e ainda não foi lançado
              <DicaCalculo
                rotulo="Saiu e ainda não foi lançado"
                texto={`Tudo que a gerente pagou desde ${formatarDataBr(configuracao.grupoDesde)}, em Pix e em dinheiro, menos o que já virou despesa. Entram reembolso, adiantamento, dúvidas e o que falta conferir.`}
              />
            </p>
            <p className="mt-1 font-display text-xl font-bold text-azul-noite">{formatarReais(saiuSemLancar(pagamentos))}</p>
          </div>
        </div>
      )}
      {repetidos.length > 0 && (
        <div className="rounded-lg border border-ambar/40 bg-ambar/10 p-3 text-sm text-azul-noite">
          <p className="font-semibold">Pode ter pagamento em dobro. Só a Zatti vê este aviso.</p>
          <ul className="mt-1 flex flex-col gap-1">
            {repetidos.map(([a, b]) => (
              <li key={`${a.id}-${b.id}`}>
                {a.nome}: {formatarReais(totalPagamento(a))} em {formatarDataBr(a.data)} e de novo em {formatarDataBr(b.data)}
              </li>
            ))}
          </ul>
        </div>
      )}
      <DiaGrupo dia={dia} desde={configuracao.grupoDesde} checkins={checkins.filter((c) => c.origem === "grupo")} pagamentos={pagamentos} podeConferir={ehZatti} />
    </div>
  );
}
