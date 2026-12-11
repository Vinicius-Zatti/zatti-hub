"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AVISO_SEM_DITADO, juntarTextoDitado, mensagemErroDitado } from "@/lib/agenda/ditado";

/** Botão Falar do painel diário (11/12/2026): ditado do próprio navegador
 * (Web Speech API, pt-BR, grátis). O texto cai no campo para Vinícius conferir;
 * nada é enviado sem ele apertar Enviar. Sem suporte, o botão explica. */

type Resultado = { isFinal: boolean; 0: { transcript: string } };
type Reconhecedor = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<Resultado> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type ConstrutorReconhecedor = new () => Reconhecedor;

function construtorDoNavegador(): ConstrutorReconhecedor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: ConstrutorReconhecedor; webkitSpeechRecognition?: ConstrutorReconhecedor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const semAssinatura = () => () => {};

export function BotaoDitado({
  valor,
  aoMudar,
  aoMudarOuvindo,
  desabilitado,
}: {
  valor: string;
  aoMudar: (texto: string) => void;
  aoMudarOuvindo?: (ouvindo: boolean) => void;
  desabilitado?: boolean;
}) {
  // No servidor fica null (sem botão); no navegador, diz se há ditado. Evita divergir da tela do servidor.
  const suporte = useSyncExternalStore(semAssinatura, () => Boolean(construtorDoNavegador()), () => null);
  const [ouvindo, setOuvindo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const reconhecedor = useRef<Reconhecedor | null>(null);
  const ultimoAoMudar = useRef(aoMudar);
  const ultimoAoMudarOuvindo = useRef(aoMudarOuvindo);

  useEffect(() => {
    ultimoAoMudar.current = aoMudar;
    ultimoAoMudarOuvindo.current = aoMudarOuvindo;
  });

  useEffect(() => () => reconhecedor.current?.abort(), []);

  function mudarOuvindo(v: boolean) {
    setOuvindo(v);
    ultimoAoMudarOuvindo.current?.(v);
  }

  function comecar() {
    const Construtor = construtorDoNavegador();
    if (!Construtor) {
      setAviso(AVISO_SEM_DITADO);
      return;
    }
    const base = valor;
    const r = new Construtor();
    r.lang = "pt-BR";
    // No Android o modo contínuo repete frases; lá cada toque grava uma fala.
    r.continuous = !/android/i.test(navigator.userAgent);
    r.interimResults = true;
    r.onresult = (e) => {
      let falado = "";
      for (let i = 0; i < e.results.length; i++) falado += ` ${e.results[i][0].transcript}`;
      ultimoAoMudar.current(juntarTextoDitado(base, falado));
    };
    r.onerror = (e) => setAviso(mensagemErroDitado(e.error));
    r.onend = () => {
      reconhecedor.current = null;
      mudarOuvindo(false);
    };
    reconhecedor.current = r;
    setAviso(null);
    try {
      r.start();
      mudarOuvindo(true);
    } catch {
      reconhecedor.current = null;
      setAviso(mensagemErroDitado(""));
    }
  }

  function alternar() {
    if (ouvindo) reconhecedor.current?.stop();
    else comecar();
  }

  if (suporte === null) return null;

  const rotulo = ouvindo ? "Parar" : "Falar";
  return (
    <>
      <button
        type="button"
        onClick={alternar}
        disabled={desabilitado && !ouvindo}
        aria-pressed={ouvindo}
        title={ouvindo ? "Parar o ditado" : "Falar a resposta em vez de digitar"}
        className={`inline-flex flex-1 items-center sm:flex-none justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-40 ${
          ouvindo ? "border-vermelho bg-vermelho text-branco" : "border-azul-petroleo text-azul-petroleo"
        }`}
      >
        {ouvindo ? (
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-branco" aria-hidden="true" />
        ) : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path d="M5 11a7 7 0 0 0 14 0" />
            <line x1="12" y1="18" x2="12" y2="21" />
          </svg>
        )}
        {rotulo}
      </button>
      {(ouvindo || aviso) && (
        <p className={`order-last basis-full text-xs ${aviso ? "text-vermelho" : "font-semibold text-azul-petroleo"}`} role="status">
          {aviso ?? "Ouvindo... fale e toque em Parar. Confira o texto antes de enviar."}
        </p>
      )}
    </>
  );
}
