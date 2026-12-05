"use client";

import { useState } from "react";
import { Secao, Vazio } from "@/components/clientes/ui";
import { CartaoNumero } from "@/components/instagram/cartao-numero";
import { diaMes, numeroBr, variacao } from "@/lib/instagram/painel";
import { dataHoraBr } from "@/lib/operacao/quadro";
import { cartoes, interacoesPost, porFormato, postsRecentes, serieComparada, topPosts, type PeriodoAnalytics } from "@/lib/publicacoes/analytics";
import type { LeituraAnalytics } from "@/lib/publicacoes/tipos";

const PERIODOS: PeriodoAnalytics[] = ["7", "30", "90"];

/** Analytics igual ao do LK Social, com o que o painel do Instagram V1 já coleta no Vini. */
export function AnalyticsPublicacoes({ dados, aviso, agoraMs }: { dados: LeituraAnalytics | null; aviso: string | null; agoraMs: number }) {
  const [periodo, setPeriodo] = useState<PeriodoAnalytics>("30");
  if (!dados) {
    return (
      <p role="alert" className="rounded-lg border border-ambar bg-ambar/10 px-3 py-2 text-sm text-azul-noite">
        {aviso ?? "Os números ainda não chegaram."}
      </p>
    );
  }
  const serie = serieComparada(dados.porDia, periodo);
  const recentes = postsRecentes(dados.posts, agoraMs);
  const top = topPosts(recentes);
  const formatos = porFormato(recentes);
  const maxFormato = Math.max(1, ...formatos.map((f) => f.mediaPorPost));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-cinza-medio">{dados.atualizadoEm ? `Dados reais da Meta, atualizados em ${dataHoraBr(dados.atualizadoEm)}.` : "A Meta ainda não devolveu os números."}</p>
        <div role="group" aria-label="Período" className="flex gap-1 rounded-lg border border-cinza-claro bg-branco p-1">
          {PERIODOS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={periodo === p}
              title={`Números dos últimos ${p} dias contra os ${p} dias anteriores`}
              onClick={() => setPeriodo(p)}
              className={`rounded-md px-3 py-1 text-sm font-semibold ${periodo === p ? "bg-azul-noite text-branco" : "text-cinza-medio hover:text-azul-noite"}`}
            >
              {p} dias
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {cartoes(dados, periodo).map((c) => (
          <CartaoNumero key={c.chave} rotulo={c.rotulo} valor={numeroBr(c.atual)} dica={c.dica} variacao={variacao(c.atual, c.anterior)} />
        ))}
      </div>

      <Secao titulo="Alcance: período atual x anterior">
        <Linha serie={serie} />
      </Secao>

      <Secao titulo="Formatos (interações por post, últimos 30 dias)">
        {formatos.length === 0 ? (
          <Vazio>Sem post com números nos últimos 30 dias.</Vazio>
        ) : (
          <ul className="flex flex-col gap-2">
            {formatos.map((f) => (
              <li key={f.formato} className="flex items-center gap-2 text-sm">
                <span className="w-24 shrink-0 font-semibold text-azul-noite">{f.formato}</span>
                <span className="h-3 rounded-full bg-azul-petroleo" style={{ width: `${Math.max(4, (f.mediaPorPost / maxFormato) * 60)}%` }} />
                <span className="text-xs text-cinza-medio">
                  {numeroBr(f.mediaPorPost)} por post · {f.posts} post{f.posts === 1 ? "" : "s"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Secao>

      <Secao titulo="Posts com mais interações (últimos 30 dias)">
        {top.length === 0 ? (
          <Vazio>Sem post com números nos últimos 30 dias.</Vazio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase text-cinza-medio">
                  <th className="py-1 pr-2">Post</th>
                  <th className="py-1 pr-2">Formato</th>
                  <th className="py-1 pr-2">Data</th>
                  <th className="py-1 pr-2 text-right">Interações</th>
                  <th className="py-1 pr-2 text-right">Alcance</th>
                  <th className="py-1 text-right">Views</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cinza-claro">
                {top.map((p) => (
                  <tr key={p.id}>
                    <td className="max-w-[260px] truncate py-1.5 pr-2 text-azul-noite">
                      {p.link ? (
                        <a href={p.link} target="_blank" rel="noreferrer" title="Abre o post no Instagram" className="underline">
                          {p.legenda.slice(0, 60) || "Abrir post"}
                        </a>
                      ) : (
                        p.legenda.slice(0, 60)
                      )}
                    </td>
                    <td className="py-1.5 pr-2 text-cinza">{p.formato}</td>
                    <td className="py-1.5 pr-2 text-cinza">{p.quando ? dataHoraBr(p.quando).slice(0, 5) : ""}</td>
                    <td className="py-1.5 pr-2 text-right font-semibold text-azul-noite">{numeroBr(interacoesPost(p))}</td>
                    <td className="py-1.5 pr-2 text-right text-cinza">{numeroBr(p.alcance)}</td>
                    <td className="py-1.5 text-right text-cinza">{numeroBr(p.views)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Secao>
    </div>
  );
}

/** Duas linhas em SVG: atual (cheia) e anterior (tracejada). Dia sem dado quebra a linha, nunca vira zero. */
function Linha({ serie }: { serie: { dia: string; atual: number | null; anterior: number | null }[] }) {
  const max = Math.max(0, ...serie.flatMap((d) => [d.atual ?? 0, d.anterior ?? 0]));
  if (serie.length < 2 || max === 0) return <Vazio>Sem alcance por dia neste período.</Vazio>;
  const L = 600, A = 160;
  const x = (i: number) => (i / (serie.length - 1)) * L;
  const y = (v: number) => A - (v / max) * (A - 8);
  const caminho = (campo: "atual" | "anterior") =>
    serie.reduce((s, d, i) => {
      const v = d[campo];
      if (v == null) return s;
      const anteriorVazio = i === 0 || serie[i - 1][campo] == null;
      return `${s}${anteriorVazio ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
    }, "");
  const temAnterior = serie.some((d) => d.anterior != null);
  return (
    <div className="flex flex-col gap-1">
      <svg viewBox={`0 0 ${L} ${A}`} className="h-40 w-full" role="img" aria-label="Alcance por dia, período atual contra o anterior" preserveAspectRatio="none">
        {temAnterior && <path d={caminho("anterior")} fill="none" className="stroke-cinza-medio" strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />}
        <path d={caminho("atual")} fill="none" className="stroke-azul-petroleo" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex justify-between text-xs text-cinza-medio">
        <span>{diaMes(serie[0].dia)}</span>
        <span>
          Maior dia: {numeroBr(max)} · <span className="font-semibold text-azul-petroleo">atual</span>
          {temAnterior ? " · tracejado = anterior" : " · em 90 dias não há período anterior guardado"}
        </span>
        <span>{diaMes(serie[serie.length - 1].dia)}</span>
      </div>
    </div>
  );
}
