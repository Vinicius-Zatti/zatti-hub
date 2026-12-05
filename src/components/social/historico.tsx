"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { cancelarAction, reagendarAction } from "@/app/(app)/escritorio/publicacoes/actions";
import { DetalhePost } from "@/components/social/detalhe-post";
import { Icone, IconeRede } from "@/components/social/icones";
import { Cartao, Segmentado, Vazio, classeBotao } from "@/components/social/ui";
import type { ItemFila, PostAnalytics } from "@/lib/publicacoes/tipos";
import { horarioJaPassou, paraInputSaoPaulo } from "@/lib/publicacoes/validacao";

const SELO: Record<string, { texto: string; cor: string }> = {
  agendado: { texto: "Agendado", cor: "var(--s-roxo)" },
  processando: { texto: "Publicando", cor: "var(--s-roxo)" },
  publicado: { texto: "Publicado", cor: "var(--s-verde)" },
  erro: { texto: "Falhou", cor: "var(--s-vermelho)" },
  cancelado: { texto: "Cancelado", cor: "var(--s-suave)" },
};
const quando = (ms: number) => new Date(ms).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(" ", " ");
const Selo = ({ s }: { s: string }) => (
  <span className="rounded-md px-2 py-0.5 text-[11px] font-bold" style={{ color: SELO[s].cor, background: `color-mix(in srgb, ${SELO[s].cor} 15%, transparent)` }}>
    {SELO[s].texto}
  </span>
);

function Miniatura({ url, video }: { url: string | null; video?: boolean }) {
  const c = "h-[46px] w-[46px] shrink-0 rounded-md object-cover bg-[var(--s-cartao-2)]";
  if (!url) return <span className={c} />;
  if (video) return <video src={`${url}#t=0.5`} className={c} muted playsInline preload="metadata" />;
  // eslint-disable-next-line @next/next/no-img-element -- mídia do Vini ou da Meta
  return <img src={url} alt="" className={c} loading="lazy" />;
}

/** Histórico igual ao do LK: "Pelo painel" (fila do publicador do Vini, fonte única, com reagendar e tirar da fila
 * confirmados na linha) e "Direto na rede" (posts feitos no app, sem passar pelo painel). */
