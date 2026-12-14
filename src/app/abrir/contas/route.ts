import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { dataIsoValida, ID_UNIDADE } from "@/lib/destino-seguro";

// Link do alerta diário de contas a pagar (Vinícius, 14/12/2026): "clique aqui" no WhatsApp cai
// direto nas contas do dia, na unidade certa. u = unidade, d = dia (YYYY-MM-DD), tipo=receber abre
// Contas a receber (recebimentos do dia, 14/12/2026).
// Sem sessão, o middleware manda ao /login e o login volta para cá. A unidade é lida pela sessão da
// pessoa (RLS): unidade de outro cliente não aparece e não troca nada. Só grava a preferência de
// organização no cookie, como o seletor do topo; getAcessoAtual confere tudo de novo no banco.

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const u = request.nextUrl.searchParams.get("u") ?? "";
  const d = dataIsoValida(request.nextUrl.searchParams.get("d"));
  const destino = new URL("/financeiro-gerencial/contas-pagar-receber", request.nextUrl.origin);
  if (d) destino.searchParams.set("vencimento", d);
  if (request.nextUrl.searchParams.get("tipo") === "receber") destino.searchParams.set("tipo", "receber");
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
