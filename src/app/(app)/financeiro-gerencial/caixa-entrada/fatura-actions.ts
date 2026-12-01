"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigirEdicao, requireGestaoFinanceiroGerencial } from "@/lib/acesso";
import { tratarEntrada } from "@/lib/banco/caixa-entrada";
import { garantirContaArraste, gravarDatasFatura, parcelasDoCartaoPerto } from "@/lib/banco/financeiro-cartao";
import { criarLancamento, listarContasFinanceiras } from "@/lib/banco/financeiro-gerencial";
import { createClient } from "@/lib/supabase/server";
import type { ExtracaoDocumento, FaturaLida } from "@/lib/caixa-entrada/extracao";
import { mesSeguinte } from "@/lib/financeiro-gerencial/cartao";
import { conciliarFatura, parcelasDoPlano, referenciaDoFechamento, resumoConciliacao, type LinhaConciliada } from "@/lib/financeiro-gerencial/conciliar-fatura";
import { formatarDataBr, hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";
import { ErroPublico, mensagemErroPublica } from "@/lib/erros";
import { exigirLimiteRequisicao } from "@/lib/rate-limit";

// Conciliar fatura do cartão pela Caixa de Entrada (Vinícius, 01/12/2026). Só Gestão/master: grava
// as datas reais da fatura e lança no cartão o que é novo; o que já está no Hub só é mostrado.

const uuid = z.string().uuid();
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

async function faturaDaEntrada(unidadeId: string, entradaId: string): Promise<FaturaLida> {
  const supabase = await createClient();
  const { data: linha, error } = await supabase
    .from("fin_caixa_entrada")
    .select("situacao, extracao")
    .eq("unidade_id", unidadeId)
    .eq("id", entradaId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const e = linha as { situacao: string; extracao: ExtracaoDocumento | null } | null;
  if (!e) throw new ErroPublico("Documento não encontrado. Atualize a página.");
  if (e.situacao !== "lido") throw new ErroPublico("Este documento já foi tratado ou ainda está sendo lido. Atualize a página.");
  if (e.extracao?.tipoDocumento !== "fatura_cartao" || !e.extracao.fatura) throw new ErroPublico("Este documento não foi lido como fatura de cartão. Use Ler de novo.");
  return e.extracao.fatura;
}

async function cartaoAtivo(unidadeId: string, cartaoId: string) {
  const cartao = (await listarContasFinanceiras(unidadeId)).find((c) => c.id === cartaoId);
  if (!cartao || cartao.tipo !== "cartao_credito" || !cartao.ativo) throw new ErroPublico("Escolha um cartão de crédito ativo.");
  return cartao;
}

async function linhasConciliadas(unidadeId: string, cartaoId: string, fatura: FaturaLida, fechamento: string): Promise<LinhaConciliada[]> {
  const existentes = await parcelasDoCartaoPerto(unidadeId, cartaoId, fechamento);
  return conciliarFatura({ ...fatura, fechamento }, existentes, hojeIsoBrasil());
}

const prepararSchema = z.object({ entradaId: uuid, cartaoId: uuid, fechamento: data }).strict();

export async function prepararConciliacaoFaturaAction(
  input: unknown,
): Promise<{ ok: true; linhas: LinhaConciliada[] } | { ok: false; mensagem: string }> {
  const acesso = await requireGestaoFinanceiroGerencial();
  try {
    const e = prepararSchema.parse(input);
    const fatura = await faturaDaEntrada(acesso.unidadeId, e.entradaId);
    await cartaoAtivo(acesso.unidadeId, e.cartaoId);
    return { ok: true, linhas: await linhasConciliadas(acesso.unidadeId, e.cartaoId, fatura, e.fechamento) };
  } catch (erro) {
    return { ok: false, mensagem: mensagemErroPublica(erro, "Não foi possível conferir a fatura.") };
  }
}

const conciliarSchema = z
  .object({
    entradaId: uuid,
    cartaoId: uuid,
    fechamento: data,
    vencimento: data,
    proximoFechamento: data.nullable(),
    lancar: z.array(z.object({ indice: z.number().int().min(0).max(399), categoriaId: z.union([uuid, z.literal("arraste")]) }).strict()).max(200),
  })
  .strict();

export type ResultadoConciliarFatura =
  | { ok: true; mensagem: string; erros: { indice: number; mensagem: string }[] }
  | { ok: false; mensagem: string };

export async function conciliarFaturaAction(input: unknown): Promise<ResultadoConciliarFatura> {
  const acesso = await requireGestaoFinanceiroGerencial();
  try {
    exigirEdicao(acesso, "financeiro");
    await exigirLimiteRequisicao("fin_lancamento_criar");
    const e = conciliarSchema.parse(input);
    if (e.vencimento <= e.fechamento) throw new ErroPublico("O vencimento precisa ser depois do fechamento.");
    const fatura = await faturaDaEntrada(acesso.unidadeId, e.entradaId);
    const cartao = await cartaoAtivo(acesso.unidadeId, e.cartaoId);

    // 1. Datas reais antes de lançar: a compra cai na fatura pelo fechamento gravado.
    const referencia = referenciaDoFechamento(e.fechamento);
    const base = { unidadeId: acesso.unidadeId, cartaoId: cartao.id };
    await gravarDatasFatura({ ...base, referencia, fechamento: e.fechamento, vencimento: e.vencimento });
    if (e.proximoFechamento) await gravarDatasFatura({ ...base, referencia: mesSeguinte(referencia), fechamento: e.proximoFechamento, vencimento: null });

    // 2. Conferência de novo no servidor: só linha "Novo" é lançada, com o valor lido da fatura.
    const linhas = await linhasConciliadas(acesso.unidadeId, cartao.id, fatura, e.fechamento);
    let arrasteId: string | null = null;
    const criados: string[] = [];
    const erros: { indice: number; mensagem: string }[] = [];
    for (const pedido of e.lancar) {
      const l = linhas[pedido.indice];
      if (!l || l.situacao.tipo !== "novo") continue;
      const plano = l.situacao.plano;
      try {
        if (pedido.categoriaId === "arraste") arrasteId ??= await garantirContaArraste(acesso.unidadeId);
        const categoriaId = pedido.categoriaId === "arraste" ? (arrasteId as string) : pedido.categoriaId;
        const origem = l.linha.data ? ` Compra de ${formatarDataBr(l.linha.data)}.` : "";
        const parcelas = l.linha.parcelaAtual !== null && l.linha.parcelaTotal !== null ? ` Parcela ${l.linha.parcelaAtual}/${l.linha.parcelaTotal} na fatura.` : "";
        const lancamento = await criarLancamento({
          unidadeId: acesso.unidadeId,
          tipo: "despesa",
          categoriaId,
          descricao: l.linha.descricao,
          dataCompetencia: plano.dataCompetencia,
          contaFinanceiraId: cartao.id,
          observacao: `Fatura ${cartao.nome} fechada em ${formatarDataBr(e.fechamento)}.${origem}${parcelas}${plano.arraste ? " Arraste de conta antiga." : ""}`.slice(0, 2000),
          parcelas: parcelasDoPlano(plano, e.vencimento),
          criadoPor: acesso.userId,
        });
        criados.push(lancamento.id);
      } catch (erro) {
        erros.push({ indice: pedido.indice, mensagem: mensagemErroPublica(erro, "Não foi possível lançar esta linha.") });
      }
    }

    // 3. Sem erro, o documento sai de "Para lançar", anexado ao primeiro lançamento da fatura.
    const resumo = resumoConciliacao(linhas);
    const jaLancado = linhas.find((x) => x.situacao.tipo === "ja_lancado");
    const anexo = criados[0] ?? (jaLancado?.situacao.tipo === "ja_lancado" ? jaLancado.situacao.lancamentoId : null);
    if (erros.length === 0) {
      if (anexo) await tratarEntrada(e.entradaId, "anexar", anexo, null);
      else await tratarEntrada(e.entradaId, "descartar", null, "Fatura conciliada, sem compras para lançar");
    }
    revalidatePath("/financeiro-gerencial/caixa-entrada");
    revalidatePath("/financeiro-gerencial/cartoes");
    revalidatePath("/financeiro-gerencial/lancamentos/despesas");
    revalidatePath("/financeiro-gerencial/contas-pagar-receber");
    const partes = [`${resumo.jaLancados} já ${resumo.jaLancados === 1 ? "estava lançado" : "estavam lançados"}`, `${criados.length} ${criados.length === 1 ? "lançado" : "lançados"} agora`, `${resumo.informativos} só informativos`];
    const mensagem = `Fatura conciliada: ${partes.join(", ")}.${erros.length > 0 ? ` ${erros.length} não ${erros.length === 1 ? "entrou" : "entraram"}; o documento continua em Para lançar.` : ""}`;
    return { ok: true, mensagem, erros };
  } catch (erro) {
    return { ok: false, mensagem: mensagemErroPublica(erro, "Não foi possível conciliar a fatura.") };
  }
}
