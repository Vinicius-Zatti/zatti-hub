import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { comSessaoAgente } from "@/lib/supabase/sessao-agente";
import {
  chaveConciliacao,
  mesesFechadosEntre,
  observacaoComValidar,
  validarPedidoAgente,
  validarPedidoImportacao,
  type PedidoAgente,
} from "@/lib/financeiro-agente/porta";
import { importarDocumento } from "@/lib/conciliacao/processar";
import { listarCandidatos, listarFila, type FlagsConciliacao } from "@/lib/banco/conciliacao";
import { decidirMovimentos } from "@/lib/banco/conciliacao-decisoes";
import { pontuarCandidato } from "@/lib/conciliacao/candidatos";
import { TAMANHO_MAXIMO_BYTES } from "@/lib/conciliacao/arquivo";
import {
  criarContaFinanceira,
  criarLancamento,
  criarRecorrencia,
  listarCategorias,
  listarContasFinanceiras,
  registrarBaixa,
} from "@/lib/banco/financeiro-gerencial";
import { competenciasFechadas } from "@/lib/banco/financeiro-gerencial-v1";
import {
  baixaFinanceiraEntradaSchema,
  contaFinanceiraEntradaSchema,
  lancamentoFinanceiroEntradaSchema,
  recorrenciaFinanceiraEntradaSchema,
  validarEntrada,
} from "@/lib/validacao";
import { exigirLimiteRequisicao } from "@/lib/rate-limit";
import { ErroPublico, mensagemErroPublica } from "@/lib/erros";
import type { AcessoAtual } from "@/lib/acesso";

// Porta do agente financeiro (07/12/2026, pedido de Vinícius na Agenda às 11h24): o Eliandro importa
// extrato, lista candidatos, concilia ("confirmar só este"), dá baixa, cria conta, lançamento e recorrência
// e marca VALIDAR por script, sem Chrome. A conta do agente (fin_agentes) entra com o próprio token de
// sessão; a porta confere que ela é agente ativo na unidade e roda as MESMAS funções da tela dentro da
// sessão dela, então RLS, gatilhos, atestado, limites e auditoria do banco valem iguais. Nada aqui apaga.
// Mês fechado: o agente não grava (mesma barreira que a tela dá ao Operacional).
// JSON: { acao, unidade_id, ... } (ver src/lib/financeiro-agente/porta.ts). Importação: multipart com
// acao=importar, unidade_id, conta_financeira_id, tipo_documento, arquivo. `simular: true` confere e não grava.

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const LIMITE_JSON = 64 * 1024;
const SEM_CACHE = { headers: { "Cache-Control": "no-store" } };

type Admin = ReturnType<typeof createAdminClient>;
type UnidadeLiberada = {
  id: string;
  nome: string;
  organizacaoId: string;
  organizacaoNome: string;
  conciliacao: boolean;
  flags: FlagsConciliacao;
};

function responder(corpo: Record<string, unknown>, status = 200) {
  return NextResponse.json(corpo, { status, ...SEM_CACHE });
}

async function agenteDoToken(admin: Admin, request: NextRequest): Promise<{ id: string; nome: string; token: string } | "indisponivel" | null> {
  const cabecalho = request.headers.get("authorization") ?? "";
  const token = cabecalho.startsWith("Bearer ") ? cabecalho.slice(7).trim() : "";
  if (token.length < 32 || token.length > 4096) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  const { data: agente, error: erroAgente } = await admin.from("fin_agentes").select("user_id, nome, ativo").eq("user_id", data.user.id).maybeSingle();
  if (erroAgente) return "indisponivel"; // falha do banco não é token errado (22/12/2026)
  if (!agente || !agente.ativo) return null;
  return { id: data.user.id, nome: agente.nome as string, token };
}

