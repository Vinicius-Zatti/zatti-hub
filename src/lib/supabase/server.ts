import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { fetchComRepeticao } from "./fetch-repeticao";
import { tokenSessaoAgente } from "./sessao-agente";

/** Client do Supabase pro servidor (Server Components, Server Actions,
 * Route Handlers) - sempre criar um novo por request, nunca reaproveitar
 * entre requests. */
export async function createClient() {
  // Porta do agente financeiro: mesma API, sessão da conta do agente (ver sessao-agente.ts).
  const tokenAgente = tokenSessaoAgente();
  if (tokenAgente) {
    return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      global: { fetch: fetchComRepeticao, headers: { Authorization: `Bearer ${tokenAgente}` } },
      cookies: { getAll: () => [], setAll: () => {} },
    });
  }

  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: fetchComRepeticao },
      cookieOptions: {
        path: "/",
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
      },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Chamado a partir de um Server Component (não pode escrever
            // cookie) - o middleware já cobre a renovação de sessão nesse
            // caso, não precisa propagar o erro.
          }
        },
      },
    }
  );
}
