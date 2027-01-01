import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { CABECALHO_CAMINHO } from "@/lib/area-interna/caminhos";

// As rotas do relatório semanal de IA, dos eventos de leads e do Conteúdo se autenticam por token próprio (conferido
// no banco), não por sessão: são chamadas pelo Vini, fora do navegador.
// "/freela" (22/11/2026): check-in do freelancer pelo QR Code da loja, sem login.
// "/avaliar" (12/11/2026): pesquisa de avaliação que o cliente final responde pelo QR Code, sem login.
export const ROTAS_PUBLICAS = ["/login", "/primeiro-acesso", "/auth/callback", "/auth/confirmar", "/sem-acesso", "/esqueci-senha", "/api/conciliacao/uso-ia/semanal", "/api/leads/eventos", "/api/conteudo/pecas", "/avaliar", "/freela"];
// Financeiro V2 (11/10/2026): Caixa de Entrada e alerta diário, token com escopo próprio. Comparação
// exata (não por prefixo): rota nova embaixo delas não fica sem sessão por acidente.
export const ROTAS_PUBLICAS_EXATAS = new Set([
  "/api/financeiro/caixa-entrada", "/api/financeiro/caixa-entrada/config", "/api/financeiro/caixa-entrada/pastas", "/api/financeiro/caixa-entrada/grupos",
  "/api/financeiro/alertas/diario", "/api/financeiro/alertas/enviados", "/api/financeiro/alertas/periodo",
  // Compra do app com cadastro automático (15/10/2026): token do escopo 'provisionamento'.
  "/api/provisionamento/compra",
  // Vigência anual (15/10/2026): avisos de renovação e renovação paga, mesmo token.
  "/api/provisionamento/avisos", "/api/provisionamento/renovacao", "/api/provisionamento/renovacao/consulta",
  // Captura de NF-e (03/11/2026): robô do Vini, token do escopo 'sefaz'. Sem isso ele caía no /login.
  "/api/financeiro/sefaz/pendencias", "/api/financeiro/sefaz/progresso",
  // Avisos do Garante: mesmo defeito, token do escopo 'garante'.
  "/api/garante/avisos", "/api/garante/avisos/enviados",
  // Acesso de equipe pelo Vini (09/11/2026): token do escopo 'equipe', que age em nome de um master.
  "/api/equipe/acesso",
  // Freelancers lidos do grupo pelo Vini (01/01/2027): token de integração na própria rota.
  "/api/freelancers/grupo",
  // Alerta de nota baixa das Avaliações (12/11/2026): mesmo token do escopo 'garante'.
  "/api/avaliacoes/alertas", "/api/avaliacoes/alertas/enviados",
  // Agente financeiro (07/12/2026): token de sessão da conta do agente, conferido na própria rota.
  "/api/financeiro/agente",
]);

/** A rota em si ou algo embaixo dela ("/login" e "/login/x"), nunca um nome que só começa igual
 * ("/login-admin"): tela nova com nome parecido não nasce sem login (revisão 09/11). */
export function ehRotaPublica(caminho: string): boolean {
  return ROTAS_PUBLICAS.some((rota) => caminho === rota || caminho.startsWith(`${rota}/`)) || ROTAS_PUBLICAS_EXATAS.has(caminho);
}

/** Renova a sessão do Supabase a cada request e barra quem não está logado
 * antes de qualquer página renderizar - primeira camada, não a única (cada
 * Server Action que grava dado confere de novo, ver src/lib/acesso.ts). */
export async function middleware(request: NextRequest) {
  // Caminho da página para o layout escolher o menu (área do Vinícius x
  // restaurante). Sempre sobrescrito aqui: o valor do navegador não vale.
  request.headers.set(CABECALHO_CAMINHO, request.nextUrl.pathname);
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: {
        path: "/",
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
      },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { data } = await supabase.auth.getClaims();
  const logado = Boolean(data?.claims);
  const rotaPublica = ehRotaPublica(request.nextUrl.pathname);

  if (!logado && !rotaPublica) {
    const url = request.nextUrl.clone();
    // Volta para onde a pessoa ia depois de entrar (link do alerta diário, 14/12/2026).
    const voltar = request.nextUrl.pathname === "/" ? null : request.nextUrl.pathname + request.nextUrl.search;
    url.pathname = "/login";
    url.search = "";
    if (voltar) url.searchParams.set("voltar", voltar);
    return NextResponse.redirect(url);
  }

  return response;
}

// Manifesto e ícones do app ficam fora: o Android busca os dois sem sessão ao
// instalar na tela inicial; redirecionar pro /login quebra a instalação.
// Vídeos de como instalar (`public/videos/`, conteúdo público): sem passar pela
// sessão a cada pedaço que o player busca.
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon|brand/|manifest.webmanifest|icones/|videos/).*)"],
};
