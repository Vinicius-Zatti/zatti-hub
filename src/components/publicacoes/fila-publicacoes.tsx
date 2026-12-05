"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { cancelarAction } from "@/app/(app)/escritorio/publicacoes/actions";
import { Secao, Vazio } from "@/components/clientes/ui";
import { dataHoraBr } from "@/lib/operacao/quadro";
import { ROTULO_FORMATO, type ItemFila, type StatusFila } from "@/lib/publicacoes/tipos";

const SELO: Record<StatusFila, { texto: string; classe: string }> = {
  agendado: { texto: "Agendado", classe: "bg-ambar/20 text-azul-noite" },
  processando: { texto: "Publicando", classe: "bg-azul-petroleo/15 text-azul-petroleo" },
  publicado: { texto: "Publicado", classe: "bg-verde/15 text-verde" },
  erro: { texto: "Erro", classe: "bg-vermelho/10 text-vermelho" },
  cancelado: { texto: "Cancelado", classe: "bg-cinza-claro text-cinza-medio" },
};

/** Fila do publicador do Vini: o que vai sair, o que saiu e o que deu erro (últimos 30 dias). */
export function FilaPublicacoes({ itens, aviso, ignorados }: { itens: ItemFila[] | null; aviso: string | null; ignorados: number }) {
  const router = useRouter();
  const [cancelando, setCancelando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function cancelar(i: ItemFila) {
    setCancelando(i.id);
    setErro(null);
    const r = await cancelarAction({ id: i.id });
    setCancelando(null);
    if (!r.ok) setErro(r.mensagem);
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
      {erro && (
        <p role="alert" className="text-sm text-vermelho">
          {erro}
        </p>
      )}
      {itens && itens.length === 0 && <Vazio>Nada na fila nos últimos 30 dias.</Vazio>}
      {itens && itens.length > 0 && (
        <ul className="flex flex-col divide-y divide-cinza-claro">
          {itens.map((i) => (
            <li key={i.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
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
              <div className="flex items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${SELO[i.status].classe}`}>{SELO[i.status].texto}</span>
                {i.link && (
                  <a href={i.link} target="_blank" rel="noreferrer" title="Abre o post no Instagram" className="text-xs font-semibold text-azul-petroleo underline">
                    Ver post
                  </a>
                )}
                {i.status === "agendado" && (
                  <button
                    type="button"
                    disabled={cancelando === i.id}
                    onClick={() => cancelar(i)}
                    title={i.junto ? "Tira este Stories da fila" : "Tira da fila (o Stories que acompanha sai junto)"}
                    className="rounded-md border border-vermelho/40 px-2 py-0.5 text-xs font-semibold text-vermelho hover:bg-vermelho/5 disabled:opacity-50"
                  >
                    {cancelando === i.id ? "Tirando..." : "Tirar da fila"}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Secao>
  );
}
