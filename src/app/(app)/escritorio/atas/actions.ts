"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { registrarAuditoria, requireEscritorio } from "@/lib/acesso";
import { listarItensDoPainel, responderItemDoPainel } from "@/lib/banco/agenda-painel";
import { ErroPublico, mensagemErroPublica } from "@/lib/erros";
import { hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";
import { OPCAO_AJUSTAR, RE_CODIGO_ATA } from "@/lib/operacao/atas";
import { lerAta, type LeituraAta } from "@/lib/operacao/ler-ata";
import { enviarAcaoOperacao } from "@/lib/operacao/vini";
import { exigirLimiteRequisicao } from "@/lib/rate-limit";
import { validarEntrada } from "@/lib/validacao";

export type ResultadoAta = { ok: true } | { ok: false; mensagem: string };

const CONTROLES = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const codigo = z.string().trim().regex(RE_CODIGO_ATA);

/** Lê a ata para abrir por cima do painel do dia (23/12/2026). Só leitura. */
export async function lerAtaAction(input: unknown): Promise<LeituraAta> {
  await requireEscritorio();
  return lerAta(typeof input === "string" ? input : "");
}

const decisaoSchema = z
  .object({
    codigo,
    decisao: z.enum(["aprovar", "aprovar_enviar"]),
    texto: z.string().trim().max(2500).refine((v) => !CONTROLES.test(v)).optional(),
  })
  .strict();

/** Aprovar ou Aprovar e enviar ao cliente (10/12/2026). O Vini decide e envia
 * pela mesma função do grupo, do painel do dia e da Agenda: canal seguro e
 * nunca em dobro. O Hub só pede. */
export async function decidirAtaAction(input: unknown): Promise<ResultadoAta> {
  const acesso = await requireEscritorio();
  try {
    await exigirLimiteRequisicao("comercial_salvar");
    const e = validarEntrada(decisaoSchema, input);
    const texto = e.decisao === "aprovar_enviar" && e.texto ? e.texto : undefined;
    const r = await enviarAcaoOperacao({
      chave: `ata:${e.codigo}`,
      acao: e.decisao === "aprovar" ? "aprovar_sem_enviar" : "aprovar",
      ...(texto ? { texto } : {}),
    });
    if (!r.ok) return r;
    await registrarAuditoria({
      acesso,
      acao: e.decisao === "aprovar" ? "ata_aprovar" : "ata_aprovar_enviar",
      entidade: "operacao_item",
      entidadeId: `ata:${e.codigo}`,
      dadosNovos: { comTexto: Boolean(texto) },
    });
    revalidatePath("/escritorio/atas");
    revalidatePath(`/escritorio/atas/${e.codigo}`);
    revalidatePath("/escritorio/operacao");
    return { ok: true };
  } catch (err) {
    return { ok: false, mensagem: mensagemErroPublica(err, "Não foi possível decidir a ata.") };
  }
}

const ajusteSchema = z
  .object({
    codigo,
    comentario: z.string().trim().min(3).max(4000).refine((v) => !CONTROLES.test(v)),
  })
  .strict();

/** Ajustar: vira a resposta "Ajustar" do item da ata no painel do dia, que a
 * tarefa de entrega leva à Agenda; a Agenda abre a sessão de ajuste com ele. */
export async function ajustarAtaAction(input: unknown): Promise<ResultadoAta> {
  const acesso = await requireEscritorio();
  try {
    await exigirLimiteRequisicao("agenda_marcar_execucao");
    const e = validarEntrada(ajusteSchema, input);
    const itens = await listarItensDoPainel(acesso.userId, hojeIsoBrasil());
    const item = itens.find((i) => i.chave === e.codigo && i.respondivel && i.opcoes.includes(OPCAO_AJUSTAR));
    if (!item) {
      throw new ErroPublico(
        "Esta ata ainda não está no painel de hoje. Ela entra em até 10 minutos com o computador ligado; se não aparecer, peça o ajuste na Agenda ou no grupo.",
      );
    }
    await responderItemDoPainel({ id: item.id, marcado: false, escolha: OPCAO_AJUSTAR, comentario: e.comentario });
    revalidatePath("/agenda/painel");
    revalidatePath(`/escritorio/atas/${e.codigo}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, mensagem: mensagemErroPublica(err, "Não foi possível pedir o ajuste.") };
  }
}
