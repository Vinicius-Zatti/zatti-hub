"use client";

import { useSyncExternalStore } from "react";
import { Icone } from "@/components/social/icones";
import { Segmentado } from "@/components/social/ui";

function Tema({ v, rotulo, fundo, cartao, ativo, aoEscolher }: { v: string; rotulo: string; fundo: string; cartao: string; ativo: boolean; aoEscolher: () => void }) {
  return (
    <button type="button" aria-pressed={ativo} onClick={aoEscolher} className={`w-[180px] overflow-hidden rounded-2xl border-2 text-left ${ativo ? "border-[var(--s-destaque)]" : "border-[var(--s-borda)]"}`}>
      <div className="flex flex-col gap-1.5 p-3" style={{ background: fundo }}>
        <span className="h-2 w-20 rounded" style={{ background: v === "claro" ? "#0d1f2d" : "#f5f0e8" }} />
        <span className="h-5 rounded" style={{ background: cartao }} />
        <span className="h-1.5 w-10 rounded bg-[#c9882a]" />
      </div>
      <p className="flex items-center gap-1.5 bg-[var(--s-cartao)] px-3 py-2 text-[13px] font-bold">
        <Icone nome={v === "claro" ? "sol" : "lua"} /> {rotulo}
      </p>
    </button>
  );
}

const assinar = (aviso: () => void) => {
  window.addEventListener("social-prefs", aviso);
  return () => window.removeEventListener("social-prefs", aviso);
};
const ler = () => `${localStorage.getItem("social-tema") ?? "escuro"}|${localStorage.getItem("social-densidade") ?? "confortavel"}|${localStorage.getItem("social-animacoes") ?? "sim"}`;

/** Aparência igual à do LK: tema claro/escuro, densidade das listas e animações. Fica salvo neste navegador. */
export function Aparencia() {
  const [tema, densidade, animacoes] = useSyncExternalStore(assinar, ler, () => "escuro|confortavel|sim").split("|");
  const p = { tema, densidade, animacoes };
  const muda = (k: "tema" | "densidade" | "animacoes", v: string) => {
    localStorage.setItem(`social-${k}`, v);
    window.dispatchEvent(new Event("social-prefs"));
  };
  return (
    <div className="flex flex-col gap-4 text-[13px]">
      <div>
        <p className="font-bold">Tema</p>
        <p className="mb-2 text-xs text-[var(--s-suave)]">A escolha fica salva neste navegador.</p>
        <div className="flex flex-wrap gap-3">
          <Tema v="claro" rotulo="Claro" fundo="#f5f0e8" cartao="#ffffff" ativo={p.tema === "claro"} aoEscolher={() => muda("tema", "claro")} />
          <Tema v="escuro" rotulo="Escuro" fundo="#0d1f2d" cartao="#13293a" ativo={p.tema === "escuro"} aoEscolher={() => muda("tema", "escuro")} />
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-b border-[var(--s-borda)] pb-3">
        <div>
          <p className="font-bold">Densidade das listas</p>
          <p className="text-xs text-[var(--s-suave)]">Compacto mostra mais itens por tela.</p>
        </div>
        <Segmentado rotulo="Densidade" valor={p.densidade} aoMudar={(v) => muda("densidade", v)} opcoes={[{ valor: "confortavel", texto: "Confortável" }, { valor: "compacto", texto: "Compacto" }]} />
      </div>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-bold">Animações da interface</p>
          <p className="text-xs text-[var(--s-suave)]">Quando o sistema pede menos movimento, elas já são reduzidas.</p>
        </div>
        <button type="button" role="switch" aria-checked={p.animacoes === "sim"} aria-label="Animações da interface" onClick={() => muda("animacoes", p.animacoes === "sim" ? "nao" : "sim")} className={`relative h-6 w-11 rounded-full ${p.animacoes === "sim" ? "bg-[var(--s-destaque)]" : "bg-[var(--s-borda)]"}`}>
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition ${p.animacoes === "sim" ? "left-[22px]" : "left-0.5"}`} />
        </button>
      </div>
    </div>
  );
}
