"use client";

import Link from "next/link";
import { ModalFlutuante } from "@/components/modal-flutuante";
import { formatarNumero } from "@/components/financeiro-gerencial/tabela-anual";
import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";
import { somarValores } from "@/lib/financeiro-gerencial/parcelas";
import { possiveisDuplicados, type LancamentoDetalhe } from "@/lib/financeiro-gerencial/dre-detalhe";

const ROTULO_STATUS: Record<string, string> = { aberto: "em aberto", parcial: "pago em parte", quitado: "pago" };

/** Janela com os lançamentos que formam o valor de uma conta da DRE (Vinícius, 08/12/2026:
 * "clico em aluguel 5.750 e vejo do que se trata, quais pagamentos, em quais datas").
 * Cada lançamento leva direto à edição dele em Despesas/Receitas. */
export function DreDetalheConta({
  aberto,
  onFechar,
  conta,
  periodo,
  valorNaDre,
  lancamentos,
}: {
  aberto: boolean;
  onFechar: () => void;
  conta: string;
  periodo: string;
  /** Valor que a DRE mostra no período (para dizer se a lista fecha com ele). */
  valorNaDre: number | null;
  lancamentos: LancamentoDetalhe[];
}) {
  const total = somarValores(lancamentos.map((l) => l.valor));
  const duplicados = possiveisDuplicados(lancamentos);
  const diferenca = valorNaDre === null ? 0 : Math.round((valorNaDre - total) * 100) / 100;

  return (
    <ModalFlutuante aberto={aberto} onFechar={onFechar} larga>
      <div className="flex flex-col gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-azul-noite">{conta}</h2>
          <p className="text-sm text-cinza-medio">
            {periodo} - {lancamentos.length} {lancamentos.length === 1 ? "lançamento" : "lançamentos"}, total {formatarNumero(total)}
          </p>
        </div>

        {duplicados.size > 0 && (
          <p role="status" className="rounded-lg border border-ambar bg-ambar/10 p-3 text-sm text-cinza">
            <span className="font-semibold text-azul-noite">Confira os marcados como possível duplicado:</span> mesmo mês, mesmo valor e mesmo
            fornecedor ou descrição.
          </p>
        )}
        {diferenca !== 0 && (
          <p className="text-xs text-cinza-medio">
            A DRE mostra {formatarNumero(valorNaDre)}; a diferença de {formatarNumero(diferenca)} não vem de lançamento desta lista.
          </p>
        )}

        {lancamentos.length === 0 ? (
          <p className="rounded-lg bg-branco p-4 text-sm text-cinza-medio">Nenhum lançamento nesta conta no período.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {lancamentos.map((l) => (
              <li key={l.id} className={`rounded-lg border bg-branco p-3 ${duplicados.has(l.id) ? "border-ambar" : "border-cinza-claro"}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-azul-noite">
                      {l.descricao || "(sem descrição)"}
                      {duplicados.has(l.id) && (
                        <span className="ml-2 rounded-full bg-ambar/20 px-1.5 py-0.5 text-[10px] font-semibold text-azul-noite">possível duplicado</span>
                      )}
                    </p>
                    <p className="text-xs text-cinza-medio">
                      Competência {formatarDataBr(l.competencia)}
                      {l.fornecedor && ` - ${l.fornecedor}`}
                      {l.documentoNumero && ` - nota ${l.documentoNumero}`}
                      {l.recorrente && " - recorrente"}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-semibold text-azul-noite">{formatarNumero(l.valor)}</span>
                    <Link
                      href={`/financeiro-gerencial/lancamentos/${l.tipo === "receita" ? "receitas" : "despesas"}?editar=${l.id}`}
                      className="rounded-md border border-cinza-claro px-2 py-1 text-xs font-semibold text-azul-petroleo hover:border-azul-petroleo"
                      title="Abre o lançamento para conferir ou corrigir"
                    >
                      Abrir lançamento
                    </Link>
                  </div>
                </div>
                <ul className="mt-2 flex flex-col gap-0.5 border-t border-cinza-claro pt-2 text-xs text-cinza">
                  {l.parcelas.map((p) => (
                    <li key={p.numero} className="flex flex-wrap justify-between gap-2">
                      <span>
                        {p.totalParcelas > 1 ? `Parcela ${p.numero}/${p.totalParcelas} - ` : ""}vence {formatarDataBr(p.vencimento)} - {ROTULO_STATUS[p.status] ?? p.status}
                        {p.pagaEm && ` em ${formatarDataBr(p.pagaEm)}`}
                      </span>
                      <span className="font-mono">{formatarNumero(p.valor)}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </div>
    </ModalFlutuante>
  );
}
