import { redirect } from "next/navigation";
import { requireFreelancers } from "@/lib/freelancers/acesso";
import { listarCheckins, LIMITE_CHECKINS } from "@/lib/freelancers/servidor";
import { DIAS_SEMANA, frequenciaPorPessoa } from "@/lib/freelancers/grupo";
import { formatarReais } from "@/lib/freelancers/regras";
import { formatarDataBr, hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";
import { Th } from "@/components/tabela";
import { TabelaRolavel } from "@/components/tabela-rolavel";

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const ORDEM = [1, 2, 3, 4, 5, 6, 0];

/** Dias trabalhados por pessoa. Só Vinícius (01/01/2027), com a mesma trava do Financeiro; o banco repete. */
export default async function FreelancersFrequenciaPage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string }> }) {
  const acesso = await requireFreelancers();
  if (!acesso.titularFinanceiro) redirect("/freelancers");
  const params = await searchParams;
  const hoje = hojeIsoBrasil();
  const ate = params.ate && DIA.test(params.ate) && params.ate <= hoje ? params.ate : hoje;
  const de = params.de && DIA.test(params.de) && params.de <= ate ? params.de : `${ate.slice(0, 8)}01`;
  const campo = "rounded-md border border-cinza-claro bg-branco px-3 py-2 text-base sm:text-sm";
  const { checkins, cortado } = await listarCheckins(acesso, de, ate);
  const pessoas = frequenciaPorPessoa(checkins);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-2xl font-bold text-azul-noite">Frequência por pessoa</h1>
        <p className="text-sm text-cinza-medio">Quantos dias cada freelancer trabalhou no período. Só você vê esta tela.</p>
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
      {pessoas.length === 0 ? (
        <p className="rounded-lg border border-cinza-claro bg-branco p-4 text-sm text-cinza-medio">Nenhuma diária neste período.</p>
      ) : (
        <TabelaRolavel ariaLabel="Frequência por pessoa">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-azul-petroleo text-branco">
                <Th fixo>Freelancer</Th>
                <Th>Setor</Th>
                <Th align="right">Dias</Th>
                {ORDEM.map((n) => (
                  <Th key={n} align="right">{DIAS_SEMANA[n].slice(0, 3)}</Th>
                ))}
                <Th>Último dia</Th>
                <Th align="right">Total em diárias</Th>
              </tr>
            </thead>
            <tbody>
              {pessoas.map((p) => (
                <tr key={p.freelancerId} className="border-b border-cinza-claro last:border-0">
                  <td className="max-w-[220px] truncate px-3 py-2 font-semibold text-azul-noite" title={p.nome}>{p.nome}</td>
                  <td className="px-3 py-2">{p.funcao ?? "A confirmar"}</td>
                  <td className="px-3 py-2 text-right font-semibold">{p.dias}</td>
                  {ORDEM.map((n) => (
                    <td key={n} className="px-3 py-2 text-right">{p.porSemana[n] || "-"}</td>
                  ))}
                  <td className="px-3 py-2 whitespace-nowrap">{formatarDataBr(p.ultimo)}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">{formatarReais(p.total)}{p.faltam > 0 && <span className="block text-xs font-semibold text-ambar">parcial, {p.faltam === 1 ? "falta 1 valor" : `faltam ${p.faltam} valores`}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaRolavel>
      )}
    </div>
  );
}
