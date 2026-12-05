"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { cancelarAction, reagendarAction } from "@/app/(app)/escritorio/publicacoes/actions";
import { DetalhePost } from "@/components/social/detalhe-post";
import { Icone, IconeRede } from "@/components/social/icones";
import { Cartao, classeBotao } from "@/components/social/ui";
import { gradeMes, isoSP, type ItemCalendario } from "@/lib/social/dados";
import { horarioJaPassou, paraInputSaoPaulo } from "@/lib/publicacoes/validacao";

const COR: Record<ItemCalendario["status"], string> = {
  agendado: "var(--s-roxo)",
  processando: "var(--s-roxo)",
  publicado: "var(--s-verde)",
  teste: "var(--s-destaque)",
  erro: "var(--s-vermelho)",
  cancelado: "var(--s-suave)",
};
const ROTULO: Record<ItemCalendario["status"], string> = { agendado: "Agendado", processando: "Publicando", publicado: "Publicado", teste: "Teste", erro: "Erro", cancelado: "Cancelado" };
const SEMANA = ["SEG", "TER", "QUA", "QUI", "SEX", "SÁB", "DOM"];
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const hora = (ms: number) => new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

/** Calendário editorial igual ao do LK: mês inteiro (segunda a domingo), etiqueta por status com o ícone da rede,
 * o dia aberto à direita. Junta o que saiu pelo painel (publicador do Vini) e o que foi feito direto na rede. */
