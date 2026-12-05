"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { cancelarAction, reagendarAction } from "@/app/(app)/escritorio/publicacoes/actions";
import { Secao, Vazio } from "@/components/clientes/ui";
import { dataHoraBr } from "@/lib/operacao/quadro";
import { ROTULO_FORMATO, type ItemFila, type StatusFila } from "@/lib/publicacoes/tipos";
import { horarioJaPassou, paraInputSaoPaulo } from "@/lib/publicacoes/validacao";

const SELO: Record<StatusFila, { texto: string; classe: string }> = {
  agendado: { texto: "Agendado", classe: "bg-ambar/20 text-azul-noite" },
  processando: { texto: "Publicando", classe: "bg-azul-petroleo/15 text-azul-petroleo" },
  publicado: { texto: "Publicado", classe: "bg-verde/15 text-verde" },
  erro: { texto: "Falhou", classe: "bg-vermelho/10 text-vermelho" },
  cancelado: { texto: "Cancelado", classe: "bg-cinza-claro text-cinza-medio" },
};

const BOTAO = "rounded-md border px-2 py-0.5 text-xs font-semibold disabled:opacity-50";

/** Miniatura da primeira mídia, guardada no Vini até 2 dias depois de sair. Sem arquivo, um quadro neutro. */
function Previa({ i }: { i: ItemFila }) {
  const classe = "h-16 w-12 shrink-0 rounded-md bg-cinza-claro object-cover";
  if (!i.previa) return <div className={classe} aria-hidden="true" />;
  if (i.previaVideo) return <video src={`${i.previa}#t=0.5`} className={classe} muted playsInline preload="metadata" aria-label={`Prévia de ${i.titulo}`} />;
  // eslint-disable-next-line @next/next/no-img-element -- mídia do Vini, fora do otimizador de imagens
  return <img src={i.previa} alt={`Prévia de ${i.titulo}`} className={classe} loading="lazy" />;
}

/** Fila do publicador do Vini, a fonte única de toda publicação (Hub, Afonso, grupo): o que vai sair, o que saiu e o
 * que falhou. Reagendar e tirar da fila pedem confirmação na própria linha (05/12/2026). */
