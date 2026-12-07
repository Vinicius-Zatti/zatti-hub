"use server";

import { revalidatePath } from "next/cache";
import { registrarAuditoria, requireEscritorio } from "@/lib/acesso";
import { chaveCanalSchema } from "@/lib/canais/canais";
import { mudarChaveCanal } from "@/lib/canais/vini";
import { mensagemErroPublica } from "@/lib/erros";
import { validarEntradaOperacao } from "@/lib/operacao/validacao";
import { exigirLimiteRequisicao } from "@/lib/rate-limit";

export type ResultadoChave = { ok: true } | { ok: false; mensagem: string };

/** Liga ou desliga "lê as mensagens" ou "guarda arquivos" de um canal. O Vini
 * grava e passa a seguir na mensagem seguinte; o Hub só pede. Barreira de
 * master, limite, validação estrita, auditoria e revalidação. */
export async function mudarChaveCanalAction(input: unknown): Promise<ResultadoChave> {
  const acesso = await requireEscritorio();
  try {
    await exigirLimiteRequisicao("comercial_salvar");
    const e = validarEntradaOperacao(chaveCanalSchema, input);
    const r = await mudarChaveCanal(e);
    if (!r.ok) return r;
    await registrarAuditoria({
      acesso,
      acao: `canal_${e.campo}_${e.valor ? "ligar" : "desligar"}`,
      entidade: "canal_cliente",
      entidadeId: e.id,
      dadosNovos: { campo: e.campo, valor: e.valor },
    });
    revalidatePath("/escritorio/canais");
    return { ok: true };
  } catch (err) {
    return { ok: false, mensagem: mensagemErroPublica(err, "Não foi possível mudar a chave.") };
  }
}
