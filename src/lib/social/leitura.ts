import "server-only";
import { cache } from "react";
import type { LeituraAnalytics } from "@/lib/publicacoes/tipos";
import { lerAnalytics, lerFila } from "@/lib/publicacoes/vini";
import { somarLeituras } from "@/lib/social/dados";
import { contasComDados, type ConfigSocial, type Filtros } from "@/lib/social/tipos";
import { lerConfig } from "@/lib/social/vini";

/** Uma leitura por pedido de página, dividida entre o layout e a tela (React cache). */
export const configSocial = cache(lerConfig);
export const filaSocial = cache(lerFila);
/** Métricas de uma conta (ig-vinicius, ig-zatti), uma leitura por conta por pedido. */
export const analyticsDaConta = cache((conta: string) => lerAnalytics(conta));

export type LeituraFiltro =
  | { ok: true; dados: LeituraAnalytics | null; lidoEm: number; contas: string[]; porConta: Record<string, LeituraAnalytics> }
  | { ok: false; mensagem: string };

/** Métricas do filtro (05/12/2026): lê cada Instagram conectado do filtro e soma. `dados` null = nenhuma conta com
 * números neste filtro. Se uma conta não responde, a tela mostra o aviso em vez de uma soma pela metade. */
export async function analyticsDoFiltro(config: ConfigSocial, f: Filtros): Promise<LeituraFiltro> {
  const contas = contasComDados(config, f);
  const lidas = await Promise.all(contas.map(async (conta) => ({ conta, r: await analyticsDaConta(conta) })));
  const falha = lidas.find((x) => !x.r.ok);
  if (falha && !falha.r.ok) return { ok: false, mensagem: falha.r.mensagem };
  const ok = lidas.flatMap(({ conta, r }) => (r.ok ? [{ conta, l: r.dados, lidoEm: r.lidoEm }] : []));
  return {
    ok: true,
    dados: somarLeituras(ok),
    lidoEm: ok.length ? Math.min(...ok.map((x) => x.lidoEm)) : Date.now(),
    contas,
    porConta: Object.fromEntries(ok.map((x) => [x.conta, x.l])),
  };
}
