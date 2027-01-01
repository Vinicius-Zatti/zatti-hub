"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Th } from "@/components/tabela";
import { TabelaRolavel } from "@/components/tabela-rolavel";
import { conferirDiaGrupoAction, desfazerPagamentoGrupoAction } from "@/app/(app)/freelancers/actions";
import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";
import { faltaPorExtenso } from "@/lib/freelancers/grupo";
import { formatarReais } from "@/lib/freelancers/regras";

export type LinhaDiaria = { id: string; nome: string; funcao: string | null; valor: number | null; pago: number; falta: number | null; aviso: string | null; situacao: string; mudou: boolean };
export type LinhaPagamento = { id: string; nome: string | null; tipo: string; dias: string; pix: number; dinheiro: number; total: number; aDescontar: number; situacao: string; mudou: boolean; desfaz: boolean; semDespesa: boolean };

/** As diárias e os pagamentos de um dia do grupo, com a conferência do dia inteiro. As linhas já vêm prontas do servidor. */
export function DiaGrupo({ dia, passado, desde, marca, diarias, totais, pagamentos, aguardando, podeConferir }: { dia: string; passado: boolean; desde: string; marca: string | null; diarias: LinhaDiaria[]; totais: { pago: number; semProva: number; falta: number; aConfirmar: number }; pagamentos: LinhaPagamento[]; aguardando: number; podeConferir: boolean }) {
  const router = useRouter();
  const [ocupado, startTransition] = useTransition();
  const [mensagem, setMensagem] = useState<{ erro: boolean; texto: string } | null>(null);
  const antes = dia < desde;

  return (
    <div className="flex flex-col gap-5">
      {antes && <p className="text-sm font-semibold text-ambar">Este dia é de antes de {formatarDataBr(desde)}, quando os lançamentos começaram: fica só como registro.</p>}
      {podeConferir && !antes && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={ocupado || aguardando === 0}
            onClick={() =>
              startTransition(async () => {
                const r = await conferirDiaGrupoAction(dia, marca ?? "");
                setMensagem("erro" in r ? { erro: true, texto: r.erro } : { erro: false, texto: `Conferido: ${r.diarias} diárias e ${r.pagamentos} pagamentos.` });
                router.refresh();
              })
            }
            className="self-start rounded-md bg-azul-noite px-4 py-2.5 text-sm font-semibold text-branco disabled:opacity-60"
          >
            {ocupado ? "Conferindo..." : aguardando === 0 ? "Nada para conferir neste dia" : "Conferir o dia inteiro e lançar os pagamentos"}
          </button>
          <p className="text-xs text-cinza-medio">O que está com dúvida fica de fora até responderem no grupo.</p>
        </div>
      )}
      {mensagem && <p className={`text-sm ${mensagem.erro ? "text-vermelho" : "text-verde"}`}>{mensagem.texto}</p>}

      <section className="flex flex-col gap-2">
        <h2 className="font-display text-lg font-bold text-azul-noite">Quem trabalhou</h2>
        {diarias.length === 0 ? (
          <p className="rounded-lg border border-cinza-claro bg-branco p-4 text-sm text-cinza-medio">Nenhuma diária lida do grupo neste dia.</p>
        ) : (
          <TabelaRolavel ariaLabel="Diárias do dia">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-azul-petroleo text-branco">
                  <Th fixo>Freelancer</Th>
                  <Th>Setor</Th>
                  <Th align="right">Diária</Th>
                  <Th align="right">Pago</Th>
                  <Th align="right">Falta pagar</Th>
                  <Th>Situação</Th>
                </tr>
              </thead>
              <tbody>
                {diarias.map((c) => {
                  const { valor, pago } = c;
                  return (
                    <tr key={c.id} className="border-b border-cinza-claro last:border-0">
                      <td className="max-w-[220px] truncate px-3 py-2 font-semibold text-azul-noite" title={c.nome}>{c.nome}</td>
                      <td className="px-3 py-2">{c.funcao ?? "A confirmar"}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{valor === null ? "A confirmar" : formatarReais(valor)}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{formatarReais(pago)}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{c.falta === null ? "A confirmar" : formatarReais(c.falta)}</td>
                      <td className="px-3 py-2 text-xs text-cinza">
                        {c.aviso && <span className="block font-semibold text-azul-noite">{c.aviso}</span>}
                        {c.situacao}
                        {c.mudou && <span className="block font-semibold text-vermelho">O grupo corrigiu depois da conferência</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaRolavel>
        )}
        <p className="text-sm text-azul-noite">
          Pago no dia: <strong>{formatarReais(totais.pago)}</strong>
          {totais.semProva > 0 && ` (${formatarReais(totais.semProva)} marcados como pagos, falta dizer o meio)`}. Falta pagar do dia: <strong>{faltaPorExtenso(totais.falta, totais.aConfirmar)}</strong>.
          {passado && <span className="block text-xs text-cinza-medio">Situação de hoje, com os pagamentos feitos depois deste dia.</span>}
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-display text-lg font-bold text-azul-noite">Pagamentos feitos neste dia</h2>
        {pagamentos.length === 0 ? (
          <p className="rounded-lg border border-cinza-claro bg-branco p-4 text-sm text-cinza-medio">Nenhum pagamento lido do grupo neste dia.</p>
        ) : (
          <TabelaRolavel ariaLabel="Pagamentos do dia">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-azul-petroleo text-branco">
                  <Th fixo>Para quem</Th>
                  <Th>O que é</Th>
                  <Th>Dias pagos</Th>
                  <Th align="right">Pix</Th>
                  <Th align="right">Dinheiro</Th>
                  <Th align="right">Total</Th>
                  <Th>Financeiro</Th>
                  {podeConferir && <Th align="center">Ação</Th>}
                </tr>
              </thead>
              <tbody>
                {pagamentos.map((p) => (
                  <tr key={p.id} className="border-b border-cinza-claro last:border-0">
                    <td className="max-w-[220px] truncate px-3 py-2 font-semibold text-azul-noite" title={p.nome ?? ""}>{p.nome ?? "A confirmar"}</td>
                    <td className="px-3 py-2">{p.tipo}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{p.dias || "-"}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">{p.pix ? formatarReais(p.pix) : "-"}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">{p.dinheiro ? formatarReais(p.dinheiro) : "-"}</td>
                    <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">{formatarReais(p.total)}</td>
                    <td className="max-w-[260px] px-3 py-2 text-xs text-cinza">
                      {p.situacao}
                      {p.aDescontar > 0 && <span className="block">{formatarReais(p.aDescontar)} a mais, para descontar depois</span>}
                      {p.mudou && <span className="block font-semibold text-vermelho">O grupo mudou depois da conferência</span>}
                    </td>
                    {podeConferir && (
                      <td className="px-3 py-2 text-center">
                        {p.desfaz && (
                          <button
                            type="button"
                            disabled={ocupado}
                            onClick={() =>
                              startTransition(async () => {
                                const r = await desfazerPagamentoGrupoAction(p.id);
                                setMensagem("erro" in r ? { erro: true, texto: r.erro } : null);
                                router.refresh();
                              })
                            }
                            className="rounded-md border border-cinza-claro px-3 py-1.5 text-xs font-semibold text-azul-noite disabled:opacity-60"
                          >
                            {p.semDespesa ? "Tirar este registro" : "Desfazer e tirar a despesa"}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaRolavel>
        )}
      </section>
    </div>
  );
}
