import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Integração com o Vini (Financeiro V2, 11/10/2026): token no cabeçalho Authorization, com escopo
// ('caixa_entrada', 'alertas', desde 13/10 'garante' para os avisos do Checklist Garante e, desde
// 15/10, 'provisionamento' para o cadastro automático de quem compra o app; desde 30/10, 'sefaz'
// para o robô da captura de NF-e; desde 09/11, 'equipe' para o Vini dar acesso de equipe),
// comparado por SHA-256 numa tabela sem grant. Nunca na URL.

export type EscopoIntegracao = "caixa_entrada" | "alertas" | "garante" | "provisionamento" | "sefaz" | "equipe";

/** "indisponivel" = o banco não respondeu à conferência. Não quer dizer que o token está errado (22/12/2026: a falha
 * virava 401, o robô da SEFAZ avisava "sem acesso ao Hub" e o Vini dava a compra do app como recusada). */
export type ConferenciaToken = "valido" | "negado" | "indisponivel";

export async function conferirToken(request: NextRequest, escopo: EscopoIntegracao): Promise<ConferenciaToken> {
  const token = tokenDoCabecalho(request);
  if (token.length < 32 || token.length > 200) return "negado";
  const { data, error } = await createAdminClient().rpc("fin_integracao_token_valido", { p_token: token, p_escopo: escopo });
  if (error) {
    console.error("integracao_token_falhou", { codigo: error.code ?? null });
    return "indisponivel";
  }
  return data === true ? "valido" : "negado";
}

/** Resposta pronta de recusa, ou `null` se o token vale: 401 para token errado, 503 para falha do banco. */
export async function recusaDoToken(request: NextRequest, escopo: EscopoIntegracao): Promise<NextResponse | null> {
  const conferencia = await conferirToken(request, escopo);
  return conferencia === "valido" ? null : respostaDeRecusa(conferencia);
}

export function respostaDeRecusa(conferencia: Exclude<ConferenciaToken, "valido">): NextResponse {
  return conferencia === "indisponivel"
    ? NextResponse.json({ erro: "indisponivel" }, { status: 503 })
    : NextResponse.json({ erro: "nao_autorizado" }, { status: 401 });
}

function tokenDoCabecalho(request: NextRequest): string {
  const cabecalho = request.headers.get("authorization") ?? "";
  return cabecalho.startsWith("Bearer ") ? cabecalho.slice(7).trim() : "";
}

/** Token que age em nome de alguém (escopo 'equipe', 09/11/2026): devolve a conta master que
 * responde pelo token. O banco só devolve o ator enquanto ele for master ativo. */
export async function tokenAtor(request: NextRequest, escopo: "equipe"): Promise<{ ator: string } | { recusa: Exclude<ConferenciaToken, "valido"> }> {
  const token = tokenDoCabecalho(request);
  if (token.length < 32 || token.length > 200) return { recusa: "negado" };
  const { data, error } = await createAdminClient().rpc("fin_integracao_token_ator", { p_token: token, p_escopo: escopo });
  if (error) {
    console.error("integracao_token_ator_falhou", { codigo: error.code ?? null });
    return { recusa: "indisponivel" };
  }
  return typeof data === "string" && data ? { ator: data } : { recusa: "negado" };
}
