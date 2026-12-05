import "server-only";
import { pedir } from "@/lib/publicacoes/vini";
import { lerConfigSocial } from "@/lib/social/validacao";
import type { ConfigSocial } from "@/lib/social/tipos";

/** Configuração do Social no Vini (GET/POST /zatti-hub/publicacoes/config e /estudar). */
type Falha = { ok: false; mensagem: string };
type Lido = { ok: true; config: ConfigSocial } | Falha;

function ler(json: Record<string, unknown>): Lido {
  const config = lerConfigSocial(json.config);
  return config ? { ok: true, config } : { ok: false, mensagem: "O Vini respondeu fora do formato. Atualize a página." };
}

export async function lerConfig(): Promise<Lido> {
  const r = await pedir("/zatti-hub/publicacoes/config");
  return r.ok ? ler(r.json) : r;
}

export async function salvarConfig(corpo: Record<string, unknown>): Promise<Lido> {
  const r = await pedir("/zatti-hub/publicacoes/config", corpo);
  return r.ok ? ler(r.json) : r;
}

/** "Estudar de novo": a IA lê até 200 legendas e reescreve o guia (pode levar até 1 min e meio). */
export async function estudar(): Promise<Lido> {
  const r = await pedir("/zatti-hub/publicacoes/estudar", {}, 100_000);
  return r.ok ? ler(r.json) : r;
}
