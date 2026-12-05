"use client";

import { Icone } from "@/components/social/icones";
import { classeBotao, numero } from "@/components/social/ui";
import { interacoesPost } from "@/lib/publicacoes/analytics";
import type { PostAnalytics } from "@/lib/publicacoes/tipos";

/** "Detalhes" de um post (Analytics e Calendário): capa, legenda e todos os números que a Meta devolveu. */
export function DetalhePost({ post, conta, aoFechar }: { post: PostAnalytics; conta: string; aoFechar: () => void }) {
  const linhas: [string, number | null][] = [
    ["Interações", interacoesPost(post)],
    ["Alcance", post.alcance],
    ["Visualizações", post.views],
    ["Curtidas", post.curtidas],
    ["Comentários", post.comentarios],
    ["Compartilhamentos", post.compartilhamentos],
    ["Salvamentos", post.salvamentos],
  ];
  return (
    <div role="dialog" aria-modal="true" aria-label="Detalhes do post" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={aoFechar}>
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col gap-4 overflow-y-auto rounded-2xl border border-[var(--s-borda)] bg-[var(--s-cartao)] p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[15px] font-bold">Detalhes da publicação</p>
            <p className="text-xs text-[var(--s-suave)]">
              {conta} · {post.formato} · {post.quando ? new Date(post.quando).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "sem data"}
            </p>
          </div>
          <button type="button" onClick={aoFechar} aria-label="Fechar" className="text-[var(--s-suave)]">
            <Icone nome="fechar" className="h-5 w-5" />
          </button>
        </div>
        <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
          {post.capa ? (
            // eslint-disable-next-line @next/next/no-img-element -- miniatura da CDN da Meta
            <img src={post.capa} alt="" className="aspect-[4/5] w-full rounded-xl object-cover" />
          ) : (
            <div className="aspect-[4/5] w-full rounded-xl bg-[var(--s-cartao-2)]" />
          )}
          <div className="flex flex-col gap-3">
            <p className="whitespace-pre-wrap text-[13px]">{post.legenda || "Sem legenda."}</p>
            <dl className="grid grid-cols-2 gap-2">
              {linhas.map(([r, v]) => (
                <div key={r} className="rounded-xl bg-[var(--s-cartao-2)] px-3 py-2">
                  <dt className="text-[11px] text-[var(--s-suave)]">{r}</dt>
                  <dd className="text-[15px] font-bold">{numero(v, false)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
        {post.link && (
          <a href={post.link} target="_blank" rel="noreferrer" className={classeBotao("destaque", "self-end")}>
            <Icone nome="externo" /> Ver no Instagram
          </a>
        )}
      </div>
    </div>
  );
}
