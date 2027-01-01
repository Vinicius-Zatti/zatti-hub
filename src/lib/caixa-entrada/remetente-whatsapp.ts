import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";

/** De qual unidade é o que chegou pelo WhatsApp: pelo grupo autorizado ou pelo número cadastrado. null = não cadastrado. */
export async function remetenteDoWhatsapp(
  admin: ReturnType<typeof createAdminClient>,
  de: { telefone?: string; grupoId?: string },
): Promise<{ unidadeId: string; remetente: string } | null> {
  const tel = !de.telefone ? "" : de.telefone.length <= 11 ? `55${de.telefone}` : de.telefone;
  if (de.grupoId) {
    const { data } = await admin.from("fin_caixa_entrada_grupos").select("unidade_id, nome").eq("grupo_id", de.grupoId).eq("ativo", true).maybeSingle();
    const g = data as { unidade_id: string; nome: string } | null;
    if (!g) return null;
    return { unidadeId: g.unidade_id, remetente: tel ? `Grupo ${g.nome.slice(0, 70)} (WhatsApp final ${tel.slice(-4)})` : `Grupo ${g.nome.slice(0, 90)}` };
  }
  if (!tel) return null;
  const { data } = await admin.from("fin_caixa_entrada_remetentes").select("unidade_id, nome").eq("telefone", tel).eq("ativo", true).maybeSingle();
  const r = data as { unidade_id: string; nome: string } | null;
  return r && { unidadeId: r.unidade_id, remetente: `${r.nome} (WhatsApp final ${tel.slice(-4)})` };
}
