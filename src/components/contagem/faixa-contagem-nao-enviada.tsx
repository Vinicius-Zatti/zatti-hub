"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { listarRascunhosPendentesAction } from "@/app/(app)/estoque/contagem/rascunho-actions";
import { textoRascunhoPendente, type RascunhoPendente } from "@/lib/contagem/rascunho";

/** Aviso no topo do app de que existe contagem começada e NÃO enviada
 * (04/12/2026, caso do X-Tudo: o cliente disse "feito" e nada chegou ao Hub).
 * Aparece em qualquer tela e aparelho, porque o rascunho fica no servidor. Na
 * própria tela da Contagem não aparece: lá a lista já está no começo e o
 * cabeçalho da contagem diz NÃO enviada. Relê a cada troca de tela. */
export function FaixaContagemNaoEnviada() {
  const caminho = usePathname();
  const [pendentes, setPendentes] = useState<RascunhoPendente[]>([]);
  const naContagem = caminho === "/estoque/contagem";

  useEffect(() => {
    if (naContagem) return;
    let vivo = true;
    listarRascunhosPendentesAction()
      .then((lista) => {
        if (vivo) setPendentes(lista);
      })
      .catch(() => {
        // Sem conexão: fica o último aviso conhecido.
      });
    return () => {
      vivo = false;
    };
  }, [caminho, naContagem]);

  if (naContagem || pendentes.length === 0) return null;

  const meus = pendentes.filter((r) => r.meu);
  const principal = meus[0] ?? pendentes[0];
  const outros = pendentes.length - 1;
  const href = principal.meu
    ? `/estoque/contagem?retomar=${encodeURIComponent(principal.dataISO)}&setor=${encodeURIComponent(principal.setorChave)}`
    : "/estoque/contagem";

  return (
    <div
      role="status"
      data-faixa-contagem-nao-enviada
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-vermelho/40 bg-vermelho/10 px-4 py-3 text-sm text-azul-noite"
    >
      <p className="min-w-0 flex-1">
        <strong>{textoRascunhoPendente(principal)}</strong>{" "}
        {principal.meu
          ? "Ela só entra no estoque depois de Enviar Inventário."
          : "Só quem começou consegue continuar e enviar."}
        {outros > 0 && (
          <span className="text-cinza-medio">
            {" "}
            E mais {outros} {outros === 1 ? "contagem não enviada" : "contagens não enviadas"}.
          </span>
        )}
      </p>
      <Link
        href={href}
        className="rounded-md bg-azul-noite px-3 py-1.5 text-sm font-semibold text-branco hover:bg-azul-petroleo"
      >
        {principal.meu ? "Continuar contagem" : "Ver na Contagem"}
      </Link>
    </div>
  );
}