export function Historico({ fila, posts, conta, aviso, nomes = {} }: { fila: ItemFila[]; posts: PostAnalytics[]; conta: string; aviso: string | null; nomes?: Record<string, string> }) {
  const router = useRouter();
  const [aba, setAba] = useState<"painel" | "rede">("painel");
  const [acao, setAcao] = useState<{ id: string; tipo: "tirar" | "reagendar" } | null>(null);
  const [novo, setNovo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [detalhe, setDetalhe] = useState<PostAnalytics | null>(null);
  const links = new Set(fila.map((i) => i.link).filter(Boolean));
  const naRede = posts.filter((p) => !(p.link && links.has(p.link))).slice(0, 50);
  const doPainel = [...fila].sort((a, b) => b.horario - a.horario).slice(0, 50);
  const postPorLink = new Map(posts.filter((p) => p.link).map((p) => [p.link as string, p]));

  async function confirmar(i: ItemFila) {
    if (!acao) return;
    if (acao.tipo === "reagendar" && horarioJaPassou(novo, Date.now())) return setErro("Esse horário já passou. Escolha outro.");
    setEnviando(true);
    setErro(null);
    const r = acao.tipo === "tirar" ? await cancelarAction({ id: i.id }) : await reagendarAction({ id: i.id, quando: novo });
    setEnviando(false);
    if (!r.ok) return setErro(r.mensagem);
    setAcao(null);
    router.refresh();
  }

  return (
    <Cartao
      titulo="Histórico"
      sub={aba === "painel" ? "Últimos 50 envios pelo painel (Hub, Afonso e grupo)" : "Últimos 50 posts feitos direto na rede"}
      acao={<Segmentado rotulo="Origem" valor={aba} aoMudar={setAba} opcoes={[{ valor: "painel", texto: `Pelo painel · ${doPainel.length}` }, { valor: "rede", texto: `Direto na rede · ${naRede.length}` }]} />}
    >
      {aviso && <p className="mb-2 text-xs text-[var(--s-vermelho)]">{aviso}</p>}
      <ul className="s-lista flex flex-col gap-2">
        {aba === "painel" && doPainel.length === 0 && <Vazio>Nada enviado pelo painel ainda.</Vazio>}
        {aba === "rede" && naRede.length === 0 && <Vazio>Nenhum post feito direto na rede no período lido.</Vazio>}
        {aba === "painel" &&
          doPainel.map((i) => {
            const aberta = acao?.id === i.id ? acao.tipo : null;
            const post = i.link ? postPorLink.get(i.link) : undefined;
            return (
              <li key={i.id} className="flex flex-col gap-2 rounded-xl border border-[var(--s-borda)] p-2.5">
                <div className="flex gap-3">
                  <Miniatura url={i.previa} video={i.previaVideo} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="flex items-center gap-1.5 text-[13px] font-bold">
                        <IconeRede rede="instagram" /> {(i.conta && nomes[i.conta]) || conta}
                        <span className="text-[11px] font-normal text-[var(--s-suave)]">· {i.formato === "teste" ? "Reel de teste" : i.formato}{i.formato === "carrossel" ? ` (${i.midias})` : ""}{i.junto ? " · acompanha um post" : ""}</span>
                      </p>
                      <Selo s={i.status} />
                    </div>
                    <p className="line-clamp-2 text-xs">{i.titulo || i.legenda || "Sem legenda"}</p>
                    {i.colaboradores.length > 0 && <p className="text-[11px] text-[var(--s-suave)]">Colaboradores: {i.colaboradores.map((c) => `@${c}`).join(", ")}</p>}
                    {i.erro && <p className="text-[11px] text-[var(--s-vermelho)]">Motivo: {i.erro}</p>}
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--s-suave)]">
                      {quando(i.horario)} · {i.origem === "hub" ? "pelo Hub" : "pelo Afonso / grupo"}
                      {post && (
                        <button type="button" onClick={() => setDetalhe(post)} className="font-bold text-[var(--s-texto)]">
                          detalhes
                        </button>
                      )}
                      {i.link && (
                        <a href={i.link} target="_blank" rel="noreferrer" className="flex items-center gap-0.5 font-bold text-[var(--s-destaque)]">
                          ver post <Icone nome="externo" className="h-3 w-3" />
                        </a>
                      )}
                      {i.status === "agendado" && !aberta && (
                        <>
                          <button type="button" onClick={() => { setErro(null); setNovo(paraInputSaoPaulo(i.horario)); setAcao({ id: i.id, tipo: "reagendar" }); }} className="font-bold text-[var(--s-destaque)]">
                            reagendar
                          </button>
                          <button type="button" onClick={() => { setErro(null); setAcao({ id: i.id, tipo: "tirar" }); }} className="font-bold text-[var(--s-vermelho)]">
                            tirar da fila
                          </button>
                        </>
                      )}
                    </p>
                  </div>
                </div>
                {aberta && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--s-borda)] bg-[var(--s-cartao-2)] px-3 py-2 text-xs">
                    {aberta === "tirar" ? (
                      <span>Tirar da fila? Ele não será publicado{i.junto ? "" : " (o Stories que acompanha sai junto)"}.</span>
                    ) : (
                      <label className="flex items-center gap-2">
                        Novo dia e hora (Brasília)
                        <input type="datetime-local" value={novo} onChange={(e) => setNovo(e.target.value)} className="rounded-md border border-[var(--s-borda)] bg-[var(--s-cartao)] px-2 py-1" />
                      </label>
                    )}
                    <button type="button" disabled={enviando || (aberta === "reagendar" && !novo)} onClick={() => confirmar(i)} className={classeBotao(aberta === "tirar" ? "perigo" : "destaque", "h-8")}>
                      {enviando ? "Salvando..." : aberta === "tirar" ? "Sim, tirar" : "Confirmar novo horário"}
                    </button>
                    <button type="button" disabled={enviando} onClick={() => setAcao(null)} className={classeBotao("borda", "h-8")}>
                      Voltar
                    </button>
                    {erro && <p className="w-full text-[var(--s-vermelho)]">{erro}</p>}
                  </div>
                )}
              </li>
            );
          })}
        {aba === "rede" &&
          naRede.map((p) => (
            <li key={p.id} className="flex gap-3 rounded-xl border border-[var(--s-borda)] p-2.5">
              <Miniatura url={p.capa} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-[13px] font-bold">
                    <IconeRede rede="instagram" /> {(p.conta && nomes[p.conta]) || conta} <span className="text-[11px] font-normal text-[var(--s-suave)]">· {p.formato}</span>
                  </p>
                  <Selo s="publicado" />
                </div>
                <p className="line-clamp-2 text-xs">{p.legenda || "Sem legenda"}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--s-suave)]">
                  {p.quando ? quando(p.quando) : "sem data"} · direto na rede
                  <button type="button" onClick={() => setDetalhe(p)} className="font-bold text-[var(--s-texto)]">
                    detalhes
                  </button>
                  {p.link && (
                    <a href={p.link} target="_blank" rel="noreferrer" className="flex items-center gap-0.5 font-bold text-[var(--s-destaque)]">
                      ver post <Icone nome="externo" className="h-3 w-3" />
                    </a>
                  )}
                </p>
              </div>
            </li>
          ))}
      </ul>
      {detalhe && <DetalhePost post={detalhe} conta={(detalhe.conta && nomes[detalhe.conta]) || conta} aoFechar={() => setDetalhe(null)} />}
    </Cartao>
  );
}
