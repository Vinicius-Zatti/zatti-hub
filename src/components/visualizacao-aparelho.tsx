"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { CLASSE_ITEM, CLASSE_ITEM_COMPACTAVEL, CLASSE_ROTULO_COMPACTAVEL } from "@/components/itens-menu-ajuda";
import {
  APARELHO_MOLDURA,
  CHAVE_VISUALIZACAO,
  EVENTO_VISUALIZACAO,
  MODO_PADRAO,
  caminhoSeguro,
  deveAmpliarJanela,
  ehComputador,
  lerModo,
  tamanhoJanelaPc,
  type ModoVisualizacao,
} from "@/lib/visualizacao/regras";

// Visualizar como celular ou como PC (11/12/2026). Só no computador e fora da
// moldura: no item do menu, "Visualizar como celular"; na moldura, "Visualizar
// como PC". A escolha fica neste aparelho. Regras em `lib/visualizacao/regras.ts`.

const CHAVE_JANELA_AJUSTADA = "zatti-hub:visualizacao:janela-ajustada";

function assinar(aviso: () => void) {
  window.addEventListener(EVENTO_VISUALIZACAO, aviso);
  window.addEventListener("storage", aviso);
  return () => {
    window.removeEventListener(EVENTO_VISUALIZACAO, aviso);
    window.removeEventListener("storage", aviso);
  };
}

function lerModoSalvo(): ModoVisualizacao {
  try {
    return lerModo(window.localStorage.getItem(CHAVE_VISUALIZACAO));
  } catch {
    return MODO_PADRAO;
  }
}

function escolherModo(modo: ModoVisualizacao) {
  try {
    window.localStorage.setItem(CHAVE_VISUALIZACAO, modo);
  } catch {
    // Sem localStorage a escolha não fica guardada.
  }
  window.dispatchEvent(new Event(EVENTO_VISUALIZACAO));
}

/** Computador e janela principal (dentro da moldura a página é "o celular"). */
function computadorForaDaMoldura(): boolean {
  if (window.self !== window.top) return false;
  const ponteiroFino = window.matchMedia?.("(pointer: fine)").matches ?? false;
  return ehComputador(navigator.userAgent, navigator.maxTouchPoints ?? 0, ponteiroFino);
}

function rodandoInstalado(): boolean {
  const consulta = (modo: string) => window.matchMedia?.(`(display-mode: ${modo})`).matches ?? false;
  return consulta("standalone") || consulta("window-controls-overlay") || consulta("minimal-ui");
}

const nadaMuda = () => () => {};

function useVisualizacao() {
  const modo = useSyncExternalStore(assinar, lerModoSalvo, () => MODO_PADRAO);
  const computador = useSyncExternalStore(nadaMuda, computadorForaDaMoldura, () => false);
  return { modo, computador };
}

/** App instalado no PC abrindo pequeno: amplia a janela uma vez por abertura do app
 * (se ele estreitar a janela depois, ela fica como ele deixou) e de novo quando ele
 * pede "Visualizar como PC". */
function ampliarJanelaSePreciso(modo: ModoVisualizacao, pedidoAgora: boolean) {
  const instalado = rodandoInstalado();
  if (!deveAmpliarJanela({ computador: true, instalado, modo, larguraJanela: window.innerWidth })) return;
  try {
    if (!pedidoAgora && window.sessionStorage.getItem(CHAVE_JANELA_AJUSTADA) === "1") return;
    window.sessionStorage.setItem(CHAVE_JANELA_AJUSTADA, "1");
  } catch {
    // Sem sessionStorage: amplia mesmo assim.
  }
  const tela = window.screen as Screen & { availLeft?: number; availTop?: number };
  const alvo = tamanhoJanelaPc({
    largura: tela.availWidth,
    altura: tela.availHeight,
    esquerda: tela.availLeft ?? 0,
    topo: tela.availTop ?? 0,
  });
  try {
    window.moveTo(alvo.esquerda, alvo.topo);
    window.resizeTo(alvo.largura, alvo.altura);
  } catch {
    // Navegador que não deixa mexer na janela: o layout segue a largura dela.
  }
}

function IconeCelular({ className = "h-5 w-5 shrink-0" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <rect x="7" y="2.5" width="10" height="19" rx="2.2" />
      <path d="M11 18.5h2" />
    </svg>
  );
}

function IconePc({ className = "h-5 w-5 shrink-0" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </svg>
  );
}

