"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { linkOriginalAction } from "@/app/(app)/financeiro-gerencial/caixa-entrada/actions";
import { conciliarFaturaAction, prepararConciliacaoFaturaAction } from "@/app/(app)/financeiro-gerencial/caixa-entrada/fatura-actions";
import { opcoesPlanoDeContas } from "@/components/financeiro-gerencial/documento-modal";
import { BotaoAbrirDocumento } from "@/components/financeiro-gerencial/nota-lancada";
import { AvisoFalta } from "@/components/financeiro-gerencial/aviso-falta";
import { SeletorComBusca } from "@/components/financeiro-gerencial/seletor-com-busca";
import type { EntradaCaixa } from "@/lib/banco/caixa-entrada";
import { NOME_CONTA_ARRASTE, sugerirCartao, type LinhaConciliada } from "@/lib/financeiro-gerencial/conciliar-fatura";
import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";
import type { CategoriaFinanceira, ContaFinanceira } from "@/lib/financeiro-gerencial/tipos";

// Conciliar fatura do cartão (Vinícius, 01/12/2026): o que já está no Hub aparece como "Já lançado";
// só o que é novo entra, no cartão. Compra de antes de outubro/2026 vai para "Arraste de contas antigas".

function moeda(centavos: number): string {
  return (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

const ARRASTE_NOVA = "arraste";

export function ConciliarFatura({
  entrada,
  cartoes,
  categorias,
  onFechar,
  onFeito,
}: {
  entrada: EntradaCaixa;
  cartoes: ContaFinanceira[];
  categorias: CategoriaFinanceira[];
  onFechar: () => void;
  onFeito: (mensagem: string) => void;
}) {
  const router = useRouter();
  const fatura = entrada.extracao?.fatura ?? null;
  const ativos = useMemo(() => cartoes.filter((c) => c.ativo && c.tipo === "cartao_credito"), [cartoes]);
  const [cartaoId, setCartaoId] = useState(() => (fatura ? (sugerirCartao(ativos, fatura)?.id ?? "") : ""));
  const [fechamento, setFechamento] = useState(fatura?.fechamento ?? "");
  const [vencimento, setVencimento] = useState(fatura?.vencimento ?? "");
  const [proximo, setProximo] = useState(fatura?.fechamentoProxima ?? "");
  const [linhas, setLinhas] = useState<LinhaConciliada[] | null>(null);
  const [escolhas, setEscolhas] = useState<Record<number, { marcado: boolean; categoriaId: string }>>({});
  const [errosLinha, setErrosLinha] = useState<Record<number, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const opcoesPlano = useMemo(() => opcoesPlanoDeContas(categorias, "despesa"), [categorias]);
  const arrasteExistente = useMemo(
    () => categorias.find((c) => c.nivel === "conta" && !c.arquivado && c.nome.trim().toLowerCase() === NOME_CONTA_ARRASTE.toLowerCase())?.id ?? null,
    [categorias],
  );
  const tarifasId = useMemo(() => categorias.find((c) => c.codigoSistema === "ca_tarifas_bancarias" && !c.arquivado)?.id ?? "", [categorias]);
  const opcoesComArraste = useMemo(
    () => (arrasteExistente ? opcoesPlano : [{ id: ARRASTE_NOVA, label: `Saídas Não Operacionais > ${NOME_CONTA_ARRASTE} (criar)` }, ...opcoesPlano]),
    [opcoesPlano, arrasteExistente],
  );

  // Confere a fatura com o que já está no cartão sempre que o cartão ou o fechamento mudam.
  useEffect(() => {
    if (!cartaoId || !/^\d{4}-\d{2}-\d{2}$/.test(fechamento)) return;
    let ativo = true;
    startTransition(async () => {
      const r = await prepararConciliacaoFaturaAction({ entradaId: entrada.id, cartaoId, fechamento });
      if (!ativo) return;
      if (!r.ok) {
        setErro(r.mensagem);
        setLinhas(null);
        return;
      }
      setErro(null);
      setLinhas(r.linhas);
      const novas: Record<number, { marcado: boolean; categoriaId: string }> = {};
      for (const l of r.linhas) {
        if (l.situacao.tipo !== "novo") continue;
        const c = l.situacao.plano.categoria;
        const categoriaId =
          c.tipo === "arraste" ? (arrasteExistente ?? ARRASTE_NOVA) : c.tipo === "tarifas" ? tarifasId : c.tipo === "sugerida" ? c.id : "";
        novas[l.indice] = { marcado: categoriaId !== "", categoriaId };
      }
      setEscolhas(novas);
      setErrosLinha({});
    });
    return () => {
      ativo = false;
    };
  }, [cartaoId, fechamento, entrada.id, arrasteExistente, tarifasId]);

  if (!fatura) {
    return (
      <div className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-bold text-azul-noite">Conciliar fatura</h2>
        <p className="text-sm text-cinza-medio">Não consegui ler as linhas desta fatura. Use Ler de novo na Caixa de Entrada.</p>
        <button type="button" onClick={onFechar} className="rounded-lg border border-cinza-claro px-4 py-2.5 text-sm font-semibold text-cinza-medio">
          Fechar
        </button>
      </div>
    );
  }

  const soma = fatura.linhas.reduce((a, l) => a + l.valorCentavos, 0);
  const total = entrada.extracao?.valorTotalCentavos ?? 0;
  const marcadas = Object.entries(escolhas).filter(([, v]) => v.marcado);
  const faltaPlano = marcadas.some(([, v]) => !v.categoriaId);
  const datasOk = /^\d{4}-\d{2}-\d{2}$/.test(fechamento) && /^\d{4}-\d{2}-\d{2}$/.test(vencimento) && vencimento > fechamento;
  const pode = !isPending && cartaoId !== "" && datasOk && linhas !== null && !faltaPlano;

  function concluir() {
    if (!pode) return;
    setErro(null);
    startTransition(async () => {
      const r = await conciliarFaturaAction({
        entradaId: entrada.id,
        cartaoId,
        fechamento,
        vencimento,
        proximoFechamento: /^\d{4}-\d{2}-\d{2}$/.test(proximo) ? proximo : null,
        lancar: marcadas.map(([indice, v]) => ({ indice: Number(indice), categoriaId: v.categoriaId })),
      });
      if (!r.ok) {
        setErro(r.mensagem);
        return;
      }
      router.refresh();
      if (r.erros.length > 0) {
        setErrosLinha(Object.fromEntries(r.erros.map((x) => [x.indice, x.mensagem])));
        setErro(r.mensagem);
        // Recarrega a conferência: o que entrou passa a aparecer como "Já lançado".
        const de = await prepararConciliacaoFaturaAction({ entradaId: entrada.id, cartaoId, fechamento });
        if (de.ok) setLinhas(de.linhas);
        return;
      }
      onFeito(r.mensagem);
    });
  }

  const campo = "w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza";
  const rotulo = "flex flex-col gap-1 text-xs font-semibold text-cinza-medio";
  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold text-azul-noite">Conciliar fatura</h2>
      <BotaoAbrirDocumento obterLink={() => linkOriginalAction(entrada.id)} rotulo={`Abrir documento (${entrada.nomeArquivo})`} />
      <p className="text-xs text-cinza-medio">
        O que já está lançado neste cartão aparece como Já lançado. Só o que é novo entra. Compra feita antes de outubro/2026 vai para
        {` ${NOME_CONTA_ARRASTE}`}, no mês desta fatura, com as parcelas que faltam.
      </p>

      <div className="grid gap-3 sm:grid-cols-4">
        <label className={`${rotulo} sm:col-span-1`}>
          Cartão{fatura.finalCartao ? ` (final ${fatura.finalCartao})` : ""}
          <SeletorComBusca value={cartaoId} opcoes={ativos.map((c) => ({ id: c.id, label: c.nome }))} onChange={setCartaoId} placeholder="Escolher cartão..." />
        </label>
        <label className={rotulo}>
          Fechada em
          <input type="date" value={fechamento} onChange={(e) => setFechamento(e.target.value)} className={campo} />
        </label>
        <label className={rotulo}>
          Vencimento
          <input type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} className={campo} />
        </label>
        <label className={rotulo}>
          Fechamento da próxima
          <input type="date" value={proximo} onChange={(e) => setProximo(e.target.value)} className={campo} />
        </label>
      </div>
      {ativos.length === 0 && <p className="text-xs text-vermelho">Nenhum cartão de crédito ativo. Cadastre o cartão na tela Cartões.</p>}
      {soma !== total && (
        <p className="rounded-md bg-ambar/15 p-2 text-xs font-semibold text-azul-noite">
          As linhas lidas somam {moeda(soma)} e o total da fatura é {moeda(total)}. Confira o documento antes de lançar.
        </p>
      )}

      <div className="max-h-[50vh] overflow-auto rounded-lg border border-cinza-claro bg-branco">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="bg-azul-petroleo text-left text-xs text-branco">
              <th className="w-10 px-2 py-2" />
              <th className="px-2 py-2">Data</th>
              <th className="px-2 py-2">Descrição</th>
              <th className="px-2 py-2 text-center">Parcela</th>
              <th className="px-2 py-2 text-right">Valor</th>
              <th className="px-2 py-2">Situação e Plano de Contas</th>
            </tr>
          </thead>
          <tbody>
            {linhas === null && (
              <tr>
                <td colSpan={6} className="p-3 text-center text-xs text-cinza-medio">
                  {cartaoId && fechamento ? "Conferindo com o que já está no cartão..." : "Escolha o cartão e a data de fechamento."}
                </td>
              </tr>
            )}
            {linhas?.map((l) => {
              const s = l.situacao;
              const escolha = escolhas[l.indice];
              return (
                <tr key={l.indice} className="border-t border-cinza-claro align-top">
                  <td className="px-2 py-2 text-center">
                    {s.tipo === "novo" && (
                      <input
                        type="checkbox"
                        aria-label={`Lançar ${l.linha.descricao}`}
                        checked={escolha?.marcado ?? false}
                        onChange={(e) => setEscolhas((a) => ({ ...a, [l.indice]: { categoriaId: a[l.indice]?.categoriaId ?? "", marcado: e.target.checked } }))}
                      />
                    )}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2">{l.linha.data ? formatarDataBr(l.linha.data) : "-"}</td>
                  <td className="px-2 py-2">{l.linha.descricao}</td>
                  <td className="px-2 py-2 text-center">{l.linha.parcelaAtual ? `${l.linha.parcelaAtual}/${l.linha.parcelaTotal}` : "-"}</td>
                  <td className={`whitespace-nowrap px-2 py-2 text-right ${l.linha.valorCentavos < 0 ? "text-verde" : ""}`}>{moeda(l.linha.valorCentavos)}</td>
                  <td className="min-w-[280px] px-2 py-2">
                    {s.tipo === "ja_lancado" && (
                      <span className="text-xs">
                        <span className="rounded-full bg-verde/20 px-2 py-0.5 font-semibold text-verde">Já lançado</span>{" "}
                        <span className="text-cinza-medio">
                          {s.descricao} ({formatarDataBr(s.dataCompetencia)})
                        </span>
                      </span>
                    )}
                    {s.tipo === "informativo" && <span className="text-xs text-cinza-medio">{s.motivo}</span>}
                    {s.tipo === "novo" && (
                      <div className="flex flex-col gap-1">
                        <span className="text-xs">
                          <span className="rounded-full bg-ambar/20 px-2 py-0.5 font-semibold text-azul-noite">Novo</span>{" "}
                          <span className="text-cinza-medio">
                            {s.plano.arraste ? "Arraste: " : ""}competência {formatarDataBr(s.plano.dataCompetencia)}, {s.plano.parcelas}{" "}
                            {s.plano.parcelas === 1 ? "parcela" : "parcelas"}
                          </span>
                        </span>
                        <SeletorComBusca
                          value={escolha?.categoriaId ?? ""}
                          opcoes={opcoesComArraste}
                          onChange={(v) => setEscolhas((a) => ({ ...a, [l.indice]: { categoriaId: v, marcado: v !== "" } }))}
                          placeholder="Escolher Plano de Contas..."
                        />
                        {errosLinha[l.indice] && <span className="text-xs text-vermelho">{errosLinha[l.indice]}</span>}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <AvisoFalta
        acao="concluir"
        itens={[
          !cartaoId && "Escolher o cartão",
          !/^\d{4}-\d{2}-\d{2}$/.test(fechamento) && "Definir a data de fechamento da fatura",
          !/^\d{4}-\d{2}-\d{2}$/.test(vencimento) && "Definir o vencimento da fatura",
          /^\d{4}-\d{2}-\d{2}$/.test(fechamento) &&
            /^\d{4}-\d{2}-\d{2}$/.test(vencimento) &&
            vencimento <= fechamento &&
            "Corrigir as datas: o vencimento precisa ser depois do fechamento",
          faltaPlano && "Escolher o Plano de Contas das linhas marcadas",
        ]}
      />
      {erro && <p className="text-sm text-vermelho">{erro}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={concluir} disabled={!pode} className="flex-1 rounded-lg bg-azul-noite px-4 py-2.5 text-sm font-bold text-branco disabled:opacity-50">
          {isPending ? "Salvando..." : marcadas.length > 0 ? `Lançar ${marcadas.length} ${marcadas.length === 1 ? "linha" : "linhas"} e concluir` : "Concluir conciliação"}
        </button>
        <button type="button" onClick={onFechar} disabled={isPending} className="flex-1 rounded-lg border border-cinza-claro px-4 py-2.5 text-sm font-semibold text-cinza-medio">
          Cancelar
        </button>
      </div>
    </div>
  );
}
