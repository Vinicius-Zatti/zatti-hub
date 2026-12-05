"use client";

import { useState } from "react";
import type { Formato } from "@/lib/publicacoes/tipos";

export type MidiaPrevia = { url: string; video: boolean };

/** Prévia ao lado do formulário, como no LK Social: como fica no Instagram e no Facebook. */
export function PreviaPublicacao({ formato, midias, legenda, colaboradores }: { formato: Formato; midias: MidiaPrevia[]; legenda: string; colaboradores: string[] }) {
  const [rede, setRede] = useState<"instagram" | "facebook">("instagram");
  const [atual, setAtual] = useState(0);
  const i = Math.min(atual, Math.max(0, midias.length - 1));
  const vertical = formato === "reels" || formato === "stories";
  const midia = midias[i];
  const autor = colaboradores.length ? `viniciusczanetti e ${colaboradores.map((c) => c).join(", ")}` : "viniciusczanetti";

  const quadro = (
    <div className={`relative w-full overflow-hidden bg-cinza-claro ${vertical ? "aspect-[9/16]" : "aspect-[4/5]"}`}>
      {midia ? (
        midia.video ? (
          <video src={midia.url} className="h-full w-full object-cover" muted playsInline controls />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:), sem otimização do Next
          <img src={midia.url} alt="Prévia da mídia" className="h-full w-full object-cover" />
        )
      ) : (
        <p className="flex h-full items-center justify-center p-4 text-center text-sm text-cinza-medio">A mídia aparece aqui</p>
      )}
      {midias.length > 1 && (
        <>
          <button type="button" title="Mídia anterior" onClick={() => setAtual(Math.max(0, i - 1))} className="absolute left-1 top-1/2 rounded-full bg-branco/80 px-2 text-azul-noite">
            ‹
          </button>
          <button type="button" title="Próxima mídia" onClick={() => setAtual(Math.min(midias.length - 1, i + 1))} className="absolute right-1 top-1/2 rounded-full bg-branco/80 px-2 text-azul-noite">
            ›
          </button>
          <span className="absolute right-2 top-2 rounded-full bg-azul-noite/70 px-2 text-xs text-branco">
            {i + 1}/{midias.length}
          </span>
        </>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label="Rede da prévia" className="flex gap-1 self-start rounded-lg border border-cinza-claro bg-branco p-1">
        {(["instagram", "facebook"] as const).map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={rede === r}
            title={`Mostra como fica no ${r === "instagram" ? "Instagram" : "Facebook"}`}
            onClick={() => setRede(r)}
            className={`rounded-md px-3 py-1 text-xs font-semibold ${rede === r ? "bg-azul-noite text-branco" : "text-cinza-medio hover:text-azul-noite"}`}
          >
            {r === "instagram" ? "Instagram" : "Facebook"}
          </button>
        ))}
      </div>
      <div className="mx-auto w-full max-w-[320px] overflow-hidden rounded-xl border border-cinza-claro bg-branco shadow-sm">
        <div className="flex items-center gap-2 px-3 py-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-azul-noite text-xs font-bold text-branco">VZ</span>
          <span className="truncate text-sm font-semibold text-azul-noite">{rede === "instagram" ? autor : "Vinícius Zanetti"}</span>
        </div>
        {rede === "facebook" && legenda && <p className="line-clamp-3 whitespace-pre-line px-3 pb-2 text-sm text-azul-noite">{legenda}</p>}
        {quadro}
        {rede === "instagram" && formato !== "stories" && (
          <p className="line-clamp-4 whitespace-pre-line px-3 py-2 text-sm text-azul-noite">
            <span className="font-semibold">viniciusczanetti </span>
            {legenda || <span className="text-cinza-medio">a legenda aparece aqui</span>}
          </p>
        )}
      </div>
      {rede === "facebook" && (
        <p className="text-xs text-cinza-medio">Prévia apenas. Publicar no Facebook entra numa próxima etapa (precisa do login do Facebook).</p>
      )}
      {formato === "stories" && <p className="text-xs text-cinza-medio">Stories não leva legenda nem colaboradores.</p>}
    </div>
  );
}
