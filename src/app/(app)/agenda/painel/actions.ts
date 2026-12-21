"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAgenda } from "@/lib/acesso";
import { linkDoDocumento } from "@/lib/banco/caixa-entrada";
import { responderItemDoPainel } from "@/lib/banco/agenda-painel";
import { mensagemErroPublica } from "@/lib/erros";
import { exigirLimiteRequisicao } from "@/lib/rate-limit";
import { validarEntrada } from "@/lib/validacao";

const respostaSchema = z
  .object({
    id: z.string().uuid(),
    marcado: z.boolean(),
    escolha: z.string().trim().max(120).nullable(),
    comentario: z.string().max(4000),
  })
  .strict();

export type ResultadoPainel = { ok: true; respondidoEm: string } | { ok: false; mensagem: string };

export async function responderItemPainelAction(input: unknown): Promise<ResultadoPainel> {
  await requireAgenda();
  try {
    await exigirLimiteRequisicao("agenda_marcar_execucao");
    const entrada = validarEntrada(respostaSchema, input);
    const respondidoEm = await responderItemDoPainel({
      ...entrada,
      escolha: entrada.escolha ? entrada.escolha : null,
      comentario: entrada.comentario.trim(),
    });
    revalidatePath("/agenda/painel");
    return { ok: true, respondidoEm };
  } catch (err) {
    return { ok: false, mensagem: mensagemErroPublica(err, "Não foi possível enviar a resposta.") };
  }
}

/** Link temporário (5 min) do documento de um item do painel. A permissão é a da pessoa (RLS). */
export async function abrirDocumentoPainelAction(entradaId: string): Promise<{ ok: true; url: string } | { ok: false; mensagem: string }> {
  await requireAgenda();
  try {
    return { ok: true, url: await linkDoDocumento(z.string().uuid().parse(entradaId)) };
  } catch (erro) {
    return { ok: false, mensagem: mensagemErroPublica(erro, "Não foi possível abrir o documento agora. Tente de novo.") };
  }
}
