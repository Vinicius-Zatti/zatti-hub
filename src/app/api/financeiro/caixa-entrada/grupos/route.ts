import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { tokenValido } from "@/lib/integracao/token";

// O Vini manda a lista dos grupos de WhatsApp em que está (02/12/2026). A Gestão escolhe dela, em Caixa de
// Entrada > Configurar, qual grupo pode mandar documentos para a unidade. A lista substitui a anterior.

export const dynamic = "force-dynamic";

const entrada = z
  .object({
    grupos: z
      .array(
        z
          .object({
            id: z.string().regex(/^[0-9A-Za-z@._-]{6,120}$/),
            nome: z.string().trim().min(1).max(120),
          })
          .strict(),
      )
      .max(2000),
  })
  .strict();

export async function POST(request: NextRequest) {
  if (!(await tokenValido(request, "caixa_entrada"))) return NextResponse.json({ erro: "nao_autorizado" }, { status: 401 });
  let corpo: z.infer<typeof entrada>;
  try {
    corpo = entrada.parse(await request.json());
  } catch {
    return NextResponse.json({ erro: "entrada_invalida" }, { status: 400 });
  }
  const unicos = new Map(corpo.grupos.map((g) => [g.id, g.nome.trim()]));
  const admin = createAdminClient();
  const agora = new Date().toISOString();
  // Lista vazia costuma ser falha na leitura do WhatsApp: não apaga nada.
  if (unicos.size === 0) return NextResponse.json({ ok: true, grupos: 0 });
  const { error } = await admin
    .from("fin_caixa_entrada_grupos_vini")
    .upsert([...unicos].map(([grupo_id, nome]) => ({ grupo_id, nome, atualizado_em: agora })), { onConflict: "grupo_id" });
  if (error) return NextResponse.json({ erro: "indisponivel" }, { status: 503 });
  // Grupo que o Vini deixou de listar sai da lista de escolha (a autorização já feita continua até a Gestão tirar).
  const { error: erroLimpa } = await admin.from("fin_caixa_entrada_grupos_vini").delete().lt("atualizado_em", agora);
  if (erroLimpa) return NextResponse.json({ erro: "indisponivel" }, { status: 503 });
  return NextResponse.json({ ok: true, grupos: unicos.size });
}
