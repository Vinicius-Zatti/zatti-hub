import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { recusaDoToken } from "@/lib/integracao/token";
import { validarFotoGrupo } from "@/lib/freelancers/grupo";

// Diárias e pagamentos que o Vini leu do grupo de freelancers (Vinícius, 01/01/2027). Usa o token de alertas que o
// Vini já tem: aqui só entra registro aguardando conferência. Despesa só nasce quando a Zatti confere, na tela.
// Unidade sem o grupo ligado responde "desligado" e nada é gravado.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const recusa = await recusaDoToken(request, "alertas");
  if (recusa) return recusa;
  const foto = validarFotoGrupo(await request.json().catch(() => null));
  if (!foto) return NextResponse.json({ erro: "parametros" }, { status: 400 });
  const { data, error } = await createAdminClient().rpc("freela_grupo_receber", { p_unidade_id: foto.unidade, p_dados: foto.dados });
  if (error) {
    console.error("freela_grupo_receber_falhou", { codigo: error.code ?? null });
    return NextResponse.json({ erro: "indisponivel" }, { status: 503 });
  }
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
