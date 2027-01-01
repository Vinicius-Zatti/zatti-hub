import { Th } from "@/components/tabela";
import { TabelaRolavel } from "@/components/tabela-rolavel";
import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";
import { formatarReais } from "@/lib/freelancers/regras";
import type { totaisPorDiaEFuncao } from "@/lib/freelancers/grupo";

export function EscolherDia({ dia, hoje }: { dia: string; hoje: string }) {
  return (
    <form className="flex flex-wrap items-end gap-3" method="get">
      <label className="flex flex-col gap-1 text-sm font-semibold text-azul-noite">
        Dia
        <input type="date" name="dia" defaultValue={dia} max={hoje} className="rounded-md border border-cinza-claro bg-branco px-3 py-2 text-base sm:text-sm" />
      </label>
      <button type="submit" className="rounded-md bg-azul-noite px-4 py-2 text-sm font-semibold text-branco">
        Mostrar este dia
      </button>
    </form>
  );
}

/** Freelas do grupo sem nome de ninguém: quantos e quanto, por dia e função. */
export function TotaisPorFuncao({ totais }: { totais: ReturnType<typeof totaisPorDiaEFuncao> }) {
  if (totais.length === 0) return <p className="rounded-lg border border-cinza-claro bg-branco p-4 text-sm text-cinza-medio">Nenhuma diária lida do grupo neste período.</p>;
  return (
    <TabelaRolavel ariaLabel="Diárias por dia e função">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-azul-petroleo text-branco">
            <Th fixo>Dia</Th>
            <Th>Função</Th>
            <Th align="right">Freelancers</Th>
            <Th align="right">Total em diárias</Th>
          </tr>
        </thead>
        <tbody>
          {totais.map((t) => (
            <tr key={`${t.dia}-${t.funcao}`} className="border-b border-cinza-claro last:border-0">
              <td className="px-3 py-2 whitespace-nowrap text-azul-noite">{formatarDataBr(t.dia)}</td>
              <td className="px-3 py-2">{t.funcao}</td>
              <td className="px-3 py-2 text-right">{t.freelas}</td>
              <td className="px-3 py-2 text-right whitespace-nowrap">{formatarReais(t.custo)}{t.faltam > 0 && <span className="block text-xs font-semibold text-ambar">parcial, {t.faltam === 1 ? "falta 1 valor" : `faltam ${t.faltam} valores`}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TabelaRolavel>
  );
}