export function Calendario({ itens, mes, hoje, conta, nomes = {} }: { itens: ItemCalendario[]; mes: string; hoje: string; conta: string; nomes?: Record<string, string> }) {
  const router = useRouter();
  const sp = useSearchParams();
  const [ano, m] = mes.split("-").map(Number);
  const [dia, setDia] = useState(hoje.slice(0, 7) === mes ? hoje : `${mes}-01`);
  const [detalhe, setDetalhe] = useState<ItemCalendario | null>(null);
  const [acao, setAcao] = useState<{ id: string; tipo: "tirar" | "reagendar" } | null>(null);
  const [quando, setQuando] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const porDia = new Map<string, ItemCalendario[]>();
  for (const i of itens) {
    const d = isoSP(i.quando);
    porDia.set(d, [...(porDia.get(d) ?? []), i]);
  }
  const irPara = (novo: string) => {
    const p = new URLSearchParams(sp.toString());
    p.set("mes", novo);
    router.push(`/social/calendario?${p}`);
  };
  const somar = (n: number) => {
    const d = new Date(Date.UTC(ano, m - 1 + n, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  };
  const doDia = porDia.get(dia) ?? [];
  const dataDia = new Date(`${dia}T12:00:00Z`);
  const tituloDia = dataDia.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", timeZone: "UTC" });

  async function confirmar(i: ItemCalendario) {
    if (!acao || !i.fila) return;
    if (acao.tipo === "reagendar" && horarioJaPassou(quando, Date.now())) return setErro("Esse horário já passou. Escolha outro.");
    setEnviando(true);
    setErro(null);
    const r = acao.tipo === "tirar" ? await cancelarAction({ id: i.fila.id }) : await reagendarAction({ id: i.fila.id, quando });
    setEnviando(false);
    if (!r.ok) return setErro(r.mensagem);
    setAcao(null);
    router.refresh();
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
      <Cartao
        titulo={`${MESES[m - 1]} de ${ano}`}
        sub="Agendados e publicados pelo painel, mais os posts feitos direto na rede"
        acao={
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => irPara(somar(-1))} aria-label="Mês anterior" className={classeBotao("borda", "h-10 w-10 px-0")}>
              <Icone nome="esquerda" />
            </button>
            <button
              type="button"
              onClick={() => {
                setDia(hoje);
                irPara(hoje.slice(0, 7));
              }}
              className={classeBotao("borda", "h-10")}
            >
              Hoje
            </button>
            <button type="button" onClick={() => irPara(somar(1))} aria-label="Próximo mês" className={classeBotao("borda", "h-10 w-10 px-0")}>
              <Icone nome="direita" />
            </button>
          </div>
        }
      >
        <div className="overflow-x-auto">
          <div className="grid min-w-[720px] grid-cols-7 overflow-hidden rounded-xl border border-[var(--s-borda)]">
            {SEMANA.map((s) => (
              <div key={s} className="border-b border-r border-[var(--s-borda)] bg-[var(--s-cartao-2)] py-1.5 text-center text-[11px] font-semibold text-[var(--s-suave)] last:border-r-0">
                {s}
              </div>
            ))}
            {gradeMes(ano, m)
              .flat()
              .map((d, n) => {
                const fora = d.slice(0, 7) !== mes;
                const lista = porDia.get(d) ?? [];
                const sel = d === dia;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDia(d)}
                    className={`flex min-h-[86px] flex-col gap-1 border-b border-r border-[var(--s-borda)] p-1.5 text-left ${n % 7 === 6 ? "border-r-0" : ""} ${fora ? "bg-[var(--s-cartao-2)]/60 text-[var(--s-suave)]" : ""} ${sel ? "outline outline-2 -outline-offset-2 outline-[var(--s-destaque)]" : ""}`}
                  >
                    <span
                      className={`flex h-5 min-w-5 items-center justify-center self-start rounded-full px-1 text-xs font-bold ${d === hoje ? "bg-[var(--s-destaque)] text-[var(--s-destaque-texto)]" : ""}`}
                    >
                      {Number(d.slice(8))}
                    </span>
                    {lista.slice(0, 3).map((i) => (
                      <span
                        key={i.id}
                        title={`${ROTULO[i.status]} · ${i.formato} · ${i.texto.slice(0, 80)}`}
                        className="flex items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-[11px] font-semibold"
                        style={{ color: COR[i.status], background: `color-mix(in srgb, ${COR[i.status]} 16%, transparent)` }}
                      >
                        <IconeRede rede="instagram" className="h-3 w-3 shrink-0" /> {hora(i.quando)}
                      </span>
                    ))}
                    {lista.length > 3 && <span className="text-[10px] text-[var(--s-suave)]">+{lista.length - 3}</span>}
                  </button>
                );
              })}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-[var(--s-suave)]">
          {(["agendado", "publicado", "teste", "erro"] as const).map((s) => (
            <span key={s} className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: COR[s] }} /> {ROTULO[s]}
            </span>
          ))}
        </div>
      </Cartao>

      <Cartao
        titulo={tituloDia[0].toUpperCase() + tituloDia.slice(1)}
        sub={doDia.length ? `${doDia.length} publicação(ões)` : "Nada neste dia"}
        acao={
          <Link href={`/social/publicacoes?dia=${dia}`} className={classeBotao("destaque", "h-10")}>
            <Icone nome="agendar" /> Agendar
          </Link>
        }
      >
        {doDia.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--s-borda)] px-4 py-8 text-center text-[13px] text-[var(--s-suave)]">Dia livre. Que tal agendar algo?</div>
        ) : (
          <ul className="flex flex-col gap-3">
            {doDia.map((i) => {
              const aberta = acao?.id === i.id ? acao.tipo : null;
              return (
                <li key={i.id} className="flex flex-col gap-2 rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao-2)] p-3">
                  <div className="flex items-start gap-2">
                    {i.capa && !i.fila?.previaVideo ? (
                      // eslint-disable-next-line @next/next/no-img-element -- mídia do Vini ou da Meta
                      <img src={i.capa} alt="" className="h-12 w-10 shrink-0 rounded-md object-cover" />
                    ) : (
                      <span className="h-12 w-10 shrink-0 rounded-md bg-[var(--s-cartao)]" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 text-[13px] font-bold">
                        {hora(i.quando)}
                        <span className="rounded-md px-1.5 text-[10px]" style={{ color: COR[i.status], background: `color-mix(in srgb, ${COR[i.status]} 16%, transparent)` }}>
                          {ROTULO[i.status]}
                        </span>
                      </p>
                      <p className="flex items-center gap-1 text-[11px] text-[var(--s-suave)]">
                        <IconeRede rede="instagram" className="h-3 w-3" /> {nomes[i.fila?.conta ?? i.post?.conta ?? ""] || conta} · {i.formato}
                      </p>
                    </div>
                  </div>
                  <p className="line-clamp-3 text-xs">{i.texto}</p>
                  {i.fila?.erro && <p className="text-xs text-[var(--s-vermelho)]">Motivo: {i.fila.erro}</p>}
                  <p className="text-[11px] text-[var(--s-suave)]">{i.origem === "rede" ? "Feito direto na rede" : i.fila?.origem === "hub" ? "Pelo painel" : "Pelo Afonso / grupo"}</p>
                  <div className="flex flex-wrap gap-2 text-xs font-bold">
                    {i.link && (
                      <a href={i.link} target="_blank" rel="noreferrer" className="text-[var(--s-destaque)]">
                        Ver post
                      </a>
                    )}
                    {i.post && (
                      <button type="button" onClick={() => setDetalhe(i)} className="text-[var(--s-destaque)]">
                        Detalhes
                      </button>
                    )}
                    {i.fila?.status === "agendado" && !aberta && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setErro(null);
                            setQuando(paraInputSaoPaulo(i.quando));
                            setAcao({ id: i.id, tipo: "reagendar" });
                          }}
                          className="text-[var(--s-destaque)]"
                        >
                          Reagendar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setErro(null);
                            setAcao({ id: i.id, tipo: "tirar" });
                          }}
                          className="text-[var(--s-vermelho)]"
                        >
                          Tirar da fila
                        </button>
                      </>
                    )}
                  </div>
                  {aberta && (
                    <div className="flex flex-col gap-2 rounded-lg border border-[var(--s-borda)] p-2 text-xs">
                      {aberta === "tirar" ? (
                        <p>Tirar da fila? Ele não será publicado{i.fila?.junto ? "" : " (o Stories que acompanha sai junto)"}.</p>
                      ) : (
                        <label className="flex flex-col gap-1">
                          Novo dia e hora (Brasília)
                          <input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} className="rounded-md border border-[var(--s-borda)] bg-[var(--s-cartao)] px-2 py-1" />
                        </label>
                      )}
                      <div className="flex gap-2">
                        <button type="button" disabled={enviando} onClick={() => confirmar(i)} className={classeBotao(aberta === "tirar" ? "perigo" : "destaque", "h-8")}>
                          {enviando ? "Salvando..." : aberta === "tirar" ? "Sim, tirar" : "Confirmar"}
                        </button>
                        <button type="button" disabled={enviando} onClick={() => setAcao(null)} className={classeBotao("borda", "h-8")}>
                          Voltar
                        </button>
                      </div>
                      {erro && <p className="text-[var(--s-vermelho)]">{erro}</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Cartao>
      {detalhe?.post && <DetalhePost post={detalhe.post} conta={conta} aoFechar={() => setDetalhe(null)} />}
    </div>
  );
}
