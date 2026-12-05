"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { registrarAuditoria, requireEscritorio } from "@/lib/acesso";
import * as banco from "@/lib/banco/conteudo";
import { pareceCredencial } from "@/lib/clientes/jornada";
import { ErroPublico, mensagemErroPublica } from "@/lib/erros";
import { dataHoraBr, dataIsoBrasil } from "@/lib/operacao/quadro";
import { ROTULO_FORMATO } from "@/lib/publicacoes/tipos";
import { agendarSchema, cancelarSchema, horarioSaoPaulo, legendaSchema, reagendarSchema } from "@/lib/publicacoes/validacao";
import * as vini from "@/lib/publicacoes/vini";
import { exigirLimiteRequisicao } from "@/lib/rate-limit";

/** Escritório > Publicações (05/12/2026, PED-035). Só master: barreira em cada action, como no Conteúdo
 * e no Instagram. O Hub nunca fala com a Meta: pede ao Vini, que publica pelo publicador. */

export type Resultado<T = object> = ({ ok: true } & T) | { ok: false; mensagem: string };

function validar<T>(schema: z.ZodType<T>, entrada: unknown): T {
  const r = schema.safeParse(entrada);
  if (r.success) return r.data;
  const msg = r.error.issues[0]?.message;
  throw new ErroPublico(msg && !/^(Invalid|Expected|Required|String|Array)/.test(msg) ? `${msg}.` : "Confira os campos e tente de novo.");
}

/** URL de upload com bilhete de uso único (10 min): o arquivo vai do navegador direto ao Vini. */
export async function pedirUploadAction(): Promise<Resultado<{ url: string }>> {
  await requireEscritorio();
  try {
    await exigirLimiteRequisicao("conteudo_salvar");
    const r = vini.urlUpload();
    return r.ok ? { ok: true, url: r.url } : r;
  } catch (err) {
    return { ok: false, mensagem: mensagemErroPublica(err, "Não foi possível preparar o envio.") };
  }
}

export async function agendarAction(input: unknown): Promise<Resultado<{ id: string; aviso: string | null }>> {
  const acesso = await requireEscritorio();
  try {
    await exigirLimiteRequisicao("conteudo_salvar");
    const e = validar(agendarSchema, input);
    if (pareceCredencial(e.legenda)) throw new ErroPublico("Não coloque senha, token ou dado bancário na legenda.");
    const horario = e.quando === "agora" ? "agora" : horarioSaoPaulo(e.quando);
    const r = await vini.agendar({ ...e, quando: undefined, horario });
    if (!r.ok) return r;
    const ms = Date.parse(r.horario) || Date.now();
    await registrarAuditoria({
      acesso,
      acao: "publicacao_agendar",
      entidade: "publicacao",
      entidadeId: r.id,
      dadosNovos: { formato: e.formato, midias: e.midias.length, colaboradores: e.colaboradores, tambemStory: e.tambemStory, horario: r.horario },
    });
    // A peça entra no Calendário de Conteúdo. Se falhar, a publicação já está na fila: avisa, não desfaz.
    let aviso: string | null = null;
    try {
      await banco.salvarPeca(null, null, {
        titulo: (e.titulo || e.legenda.split("\n")[0] || `${ROTULO_FORMATO[e.formato]} do Hub`).slice(0, 200),
        data: dataIsoBrasil(ms),
        hora: dataHoraBr(ms).slice(11, 16),
        status: "Editado",
        formato: e.formato === "carrossel" ? "Carrossel de fotos" : "",
        legenda: e.legenda || null,
        observacao: `Agendado em Publicações (${ROTULO_FORMATO[e.formato]}, fila ${r.id}).`,
      });
    } catch (err) {
      console.error("[publicacoes] peça do calendário não gravada", err);
      aviso = "Agendado no Vini, mas a peça não entrou no Calendário de Conteúdo. Registre por lá se quiser vê-la no calendário.";
    }
    revalidatePath("/escritorio/publicacoes");
    revalidatePath("/escritorio/conteudo");
    return { ok: true, id: r.id, aviso };
  } catch (err) {
    return { ok: false, mensagem: mensagemErroPublica(err, "Não foi possível agendar.") };
  }
}

export async function cancelarAction(input: unknown): Promise<Resultado> {
  const acesso = await requireEscritorio();
  try {
    await exigirLimiteRequisicao("conteudo_salvar");
    const { id } = validar(cancelarSchema, input);
    const r = await vini.cancelar(id);
    if (!r.ok) return r;
    await registrarAuditoria({ acesso, acao: "publicacao_cancelar", entidade: "publicacao", entidadeId: id });
    revalidatePath("/escritorio/publicacoes");
    return { ok: true };
  } catch (err) {
    return { ok: false, mensagem: mensagemErroPublica(err, "Não foi possível cancelar.") };
  }
}

/** Reagendar pela Fila: qualquer item ainda agendado do publicador (do Hub ou do Afonso). O Story que acompanha
 * o post muda junto, lá no Vini. A peça do Calendário não é mexida aqui (pode não existir, no item do Afonso). */
export async function reagendarAction(input: unknown): Promise<Resultado<{ horario: string }>> {
  const acesso = await requireEscritorio();
  try {
    await exigirLimiteRequisicao("conteudo_salvar");
    const { id, quando } = validar(reagendarSchema, input);
    const r = await vini.reagendar(id, horarioSaoPaulo(quando));
    if (!r.ok) return r;
    await registrarAuditoria({ acesso, acao: "publicacao_reagendar", entidade: "publicacao", entidadeId: id, dadosNovos: { horario: r.horario } });
    revalidatePath("/escritorio/publicacoes");
    return { ok: true, horario: r.horario };
  } catch (err) {
    return { ok: false, mensagem: mensagemErroPublica(err, "Não foi possível reagendar.") };
  }
}

/** Botão "Gerar legenda": 3 rascunhos no estilo dele. Nada é gravado nem publicado aqui. */
export async function legendaAction(input: unknown): Promise<Resultado<{ opcoes: string[] }>> {
  await requireEscritorio();
  try {
    await exigirLimiteRequisicao("conteudo_salvar");
    const e = validar(legendaSchema, input);
    if (pareceCredencial(`${e.assunto}\n${e.legendaAtual}`)) throw new ErroPublico("Não coloque senha, token ou dado bancário aqui.");
    return await vini.gerarLegenda(e);
  } catch (err) {
    return { ok: false, mensagem: mensagemErroPublica(err, "Não foi possível gerar a legenda.") };
  }
}
