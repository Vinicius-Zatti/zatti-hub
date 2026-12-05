"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { DetalhePost } from "@/components/social/detalhe-post";
import { GraficoLinha } from "@/components/social/graficos";
import { Icone, IconeRede, type NomeIcone } from "@/components/social/icones";
import { Cartao, FaixaDados, Vazio, Variacao, classeBotao, numero } from "@/components/social/ui";
import type { Cartao as CartaoNumero } from "@/lib/publicacoes/analytics";
import type { PostAnalytics } from "@/lib/publicacoes/tipos";
import { interacoesPost } from "@/lib/social/dados";

const ICONES: Record<string, NomeIcone> = {
  seguidores: "pessoas",
  alcance: "olho",
  views: "visualizacoes",
  interacoes: "coracao",
  curtidas: "curtir",
  comentarios: "comentario",
  compartilhamentos: "compartilhar",
  salvamentos: "salvar",
  seguidoresNovos: "pessoaMais",
};

export type DadosAnalytics = {
  comDados: boolean;
  contas: number;
  aviso: string | null;
  atualizadoEm: number | null;
  periodo: string;
  cartoes: CartaoNumero[];
  serie: { dia: string; atual: number | null; anterior: number | null }[];
  formatos: { formato: string; posts: number; interacoes: number; mediaPorPost: number }[];
  top: PostAnalytics[];
  conta: string;
  /** Nome de cada conta pelo id, para o post mostrar de qual conta é quando o filtro soma mais de uma. */
  nomes?: Record<string, string>;
};

/** Analytics igual ao do LK Social: 9 cartões com variação, alcance contra o período anterior, formatos e
 * "Posts com mais interações" com Detalhes. */
export function PainelAnalytics({ d }: { d: DadosAnalytics }) {
  const router = useRouter();
  const [lendo, iniciar] = useTransition();
  const [aberto, setAberto] = useState<PostAnalytics | null>(null);
  const maxFormato = Math.max(1, ...d.formatos.map((f) => f.mediaPorPost));
  return (
    <div className="flex flex-col gap-4">
      <FaixaDados contas={d.contas} comDados={d.comDados}>
        <span className="mr-auto">{d.aviso ?? "coletados da Meta. A Meta fecha alguns números com até 2 dias de atraso."}</span>
        {d.atualizadoEm && (
          <span>Atualizado em {new Date(d.atualizadoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
        )}
        <button type="button" disabled={lendo} onClick={() => iniciar(() => router.refresh())} title="Lê de novo os números guardados no Vini" className={classeBotao("borda", "h-8")}>
          <Icone nome="atualizar" className={`h-3.5 w-3.5 ${lendo ? "animate-spin" : ""}`} /> Atualizar agora
        </button>
      </FaixaDados>

      <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-9">
        {d.cartoes.map((c) => (
          <Cartao key={c.chave} className="xl:col-span-1">
            <p className="flex items-center gap-1.5 text-xs text-[var(--s-suave)]" title={c.dica}>
              <Icone nome={ICONES[c.chave] ?? "info"} className="h-3.5 w-3.5" /> {c.rotulo}
            </p>
            <p className="mt-2 font-display text-[26px] font-bold leading-none">{numero(c.atual)}</p>
            <div className="mt-2 min-h-5">{c.chave === "seguidores" ? <span className="text-[11px] text-[var(--s-suave)]">total</span> : <Variacao atual={c.atual} anterior={c.anterior} />}</div>
          </Cartao>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Cartao
          titulo="Alcance"
          sub={`últimos ${d.periodo} dias contra os ${d.periodo} anteriores`}
          acao={
            <div className="flex items-center gap-3 text-xs text-[var(--s-suave)]">
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-4 bg-[var(--s-destaque)]" /> Período atual
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-0 w-4 border-t border-dashed border-[var(--s-suave)]" /> Anterior
              </span>
            </div>
          }
        >
          <GraficoLinha
            dias={d.serie.map((s) => s.dia)}
            series={[
              { nome: "Anterior", cor: "var(--s-suave)", valores: d.serie.map((s) => s.anterior), tracejada: true },
              { nome: "Período atual", cor: "var(--s-destaque)", valores: d.serie.map((s) => s.atual) },
            ]}
          />
        </Cartao>
        <Cartao titulo="Formatos" sub="Interações por publicação, por tipo">
          {d.formatos.length === 0 ? (
            <Vazio>Sem publicações com números no período.</Vazio>
          ) : (
            <ul className="flex flex-col gap-3">
              {d.formatos.map((f) => (
                <li key={f.formato}>
                  <div className="mb-1 flex items-center justify-between text-[13px]">
                    <span>
                      <b>{f.formato}</b> <span className="text-[var(--s-suave)]">· {f.posts} post(s)</span>
                    </span>
                    <b>{f.mediaPorPost.toLocaleString("pt-BR")}</b>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--s-cartao-2)]">
                    <span className="block h-full rounded-full bg-[var(--s-destaque)]" style={{ width: `${(f.mediaPorPost / maxFormato) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      </div>

      <Cartao titulo="Posts com mais interações" sub={`Últimos ${d.periodo} dias`}>
        {d.top.length === 0 ? (
          <Vazio>Nenhum post com números no período.</Vazio>
        ) : (
          <ul className="s-lista flex flex-col divide-y divide-[var(--s-borda)]">
            {d.top.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2.5">
                {p.capa ? (
                  // eslint-disable-next-line @next/next/no-img-element -- miniatura da CDN da Meta
                  <img src={p.capa} alt="" className="h-10 w-10 shrink-0 rounded-md object-cover" loading="lazy" />
                ) : (
                  <span className="h-10 w-10 shrink-0 rounded-md bg-[var(--s-cartao-2)]" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold">{p.legenda || "Sem legenda"}</p>
                  <p className="flex items-center gap-1 text-[11px] text-[var(--s-suave)]">
                    <IconeRede rede="instagram" className="h-3 w-3" /> {(p.conta && d.nomes?.[p.conta]) || d.conta} · {p.formato} · {p.quando ? new Date(p.quando).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "sem data"}
                  </p>
                </div>
                <div className="text-right text-[11px] text-[var(--s-suave)]">
                  <p>
                    <b className="text-[13px] text-[var(--s-texto)]">{numero(interacoesPost(p), false)}</b> interações
                  </p>
                  <p>{numero(p.alcance, false)} de alcance</p>
                </div>
                <button type="button" onClick={() => setAberto(p)} className="text-[13px] font-bold text-[var(--s-destaque)]">
                  Detalhes
                </button>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
      {aberto && <DetalhePost post={aberto} conta={(aberto.conta && d.nomes?.[aberto.conta]) || d.conta} aoFechar={() => setAberto(null)} />}
    </div>
  );
}
