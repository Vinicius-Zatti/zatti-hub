import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { recusaDoToken } from "@/lib/integracao/token";
import { DONO_PASSAGEM_VINI, pastaDePassagem } from "@/lib/caixa-entrada/envio";
import { abrirPassagens } from "@/lib/caixa-entrada/processar";
import { remetenteDoWhatsapp } from "@/lib/caixa-entrada/remetente-whatsapp";

// Arquivo do WhatsApp que não cabe no corpo da Vercel (01/01/2027): o Vini pede aqui um endereço de uso único, sobe o
// arquivo direto no armazenamento e depois chama a rota da Caixa de Entrada com o `caminho` no lugar do base64.

export const dynamic = "force-dynamic";

const entrada = z
  .object({ telefone: z.string().regex(/^\d{10,13}$/).optional(), grupoId: z.string().regex(/^[0-9A-Za-z@._-]{6,120}$/).optional() })
  .strict()
  .refine((e) => e.telefone || e.grupoId);

export async function POST(request: NextRequest) {
  const recusa = await recusaDoToken(request, "caixa_entrada");
  if (recusa) return recusa;
  const corpo = entrada.safeParse(await request.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "entrada_invalida" }, { status: 400 });
  const r = await remetenteDoWhatsapp(createAdminClient(), corpo.data);
  if (!r) return NextResponse.json({ erro: "remetente_nao_cadastrado" }, { status: 404 });
  try {
    const [vaga] = await abrirPassagens(pastaDePassagem(r.unidadeId, DONO_PASSAGEM_VINI), [crypto.randomUUID()]);
    return NextResponse.json({ caminho: vaga.caminho, url: vaga.url }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ erro: "indisponivel" }, { status: 503 });
  }
}
