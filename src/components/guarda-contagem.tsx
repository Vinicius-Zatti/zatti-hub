"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { cliqueAbreOutraAba } from "@/lib/guarda-clique";

type GuardaContagemContextType = {
  ativar: () => void;
  desativar: () => void;
};

const GuardaContagemContext = createContext<GuardaContagemContextType | null>(null);

/** Ativa/desativa o aviso de "sair perde a contagem" - a tela de Contagem
 * chama isso quando entra/sai da etapa de inventário em andamento. */
export function useGuardaContagem() {
  const ctx = useContext(GuardaContagemContext);
  if (!ctx) throw new Error("useGuardaContagem precisa estar dentro de GuardaContagemProvider");
  return ctx;
}

/** Dispara depois que a pessoa escolhe "Continuar contagem" no aviso - a
 * tela de Contagem escuta isso pra focar no primeiro item que falta. */
export const EVENTO_CONTINUAR_CONTAGEM = "guarda-contagem:continuar";

/** "Baixar CSV" no aviso de saída (Vinícius, 07/12/2026, caso X-Tudo): a tela de
 * Contagem escuta e baixa o backup do que está digitado, sem sair. */
export const EVENTO_BAIXAR_CSV_CONTAGEM = "guarda-contagem:baixar-csv";

/** Intercepta QUALQUER navegação (clique em link, fechar aba) enquanto uma
 * contagem está em andamento, porque o progresso só existe em memória até
 * clicar em "Enviar Inventário" - sair sem avisar perde tudo. Montado uma
 * vez no layout do app, então cobre o menu principal e todos os menus
 * internos, não só a própria tela de Contagem. */
export function GuardaContagemProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const ativoRef = useRef(false);
  const [hrefPendente, setHrefPendente] = useState<string | null>(null);

  const ativar = useCallback(() => {
    ativoRef.current = true;
  }, []);
  const desativar = useCallback(() => {
    ativoRef.current = false;
  }, []);

  useEffect(() => {
    function aoClicar(e: MouseEvent) {
      if (!ativoRef.current) return;
      const alvo = (e.target as HTMLElement)?.closest?.("a");
      if (!alvo) return;
      if (cliqueAbreOutraAba(e, alvo)) return;
      // Download (CSV de backup) não é sair da tela: o link de blob: com `download`
      // reabria o aviso sem fim e o backup nunca baixava (X-Tudo, 07/12).
      if (alvo.hasAttribute("download")) return;
      const href = alvo.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("http") || href.startsWith("blob:") || href.startsWith("data:")) return;
      if (href === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      setHrefPendente(href);
    }
    document.addEventListener("click", aoClicar, true);
    return () => document.removeEventListener("click", aoClicar, true);
  }, []);

  useEffect(() => {
    function aoFechar(e: BeforeUnloadEvent) {
      if (!ativoRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", aoFechar);
    return () => window.removeEventListener("beforeunload", aoFechar);
  }, []);

  function sair() {
    ativoRef.current = false;
    const href = hrefPendente;
    setHrefPendente(null);
    if (href) router.push(href);
  }

  function continuarContagem() {
    setHrefPendente(null);
    window.dispatchEvent(new Event(EVENTO_CONTINUAR_CONTAGEM));
  }

  return (
    <GuardaContagemContext.Provider value={{ ativar, desativar }}>
      {children}
      {hrefPendente && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-azul-noite/70 p-4">
          <div className="w-full max-w-sm rounded-xl bg-branco p-5 shadow-xl">
            <h2 className="font-display text-lg font-bold text-azul-noite">Sair sem enviar?</h2>
            {/* 04/12/2026: o digitado fica no rascunho do servidor; o que importa é que a contagem
                ainda NÃO foi enviada e não vale até o Enviar Inventário. */}
            <p className="mt-2 text-sm leading-relaxed text-cinza">
              Esta contagem ainda <strong>NÃO foi enviada</strong> e não entra no estoque. O que você
              digitou fica salvo como rascunho para continuar depois, neste ou em outro aparelho, mas
              só vale quando você tocar em Enviar Inventário.
            </p>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event(EVENTO_BAIXAR_CSV_CONTAGEM))}
              className="mt-4 block w-full rounded-md border border-azul-petroleo px-3 py-2.5 text-sm font-semibold text-azul-noite hover:bg-off-white"
            >
              Baixar CSV (backup da contagem)
            </button>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={continuarContagem}
                className="flex-1 rounded-md bg-ambar px-3 py-2.5 text-sm font-bold text-azul-noite hover:bg-[#b07720]"
              >
                Continuar contagem
              </button>
              <button
                type="button"
                onClick={sair}
                className="flex-1 rounded-md border border-cinza-claro px-3 py-2.5 text-sm font-semibold text-cinza-medio hover:bg-off-white"
              >
                Sair sem enviar
              </button>
            </div>
          </div>
        </div>
      )}
    </GuardaContagemContext.Provider>
  );
}