async function unidadesLiberadas(admin: Admin, agenteId: string): Promise<UnidadeLiberada[]> {
  const { data: liberadas, error } = await admin.from("fin_agentes_unidades").select("unidade_id").eq("user_id", agenteId);
  if (error) throw new Error("agente_unidades");
  const ids = (liberadas ?? []).map((l) => l.unidade_id as string);
  if (!ids.length) return [];
  const { data: unidades, error: erroUnidades } = await admin
    .from("unidades")
    .select("id, nome, organizacao_id, ativo, financeiro_gerencial_habilitado, conciliacao_habilitada, conciliacao_ia_documentos, conciliacao_ia_classificacao")
    .in("id", ids);
  if (erroUnidades) throw new Error("agente_unidades");
  const orgIds = [...new Set((unidades ?? []).map((u) => u.organizacao_id as string))];
  const { data: orgs } = await admin.from("organizacoes").select("id, nome").in("id", orgIds.length ? orgIds : ["-"]);
  const nomesOrg = new Map((orgs ?? []).map((o) => [o.id as string, o.nome as string]));
  return (unidades ?? [])
    .filter((u) => u.ativo && u.financeiro_gerencial_habilitado)
    .map((u) => ({
      id: u.id as string,
      nome: u.nome as string,
      organizacaoId: u.organizacao_id as string,
      organizacaoNome: nomesOrg.get(u.organizacao_id as string) ?? "",
      conciliacao: !!u.conciliacao_habilitada,
      flags: {
        habilitada: !!u.conciliacao_habilitada,
        iaDocumentos: !!u.conciliacao_ia_documentos,
        iaClassificacao: !!u.conciliacao_ia_classificacao,
      },
    }));
}

/** Linha própria na auditoria: o banco já grava o agente como autor; esta marca que veio da porta. */
async function auditar(admin: Admin, agenteId: string, unidadeId: string, acao: string, entidadeId: string | null, dados: unknown) {
  const { error } = await admin.from("logs_auditoria").insert({
    unidade_id: unidadeId,
    user_id: agenteId,
    acao: `financeiro_agente_${acao}`,
    entidade: "financeiro_agente",
    entidade_id: entidadeId,
    dados_antigos: null,
    dados_novos: { dados: dados ?? null, origem: "porta_agente" },
  });
  if (error) console.error("[porta-agente] auditoria falhou", { codigo: error.code ?? null });
}

function revalidarFinanceiro() {
  revalidatePath("/financeiro-gerencial/conciliacao");
  revalidatePath("/financeiro-gerencial/lancamentos/receitas");
  revalidatePath("/financeiro-gerencial/lancamentos/despesas");
  revalidatePath("/financeiro-gerencial/contas-pagar-receber");
  revalidatePath("/financeiro-gerencial/contas");
  revalidatePath("/financeiro-gerencial/cartoes");
  revalidatePath("/financeiro-gerencial/recorrencias");
}

async function barrarMesFechado(unidadeId: string, datas: string[]) {
  const fechados = mesesFechadosEntre(datas, await competenciasFechadas(unidadeId));
  if (fechados.length) {
    const [ano, mes] = fechados[0].split("-");
    throw new ErroPublico(`O mês ${mes}/${ano} está fechado. Agente não grava em mês fechado; leve a Vinícius.`);
  }
}

type Movimento = { id: string; data: string; valor: number; direcao: "entrada" | "saida"; estado: string; conta_financeira_id: string; descricao_original: string };

async function carregarMovimento(unidadeId: string, movimentoId: string): Promise<Movimento> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fin_movimentos_importados")
    .select("id, data, valor, direcao, estado, conta_financeira_id, descricao_original")
    .eq("unidade_id", unidadeId)
    .eq("id", movimentoId)
    .maybeSingle();
  if (error) throw new Error("agente_movimento");
  if (!data) throw new ErroPublico("Movimento não encontrado nesta unidade.");
  return { ...(data as Movimento), valor: Number(data.valor) };
}

