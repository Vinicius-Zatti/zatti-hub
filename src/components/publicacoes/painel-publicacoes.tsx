"use client";

import { useState } from "react";
import { AnalyticsPublicacoes } from "@/components/publicacoes/analytics-publicacoes";
import { FilaPublicacoes } from "@/components/publicacoes/fila-publicacoes";
import { NovaPublicacao } from "@/components/publicacoes/nova-publicacao";
import type { ItemFila, LeituraAnalytics } from "@/lib/publicacoes/tipos";

const ABAS = [
  { id: "nova", rotulo: "Nova publicação" },
  { id: "fila", rotulo: "Fila" },
  { id: "analytics", rotulo: "Analytics" },
] as const;

/** Publicações (05/12/2026): publicar, agendar e acompanhar o @viniciusczanetti, igual ao LK Social.
 * Só master. O Vini publica; fora do ar, a tela avisa e não quebra. */
export function PainelPublicacoes({
  fila,
  avisoFila,
  ignorados,
  analytics,
  avisoAnalytics,
  agoraMs,
}: {
  fila: ItemFila[] | null;
  avisoFila: string | null;
  ignorados: number;
  analytics: LeituraAnalytics | null;
  avisoAnalytics: string | null;
  agoraMs: number;
}) {
  const [aba, setAba] = useState<(typeof ABAS)[number]["id"]>("nova");
  const pendentes = fila?.filter((i) => i.status === "agendado" || i.status === "processando").length ?? 0;

  return (
    <div className="flex flex-col gap-4 pb-10">
      <div>
        <h1 className="font-display text-2xl font-bold text-azul-noite">Publicações</h1>
        <p className="text-sm text-cinza">Publique, agende e acompanhe o @viniciusczanetti. Só você vê esta aba.</p>
      </div>

      <div role="tablist" aria-label="Abas de Publicações" className="flex gap-1 self-start rounded-lg border border-cinza-claro bg-branco p-1">
        {ABAS.map((a) => (
          <button
            key={a.id}
            type="button"
            role="tab"
            aria-selected={aba === a.id}
            onClick={() => setAba(a.id)}
            className={`rounded-md px-3 py-1.5 text-sm font-semibold ${aba === a.id ? "bg-azul-noite text-branco" : "text-cinza-medio hover:text-azul-noite"}`}
          >
            {a.rotulo}
            {a.id === "fila" && pendentes > 0 ? ` (${pendentes})` : ""}
          </button>
        ))}
      </div>

      {aba === "nova" && <NovaPublicacao aoAgendar={() => setAba("fila")} />}
      {aba === "fila" && <FilaPublicacoes itens={fila} aviso={avisoFila} ignorados={ignorados} />}
      {aba === "analytics" && <AnalyticsPublicacoes dados={analytics} aviso={avisoAnalytics} agoraMs={agoraMs} />}
    </div>
  );
}
