// Recusa passageira do Supabase (22/12/2026): PGRST303 "JWT issued at future", o relógio de quem confere o token
// atrás do de quem emitiu. De 15 a 21/12 foram 15 vezes, em telas (erro 500) e nas integrações do Vini (401).
// A API do banco recusa o token ANTES de executar a consulta, então repetir não grava nada em dobro. Só essa recusa
// é repetida, e uma única vez: timeout, queda e erro 5xx podem ter executado e seguem como estão.
export const ESPERA_REPETICAO_MS = 1000;

async function recusaDeRelogio(resposta: Response): Promise<boolean> {
  if (resposta.status !== 401) return false;
  try {
    const corpo = (await resposta.clone().json()) as { code?: unknown; message?: unknown } | null;
    // PGRST303 também cobre token vencido: esperar não resolve, então não repete.
    return corpo?.code === "PGRST303" && !/expired/i.test(String(corpo.message ?? ""));
  } catch {
    return false;
  }
}

/** `fetch` dos clientes do Supabase no servidor. */
export const fetchComRepeticao: typeof fetch = async (entrada, opcoes) => {
  const resposta = await fetch(entrada, opcoes);
  const url = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : null;
  const corpo = opcoes?.body;
  // Só a API do banco, e só corpo que dá para mandar de novo (o cliente manda texto).
  if (!url?.includes("/rest/v1/") || (corpo != null && typeof corpo !== "string")) return resposta;
  if (!(await recusaDeRelogio(resposta))) return resposta;
  await new Promise((ok) => setTimeout(ok, ESPERA_REPETICAO_MS));
  return fetch(entrada, opcoes);
};
