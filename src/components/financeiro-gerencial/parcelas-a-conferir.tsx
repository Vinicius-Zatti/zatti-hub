import Link from "next/link";
import { DicaCalculo } from "@/components/dica-calculo";
import { Th } from "@/components/tabela";
import { TabelaRolavel } from "@/components/tabela-rolavel";
import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";
import type { ParcelaAConferir } from "@/lib/financeiro-gerencial/parcelas-a-conferir";

const moeda = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Duplicatas das notas da Sefaz ainda não lançadas (15/12/2026). Lista à parte, com total próprio: não é conta
 * confirmada, não se paga por aqui e não soma nos cartões nem na tabela de contas. */
export function ParcelasAConferir({ parcelas }: { parcelas: ParcelaAConferir[] }) {
  if (parcelas.length === 0) return null;
  const total = parcelas.reduce((a, p) => a + p.valorCentavos, 0);
  return (
    <section className="flex flex-col gap-2" aria-labelledby="titulo-a-conferir">
      <h2 id="titulo-a-conferir" className="flex items-center gap-1 font-display text-lg font-bold text-azul-noite">
        A conferir ({parcelas.length})
        <DicaCalculo
          rotulo="Parcelas a conferir"
          texto="Vencimentos e valores que vieram nas notas buscadas na Sefaz e que ainda não foram lançadas. Não entram na DRE, no saldo nem nos totais desta tela. Ao lançar a nota, ela sai daqui e vira conta a pagar. O Hub não tem o código de barras: o pagamento é no banco."
        />
      </h2>
      <TabelaRolavel className="max-h-[50vh] rounded-lg border border-cinza-claro bg-branco" ariaLabel="Parcelas a conferir">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="bg-azul-petroleo text-branco">
              <Th larguraFixa="96px">Vencimento</Th>
              <Th>Fornecedor</Th>
              <Th>Nota</Th>
              <Th align="right" larguraFixa="120px">Valor</Th>
              <Th align="center" larguraFixa="150px">Situação</Th>
              <Th align="center" larguraFixa="150px">Ação</Th>
            </tr>
          </thead>
          <tbody>
            {parcelas.map((p) => (
              <tr key={p.chave} className="border-t border-cinza-claro">
                <td className="whitespace-nowrap px-3 py-2">{formatarDataBr(p.vencimento)}</td>
                <td className="max-w-[240px] truncate px-3 py-2" title={p.fornecedor}>{p.fornecedor}</td>
                <td className="whitespace-nowrap px-3 py-2">
                  {p.numero ?? "-"}
                  {p.totalParcelas > 1 && <span className="text-xs text-cinza-medio"> · parcela {p.parcela} de {p.totalParcelas}</span>}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right">{moeda(p.valorCentavos)}</td>
                <td className="px-3 py-2 text-center">
                  <span
                    className="rounded-full bg-ambar/20 px-2 py-0.5 text-xs font-semibold text-azul-noite"
                    title={p.pareceLancada ? "Existe uma conta lançada com a mesma nota ou fornecedor e o mesmo valor. Confira antes de lançar; se for ela, use Anexar na Caixa de Entrada." : undefined}
                  >
                    {p.pareceLancada ? "Parece já lançada" : "A conferir"}
                  </span>
                </td>
                <td className="px-3 py-2 text-center">
                  <Link
                    href={`/financeiro-gerencial/caixa-entrada?entrada=${encodeURIComponent(p.entradaId)}`}
                    className="whitespace-nowrap rounded-md bg-azul-noite px-3 py-1.5 text-xs font-bold text-branco hover:brightness-110"
                  >
                    Conferir e lançar
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-azul-petroleo bg-off-white font-semibold text-cinza">
              <td colSpan={3} className="px-3 py-2 text-right text-xs uppercase tracking-wide text-cinza-medio">Total a conferir</td>
              <td className="whitespace-nowrap px-3 py-2 text-right">{moeda(total)}</td>
              <td colSpan={2}></td>
            </tr>
          </tfoot>
        </table>
      </TabelaRolavel>
    </section>
  );
}
