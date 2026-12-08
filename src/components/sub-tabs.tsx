"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useNavegacaoV2 } from "@/components/navegacao-v2/contexto";

/** `fixoNoTopo`: o menu de abas acompanha a rolagem da página (sticky),
 * com o fundo da página por trás pra não sobrepor o conteúdo. */
/** `mesmoNaNavegacaoV2`: abas que não saem do menu (as de cada cliente, com o id
 * na rota) continuam na tela dentro da Navegação V2. */
export function SubTabs({
  items,
  fixoNoTopo = false,
  mesmoNaNavegacaoV2 = false,
}: {
  items: { label: string; href: string }[];
  fixoNoTopo?: boolean;
  mesmoNaNavegacaoV2?: boolean;
}) {
  const pathname = usePathname();
  // Piloto da Navegação V2: as abas do módulo vêm do cabeçalho novo, tirado do menu.
  const navegacaoV2 = useNavegacaoV2();

  // Quando dois hrefs da lista são prefixo um do outro (ex: /estoque/contagem
  // e /estoque/contagem/visualizacao), só o match mais específico fica ativo.
  // Compara só o caminho (sem query string) - um item pode chegar com
  // `?data=...` anexado (ver PedidosSubTabs) só pra preservar contexto entre
  // abas, isso não pode interferir em qual aba está marcada como ativa.
  const hrefAtivo = items
    .filter((item) => {
      const base = item.href.split("?")[0];
      return pathname === base || pathname.startsWith(`${base}/`);
    })
    .sort((a, b) => b.href.split("?")[0].length - a.href.split("?")[0].length)[0]?.href;

  if (navegacaoV2 && !mesmoNaNavegacaoV2) return null;

  return (
    <div
      className={`flex gap-1 overflow-x-auto border-b border-cinza-claro ${
        fixoNoTopo ? "sticky top-0 z-30 -mx-3 bg-off-white px-3 pt-2 sm:-mx-6 sm:px-6" : ""
      }`}
    >
      {items.map((item) => {
        const active = item.href === hrefAtivo;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`shrink-0 rounded-t-md px-3 py-2 text-sm font-medium transition-colors ${
              active
                ? "bg-branco text-azul-noite border-x border-t border-cinza-claro -mb-px"
                : "text-cinza-medio hover:text-azul-noite"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}