async function executar(admin: Admin, agente: { id: string; nome: string }, unidade: UnidadeLiberada, pedido: Exclude<PedidoAgente, { acao: "unidades" }>) {
  const u = unidade.id;
  switch (pedido.acao) {
    case "contas":
      return { contas: await listarContasFinanceiras(u) };
    case "plano":
      return { plano: (await listarCategorias(u)).filter((c) => !c.arquivado) };
    case "fila": {
      if (!unidade.conciliacao) throw new ErroPublico("Conciliação desligada nesta unidade.");
      return await listarFila(u, { estado: pedido.estado, importacaoId: pedido.importacao_id, direcao: "todas" }, pedido.pagina);
    }
    case "candidatos": {
      if (!unidade.conciliacao) throw new ErroPublico("Conciliação desligada nesta unidade.");
      const mov = await carregarMovimento(u, pedido.movimento_id);
      const { itens, temMais } = await listarCandidatos(mov.id, { foraDaJanela: pedido.fora_da_janela, pagina: pedido.pagina });
      const ref = { data: mov.data, valorCentavos: Math.round(mov.valor * 100), contaFinanceiraId: mov.conta_financeira_id };
      return { movimento: mov, temMais, itens: itens.map((c) => ({ ...c, pontuacao: pontuarCandidato(ref, c) })) };
    }
    case "conciliar": {
      if (!unidade.conciliacao) throw new ErroPublico("Conciliação desligada nesta unidade.");
      const mov = await carregarMovimento(u, pedido.movimento_id);
      if (mov.estado !== "pendente" && mov.estado !== "revisar") throw new ErroPublico(`Movimento já tratado (estado ${mov.estado}).`);
      if (pedido.parcelas.length > 1 && pedido.parcelas.some((p) => !p.valor_centavos)) {
        throw new ErroPublico("Com mais de uma parcela, informe o valor de cada uma.");
      }
      const parcelas = pedido.parcelas.map((p) => ({
        parcelaId: p.parcela_id,
        valorCentavos: p.valor_centavos ?? Math.round(mov.valor * 100),
        quitarRestante: !!p.quitar_restante,
      }));
      await barrarMesFechado(u, [mov.data]);
      // Mesmo pedido = mesma chave (valor efetivo e "quitar restante" entram). Depois de um desfazer pela tela,
      // o mesmo pedido devolve a decisão antiga: aí a conciliação nova é pela tela, com Vinícius.
      const chave = chaveConciliacao(mov.id, parcelas, (t) => createHash("sha256").update(t, "utf8").digest("hex"));
      if (pedido.simular) return { simulado: true, movimento: mov, parcelas, chave };
      await exigirLimiteRequisicao("fin_conciliacao_reprocessar");
      // "Confirmar só este": baixa as parcelas, sem regra nova (aprender = não).
      const decisoes = await decidirMovimentos({
        unidadeId: u,
        usuarioId: agente.id,
        chave,
        itens: [{ movimentoId: mov.id, acao: "baixar_parcelas", parcelas, ajuste: null, aprender: null }],
      });
      await auditar(admin, agente.id, u, "conciliar", mov.id, { parcelas, chave, decisoes });
      revalidarFinanceiro();
      return { decisoes };
    }
    case "baixar": {
      const entrada = validarEntrada(baixaFinanceiraEntradaSchema, pedido.dados);
      await barrarMesFechado(u, [entrada.data]);
      if (pedido.simular) return { simulado: true, dados: entrada };
      await exigirLimiteRequisicao("fin_baixa_registrar");
      const parcela = await registrarBaixa({ ...entrada, unidadeId: u, criadoPor: agente.id });
      await auditar(admin, agente.id, u, "baixar", entrada.parcelaId, entrada);
      revalidarFinanceiro();
      return { parcela };
    }
    case "criar_conta": {
      const entrada = validarEntrada(contaFinanceiraEntradaSchema, pedido.dados);
      if (pedido.simular) return { simulado: true, dados: entrada };
      await exigirLimiteRequisicao("fin_conta_financeira_salvar");
      const conta = await criarContaFinanceira({ ...entrada, unidadeId: u, criadoPor: agente.id });
      await auditar(admin, agente.id, u, "criar_conta", conta.id, { nome: conta.nome, tipo: conta.tipo });
      revalidarFinanceiro();
      return { conta };
    }
    case "criar_lancamento": {
      const entrada = validarEntrada(lancamentoFinanceiroEntradaSchema, pedido.dados);
      await barrarMesFechado(u, [entrada.dataCompetencia, ...entrada.parcelas.map((p) => p.dataPrevista)]);
      if (pedido.simular) return { simulado: true, dados: entrada };
      await exigirLimiteRequisicao("fin_lancamento_criar");
      const lancamento = await criarLancamento({ ...entrada, unidadeId: u, criadoPor: agente.id });
      await auditar(admin, agente.id, u, "criar_lancamento", lancamento.id, { descricao: lancamento.descricao });
      revalidarFinanceiro();
      return { lancamento };
    }
    case "criar_recorrencia": {
      const entrada = validarEntrada(recorrenciaFinanceiraEntradaSchema, pedido.dados);
      await barrarMesFechado(u, [entrada.dataInicio, ...(entrada.dataCompetencia ? [entrada.dataCompetencia] : [])]);
      if (pedido.simular) return { simulado: true, dados: entrada };
      await exigirLimiteRequisicao("fin_recorrencia_criar");
      const { recorrencia, ocorrenciasGeradas } = await criarRecorrencia({ ...entrada, unidadeId: u, criadoPor: agente.id });
      await auditar(admin, agente.id, u, "criar_recorrencia", recorrencia.id, { descricao: entrada.descricao, ocorrenciasGeradas });
      revalidarFinanceiro();
      return { recorrencia, ocorrenciasGeradas };
    }
    case "marcar_validar": {
      const supabase = await createClient();
      const { data: atual, error } = await supabase
        .from("fin_lancamentos")
        .select("id, descricao, observacao, data_competencia")
        .eq("unidade_id", u)
        .eq("id", pedido.lancamento_id)
        .maybeSingle();
      if (error) throw new Error("agente_lancamento");
      if (!atual) throw new ErroPublico("Lançamento não encontrado nesta unidade.");
      await barrarMesFechado(u, [atual.data_competencia as string]);
      if (pedido.simular) return { simulado: true, lancamento: atual.id, observacao: observacaoComValidar((atual.observacao as string | null) ?? "", pedido.motivo) };
      await exigirLimiteRequisicao("fin_lancamento_editar");
      // Função própria do banco: só a observação muda; mês fechado e auditoria valem pelo gatilho.
      const { data: observacao, error: erroRpc } = await supabase.rpc("fin_agente_marcar_validar", {
        p_unidade: u,
        p_lancamento: atual.id,
        p_motivo: pedido.motivo,
      });
      if (erroRpc) throw new ErroPublico("O banco recusou a marca VALIDAR neste lançamento.");
      await auditar(admin, agente.id, u, "marcar_validar", atual.id as string, { motivo: pedido.motivo });
      revalidarFinanceiro();
      return { lancamento: atual.id, observacao };
    }
  }
}

