"use client";

import { useState } from "react";
import { legendaAction } from "@/app/(app)/escritorio/publicacoes/actions";
import type { Formato } from "@/lib/publicacoes/tipos";

/** Botão "Gerar legenda" (desenho do LK Social: 3 opções). A IA escreve no estilo dele a partir da linha
 * editorial e do método do Afonso e dos posts que mais engajaram. Sempre rascunho: ele escolhe e edita. */
export function GerarLegenda({ formato, legendaAtual, aoEscolher }: { formato: Formato; legendaAtual: string; aoEscolher: (t: string) => void }) {
  const [aberto, setAberto] = useState(false);
  const [assunto, setAssunto] = useState("");
  const [opcoes, setOpcoes] = useState<string[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function gerar() {
    setCarregando(true);
    setErro(null);
    const r = await legendaAction({ formato, assunto, legendaAtual });
    setCarregando(false);
    if (r.ok) setOpcoes(r.opcoes);
    else setErro(r.mensagem);
  }

  if (!aberto) {
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        title="A IA escreve 3 opções de legenda no seu estilo para você escolher e editar"
        className="self-start rounded-lg border border-ambar bg-ambar/10 px-3 py-1.5 text-sm font-semibold text-azul-noite hover:bg-ambar/20"
      >
        Gerar legenda com IA
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-ambar bg-ambar/5 p-3">
      <label className="text-sm font-semibold text-azul-noite" htmlFor="pub-assunto">
        Do que é o post? (se já escreveu um rascunho na legenda, a IA melhora mantendo suas frases)
      </label>
      <textarea
        id="pub-assunto"
        rows={2}
        maxLength={1500}
        value={assunto}
        onChange={(e) => setAssunto(e.target.value)}
        placeholder="Ex.: sachê de ketchup que o cliente leva a mais e ninguém conta no CMV"
        className="rounded-lg border border-cinza-claro p-2 text-sm"
      />
      <div className="flex gap-2">
        <button
          type="button"
          disabled={carregando || (assunto.trim().length < 5 && legendaAtual.trim().length < 5)}
          onClick={gerar}
          title="Gera 3 opções de rascunho"
          className="rounded-lg bg-azul-noite px-3 py-1.5 text-sm font-semibold text-branco hover:bg-azul-petroleo disabled:opacity-50"
        >
          {carregando ? "Escrevendo..." : opcoes.length ? "Gerar de novo" : "Gerar 3 opções"}
        </button>
        <button type="button" onClick={() => setAberto(false)} title="Fecha sem mudar a legenda" className="rounded-lg px-3 py-1.5 text-sm text-cinza-medio hover:text-azul-noite">
          Fechar
        </button>
      </div>
      {erro && (
        <p role="alert" className="text-sm text-vermelho">
          {erro}
        </p>
      )}
      {opcoes.map((o, n) => (
        <div key={n} className="flex flex-col gap-1 rounded-lg border border-cinza-claro bg-branco p-2">
          <p className="whitespace-pre-line text-sm text-azul-noite">{o}</p>
          <button
            type="button"
            onClick={() => {
              aoEscolher(o);
              setAberto(false);
            }}
            title="Coloca esta opção na legenda para você editar"
            className="self-start rounded-md border border-azul-noite px-2 py-1 text-xs font-semibold text-azul-noite hover:bg-azul-noite hover:text-branco"
          >
            Usar esta opção
          </button>
        </div>
      ))}
      <p className="text-xs text-cinza-medio">Rascunho da IA. Confira antes de agendar.</p>
    </div>
  );
}
