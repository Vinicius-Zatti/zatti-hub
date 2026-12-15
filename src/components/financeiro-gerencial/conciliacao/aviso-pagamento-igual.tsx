"use client";

import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";
import type { PagamentoRegistrado } from "@/lib/banco/conciliacao-decisoes";
import type { ItemFila } from "@/lib/banco/conciliacao";
import { brl, MensagemErro, useEnvioDecisao } from "./comum";

/** Já existe um conciliado com a mesma conta, data e valor: a pessoa diz se é o mesmo antes de lançar de novo. */
export function AvisoPagamentoIgual({
  movimento,
  igual,
  aoDizerQueSaoDois,
  aoConcluir,
}: {
  movimento: ItemFila;
  igual: PagamentoRegistrado;
  aoDizerQueSaoDois: () => void;
  aoConcluir: (texto: string) => void;
}) {
  const { enviar, pendente, erro } = useEnvioDecisao(aoConcluir);
  return (
    <div className="flex flex-col gap-2 rounded-md border border-ambar bg-ambar/10 p-3 text-sm">
      <p className="font-semibold">Já existe um igual conciliado: mesma conta, mesma data e mesmo valor.</p>
      <p>
        {formatarDataBr(igual.data)} · {brl(igual.valor)} · {igual.descricao}
        {igual.detalhe && <span className="block text-xs text-cinza-medio">{igual.detalhe}</span>}
      </p>
      <p className="text-xs text-cinza-medio">
        Se for o mesmo, nada novo é lançado. Só são dois quando o dinheiro saiu ou entrou duas vezes na conta.
      </p>
      <MensagemErro texto={erro} />
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={pendente} onClick={aoDizerQueSaoDois} className="rounded-md border border-azul-petroleo px-3 py-1.5 font-semibold text-azul-petroleo disabled:opacity-50">
          São dois pagamentos de verdade
        </button>
        <button
          type="button"
          disabled={pendente}
          onClick={() => enviar([{ movimentoId: movimento.id, acao: "mesmo_pagamento", movimentoIgualId: igual.id }], "Ligado ao pagamento já conciliado. Nada novo foi lançado.")}
          className="rounded-md bg-ambar px-3 py-1.5 font-bold text-azul-noite disabled:opacity-50"
        >
          {pendente ? "Gravando..." : "É o mesmo pagamento"}
        </button>
      </div>
    </div>
  );
}
