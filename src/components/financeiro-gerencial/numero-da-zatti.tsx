"use client";

import { useState } from "react";
import { WHATSAPP_SUPORTE } from "@/lib/suporte";

const VISIVEL = WHATSAPP_SUPORTE.replace(/^55(\d{2})(\d{5})(\d{4})$/, "($1) $2-$3");

/** Número da Zatti que recebe as notas, sempre visível: se o aparelho não deixar copiar, dá para selecionar. */
export function NumeroDaZatti() {
  const [copiado, setCopiado] = useState(false);
  async function copiar() {
    try {
      await navigator.clipboard.writeText(`+${WHATSAPP_SUPORTE}`);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      setCopiado(false);
    }
  }
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="select-all whitespace-nowrap text-sm font-bold text-azul-noite">{VISIVEL}</span>
      <button type="button" onClick={copiar} className="min-h-9 rounded-md border border-azul-petroleo px-3 text-xs font-semibold text-azul-petroleo hover:bg-off-white">
        <span aria-live="polite">{copiado ? "Copiado" : "Copiar número"}</span>
      </button>
    </span>
  );
}
