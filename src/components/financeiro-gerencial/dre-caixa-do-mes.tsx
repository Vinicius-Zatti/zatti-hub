"use client";

import Link from "next/link";
import { DicaCalculo } from "@/components/dica-calculo";
import { ModalFlutuante } from "@/components/modal-flutuante";
import { formatarNumero } from "@/components/financeiro-gerencial/tabela-anual";
import type { CaixaDoMes, LinhaCaixaDoMes } from "@/lib/financeiro-gerencial/caixa-do-mes";
import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";
import { MESES_POR_EXTENSO } from "@/lib/financeiro-gerencial/dre-avisos";
import { EXPLICACAO_CALCULO } from "@/lib/financeiro-gerencial/explicacoes-dre";

function comSinal(v: number): string {
  return `${v > 0 ? "+" : ""}${formatarNumero(v)}`;
}

function Linha({ rotulo, valor, dica, total = false }: { rotulo: string; valor: string; dica?: string; total?: boolean }) {
  return (
    <li className={`flex items-start justify-between gap-3 px-3 py-2 text-sm ${total ? "bg-off-white font-bold text-azul-noite" : "text-cinza"}`}>
      <span className="min-w-0 break-words">
        {rotulo}
        {dica && (
          <span className="ml-1.5 inline-flex align-middle">
            <DicaCalculo texto={dica} rotulo={rotulo} />
          </span>
        )}
      </span>
      <span className="shrink-0 whitespace-nowrap text-right font-mono">{valor}</span>
    </li>
  );
}

function Lista({ linhas }: { linhas: LinhaCaixaDoMes[] }) {
  return linhas.map((l) => <Linha key={l.id} rotulo={l.rotulo} valor={comSinal(l.valor)} dica={l.dica} />);
}

const CLASSE_LISTA = "divide-y divide-cinza-claro overflow-hidden rounded-lg border border-cinza-claro bg-branco";

/** Janela "Ver caixa" do Resultado Econômico (Vinícius, 01/01/2027): "ao lado do resultado econômico o
 * botão pra ver o fluxo de caixa, aí eu já teria visto que na verdade foi só 8 mil que faltou". */
export function DreCaixaDoMes({ ano, caixa, onFechar }: { ano: number; caixa: CaixaDoMes | null; onFechar: () => void }) {
  if (!caixa) return null;
  const mes = MESES_POR_EXTENSO[caixa.mes];
  const faltou = caixa.caixa < 0;
  const verbo = faltou ? "Faltaram" : "Sobraram";
  const manchete =
    caixa.caixa === 0 ? "O caixa ficou no zero a zero" : `${verbo} R$ ${formatarNumero(Math.abs(caixa.caixa))} no caixa`;
  const { saldoContas } = caixa;
  const fraseSaldo =
    saldoContas.variacao === 0
      ? `O saldo das contas ficou igual, em ${formatarNumero(saldoContas.fim)}.`
      : `O saldo das contas ${saldoContas.variacao < 0 ? "caiu" : "subiu"} de ${formatarNumero(saldoContas.inicio)} para ${formatarNumero(saldoContas.fim)}.`;

  return (
    <ModalFlutuante aberto onFechar={onFechar}>
      <div className="flex flex-col gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-azul-noite">
            Caixa de {mes} de {ano}
          </h2>
          <p className="text-sm text-cinza-medio">Dinheiro que entrou e saiu das contas de verdade, pela data do pagamento.</p>
        </div>

        {caixa.semBaixas ? (
          <div role="status" className="rounded-lg border border-ambar bg-ambar/10 p-4 text-sm text-cinza">
            <p className="font-semibold text-azul-noite">Ainda não dá para dizer quanto sobrou ou faltou.</p>
            <p className="mt-1">Nenhum pagamento ou recebimento de {mes} entra no caixa. Falta dar baixa, conciliar o extrato ou conferir a data do saldo inicial das contas.</p>
          </div>
        ) : (
          <div className="rounded-lg border border-cinza-claro bg-branco p-4">
            {caixa.avisos.length > 0 && <p className="text-xs font-semibold text-cinza-medio">Pelo que está lançado até agora:</p>}
            <p className={`flex items-center gap-2 font-display text-xl font-bold ${faltou ? "text-vermelho" : "text-azul-noite"}`}>
              {manchete}
              <DicaCalculo texto={EXPLICACAO_CALCULO.caixa_do_mes} rotulo="Caixa do mês" />
            </p>
            <p className="mt-1 text-sm text-cinza">
              Entraram <span className="font-mono">{formatarNumero(caixa.entrou)}</span> e saíram{" "}
              <span className="font-mono">{formatarNumero(caixa.saiu)}</span>.
            </p>
          </div>
        )}

        {caixa.avisos.length > 0 && (
          <div role="status" className="rounded-lg border border-ambar bg-ambar/10 p-3 text-sm text-cinza">
            <p className="font-semibold text-azul-noite">O caixa deste mês pode estar incompleto.</p>
            <ul className="mt-1 list-disc pl-5">
              {caixa.avisos.map((a) => (
                <li key={a} className="break-words">
                  {a}
                </li>
              ))}
            </ul>
          </div>
        )}

        {!caixa.semBaixas && (
          <>
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-bold text-azul-noite">{faltou ? "De onde veio o que faltou" : "O que aconteceu com o saldo das contas"}</h3>
              <ul className={CLASSE_LISTA}>
                <Linha rotulo="Caixa do mês" valor={formatarNumero(caixa.caixa)} />
                <Lista linhas={caixa.aportes} />
                <Linha
                  rotulo={saldoContas.variacao < 0 ? "Saiu do saldo das contas" : "Ficou no saldo das contas"}
                  valor={formatarNumero(saldoContas.variacao)}
                  dica={EXPLICACAO_CALCULO.caixa_saldo_contas}
                  total
                />
              </ul>
              <p className="text-xs text-cinza-medio">{fraseSaldo}</p>
              {caixa.ultimosLancamentos.length > 0 && (
                <p className="text-xs text-cinza-medio">
                  Último lançamento do mês em cada conta: {caixa.ultimosLancamentos.map((u) => `${u.conta}, ${formatarDataBr(u.data).slice(0, 5)}`).join("; ")}.
                </p>
              )}
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-bold text-azul-noite">Por que é diferente do resultado econômico</h3>
              <p className="text-xs text-cinza-medio">
                O resultado conta o que foi vendido e gasto no mês, pago ou não. O caixa conta só o dinheiro que entrou e saiu.
              </p>
              <ul className={CLASSE_LISTA}>
                <Linha rotulo="Resultado econômico" valor={formatarNumero(caixa.resultadoEconomico)} dica={EXPLICACAO_CALCULO.resultado_economico} />
                <Lista linhas={caixa.ponte} />
                <Linha rotulo="Caixa do mês" valor={formatarNumero(caixa.caixa)} total />
              </ul>
            </section>
          </>
        )}

        <Link
          href={`/financeiro-gerencial/dfc?ano=${ano}&visao=realizado&mes=${caixa.mes + 1}`}
          className="rounded-lg bg-azul-noite px-4 py-2.5 text-center text-sm font-bold text-branco"
        >
          Abrir a DFC completa de {mes}
        </Link>
      </div>
    </ModalFlutuante>
  );
}