export function FilaPublicacoes({ itens, aviso, ignorados }: { itens: ItemFila[] | null; aviso: string | null; ignorados: number }) {
  const router = useRouter();
  const [acao, setAcao] = useState<{ id: string; tipo: "tirar" | "reagendar" } | null>(null);
  const [quando, setQuando] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function abrir(i: ItemFila, tipo: "tirar" | "reagendar") {
    setErro(null);
    setAcao({ id: i.id, tipo });
    if (tipo === "reagendar") setQuando(paraInputSaoPaulo(i.horario));
  }

  async function confirmar(i: ItemFila) {
    if (!acao) return;
    if (acao.tipo === "reagendar" && horarioJaPassou(quando, Date.now())) {
      setErro("Esse horário já passou. Escolha outro.");
      return;
    }
    setEnviando(true);
    setErro(null);
    const r = acao.tipo === "tirar" ? await cancelarAction({ id: i.id }) : await reagendarAction({ id: i.id, quando });
    setEnviando(false);
    if (!r.ok) {
      setErro(r.mensagem);
      return;
    }
    setAcao(null);
    router.refresh();
  }

  return (
    <Secao titulo="Fila de publicação">
      {aviso && (
        <p role="alert" className="rounded-lg border border-ambar bg-ambar/10 px-3 py-2 text-sm text-azul-noite">
          {aviso}
        </p>
      )}
      {ignorados > 0 && <p className="text-xs text-cinza-medio">{ignorados} item(ns) do Vini vieram fora do formato e ficaram de fora.</p>}
      {itens && itens.length === 0 && <Vazio>Nada na fila nos últimos 30 dias.</Vazio>}
      {itens && itens.length > 0 && (
        <ul className="flex flex-col divide-y divide-cinza-claro">
          {itens.map((i) => {
            const aberta = acao?.id === i.id ? acao.tipo : null;
            return (
              <li key={i.id} className="flex flex-col gap-2 py-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 gap-3">
                    <Previa i={i} />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <p className="text-sm font-semibold text-azul-noite">
                        {dataHoraBr(i.horario).slice(0, 16)} · {ROTULO_FORMATO[i.formato]}
                        {i.formato === "carrossel" ? ` (${i.midias})` : ""}
                        {i.junto ? " · acompanha um post" : ""}
                      </p>
                      <p className="truncate text-sm text-cinza">{i.titulo || i.legenda.slice(0, 80) || "Sem título"}</p>
                      {i.colaboradores.length > 0 && <p className="text-xs text-cinza-medio">Colaboradores: {i.colaboradores.map((c) => `@${c}`).join(", ")}</p>}
                      {i.erro && <p className="text-xs text-vermelho">Motivo: {i.erro}</p>}
                      <p className="text-xs text-cinza-medio">{i.origem === "hub" ? "Pelo Hub" : "Pelo Afonso / grupo"}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${SELO[i.status].classe}`}>{SELO[i.status].texto}</span>
                    {i.link && (
                      <a href={i.link} target="_blank" rel="noreferrer" title="Abre o post no Instagram" className="text-xs font-semibold text-azul-petroleo underline">
                        Ver post
                      </a>
                    )}
                    {i.status === "agendado" && !aberta && (
                      <>
                        <button
                          type="button"
                          onClick={() => abrir(i, "reagendar")}
                          title={i.junto ? "Muda o dia e a hora deste Stories" : "Muda o dia e a hora (o Stories que acompanha muda junto)"}
                          className={`${BOTAO} border-azul-petroleo/40 text-azul-petroleo hover:bg-azul-petroleo/5`}
                        >
                          Reagendar
                        </button>
                        <button
                          type="button"
                          onClick={() => abrir(i, "tirar")}
                          title={i.junto ? "Tira este Stories da fila" : "Tira da fila (o Stories que acompanha sai junto)"}
                          className={`${BOTAO} border-vermelho/40 text-vermelho hover:bg-vermelho/5`}
                        >
                          Tirar da fila
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {aberta && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-cinza-claro bg-cinza-claro/30 px-3 py-2">
                    {aberta === "tirar" ? (
                      <p className="text-sm text-azul-noite">Tirar &quot;{i.titulo || "este item"}&quot; da fila? Ele não será publicado.</p>
                    ) : (
                      <label className="flex flex-wrap items-center gap-2 text-sm text-azul-noite">
                        Novo dia e hora (Brasília)
                        <input
                          type="datetime-local"
                          value={quando}
                          onChange={(e) => setQuando(e.target.value)}
                          className="rounded-md border border-cinza-claro bg-white px-2 py-1 text-sm"
                        />
                      </label>
                    )}
                    <button
                      type="button"
                      disabled={enviando || (aberta === "reagendar" && !quando)}
                      onClick={() => confirmar(i)}
                      title={aberta === "tirar" ? "Confirma: o item sai da fila e não é publicado" : "Confirma o novo horário no publicador do Vini"}
                      className={`${BOTAO} ${aberta === "tirar" ? "border-vermelho bg-vermelho text-white" : "border-azul-petroleo bg-azul-petroleo text-white"}`}
                    >
                      {enviando ? "Salvando..." : aberta === "tirar" ? "Sim, tirar" : "Confirmar novo horário"}
                    </button>
                    <button type="button" disabled={enviando} onClick={() => setAcao(null)} title="Fecha sem mudar nada" className={`${BOTAO} border-cinza-claro text-cinza`}>
                      Voltar
                    </button>
                    {erro && (
                      <p role="alert" className="w-full text-sm text-vermelho">
                        {erro}
                      </p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Secao>
  );
}
