// Aviso de erro de produção no ALERTAS VINI (29/11/2026, análise de segurança, opção B de Vinícius).
// O erro que escapa numa tela, Server Action ou rota (onRequestError, src/instrumentation.ts) vai para
// o Vini em POST /apps/erro com token próprio (VINI_ERROS_TOKEN); o Vini evita repetição e manda na
// janela do grupo. Erro de negócio (ErroPublico) e os sinais internos do Next (redirect, notFound) não
// são defeito e não avisam. Nunca lança nem segura a resposta mais de 3 segundos.

const SINAIS_DO_NEXT = /^(NEXT_REDIRECT|NEXT_NOT_FOUND|NEXT_HTTP_ERROR_FALLBACK|DYNAMIC_SERVER_USAGE|BAILOUT_TO_CLIENT_SIDE_RENDERING)/;

export type ErroParaAviso = { app: string; rota: string; mensagem: string; tipo: string | null; codigo: string | null };

export function montarAvisoErro(app: string, erro: unknown, rota: string, tipo?: string): ErroParaAviso | null {
  const e = erro as { name?: unknown; message?: unknown; digest?: unknown } | null;
  const nome = typeof e?.name === "string" ? e.name : "";
  const digest = typeof e?.digest === "string" ? e.digest : "";
  if (nome === "ErroPublico" || SINAIS_DO_NEXT.test(digest) || SINAIS_DO_NEXT.test(String(e?.message ?? ""))) return null;
  const mensagem = String(e?.message ?? erro ?? "erro sem mensagem").replace(/\s+/g, " ").trim().slice(0, 240) || "erro sem mensagem";
  return { app, rota: String(rota || "?").slice(0, 160), mensagem, tipo: tipo ? String(tipo).slice(0, 40) : null, codigo: digest ? digest.slice(0, 60) : null };
}

export async function avisarErro(aviso: ErroParaAviso | null, env: Record<string, string | undefined> = process.env, enviar: typeof fetch = fetch): Promise<void> {
  const url = env.VINI_ERROS_URL;
  const token = env.VINI_ERROS_TOKEN;
  if (!aviso || !url || !token) return;
  try {
    await enviar(`${url.replace(/\/+$/, "")}/apps/erro`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-envio-token": token },
      body: JSON.stringify(aviso),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Vini fora do ar não pode derrubar o app: o erro continua no log da Vercel.
  }
}
