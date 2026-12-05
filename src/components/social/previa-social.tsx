"use client";

import { useState } from "react";
import { Icone, IconeRede } from "@/components/social/icones";
import { Cartao } from "@/components/social/ui";
import type { Formato } from "@/lib/publicacoes/tipos";

export type MidiaPrevia = { url: string; video: boolean };

/** Pré-visualização igual à do LK: abas Instagram e Facebook e o celular branco com a publicação. */
export function PreviaSocial({ formato, midias, legenda, colaboradores, conta }: { formato: Formato; midias: MidiaPrevia[]; legenda: string; colaboradores: string[]; conta: string }) {
  const [rede, setRede] = useState<"instagram" | "facebook">("instagram");
  const [atual, setAtual] = useState(0);
  const i = Math.min(atual, Math.max(0, midias.length - 1));
  const vertical = formato === "reels" || formato === "stories";
  const midia = midias[i];
  const usuario = conta.replace(/^@/, "");
  const autor = rede === "instagram" ? (colaboradores.length ? `${usuario} e ${colaboradores.join(", ")}` : usuario) : "Vinícius Zanetti";
  return (
    <Cartao titulo="Pré-visualização" sub="Atualiza enquanto você edita">
      <div className="flex flex-col items-center gap-3">
        <div role="group" aria-label="Rede da prévia" className="flex gap-0.5 rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao-2)] p-1">
          {(["instagram", "facebook"] as const).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={rede === r}
              onClick={() => setRede(r)}
              className={`flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold ${rede === r ? "bg-[var(--s-destaque)] text-[var(--s-destaque-texto)]" : "text-[var(--s-suave)]"}`}
            >
              <IconeRede rede={r} /> {r === "instagram" ? "Instagram" : "Facebook"}
            </button>
          ))}
        </div>
        <div className="w-full max-w-[262px] overflow-hidden rounded-[22px] border border-black/10 bg-white text-[#0d1f2d] shadow-2xl">
          <div className="flex items-center gap-2 px-2.5 py-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- símbolo da marca */}
            <img src="/brand/zatti-hub-simbolo.svg" alt="" className="h-7 w-7 rounded-full bg-[#0d1f2d] p-1" />
            <span className="flex-1 truncate text-[12px] font-semibold">{autor}</span>
            <span className="text-[#5d6f7c]">···</span>
          </div>
          {rede === "facebook" && legenda && <p className="line-clamp-3 whitespace-pre-line px-2.5 pb-2 text-[11px]">{legenda}</p>}
          <div className={`relative w-full bg-[#ece8e1] ${vertical ? "aspect-[9/16]" : "aspect-[4/5]"}`}>
            {midia ? (
              midia.video ? (
                <video src={midia.url} className="h-full w-full object-cover" muted playsInline controls />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:)
                <img src={midia.url} alt="Prévia da mídia" className="h-full w-full object-cover" />
              )
            ) : (
              <p className="flex h-full flex-col items-center justify-center gap-1 text-[11px] text-[#9aa5ad]">
                <Icone nome="imagemMais" className="h-5 w-5" /> Sem mídia
              </p>
            )}
            {midias.length > 1 && (
              <>
                <button type="button" aria-label="Mídia anterior" onClick={() => setAtual(Math.max(0, i - 1))} className="absolute left-1 top-1/2 rounded-full bg-white/85 p-1">
                  <Icone nome="esquerda" className="h-3 w-3" />
                </button>
                <button type="button" aria-label="Próxima mídia" onClick={() => setAtual(Math.min(midias.length - 1, i + 1))} className="absolute right-1 top-1/2 rounded-full bg-white/85 p-1">
                  <Icone nome="direita" className="h-3 w-3" />
                </button>
                <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 text-[10px] text-white">
                  {i + 1}/{midias.length}
                </span>
              </>
            )}
          </div>
          {formato !== "stories" && (
            <div className="px-2.5 py-2">
              <div className="mb-1.5 flex items-center gap-2.5">
                <Icone nome="coracao" /> <Icone nome="comentario" /> <Icone nome="enviar" />
                <span className="ml-auto">
                  <Icone nome="salvar" />
                </span>
              </div>
              {rede === "instagram" && (
                <p className="line-clamp-4 whitespace-pre-line text-[11px]">
                  <b>{usuario} </b>
                  {legenda || <span className="text-[#9aa5ad]">Sua legenda aparece aqui.</span>}
                </p>
              )}
              <p className="mt-1 text-[9px] uppercase text-[#9aa5ad]">Agora</p>
            </div>
          )}
        </div>
        <p className="text-center text-xs text-[var(--s-suave)]">
          Simulação. No Instagram a legenda fica abaixo da foto; no Facebook, acima.
          {formato === "stories" ? " Stories não leva legenda nem colaboradores." : " Vídeo no feed sai como Reels no Instagram."}
        </p>
      </div>
    </Cartao>
  );
}
