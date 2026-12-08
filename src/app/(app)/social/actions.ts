"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { registrarAuditoria, requireEscritorio } from "@/lib/acesso";
import { ErroPublico, mensagemErroPublica } from "@/lib/erros";
import { exigirLimiteRequisicao } from "@/lib/rate-limit";
import type { ConfigSocial } from "@/lib/social/tipos";
import { salvarContasSchema, salvarHashtagsSchema, salvarIASchema, salvarPerfisSchema } from "@/lib/social/validacao";
import * as vini from "@/lib/social/vini";

/** Social (05/12/2026): só master, barreira em cada action. Publicar, agendar, cancelar, reagendar e legenda
 * usam as actions de Escritório > Publicações (mesmo publicador do Vini). */

type Resultado = { ok: true; config: ConfigSocial } | { ok: false; mensagem: string };

async function salvar(schema: z.ZodType<Record<string, unknown>>, entrada: unknown, acao: string): Promise<Resultado> {
  const acesso = await requireEscritorio();
  try {
    await exigirLimiteRequisicao("conteudo_salvar");
    const r = schema.safeParse(entrada);
    if (!r.success) throw new ErroPublico("Confira os campos e tente de novo.");
    const salvo = await vini.salvarConfig(r.data);
    if (!salvo.ok) return salvo;
    await registrarAuditoria({ acesso, acao, entidade: "social", entidadeId: acao.replace("social_", ""), dadosNovos: r.data });
    revalidatePath("/social", "layout");
    return salvo;
  } catch (err) {
    return { ok: false, mensagem: mensagemErroPublica(err, "Não foi possível salvar.") };
  }
}

export async function salvarPerfisAction(e: unknown) {
  return salvar(salvarPerfisSchema, e, "social_perfis");
}
export async function salvarContasAction(e: unknown) {
  return salvar(salvarContasSchema, e, "social_contas");
}
export async function salvarHashtagsAction(e: unknown) {
  return salvar(salvarHashtagsSchema, e, "social_hashtags");
}
export async function salvarIAAction(e: unknown) {
  return salvar(salvarIASchema, e, "social_ia_legendas");
}

/** Aba Aprendizado, "Estudar de novo". */
export async function estudarAction(): Promise<Resultado> {
  const acesso = await requireEscritorio();
  try {
    await exigirLimiteRequisicao("conteudo_salvar");
    const r = await vini.estudar();
    if (!r.ok) return r;
    await registrarAuditoria({ acesso, acao: "social_estudo_ia", entidade: "social", entidadeId: "guia", dadosNovos: { posts: r.config.guia?.posts ?? 0 } });
    revalidatePath("/social", "layout");
    return r;
  } catch (err) {
    return { ok: false, mensagem: mensagemErroPublica(err, "Não foi possível estudar agora.") };
  }
}