const DICA_CELULAR =
  "Visualizar como celular: o app abre numa moldura de 390 px, a largura de um celular, para conferir as telas como o cliente vê. A escolha fica guardada neste computador.";

/** Item do rodapé do menu (só no computador). */
export function ItemVisualizarCelular({
  aoAbrir,
  classeRotulo,
  classeAlinhamento,
  compactavel,
}: {
  aoAbrir?: () => void;
  classeRotulo: string;
  classeAlinhamento: string;
  compactavel?: boolean;
}) {
  const { computador } = useVisualizacao();
  if (!computador) return null;
  return (
    <button
      type="button"
      title={DICA_CELULAR}
      onClick={() => {
        aoAbrir?.();
        escolherModo("celular");
      }}
      className={`${CLASSE_ITEM} text-white/75 ${classeAlinhamento} ${compactavel ? CLASSE_ITEM_COMPACTAVEL : ""}`}
    >
      <IconeCelular />
      <span className={`${classeRotulo} ${compactavel ? CLASSE_ROTULO_COMPACTAVEL : ""}`}>Visualizar como celular</span>
    </button>
  );
}

/** Moldura do modo celular e ajuste da janela do app instalado no modo PC. */
export function VisualizacaoAparelho() {
  const { modo, computador } = useVisualizacao();
  const router = useRouter();
  const quadroRef = useRef<HTMLIFrameElement>(null);
  const moldura = computador && modo === "celular";
  const caminhoInicial = useSyncExternalStore(
    nadaMuda,
    () => window.location.pathname + window.location.search,
    () => "/",
  );

  const modoAnterior = useRef<ModoVisualizacao | null>(null);
  useEffect(() => {
    if (!computador) return;
    ampliarJanelaSePreciso(modo, modoAnterior.current === "celular");
    modoAnterior.current = modo;
  }, [computador, modo]);

  // A página de trás não rola enquanto a moldura está na tela.
  useEffect(() => {
    if (!moldura) return;
    const anterior = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = anterior;
    };
  }, [moldura]);

  if (!moldura) return null;

  function voltarParaPc() {
    // Volta na mesma tela em que estava dentro do celular.
    let caminho = caminhoInicial;
    try {
      const local = quadroRef.current?.contentWindow?.location;
      if (local) caminho = caminhoSeguro(local.pathname + local.search);
    } catch {
      // Sem acesso ao quadro: fica na tela de antes.
    }
    escolherModo("pc");
    if (caminho !== window.location.pathname + window.location.search) router.replace(caminho);
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Zatti Hub visualizado como celular"
      className="fixed inset-0 z-[300] flex flex-col bg-azul-noite text-branco"
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <IconeCelular className="h-5 w-5 shrink-0 text-ambar" />
          <p className="min-w-0 text-sm">
            <span className="font-semibold">Visualizando como celular</span>
            <span className="text-white/60"> - {APARELHO_MOLDURA.largura} px de largura, como um iPhone 12 a 15. Use o app normalmente dentro do aparelho.</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => quadroRef.current?.contentWindow?.location.reload()}
            title="Recarregar a tela que está no celular"
            className="min-h-10 rounded-lg px-3 text-sm font-medium text-white/75 transition-colors hover:bg-white/10 hover:text-branco focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ambar"
          >
            Recarregar
          </button>
          <button
            type="button"
            onClick={voltarParaPc}
            title="Visualizar como PC: volta ao layout de computador, na mesma tela. A escolha fica guardada neste computador."
            className="flex min-h-10 items-center gap-2 rounded-lg bg-ambar px-3 text-sm font-semibold text-azul-noite transition-colors hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-branco"
          >
            <IconePc className="h-4 w-4 shrink-0" />
            Visualizar como PC
          </button>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4">
        <div
          className="shrink-0 overflow-hidden rounded-[2.6rem] border-[10px] border-black bg-black shadow-2xl ring-1 ring-white/15"
          style={{
            width: APARELHO_MOLDURA.largura + 20,
            height: `min(${APARELHO_MOLDURA.altura + 20}px, calc(100dvh - 7rem))`,
          }}
        >
          <iframe
            ref={quadroRef}
            title="Zatti Hub como no celular"
            src={caminhoInicial}
            className="block h-full w-full rounded-[2rem] bg-off-white"
          />
        </div>
      </div>
    </div>,
    document.body,
  );
}