async function importar(admin: Admin, agente: { id: string }, unidades: UnidadeLiberada[], form: FormData) {
  const campos: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string" && k !== "acao") campos[k] = v;
  const validado = validarPedidoImportacao(campos);
  if (!validado.ok) return responder({ erro: validado.erro }, 400);
  const pedido = validado.pedido;
  const unidade = unidades.find((x) => x.id === pedido.unidadeId);
  if (!unidade) return responder({ erro: "unidade_nao_liberada" }, 403);
  if (!unidade.conciliacao) return responder({ erro: "recusado", mensagem: "Conciliação desligada nesta unidade." }, 422);
  const arquivo = form.get("arquivo");
  if (!(arquivo instanceof File) || arquivo.size === 0) return responder({ erro: "recusado", mensagem: "Envie o arquivo." }, 422);
  if (arquivo.size > TAMANHO_MAXIMO_BYTES) return responder({ erro: "recusado", mensagem: "Arquivo maior que 4 MB." }, 422);
  try {
    // Mesma conferência da tela: conta ativa desta unidade e nunca cartão de crédito.
    const contas = await listarContasFinanceiras(unidade.id);
    const conta = contas.find((c) => c.id === pedido.contaFinanceiraId);
    if (!conta || conta.tipo === "cartao_credito") throw new ErroPublico("Escolha a conta bancária do extrato.");
    if (pedido.simular) return responder({ status: "ok", simulado: true, conta: conta.nome, arquivo: arquivo.name, tamanho: arquivo.size });
    await exigirLimiteRequisicao("fin_conciliacao_importar");
    // A importação só lê do acesso o usuário, a unidade e a organização.
    const acesso = { userId: agente.id, unidadeId: unidade.id, organizacaoId: unidade.organizacaoId } as unknown as AcessoAtual;
    const resultado = await importarDocumento({ acesso, flags: unidade.flags }, {
      bytes: new Uint8Array(await arquivo.arrayBuffer()),
      nomeOriginal: arquivo.name,
      contaFinanceiraId: conta.id,
      tipoDocumento: pedido.tipoDocumento,
    });
    await auditar(admin, agente.id, unidade.id, "importar", "importacaoId" in resultado ? resultado.importacaoId : null,
      { conta: conta.id, arquivo: arquivo.name, tipo: resultado.tipo });
    revalidarFinanceiro();
    return responder({ status: "ok", resultado });
  } catch (erro) {
    return responder({ erro: "recusado", mensagem: mensagemErroPublica(erro, "Não foi possível importar o documento.") }, 422);
  }
}

