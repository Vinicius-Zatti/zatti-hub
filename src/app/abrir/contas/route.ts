import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { dataIsoValida, ID_UNIDADE } from "@/lib/destino-seguro";

// Link do alerta diÃ¡rio de contas a pagar (VinÃ­cius, 14/12/2026): "clique aqui" no WhatsApp cai
// direto nas contas do dia, na unidade certa. u = unidade, d = dia (YYYY-MM-DD).
// Sem sessÃ£o, o middleware manda ao /login e o login volta para cÃ¡. A unidade Ã© lida pela sessÃ£o da
// pessoa (RLS): unidade de outro cliente nÃ£o aparece e nÃ£o troca nada. SÃ³ grava a preferÃªncia de
// organizaÃ§Ã£o no cookie, como o seletor do topo; getAcessoAtual confere tudo de novo no banco.

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const u = request.nextUrl.searchParams.get("u") ?? "";
  const d = dataIsoValida(request.nextUrl.searchParams.get("d"));
  const destino = new URL("/financeiro-gerencial/contas-pagar-receber", request.nextUrl.origin);
  if (d) destino.searchParams.set("vencimento", d);
  if (ID_UNIDADE.test(u)) destino.searchParams.set("unidade", u);
  const resposta = NextResponse.redirect(destino);
  resposta.headers.set("Cache-Control", "no-store");
  if (!ID_UNIDADE.test(u)) return resposta;

  const supabase = await createClient();
  const { data: unidade } = await supabase.from("unidades").select("organizacao_id").eq("id", u).eq("ativo", true).maybeSingle();
  const organizacaoId = (unidade as { organizacao_id: string } | null)?.organizacao_id;
  if (organizacaoId) {
    resposta.cookies.set("zh_org", organizacaoId, {
      path: "/",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return resposta;
}
