"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AVISO_TECLADO,
  ESPERA_SEM_FALA_MS,
  falhaDoDitado,
  juntarTextoDitado,
  type AmbienteDitado,
  type FalhaDitado,
} from "@/lib/agenda/ditado";
import { ambienteDoNavegador } from "@/lib/agenda/ambiente";

/** Botão Falar do painel diário (11/12/2026): ditado do próprio navegador
 * (Web Speech API, pt-BR, grátis). O texto cai no campo para Vinícius conferir;
 * nada é enviado sem ele apertar Enviar. Sem suporte, o botão explica.
 *
 * Quando o microfone do navegador falha no celular (20/12/2026), o botão passa a
 * abrir o teclado, cujo microfone não depende da permissão do site, até o app reabrir. */

// Vale para todos os itens da tela e só enquanto o app está aberto.
let preferirTeclado = false;

type Resultado = { isFinal: boolean; 0: { transcript: string } };
type Reconhecedor = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onaudiostart: (() => void) | null;
  onspeechstart: (() => void) | null;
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
  aoFocarCampo,
  desabilitado,
}: {
  valor: string;
  aoMudar: (texto: string) => void;
  aoMudarOuvindo?: (ouvindo: boolean) => void;
  /** Abre o teclado no campo da resposta. Precisa ser chamado direto do toque. */
  aoFocarCampo: () => void;
  desabilitado?: boolean;
}) {
  // No servidor fica null (sem botão); no navegador, diz se há ditado. Evita divergir da tela do servidor.
  const suporte = useSyncExternalStore(semAssinatura, () => Boolean(construtorDoNavegador()), () => null);
  const [ouvindo, setOuvindo] = useState(false);
  const [falha, setFalha] = useState<FalhaDitado | null>(null);
  const [recado, setRecado] = useState<string | null>(null);
  const vigia = useRef<number | null>(null);
  const reconhecedor = useRef<Reconhecedor | null>(null);
  const ultimoAoMudar = useRef(aoMudar);
  const ultimoAoMudarOuvindo = useRef(aoMudarOuvindo);

  useEffect(() => {
    ultimoAoMudar.current = aoMudar;
    ultimoAoMudarOuvindo.current = aoMudarOuvindo;
  });

  useEffect(
    () => () => {
      pararVigia();
      reconhecedor.current?.abort();
    },
    [],
  );

  function pararVigia() {
    if (vigia.current !== null) window.clearTimeout(vigia.current);
    vigia.current = null;
  }

  function falhar(codigo: string, ambiente: AmbienteDitado) {
    const f = falhaDoDitado(codigo, ambiente);
    if (!f) return;
    // "Não ouvi nada" pode ser só silêncio: não troca o botão de modo.
    if (f.usarTeclado && codigo !== "no-speech") preferirTeclado = true;
    setFalha(f);
  }

  function usarTeclado() {
    aoFocarCampo();
    setFalha(null);
    setRecado(AVISO_TECLADO);
  }

  /** O pedido sai do toque, que é quando o aparelho aceita mostrar a pergunta. */
  async function pedirDeNovo() {
    const ambiente = ambienteDoNavegador();
    setRecado(null);
    try {
      const som = await navigator.mediaDevices.getUserMedia({ audio: true });
      som.getTracks().forEach((t) => t.stop());
      preferirTeclado = false;
      setFalha(null);
      setRecado("Microfone liberado. Toque em Falar.");
    } catch (e) {
      falhar((e as Error)?.name === "NotFoundError" ? "audio-capture" : "not-allowed", ambiente);
    }
  }

  function mudarOuvindo(v: boolean) {
    setOuvindo(v);
    ultimoAoMudarOuvindo.current?.(v);
  }

  function comecar() {
    if (preferirTeclado) {
      usarTeclado();
      return;
    }
    const ambiente = ambienteDoNavegador();
    setRecado(null);
    const Construtor = construtorDoNavegador();
    if (!Construtor) {
      falhar("sem-suporte", ambiente);
      return;
    }
    const base = valor;
    const r = new Construtor();
    r.lang = "pt-BR";
    // No Android o modo contínuo repete frases; lá cada toque grava uma fala.
    r.continuous = !/android/i.test(navigator.userAgent);
    r.interimResults = true;
    r.onspeechstart = pararVigia;
    r.onresult = (e) => {
      pararVigia();
      let falado = "";
      for (let i = 0; i < e.results.length; i++) falado += ` ${e.results[i][0].transcript}`;
      ultimoAoMudar.current(juntarTextoDitado(base, falado));
    };
    r.onerror = (e) => {
      pararVigia();
      falhar(e.error, ambiente);
    };
    r.onend = () => {
      pararVigia();
      reconhecedor.current = null;
      mudarOuvindo(false);
    };
    reconhecedor.current = r;
    setFalha(null);
    // Conta só depois que o microfone abriu: enquanto a pergunta de permissão está na tela, espera.
    r.onaudiostart = () => {
      pararVigia();
      if (ambiente.plataforma !== "ios") return; // O defeito é do iPhone; nos outros, silêncio é só silêncio.
      vigia.current = window.setTimeout(() => {
        falhar("surdo", ambiente);
        r.abort();
      }, ESPERA_SEM_FALA_MS);
    };
    try {
      r.start();
      mudarOuvindo(true);
    } catch {
      reconhecedor.current = null;
      falhar("", ambiente);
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
      {ouvindo && (
        <p className="order-last basis-full text-xs font-semibold text-azul-petroleo" role="status">
          Ouvindo... fale e toque em Parar. Confira o texto antes de enviar.
        </p>
      )}
      {!ouvindo && recado && (
        <p className="order-last basis-full text-xs font-semibold text-azul-petroleo" role="status">{recado}</p>
      )}
      {!ouvindo && falha && (
        <div className="order-last flex basis-full flex-col gap-2 rounded-lg border border-vermelho/40 bg-branco p-3" role="alert">
          <p className="text-sm font-semibold text-vermelho">{falha.texto}</p>
          {falha.usarTeclado && (
            <>
              <button type="button" onClick={usarTeclado} className="rounded-lg bg-azul-petroleo px-3 py-2.5 text-sm font-semibold text-branco">
                Falar pelo microfone do teclado
              </button>
              <p className="text-xs text-cinza-medio">Funciona sempre: é o microfone do próprio celular e não pede permissão ao Hub.</p>
            </>
          )}
          {falha.podePedirDeNovo && (
            <button type="button" onClick={pedirDeNovo} className="rounded-lg border border-azul-petroleo px-3 py-2 text-sm font-semibold text-azul-petroleo">
              Pedir o microfone de novo
            </button>
          )}
          {falha.passos.length > 0 && (
            <div className="text-xs text-azul-noite">
              <p className="font-semibold">Se a pergunta não aparecer:</p>
              <ol className="mt-1 list-decimal space-y-1 pl-4">
                {falha.passos.map((passo) => (
                  <li key={passo}>{passo}</li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </>
  );
}
