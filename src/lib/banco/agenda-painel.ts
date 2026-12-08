import { createClient } from "@/lib/supabase/server";
import { ErroPublico } from "@/lib/erros";
import type { ItemPainel, SecaoPainel } from "@/lib/agenda/painel";

export type { ItemPainel } from "@/lib/agenda/painel";

/** Painel diário da Agenda (08/12/2026). Quem grava os itens é a sessão de
 * Agenda pelo script `agenda-hub.mjs painel` (papel vini_operador). A tela só
 * lê e responde, sempre pela função `responder_item_painel_agenda`, que
 * confere a escolha e grava o histórico que a Agenda lê. */

type ItemRow = {
  id: string;
  secao: SecaoPainel;
  chave: string;
  ordem: number;
  titulo: string;
  contexto: string;
  link: string | null;
  link_rotulo: string | null;
  opcoes: string[] | null;
  respondivel: boolean;
  marcado: boolean;
  escolha: string | null;
  comentario: string;
  respondido_em: string | null;
};

const CAMPOS =
  "id, secao, chave, ordem, titulo, contexto, link, link_rotulo, opcoes, respondivel, marcado, escolha, comentario, respondido_em";

export async function listarItensDoPainel(userId: string, data: string): Promise<ItemPainel[]> {
  const supabase = await createClient();
  const { data: linhas, error } = await supabase
    .from("zh_agenda_painel_itens")
    .select(CAMPOS)
    .eq("criado_por", userId)
    .eq("data", data)
    .eq("oculto", false)
    .order("ordem", { ascending: true })
    .order("criado_em", { ascending: true });
  if (error) throw new Error("Falha ao ler o painel da Agenda");
  return ((linhas ?? []) as ItemRow[]).map((r) => ({
    id: r.id,
    secao: r.secao,
    chave: r.chave,
    ordem: r.ordem,
    titulo: r.titulo,
    contexto: r.contexto,
    link: r.link,
    linkRotulo: r.link_rotulo,
    opcoes: r.opcoes ?? [],
    respondivel: r.respondivel,
    marcado: r.marcado,
    escolha: r.escolha,
    comentario: r.comentario,
    respondidoEm: r.respondido_em,
  }));
}

export async function responderItemDoPainel(entrada: {
  id: string;
  marcado: boolean;
  escolha: string | null;
  comentario: string;
}): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("responder_item_painel_agenda", {
    p_item: entrada.id,
    p_marcado: entrada.marcado,
    p_escolha: entrada.escolha,
    p_comentario: entrada.comentario,
  });
  if (error) {
    if (error.code === "22023") throw new ErroPublico("Essa escolha não vale para este item. Recarregue a página.");
    if (error.code === "P0002") throw new ErroPublico("Item não encontrado. Recarregue a página.");
    throw new Error("Falha ao responder item do painel");
  }
  return data as string;
}
