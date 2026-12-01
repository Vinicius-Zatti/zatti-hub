"use server";

import { revalidatePath } from "next/cache";
import { requireFinanceiroGerencial, requireGestaoFinanceiroGerencial, exigirEdicao } from "@/lib/acesso";
import { alterarVencimentoFatura, gravarDatasFatura, pagarFatura } from "@/lib/banco/financeiro-cartao";
import { alterarVencimentoFaturaEntradaSchema, datasFaturaEntradaSchema, pagarFaturaEntradaSchema, validarEntrada } from "@/lib/validacao";
import { mesSeguinte } from "@/lib/financeiro-gerencial/cartao";
import { exigirLimiteRequisicao } from "@/lib/rate-limit";
import { mensagemErroPublica } from "@/lib/erros";

// Sem `registrarAuditoria()`: os gatilhos de auditoria do banco já gravam fatura, pagamento e baixas.
export type ResultadoCartao = { ok: true } | { ok: false; mensagem: string };

function revalidarCartao() {
  revalidatePath("/financeiro-gerencial/cartoes");
  revalidatePath("/financeiro-gerencial/contas-pagar-receber");
  revalidatePath("/financeiro-gerencial/contas");
  revalidatePath("/financeiro-gerencial/lancamentos/despesas");
}

export async function pagarFaturaAction(input: unknown): Promise<ResultadoCartao> {
  const acesso = await requireFinanceiroGerencial();
  try {
    exigirEdicao(acesso, "financeiro");
    await exigirLimiteRequisicao("fin_baixa_registrar");
    const entrada = validarEntrada(pagarFaturaEntradaSchema, input);
    await pagarFatura({ ...entrada, unidadeId: acesso.unidadeId });
    revalidarCartao();
    return { ok: true };
  } catch (err) {
    return { ok: false, mensagem: mensagemErroPublica(err, "Não foi possível registrar o pagamento da fatura.") };
  }
}

// Gestão e master (`requireGestao` aceita os dois); o banco repete a checagem na RPC.
export async function alterarVencimentoFaturaAction(input: unknown): Promise<ResultadoCartao> {
  const acesso = await requireGestaoFinanceiroGerencial();
  try {
    exigirEdicao(acesso, "financeiro");
    await exigirLimiteRequisicao("fin_lancamento_editar");
    const entrada = validarEntrada(alterarVencimentoFaturaEntradaSchema, input);
    await alterarVencimentoFatura({ ...entrada, unidadeId: acesso.unidadeId });
    revalidarCartao();
    return { ok: true };
  } catch (err) {
    return { ok: false, mensagem: mensagemErroPublica(err, "Não foi possível alterar o vencimento da fatura.") };
  }
}

/** Datas reais da fatura (01/12/2026): fechamento e vencimento desta fatura e, se informado, o
 * fechamento da próxima. Gestão/master; o banco repete a checagem. */
export async function gravarDatasFaturaAction(input: unknown): Promise<{ ok: true; mensagem: string } | { ok: false; mensagem: string }> {
  const acesso = await requireGestaoFinanceiroGerencial();
  try {
    exigirEdicao(acesso, "financeiro");
    await exigirLimiteRequisicao("fin_lancamento_editar");
    const e = validarEntrada(datasFaturaEntradaSchema, input);
    const base = { unidadeId: acesso.unidadeId, cartaoId: e.cartaoId };
    const esta = await gravarDatasFatura({ ...base, referencia: e.referencia, fechamento: e.fechamento, vencimento: e.vencimento });
    let reatribuidas = esta.reatribuidas;
    let travadas = esta.travadas;
    if (e.proximoFechamento) {
      const prox = await gravarDatasFatura({ ...base, referencia: mesSeguinte(e.referencia), fechamento: e.proximoFechamento, vencimento: null });
      reatribuidas += prox.reatribuidas;
      travadas += prox.travadas;
    }
    revalidarCartao();
    const partes = ["Datas da fatura salvas."];
    if (reatribuidas > 0) partes.push(`${reatribuidas} ${reatribuidas === 1 ? "compra mudou" : "compras mudaram"} de fatura.`);
    if (travadas > 0) partes.push(`${travadas} não ${travadas === 1 ? "pôde mudar" : "puderam mudar"} e ficaram onde estavam.`);
    return { ok: true, mensagem: partes.join(" ") };
  } catch (err) {
    return { ok: false, mensagem: mensagemErroPublica(err, "Não foi possível salvar as datas da fatura.") };
  }
}
