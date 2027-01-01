import { redirect } from "next/navigation";
import { temPermissao } from "@/lib/acesso";
import { requireFreelancers } from "@/lib/freelancers/acesso";
import { carregarConfiguracao, listarCheckins, LIMITE_CHECKINS } from "@/lib/freelancers/servidor";
import { listarPagamentosGrupo, vendasPorDia } from "@/lib/freelancers/grupo-servidor";
import { custoPorDia, custoPorDiaDaSemana, DIAS_SEMANA, diaDaSemana, type LinhaCusto, type LinhaSemana } from "@/lib/freelancers/grupo";
import { formatarReais } from "@/lib/freelancers/regras";
import { formatarDataBr, hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";
import { DicaCalculo } from "@/components/dica-calculo";
import { ValorParcial } from "@/components/freelancers/totais-grupo";
import { Th } from "@/components/tabela";
import { TabelaRolavel } from "@/components/tabela-rolavel";

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const percentual = (v: number | null) => (v === null ? "Sem venda lançada" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);

/** Custo de freela sobre a venda, por dia e por dia da semana. Dono e Zatti: a operação não vê venda por aqui. */
export default async function FreelancersCustoPage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string }> }) {
  const acesso = await requireFreelancers();
  if ((acesso.role !== "master" && acesso.role !== "gestao") || !temPermissao(acesso, "vendas", "ver")) redirect("/freelancers");
  const grupoDesde = (await carregarConfiguracao(acesso))?.grupoDesde ?? null;
  const doGrupo = Boolean(grupoDesde);
  const params = await searchParams;
  const hoje = hojeIsoBrasil();
  const ate = params.ate && DIA.test(params.ate) && params.ate <= hoje ? params.ate : hoje;
  const de = params.de && DIA.test(params.de) && params.de <= ate ? params.de : `${ate.slice(0, 8)}01`;
  const campo = "rounded-md border border-cinza-claro bg-branco px-3 py-2 text-base sm:text-sm";
  const [{ checkins, cortado }, vendas, pagamentos] = await Promise.all([listarCheckins(acesso, de, ate, doGrupo), vendasPorDia(acesso, de, ate), grupoDesde ? listarPagamentosGrupo(acesso, de) : []]);
  const dias = custoPorDia(checkins, vendas, pagamentos);
  const semana = custoPorDiaDaSemana(dias);
  const faltam = dias.reduce((s, d) => s + d.faltam, 0);
  const semVenda = dias.filter((d) => d.freelas > 0 && d.venda === null).length;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-2xl font-bold text-azul-noite">Custo de freelancer sobre a venda</h1>
        <p className="flex items-center gap-1 text-sm text-cinza-medio">
          Quanto da venda de cada dia foi para diária de freelancer.
          <DicaCalculo rotulo="Custo sobre a venda" texto="Soma das diárias do dia, pagas ou não, dividida pela venda total do dia no Consolidado de Vendas. Passagem, reembolso e adiantamento ficam de fora. Diária sem valor na lista, ou paga sem dizer o dia, não entra na soma até responderem no grupo." />
        </p>
      </div>
      <form className="flex flex-wrap items-end gap-3" method="get">
        <label className="flex flex-col gap-1 text-sm font-semibold text-azul-noite">
          De
          <input type="date" name="de" defaultValue={de} max={hoje} className={campo} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-azul-noite">
          Até
          <input type="date" name="ate" defaultValue={ate} max={hoje} className={campo} />
        </label>
        <button type="submit" className="rounded-md bg-azul-noite px-4 py-2 text-sm font-semibold text-branco">
          Mostrar este período
        </button>
      </form>
      {cortado && <p className="text-sm font-semibold text-ambar">O período tem mais de {LIMITE_CHECKINS} diárias. Diminua as datas para ver todas.</p>}
      {faltam > 0 && <p className="text-sm font-semibold text-ambar">Custo parcial, {faltam === 1 ? "falta 1 valor" : `faltam ${faltam} valores`}: entram quando responderem no grupo.</p>}
      {semVenda > 0 && (
        <p className="text-sm font-semibold text-ambar">
          {semVenda === 1 ? "1 dia com freelancer está sem a venda lançada" : `${semVenda} dias com freelancer estão sem a venda lançada`} no Consolidado de Vendas: o percentual aparece quando a venda entrar.
        </p>
      )}
      <Tabela titulo="Média por dia da semana" coluna="Dia da semana" linhas={semana} rotulo={(l) => l.chave} />
      <Tabela titulo="Dia a dia" coluna="Dia" linhas={dias} rotulo={(l) => `${formatarDataBr(l.chave)}, ${DIAS_SEMANA[diaDaSemana(l.chave)].toLowerCase()}`} />
    </div>
  );
}

function Tabela({ titulo, coluna, linhas, rotulo }: { titulo: string; coluna: string; linhas: (LinhaCusto | LinhaSemana)[]; rotulo: (l: LinhaCusto | LinhaSemana) => string }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-display text-lg font-bold text-azul-noite">{titulo}</h2>
      {linhas.length === 0 ? (
        <p className="rounded-lg border border-cinza-claro bg-branco p-4 text-sm text-cinza-medio">Nenhuma diária neste período.</p>
      ) : (
        <TabelaRolavel ariaLabel={titulo}>
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-azul-petroleo text-branco">
                <Th fixo>{coluna}</Th>
                <Th align="right">Freelancers</Th>
                <Th align="right">Custo</Th>
                <Th align="right">Venda</Th>
                <Th align="right">Custo sobre a venda</Th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.chave} className="border-b border-cinza-claro last:border-0">
                  <td className="px-3 py-2 font-semibold whitespace-nowrap text-azul-noite">
                    {rotulo(l)}
                    {"deFora" in l && l.deFora > 0 && (
                      <span className="block text-xs font-semibold text-ambar">{l.deFora === 1 ? "1 dia ficou de fora" : `${l.deFora} dias ficaram de fora`}, com valor a confirmar</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">{l.custo === null ? "-" : l.freelas.toLocaleString("pt-BR")}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">{l.custo === null ? "A confirmar" : <ValorParcial valor={l.custo} faltam={l.faltam} />}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">{l.venda === null ? "-" : formatarReais(l.venda)}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">{l.custo === null || (l.venda !== null && l.percentual === null && l.faltam > 0) ? "A confirmar" : percentual(l.percentual)}{l.faltam > 0 && l.percentual !== null && " (parcial)"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaRolavel>
      )}
    </section>
  );
}
