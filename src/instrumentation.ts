// Erro que escapou numa tela, Server Action ou rota vai para o ALERTAS VINI (29/11/2026). Ver src/lib/aviso-erro.ts.
import { avisarErro, montarAvisoErro } from "@/lib/aviso-erro";

export async function onRequestError(erro: unknown, request: { path: string }, contexto: { routePath?: string; routeType?: string }) {
  if (process.env.VERCEL_ENV !== "production") return;
  await avisarErro(montarAvisoErro("zatti-hub", erro, contexto.routePath || request.path, contexto.routeType));
}
