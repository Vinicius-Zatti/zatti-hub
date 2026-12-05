import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { chamar, configuracao, ErroConfiguracao } from "@/lib/instagram/vini";
import type { ItemFila, LeituraAnalytics } from "@/lib/publicacoes/tipos";
import { lerRespostaAnalytics, lerRespostaFila } from "@/lib/publicacoes/validacao";

/** Cliente das Publicações no Vini (src/zatti/publicacoes-hub.js). Mesmo desenho do painel do Instagram:
 * VINI_URL só HTTPS, ZATTI_HUB_OPERACAO_TOKEN no cabeçalho, sem cache, nunca loga corpo nem token. */

const FORA = "Não consegui falar com o Vini agora. Nada foi agendado; tente de novo em instantes.";
const SEM_RESPOSTA = "O Vini não respondeu a tempo. Confira a aba Fila antes de tentar de novo: pode já ter entrado.";
export const VALIDADE_BILHETE_MS = 10 * 60 * 1000;

type Falha = { ok: false; mensagem: string };

/** Bilhete de uso único do upload (HMAC do token, conferido em publicacoes-hub.js: `midia.<exp>.<nonce>`).
 * O navegador recebe só a URL com o bilhete, nunca o token. */
export function assinarBilhete(segredo: string, exp: number, nonce: string): string {
  return `${exp}.${nonce}.${createHmac("sha256", segredo).update(`midia.${exp}.${nonce}`).digest("base64url")}`;
}

export function urlUpload(agora = Date.now()): { ok: true; url: string } | Falha {
  const cfg = configuracao();
  if (!cfg) return { ok: false, mensagem: FORA };
  const bilhete = assinarBilhete(cfg.token, agora + VALIDADE_BILHETE_MS, randomBytes(18).toString("base64url"));
  return { ok: true, url: `${cfg.base}/publicacoes/midia?bilhete=${encodeURIComponent(bilhete)}` };
}

export async function pedir(caminho: string, corpo?: unknown, tempoMs?: number): Promise<{ ok: true; json: Record<string, unknown> } | Falha> {
  let resposta: Response;
  try {
    resposta = await chamar(caminho, corpo, tempoMs);
  } catch (erro) {
    if (erro instanceof ErroConfiguracao) return { ok: false, mensagem: FORA };
    console.error(`[publicacoes] ${caminho} sem resposta: ${(erro as Error).name}`);
    return { ok: false, mensagem: corpo === undefined ? FORA : SEM_RESPOSTA };
  }
  let json: unknown = null;
  try {
    json = await resposta.json();
  } catch {
    json = null;
  }
  const o = typeof json === "object" && json !== null ? (json as Record<string, unknown>) : null;
  if (resposta.ok && o?.ok === true) return { ok: true, json: o };
  if (o?.ok === false && typeof o.erro === "string" && o.erro.trim() && resposta.status !== 401 && resposta.status !== 503) {
    return { ok: false, mensagem: o.erro.slice(0, 300) };
  }
  console.error(`[publicacoes] Vini respondeu ${resposta.status} a ${caminho}`);
  return { ok: false, mensagem: resposta.status >= 500 && corpo !== undefined ? SEM_RESPOSTA : FORA };
}

export async function lerFila(): Promise<{ ok: true; itens: ItemFila[]; ignorados: number } | Falha> {
  const r = await pedir("/zatti-hub/publicacoes");
  if (!r.ok) return r;
  const lido = lerRespostaFila(r.json);
  if (!lido) {
    console.error("[publicacoes] fila fora do contrato");
    return { ok: false, mensagem: FORA };
  }
  // Prévia: a mesma URL pública que a Meta lê; host = VINI_URL, liberado no img-src/media-src da CSP.
  const base = configuracao()?.base;
  const itens = lido.itens.map((i) => ({ ...i, previa: i.previa && base ? `${base}/conteudo/midia/${i.previa}` : null }));
  return { ok: true, itens, ignorados: lido.ignorados };
}

/** Os números vêm do mesmo GET que o painel do Instagram V1 já lê. */
/** `lidoEm`: instante da leitura, para a tela recortar "últimos 30 dias" (mesmo desenho do painel do Instagram). */
export async function lerAnalytics(conta?: string): Promise<{ ok: true; dados: LeituraAnalytics; lidoEm: number } | Falha> {
  // ?conta= (05/12/2026): métricas de outra conta do Social; sem ela, @viniciusczanetti.
  const r = await pedir(conta && conta !== "ig-vinicius" ? `/zatti-hub/instagram?conta=${encodeURIComponent(conta)}` : "/zatti-hub/instagram");
  if (!r.ok) return r;
  const dados = lerRespostaAnalytics(r.json);
  return dados ? { ok: true, dados, lidoEm: Date.now() } : { ok: false, mensagem: FORA };
}

export async function agendar(corpo: Record<string, unknown>): Promise<{ ok: true; id: string; horario: string } | Falha> {
  const r = await pedir("/zatti-hub/publicacoes/agendar", corpo);
  if (!r.ok) return r;
  const id = typeof r.json.id === "string" ? r.json.id : "";
  const horario = typeof r.json.horario === "string" ? r.json.horario : "";
  return /^[0-9a-f]{8}$/.test(id) ? { ok: true, id, horario } : { ok: false, mensagem: SEM_RESPOSTA };
}

export async function cancelar(id: string): Promise<{ ok: true } | Falha> {
  const r = await pedir("/zatti-hub/publicacoes/cancelar", { id });
  return r.ok ? { ok: true } : r;
}

export async function reagendar(id: string, horario: string): Promise<{ ok: true; horario: string } | Falha> {
  const r = await pedir("/zatti-hub/publicacoes/reagendar", { id, horario });
  if (!r.ok) return r;
  return { ok: true, horario: typeof r.json.horario === "string" ? r.json.horario : horario };
}

/** A IA leva alguns segundos: tempo limite maior que o das outras chamadas. */
export async function gerarLegenda(corpo: Record<string, unknown>): Promise<{ ok: true; opcoes: string[] } | Falha> {
  const r = await pedir("/zatti-hub/publicacoes/legenda", corpo, 35_000);
  if (!r.ok) return r;
  const opcoes = (Array.isArray(r.json.opcoes) ? r.json.opcoes : []).filter((o): o is string => typeof o === "string").slice(0, 3);
  return opcoes.length ? { ok: true, opcoes } : { ok: false, mensagem: "A IA respondeu fora do formato. Tente de novo." };
}
