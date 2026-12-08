import { Suspense } from "react";
import { MolduraSocial, type Notificacao } from "@/components/social/moldura";
import { requireEscritorio } from "@/lib/acesso";
import { PADRAO_PERFIS } from "@/lib/social/tipos";
import { configSocial, filaSocial } from "@/lib/social/leitura";

export const dynamic = "force-dynamic";
export const metadata = { title: "Social | Zatti Hub" };

/** Social (05/12/2026): clone do LK Social com a marca Zatti, em tela cheia, só para o master. */
export default async function LayoutSocial({ children }: { children: React.ReactNode }) {
  await requireEscritorio();
  const [config, fila] = await Promise.all([configSocial(), filaSocial()]);
  const notificacoes: Notificacao[] = fila.ok
    ? fila.itens
        .filter((i) => i.status === "publicado" || i.status === "erro")
        .sort((a, b) => b.horario - a.horario)
        .slice(0, 15)
        .map((i) => ({
          id: i.id,
          titulo: i.titulo || i.legenda.slice(0, 60) || "Sem título",
          detalhe: `${i.formato === "teste" ? "Reel de teste" : i.formato} · ${new Date(i.horario).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}${i.erro ? ` · ${i.erro.slice(0, 60)}` : ""}`,
          quando: i.horario,
          capa: i.previaVideo ? null : i.previa,
          status: i.status === "erro" ? "erro" : "publicado",
        }))
    : [];
  return (
    <Suspense>
      <MolduraSocial perfis={config.ok ? config.config.perfis : PADRAO_PERFIS} notificacoes={notificacoes}>
        {children}
      </MolduraSocial>
    </Suspense>
  );
}
