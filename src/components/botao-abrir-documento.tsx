"use client";

import { useState } from "react";

type ResultadoLink = { ok: true; url: string } | { ok: false; mensagem: string };

/** Abre o arquivo em outra aba. A aba nasce no clique (senão o bloqueador de pop-up barra) e recebe
 * o endereço quando o link assinado chega. */
export function abrirEmNovaAba(obterLink: () => Promise<ResultadoLink>, onErro: (mensagem: string) => void): void {
  const janela = window.open("", "_blank");
  obterLink()
    .then((r) => {
      if (!r.ok) {
        janela?.close();
        onErro(r.mensagem);
        return;
      }
      if (janela) janela.location.href = r.url;
      else window.open(r.url, "_blank", "noopener");
    })
    .catch(() => {
      janela?.close();
      onErro("Não foi possível abrir o arquivo agora. Tente de novo.");
    });
}

/** Botão "Abrir documento" (01/12/2026): ver a nota, o XML ou a foto de novo sem sair da tela. */
export function BotaoAbrirDocumento({
  obterLink,
  rotulo = "Abrir documento",
  className = "",
}: {
  obterLink: () => Promise<ResultadoLink>;
  rotulo?: string;
  className?: string;
}) {
  const [erro, setErro] = useState<string | null>(null);
  return (
    <span className={`inline-flex flex-col gap-1 ${className}`}>
      <button
        type="button"
        onClick={() => {
          setErro(null);
          abrirEmNovaAba(obterLink, setErro);
        }}
        className="inline-flex items-center gap-1.5 self-start rounded-md bg-azul-petroleo px-3 py-1.5 text-xs font-bold text-branco hover:brightness-110"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
          <path d="M14 3h7v7" />
          <path d="M10 14 21 3" />
          <path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5" />
        </svg>
        {rotulo}
      </button>
      {erro && <span className="text-xs text-vermelho">{erro}</span>}
    </span>
  );
}
