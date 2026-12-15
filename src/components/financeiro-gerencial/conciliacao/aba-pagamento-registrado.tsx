"use client";

import { useEffect, useState } from "react";
import { listarPagamentosRegistradosAction } from "@/app/(app)/financeiro-gerencial/conciliacao/decisoes-actions";
import { DicaCalculo } from "@/components/dica-calculo";
import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";
import { lerValorBusca, paraCentavos, TEXTO_BLOQUEIO_PAGAMENTO } from "@/lib/conciliacao/decisao-tela";
import type { PagamentoRegistrado } from "@/lib/banco/conciliacao-decisoes";
import type { ItemFila } from "@/lib/banco/conciliacao";
import { brl, brlCentavos, MensagemErro, useEnvioDecisao } from "./comum";

const EXPLICACAO = "Diferença = valor do extrato - soma dos pagamentos marcados. Só liga quando a diferença é zero.";
const VAZIA = { texto: "", valor: "", de: "", ate: "" };
const CAMPO = "w-full rounded-md border border-cinza-claro bg-branco px-2 py-1.5";

/** Aba "Pagamento já registrado": liga o extrato ao que já está no financeiro, com ou sem comprovante. */
export function AbaPagamentoRegistrado({ movimento, aoConcluir }: { movimento: ItemFila; aoConcluir: (t: string) => void }) {
  const [campos, setCampos] = useState(VAZIA);
  const [busca, setBusca] = useState(VAZIA);
  const [itens, setItens] = useState<PagamentoRegistrado[] | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const { enviar, pendente, erro } = useEnvioDecisao(aoConcluir);
  const saida = movimento.direcao === "saida";
  const filtrando = Object.values(busca).some((v) => v.trim() !== "");
  const valorInvalido = campos.valor.trim() !== "" && lerValorBusca(campos.valor) === null;

  useEffect(() => {
    let ativo = true;
    listarPagamentosRegistradosAction({
      movimentoId: movimento.id,
      texto: busca.texto.trim(),
      valor: lerValorBusca(busca.valor),
      de: busca.de || null,
      ate: busca.ate || null,
    })
      .then((r) => {
        if (!ativo) return;
        if (r.ok) setItens(r.itens);
        else setFalha(r.mensagem);
      })
      .catch(() => ativo && setFalha("Não foi possível buscar pagamentos já registrados."));
    return () => {
      ativo = false;
    };
  }, [movimento.id, busca]);

  function buscar(nova: typeof VAZIA) {
    setItens(null);
    setFalha(null);
    setMarcados(new Set());
    setCampos(nova);
    setBusca({ ...nova });
  }

  const escolhidos = (itens ?? []).filter((p) => marcados.has(p.id));
  const extrato = paraCentavos(movimento.valor);
  const soma = escolhidos.reduce((a, p) => a + paraCentavos(p.valor), 0);
  const diferenca = extrato - soma;
  const jaLigado = escolhidos.find((p) => p.tipo === "movimento");

  // Pagamento já ligado é escolha única; baixas sem extrato podem somar.
  function alternar(p: PagamentoRegistrado) {
    setMarcados((atual) => {
      if (atual.has(p.id)) return new Set(Array.from(atual).filter((id) => id !== p.id));
      if (p.tipo === "movimento" || jaLigado) return new Set([p.id]);
      return new Set([...Array.from(atual), p.id]);
    });
  }

  function confirmar() {
    if (jaLigado) {
      enviar([{ movimentoId: movimento.id, acao: "mesmo_pagamento", movimentoIgualId: jaLigado.id }], "Ligado ao pagamento já conciliado. Nada novo foi lançado.");
    } else {
      enviar([{ movimentoId: movimento.id, acao: "vincular_baixas", baixaIds: escolhidos.map((p) => p.id) }], "Extrato ligado ao pagamento já registrado.");
    }
  }

  return (
    <div className="flex flex-col gap-3 text-sm">
      <p className="text-xs text-cinza-medio">
        Use quando o {saida ? "pagamento" : "recebimento"} já está no financeiro, nesta conta, mesmo que já tenha comprovante. Nada novo é lançado.{" "}
        {filtrando ? "Mostrando o resultado da busca, em qualquer data que você não limitou." : "Mostrando até 5 dias antes ou depois; use a busca para outras datas."}
      </p>
      <form
        className="grid grid-cols-2 gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valorInvalido) buscar(campos);
        }}
      >
        <label className="col-span-2 flex flex-col gap-1 sm:col-span-1">
          <span className="text-xs font-semibold">Fornecedor ou descrição</span>
          <input value={campos.texto} maxLength={80} onChange={(e) => setCampos({ ...campos, texto: e.target.value })} className={CAMPO} />
        </label>
        <label className="col-span-2 flex flex-col gap-1 sm:col-span-1">
          <span className="text-xs font-semibold">Valor (R$)</span>
          <input value={campos.valor} inputMode="decimal" placeholder="1.700,00" aria-invalid={valorInvalido} onChange={(e) => setCampos({ ...campos, valor: e.target.value })} className={CAMPO} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold">De</span>
          <input type="date" value={campos.de} onChange={(e) => setCampos({ ...campos, de: e.target.value })} className={CAMPO} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold">Até</span>
          <input type="date" value={campos.ate} onChange={(e) => setCampos({ ...campos, ate: e.target.value })} className={CAMPO} />
        </label>
        <div className="col-span-2 flex gap-2 sm:col-span-1">
          <button type="submit" disabled={pendente || valorInvalido} className="rounded-md border border-azul-petroleo px-3 py-1.5 font-semibold text-azul-petroleo disabled:opacity-50">Buscar</button>
          {filtrando && <button type="button" disabled={pendente} onClick={() => buscar(VAZIA)} className="px-2 py-1.5 text-cinza-medio underline">Limpar</button>}
        </div>
      </form>
      {valorInvalido && <p className="text-xs text-vermelho">Escreva o valor como 1.700,00.</p>}
      {itens === null && !falha && <p className="text-cinza-medio">Buscando...</p>}
      {falha && <p className="text-vermelho">{falha}</p>}
      {itens?.length === 0 && <p className="text-cinza-medio">{filtrando ? "Nada encontrado nesta conta com essa busca." : "Nenhum pagamento registrado nesta conta, até 5 dias antes ou depois."}</p>}
      {itens && itens.length > 0 && (
        <ul className="flex max-h-[40vh] flex-col gap-2 overflow-auto">
          {itens.map((p) => (
            <li key={p.id} className={`rounded-md border p-2 ${marcados.has(p.id) ? "border-azul-petroleo bg-azul-petroleo/5" : "border-cinza-claro"} ${p.bloqueio ? "opacity-70" : ""}`}>
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" checked={marcados.has(p.id)} disabled={pendente || p.bloqueio !== null} onChange={() => alternar(p)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold" title={p.descricao}>{p.descricao}</span>
                  {p.detalhe && <span className="block truncate text-xs" title={p.detalhe}>{p.detalhe}</span>}
                  <span className="block text-xs text-cinza-medio">{saida ? "Pago" : "Recebido"} em {formatarDataBr(p.data)} · {brl(p.valor)}</span>
                  <span className="block text-xs">
                    {p.tipo === "baixa" ? "Registrado à mão, ainda sem extrato" : p.origem === "comprovante" ? "Já conciliado pelo comprovante" : "Já conciliado por outro extrato"}
                    {p.igual && <strong> · mesma conta, data e valor</strong>}
                  </span>
                  {p.bloqueio && <span className="block text-xs text-vermelho">{TEXTO_BLOQUEIO_PAGAMENTO[p.bloqueio]}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {itens?.length === 50 && <p className="text-xs text-cinza-medio">Mostrando os 50 mais próximos. Use a busca para chegar no certo.</p>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-cinza-claro/40 p-2">
        <span>Extrato <strong>{brlCentavos(extrato)}</strong></span>
        <span>|</span>
        <span>Selecionado <strong>{brlCentavos(soma)}</strong></span>
        <span>|</span>
        <span className={diferenca === 0 ? "text-verde" : "text-vermelho"}>Diferença <strong>{brlCentavos(diferenca)}</strong></span>
        <DicaCalculo texto={EXPLICACAO} rotulo="Diferença" />
      </div>
      <MensagemErro texto={erro} />
      <div className="flex justify-end">
        <button
          type="button"
          disabled={pendente || escolhidos.length === 0 || diferenca !== 0}
          onClick={confirmar}
          className="rounded-md bg-ambar px-3 py-1.5 text-sm font-bold text-azul-noite disabled:opacity-50"
        >
          {pendente ? "Gravando..." : jaLigado ? "É o mesmo pagamento" : "Confirmar"}
        </button>
      </div>
    </div>
  );
}