export async function POST(request: NextRequest) {
  const admin = createAdminClient();
  const agente = await agenteDoToken(admin, request);
  if (agente === "indisponivel") return responder({ erro: "indisponivel" }, 503);
  if (!agente) return responder({ erro: "nao_autorizado" }, 401);

  let unidades: UnidadeLiberada[];
  try {
    unidades = await unidadesLiberadas(admin, agente.id);
  } catch {
    return responder({ erro: "indisponivel" }, 503);
  }

  const tipo = request.headers.get("content-type") ?? "";
  if (tipo.startsWith("multipart/form-data")) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return responder({ erro: "corpo_invalido" }, 400);
    }
    if (form.get("acao") !== "importar") return responder({ erro: "pedido_invalido:acao" }, 400);
    return comSessaoAgente(agente.token, () => importar(admin, agente, unidades, form));
  }

  const bruto = await request.text();
  if (bruto.length > LIMITE_JSON) return responder({ erro: "corpo_grande" }, 413);
  let corpo: unknown;
  try {
    corpo = JSON.parse(bruto);
  } catch {
    return responder({ erro: "json_invalido" }, 400);
  }
  const validado = validarPedidoAgente(corpo);
  if (!validado.ok) return responder({ erro: validado.erro }, 400);
  const pedido = validado.pedido;

  if (pedido.acao === "unidades") {
    return responder({
      status: "ok",
      agente: agente.nome,
      unidades: unidades.map((x) => ({ id: x.id, nome: x.nome, organizacao: x.organizacaoNome, conciliacao: x.conciliacao })),
    });
  }
  const unidade = unidades.find((x) => x.id === pedido.unidade_id);
  if (!unidade) return responder({ erro: "unidade_nao_liberada" }, 403);

  try {
    const resultado = await comSessaoAgente(agente.token, () => executar(admin, agente, unidade, pedido));
    return responder({ status: "ok", ...resultado });
  } catch (erro) {
    return responder({ erro: "recusado", mensagem: mensagemErroPublica(erro, "Não foi possível concluir o pedido.") }, 422);
  }
}
