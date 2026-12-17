import { z } from "zod";
import { ErroPublico } from "@/lib/erros";

const LIMITE_DINHEIRO = 99_999_999.99;
const LIMITE_QUANTIDADE = 1_000_000_000;
const CONTROLES_NAO_PERMITIDOS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

function texto(maximo: number, minimo = 0) {
  return z
    .string()
    .trim()
    .min(minimo)
    .max(maximo)
    .refine((valor) => !CONTROLES_NAO_PERMITIDOS.test(valor));
}

const textoObrigatorio = (maximo: number) => texto(maximo, 1);
const identificador = textoObrigatorio(80).refine((valor) => !/[\r\n]/.test(valor));
const numeroNaoNegativo = z.number().finite().min(0).max(LIMITE_QUANTIDADE);
const dinheiroOuNull = z.number().finite().min(0).max(LIMITE_DINHEIRO).nullable();

/** Data ISO de calendário de verdade: "2026-02-31" casa com o formato mas não
 * existe, e o `Date` normaliza pra 03/03 em silêncio. Exportada porque a
 * Agenda valida `searchParams` com a mesma régua das Server Actions. */
export function dataIsoValida(valor: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const data = new Date(`${valor}T00:00:00.000Z`);
  return !Number.isNaN(data.valueOf()) && data.toISOString().slice(0, 10) === valor;
}

function dataBrValida(valor: string): boolean {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(valor);
  if (!match) return false;
  const [, dia, mes, ano] = match;
  return dataIsoValida(`${ano}-${mes}-${dia}`);
}

export const dataIsoSchema = textoObrigatorio(10).refine(dataIsoValida);
export const dataContagemSchema = textoObrigatorio(10).refine(
  (valor) => dataIsoValida(valor) || dataBrValida(valor),
);

export const produtoSchema = z
  .object({
    sku: identificador,
    posicao: numeroNaoNegativo.nullable(),
    grupo: textoObrigatorio(30),
    nome: textoObrigatorio(160),
    unidadeBase: textoObrigatorio(30),
    precoUnitario: dinheiroOuNull,
    estoqueNecessarioSemana: numeroNaoNegativo.nullable(),
    estoqueMinimo: numeroNaoNegativo.nullable(),
    nomeCompra: texto(160),
    unidadeEmbalagemFornecedor: texto(30),
    qtdUnidadeBasePorEmbalagem: numeroNaoNegativo.nullable(),
    precoFornecedor: dinheiroOuNull,
    fornecedor1: texto(160),
    fornecedor2: texto(160),
    fornecedor3: texto(160),
    fornecedor4: texto(160),
    observacoes: texto(2_000),
    ativo: z.boolean(),
    revenda: z.boolean(),
    prePreparo: z.boolean().optional(),
  })
  .strict();

export const produtosSchema = z.array(produtoSchema).min(1).max(500);

/** O produto como a grade da Edição de Dados o carregou, mandado junto ao
 * salvar só para o servidor saber o que mudou (nunca é gravado). Tolerante
 * de propósito (parecer do Codex de 26/10/2026): o banco tem produto com
 * unidade vazia, nome vazio, número fora da faixa da tela etc., e um original
 * assim tem que continuar valendo como base da comparação - se ele fosse
 * descartado, a linha inteira voltaria a ser gravada e apagaria um fornecedor
 * ligado pela cotação. Só o produto editado passa pela validação estrita. */
const textoOriginal = z
  .string()
  .max(10_000)
  .nullable()
  .transform((v) => (v ?? "").trim());
const numeroOriginal = z.number().finite().nullable();
export const produtoOriginalSchema = z
  .object({
    sku: identificador,
    posicao: numeroOriginal,
    grupo: textoOriginal,
    nome: textoOriginal,
    unidadeBase: textoOriginal,
    precoUnitario: numeroOriginal,
    estoqueNecessarioSemana: numeroOriginal,
    estoqueMinimo: numeroOriginal,
    nomeCompra: textoOriginal,
    unidadeEmbalagemFornecedor: textoOriginal,
    qtdUnidadeBasePorEmbalagem: numeroOriginal,
    precoFornecedor: numeroOriginal,
    fornecedor1: textoOriginal,
    fornecedor2: textoOriginal,
    fornecedor3: textoOriginal,
    fornecedor4: textoOriginal,
    observacoes: textoOriginal,
    ativo: z.boolean(),
    revenda: z.boolean(),
    prePreparo: z.boolean().optional(),
  })
  .strict();

export const fornecedorSchema = z
  .object({
    codigo: identificador,
    razaoSocial: texto(200),
    nomeFantasia: textoObrigatorio(160),
    grupos: z.array(textoObrigatorio(30)).max(30),
    nomeVendedor: texto(160),
    whatsapp: texto(40),
    condicoesPagamento: texto(500),
    prazoBoleto: texto(100),
    limiteCredito: dinheiroOuNull,
    pedidoMinimo: dinheiroOuNull,
    diasEntrega: texto(200),
    observacoes: texto(2_000),
  })
  .strict();

export const fornecedorNovoSchema = fornecedorSchema.omit({ codigo: true });
export const fornecedoresSchema = z.array(fornecedorSchema).min(1).max(500);

export const registrarContagemSchema = z
  .object({
    linhas: z
      .array(
        z
          .object({
            sku: identificador,
            quantidade: numeroNaoNegativo,
            nomeAvulso: texto(160).optional(),
            unidadeAvulso: texto(30).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(1_000),
    dataISO: dataIsoSchema.optional(),
  })
  .strict();

// --- Contagem por setor -----------------------------------------------------

const uuidSchema = z.string().uuid();

export const setorSchema = z
  .object({
    id: uuidSchema.optional(),
    nome: textoObrigatorio(60),
    ordem: z.number().int().min(0).max(999),
    ativo: z.boolean(),
  })
  .strict();

export const designacaoSetoresSchema = z
  .object({
    designacoes: z
      .array(
        z
          .object({
            sku: identificador,
            setorIds: z.array(uuidSchema).max(20),
          })
          .strict(),
      )
      .min(1)
      .max(1_000),
  })
  .strict();

export const abrirContagemSchema = z
  .object({
    dataISO: dataIsoSchema,
    setorId: uuidSchema,
  })
  .strict();

/** Rascunho da contagem guardado no servidor (04/12/2026): só o que a tela
 * já guarda no navegador, com o mesmo teto da contagem (1.000 itens). */
export const rascunhoContagemSchema = z
  .object({
    dataISO: dataIsoSchema,
    setorChave: z.union([z.literal("sem-setor"), uuidSchema]),
    setorNome: texto(120).optional(),
    totalItens: z.number().int().min(0).max(20_000),
    dados: z
      .object({
        valores: z.record(identificador, texto(30)).refine((v) => Object.keys(v).length <= 2_000),
        confirmados: z.record(identificador, numeroNaoNegativo).refine((v) => Object.keys(v).length <= 2_000),
        customItens: z
          .array(
            z
              .object({ sku: identificador, nome: texto(160, 1), unidadeBase: texto(30, 1) })
              .strip(),
          )
          .max(200),
        motivoReenvio: texto(500),
        grupos: z.array(texto(20, 1)).max(50).optional(),
      })
      .strict(),
  })
  .strict();

export const chaveRascunhoContagemSchema = z
  .object({
    dataISO: dataIsoSchema,
    setorChave: z.union([z.literal("sem-setor"), uuidSchema]),
  })
  .strict();

export const registrarContagemSetorSchema = z
  .object({
    dataISO: dataIsoSchema,
    setorId: uuidSchema,
    linhas: z
      .array(
        z
          .object({
            sku: identificador,
            quantidade: numeroNaoNegativo,
            nomeAvulso: texto(160).optional(),
            unidadeAvulso: texto(30).optional(),
          })
          .strict(),
      )
      .max(1_000),
    /** Versão do setor que a pessoa viu ao abrir; o banco recusa se mudou. */
    versaoEsperada: z.number().int().min(0),
    /** Obrigatório no reenvio (o banco confere); vazio no primeiro envio. */
    motivo: texto(300).optional(),
  })
  .strict();

export const corrigirItemContagemSchema = z
  .object({
    itemId: uuidSchema,
    quantidade: numeroNaoNegativo,
    /** Nula só em contagem legada (sem setor). */
    versaoEsperada: z.number().int().min(0).nullable(),
    /** Obrigatório na contagem por setor (o banco confere). */
    motivo: texto(300).optional(),
  })
  .strict();

export const atualizarQuantidadeContagemSchema = z
  .object({
    data: textoObrigatorio(10).refine(dataBrValida),
    sku: identificador,
    quantidade: numeroNaoNegativo,
  })
  .strict();

export const itemPedidoSchema = z
  .object({
    sku: identificador,
    nome: textoObrigatorio(160),
    nomeCompra: texto(160),
    unidadeBase: textoObrigatorio(30),
    quantidadePedida: numeroNaoNegativo,
    precoAntigo: dinheiroOuNull,
    precoAtualizado: dinheiroOuNull,
    precoConfirmado: z.boolean(),
  })
  .strict();

export const confirmarItemSchema = z
  .object({
    fornecedor: textoObrigatorio(160),
    dataContagemBase: dataContagemSchema,
    item: itemPedidoSchema,
    atualizarPreco: z.boolean(),
    vincularFornecedor: z.boolean().optional(),
  })
  .strict();

export const confirmarVencedorSchema = z
  .object({
    dataContagemBase: dataContagemSchema,
    fornecedorVencedor: textoObrigatorio(160),
    outrosFornecedores: z.array(textoObrigatorio(160)).max(50),
    item: itemPedidoSchema,
    vincularFornecedor: z.boolean().optional(),
  })
  .strict();

export const desfazerVencedorSchema = z
  .object({
    dataContagemBase: dataContagemSchema,
    fornecedorAtual: textoObrigatorio(160),
    outrosFornecedores: z.array(textoObrigatorio(160)).max(50),
    item: itemPedidoSchema.omit({ precoAtualizado: true, precoConfirmado: true }),
  })
  .strict();

export const previsaoEntregaSchema = z
  .object({
    fornecedor: textoObrigatorio(160),
    dataContagemBase: dataContagemSchema,
    previsaoEntrega: dataIsoSchema.nullable(),
  })
  .strict();

export const recebimentoSchema = z
  .object({
    pedidoId: z.string().uuid(),
    recebido: z.boolean(),
    observacaoEntrega: texto(2_000).nullable(),
    itensRecebidos: z
      .array(
        z
          .object({
            sku: identificador,
            quantidadeRecebida: numeroNaoNegativo.nullable(),
          })
          .strict(),
      )
      .max(500),
    versaoItens: z.number().int().min(0).max(2_147_483_647),
  })
  .strict();

/** Perda do extrato do estoque (regra 5). O banco repete todas estas regras
 * em `registrar_perda_estoque`; aqui é só para a mensagem chegar antes. */
export const perdaEstoqueSchema = z
  .object({
    produtoId: z.string().uuid(),
    quantidade: z.number().finite().gt(0).max(LIMITE_QUANTIDADE),
    data: dataIsoSchema,
    motivo: z.enum(["vencido", "estragou", "erro_preparo", "quebra", "outro"]),
    observacao: texto(500).nullable(),
  })
  .strict()
  .refine((v) => v.motivo !== "outro" || (v.observacao ?? "").trim().length >= 3, {
    message: "Descreva o motivo da perda.",
  });

export const cancelarMovimentacaoSchema = z
  .object({
    movimentacaoId: z.string().uuid(),
    motivo: texto(500, 3),
  })
  .strict();

const valorConsolidado = z.number().finite().min(0).max(LIMITE_DINHEIRO);

export const consolidadoSchema = z
  .object({
    data: dataIsoSchema,
    confirmarDivergencia: z.boolean(),
    credito: valorConsolidado,
    debito: valorConsolidado,
    pix: valorConsolidado,
    dinheiro: valorConsolidado,
    valeAlimentacao: valorConsolidado,
    salao: valorConsolidado,
    deliveryProprio: valorConsolidado,
    ifood: valorConsolidado,
    food99: valorConsolidado,
    // Opcionais (17/12/2026): nulo ou ausente = não informado.
    entregasQuantidade: z.number().int().min(0).max(LIMITE_QUANTIDADE).nullable().optional(),
    entregasValorPago: valorConsolidado.nullable().optional(),
  })
  .strict();

export const idUuidSchema = z.string().uuid();
export const skuSchema = identificador;
export const nomeProdutoSchema = textoObrigatorio(160);
export const organizacaoIdSchema = identificador;
export const fornecedor1Schema = z
  .object({ sku: identificador, fornecedor1: textoObrigatorio(160) })
  .strict();

const numeroInteiroNaoNegativo = z.number().int().min(0).max(LIMITE_QUANTIDADE);
const quantidadePositiva = z.number().finite().min(0.0001).max(LIMITE_QUANTIDADE);
const unidadeUsoSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(1)
  .max(20)
  .regex(/^[A-Z0-9]+$/, "Use letras maiusculas e numeros, sem espaco");

export const camadaFichaSchema = z.enum(["PRE", "VEN"]);
export const statusFichaSchema = z.enum(["rascunho", "ativa", "inativa"]);
export const rendimentoUnidadeFichaSchema = z.enum(["KG", "LT", "UN"]);

export const conversaoProdutoEntradaSchema = z
  .object({
    produtoSku: identificador,
    unidadeSaida: rendimentoUnidadeFichaSchema,
    fatorPorUnidadeBase: z.number().finite().min(0.0001).max(LIMITE_QUANTIDADE),
    fatorCorrecao: z.number().finite().min(0.0001).max(1000),
    descricao: texto(200),
  })
  .strict();

export const categoriaFichaEntradaSchema = z
  .object({
    camada: camadaFichaSchema,
    codigo: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/, "Use 3 letras, ex: BUR"),
    nome: textoObrigatorio(80),
  })
  .strict();

export const editarCategoriaFichaEntradaSchema = z
  .object({
    id: idUuidSchema,
    codigo: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/, "Use 3 letras, ex: BUR"),
    nome: textoObrigatorio(80),
  })
  .strict();

const componenteFichaBase = {
  quantidade: quantidadePositiva,
  unidadeUso: unidadeUsoSchema,
  ordem: numeroInteiroNaoNegativo,
  observacoes: texto(500),
};

/** Ou aponta pra um produto do Estoque ou pra outra ficha técnica usada como
 * sub-receita - nunca os dois, mesma regra do check constraint em
 * `ficha_componentes` na migração. */
export const componenteFichaEntradaSchema = z.discriminatedUnion("tipo", [
  z
    .object({ tipo: z.literal("produto"), produtoSku: identificador, fichaComponenteId: z.null(), ...componenteFichaBase })
    .strict(),
  z
    .object({ tipo: z.literal("ficha"), produtoSku: z.null(), fichaComponenteId: idUuidSchema, ...componenteFichaBase })
    .strict(),
]);

export const etapaFichaEntradaSchema = z
  .object({
    ordem: numeroInteiroNaoNegativo,
    descricao: textoObrigatorio(2_000),
  })
  .strict();

export const fichaTecnicaEntradaSchema = z
  .object({
    categoriaId: idUuidSchema,
    camada: camadaFichaSchema,
    nome: textoObrigatorio(160),
    rendimentoQuantidade: quantidadePositiva,
    rendimentoUnidade: rendimentoUnidadeFichaSchema,
    precoVenda: dinheiroOuNull,
    tempoPreparoMinutos: numeroInteiroNaoNegativo.nullable(),
    fotoPath: texto(500).nullable(),
    observacoesOperacionais: texto(2_000),
    observacoesGerenciais: texto(2_000),
    status: statusFichaSchema,
    componentes: z.array(componenteFichaEntradaSchema).max(200),
    componentesDelivery: z.array(componenteFichaEntradaSchema).max(200),
    etapas: z.array(etapaFichaEntradaSchema).max(200),
  })
  .strict();

const dinheiroObrigatorio = z.number().finite().min(0).max(LIMITE_DINHEIRO);
const fracaoPercentual = z.number().finite().min(0).max(0.9999);

export const configuracaoFinanceiraEntradaSchema = z
  .object({
    faturamentoMedioMensal: dinheiroObrigatorio,
    custoFixoMedioMensal: dinheiroObrigatorio,
    lucroDesejadoValor: dinheiroObrigatorio,
    taxaPagamento: fracaoPercentual,
    aliquotaImposto: fracaoPercentual,
    comissaoIfood: fracaoPercentual,
    comissao99Food: fracaoPercentual,
  })
  .strict();

export const precoVendaFichaEntradaSchema = z
  .object({
    id: idUuidSchema,
    precoVenda: dinheiroOuNull,
  })
  .strict();

/** Preços praticados dos 3 canais de delivery (Salão fica com
 * `precoVendaFichaEntradaSchema`, que já existia). */
export const precosCanalFichaEntradaSchema = z
  .object({
    id: idUuidSchema,
    precoVendaDeliveryProprio: dinheiroOuNull,
    precoVendaIfood: dinheiroOuNull,
    precoVenda99Food: dinheiroOuNull,
  })
  .strict();

/** Os 4 preços de uma vez - "Salvar todos" da Tabela de Precificação. */
export const precosTodosCanaisFichaEntradaSchema = z
  .object({
    id: idUuidSchema,
    precoVenda: dinheiroOuNull,
    precoVendaDeliveryProprio: dinheiroOuNull,
    precoVendaIfood: dinheiroOuNull,
    precoVenda99Food: dinheiroOuNull,
  })
  .strict();

// ── Financeiro gerencial ──────────────────────────────────────────────────

const dinheiroPositivo = z.number().finite().min(0.01).max(LIMITE_DINHEIRO);

/** Transferência entre contas próprias lançada à mão (20/10/2026): fora da DRE. */
export const transferenciaManualEntradaSchema = z
  .object({
    contaOrigemId: z.string().uuid(),
    contaDestinoId: z.string().uuid(),
    valor: dinheiroPositivo,
    data: dataIsoSchema,
    descricao: texto(200),
  })
  .strict()
  .refine((t) => t.contaOrigemId !== t.contaDestinoId, { message: "Origem e destino precisam ser contas diferentes." });
export const tipoContaFinanceiraSchema = z.enum(["banco", "caixa", "carteira_digital", "cartao_credito"]);
export const tipoLancamentoFinanceiroSchema = z.enum(["receita", "despesa"]);

const contaFinanceiraEntradaBaseSchema = z
  .object({
    nome: textoObrigatorio(120),
    tipo: tipoContaFinanceiraSchema,
    saldoInicial: z.number().finite().min(-LIMITE_DINHEIRO).max(LIMITE_DINHEIRO),
    dataSaldoInicial: dataIsoSchema,
    // Opcionais: vazio limpa (null); ausente não mexe no que está cadastrado.
    bancoCodigo: z.string().trim().regex(/^(\d{3})?$/, "Código do banco tem 3 números").optional().transform((v) => (v === undefined ? undefined : v || null)),
    agencia: z.string().trim().regex(/^(\d{1,6})?$/, "Agência só com números").optional().transform((v) => (v === undefined ? undefined : v || null)),
    numeroConta: z
      .string()
      .trim()
      .regex(/^(\d{1,20}(-[0-9Xx])?)?$/, "Conta só com números e dígito (ex: 51881143-5)")
      .optional()
      .transform((v) => (v === undefined ? undefined : v || null)),
    // Cartão de crédito: dias de fechamento e vencimento (obrigatórios nesse tipo) e conta pagadora.
    diaFechamento: z.number().int().min(1, "Dia entre 1 e 31").max(31, "Dia entre 1 e 31").nullable().optional(),
    diaVencimento: z.number().int().min(1, "Dia entre 1 e 31").max(31, "Dia entre 1 e 31").nullable().optional(),
    contaPagadoraId: idUuidSchema.nullable().optional(),
  })
  .strict();

/** Cartão exige os dois dias; nos outros tipos os campos de cartão viram null. */
function ajustarCamposCartao<T extends { tipo: string; diaFechamento?: number | null; diaVencimento?: number | null; contaPagadoraId?: string | null; saldoInicial: number }>(
  v: T,
  ctx: z.RefinementCtx,
): T {
  if (v.tipo !== "cartao_credito") return { ...v, diaFechamento: null, diaVencimento: null, contaPagadoraId: null };
  if (v.diaFechamento == null) ctx.addIssue({ code: "custom", path: ["diaFechamento"], message: "Informe o dia de fechamento do cartão" });
  if (v.diaVencimento == null) ctx.addIssue({ code: "custom", path: ["diaVencimento"], message: "Informe o dia de vencimento do cartão" });
  // Cartão não tem saldo próprio nem dados bancários: o dinheiro sai do banco no pagamento da fatura.
  return { ...v, saldoInicial: 0, bancoCodigo: null, agencia: null, numeroConta: null };
}

export const contaFinanceiraEntradaSchema = contaFinanceiraEntradaBaseSchema.transform(ajustarCamposCartao);

export const editarContaFinanceiraEntradaSchema = contaFinanceiraEntradaBaseSchema
  .extend({
    id: idUuidSchema,
    ativo: z.boolean(),
  })
  .transform(ajustarCamposCartao);

// Cartão de crédito (F3): pagamento de fatura pela conta bancária e correção de vencimento.
export const pagarFaturaEntradaSchema = z
  .object({
    faturaId: idUuidSchema,
    contaFinanceiraId: idUuidSchema,
    data: dataIsoSchema,
    valor: dinheiroPositivo,
    chave: z.string().regex(/^[A-Za-z0-9_-]{8,120}$/),
  })
  .strict();

export const alterarVencimentoFaturaEntradaSchema = z
  .object({
    faturaId: idUuidSchema,
    vencimento: dataIsoSchema,
  })
  .strict();

/** Datas reais da fatura (01/12/2026): referência AAAA-MM-01, fechamento e vencimento lidos da fatura
 * do banco e, opcional, o fechamento da próxima fatura. */
export const datasFaturaEntradaSchema = z
  .object({
    cartaoId: idUuidSchema,
    referencia: dataIsoSchema.refine((v) => v.endsWith("-01"), "Referência é o dia 1 do mês"),
    fechamento: dataIsoSchema,
    vencimento: dataIsoSchema,
    proximoFechamento: dataIsoSchema.nullable(),
  })
  .strict();

export const categoriaFinanceiraEntradaSchema = z
  .object({
    parentId: idUuidSchema,
    nome: textoObrigatorio(160),
  })
  .strict();

export const editarCategoriaFinanceiraEntradaSchema = z
  .object({
    id: idUuidSchema,
    nome: textoObrigatorio(160),
  })
  .strict();

export const arquivarCategoriaFinanceiraEntradaSchema = z
  .object({
    id: idUuidSchema,
    arquivado: z.boolean(),
  })
  .strict();

export const removerCategoriaFinanceiraEntradaSchema = z.object({ id: idUuidSchema }).strict();

const parcelaManualEntradaSchema = z
  .object({
    valor: dinheiroPositivo,
    dataPrevista: dataIsoSchema,
  })
  .strict();

export const lancamentoFinanceiroEntradaSchema = z
  .object({
    tipo: tipoLancamentoFinanceiroSchema,
    categoriaId: idUuidSchema,
    descricao: textoObrigatorio(200),
    dataCompetencia: dataIsoSchema,
    contaFinanceiraId: idUuidSchema.nullable(),
    observacao: texto(2_000),
    parcelas: z.array(parcelaManualEntradaSchema).min(1).max(360),
  })
  .strict();

const fimRecorrenciaEntradaSchema = z.discriminatedUnion("modo", [
  z.object({ modo: z.literal("data"), dataFim: dataIsoSchema }).strict(),
  z.object({ modo: z.literal("quantidade"), quantidadeOcorrencias: z.number().int().min(1).max(360) }).strict(),
]);

// Rateio da conta recorrente em 2+ Plano de Contas (01/12/2026). A soma de 100% é conferida no servidor.
const rateioRecorrenciaSchema = z
  .array(z.object({ categoriaId: idUuidSchema, percentual: z.number().positive().max(100) }).strict())
  .min(2)
  .max(20)
  .nullable()
  .optional();

export const recorrenciaFinanceiraEntradaSchema = z
  .object({
    tipo: tipoLancamentoFinanceiroSchema,
    categoriaId: idUuidSchema,
    descricao: textoObrigatorio(200),
    valor: dinheiroPositivo,
    diaVencimento: z.number().int().min(1).max(31),
    dataInicio: dataIsoSchema,
    // Competência da 1ª ocorrência (avança mês a mês a partir dela). Ausente
    // = competência igual ao vencimento, como era antes de 25/09.
    dataCompetencia: dataIsoSchema.optional(),
    fim: fimRecorrenciaEntradaSchema,
    rateio: rateioRecorrenciaSchema,
  })
  .strict();

const parcelaEdicaoEntradaSchema = z
  .object({
    id: idUuidSchema,
    valor: dinheiroPositivo,
    dataPrevista: dataIsoSchema,
    contaFinanceiraId: idUuidSchema.nullable(),
  })
  .strict();

export const editarLancamentoFinanceiroEntradaSchema = z
  .object({
    id: idUuidSchema,
    categoriaId: idUuidSchema,
    descricao: textoObrigatorio(200),
    dataCompetencia: dataIsoSchema,
    contaFinanceiraId: idUuidSchema.nullable(),
    observacao: texto(2_000),
    // Edita valor/data/conta de parcela já existente (Gestão/master, migração
    // `20260825140000_...sql`) - nunca adiciona/remove linha, número e total
    // de parcelas continuam fixos.
    parcelas: z.array(parcelaEdicaoEntradaSchema).min(1).max(360),
  })
  .strict();

// "Editar pagamento recorrente" (25/09): o modelo inteiro da recorrência.
export const editarRecorrenciaEntradaSchema = z
  .object({
    recorrenciaId: idUuidSchema,
    categoriaId: idUuidSchema,
    descricao: textoObrigatorio(200),
    contaFinanceiraId: idUuidSchema.nullable(),
    valor: dinheiroPositivo,
    dataCompetencia: dataIsoSchema,
    dataPrimeiroVencimento: dataIsoSchema,
    fim: fimRecorrenciaEntradaSchema,
    rateio: rateioRecorrenciaSchema,
  })
  .strict();

export const obterRecorrenciaEntradaSchema = z.object({ recorrenciaId: idUuidSchema }).strict();

export const excluirLancamentoEntradaSchema = z
  .object({
    id: idUuidSchema,
  })
  .strict();

export const baixaFinanceiraEntradaSchema = z
  .object({
    parcelaId: idUuidSchema,
    contaFinanceiraId: idUuidSchema,
    valor: dinheiroPositivo,
    data: dataIsoSchema,
    observacao: texto(2_000),
  })
  .strict();

// Financeiro V2 (11/10/2026): documento com rateio em vários Plano de Contas. Valores em centavos.
const centavosPositivos = z.number().int().min(1).max(Math.round(LIMITE_DINHEIRO * 100));

export const contraparteEntradaSchema = z
  .object({
    nome: textoObrigatorio(160),
    documento: texto(18),
    tipo: z.enum(["fornecedor", "cliente", "ambos"]),
  })
  .strict();

export const documentoFinanceiroEntradaSchema = z
  .object({
    chave: z.string().min(8).max(120).regex(/^[A-Za-z0-9_-]+$/),
    tipo: tipoLancamentoFinanceiroSchema,
    contraparteId: idUuidSchema.nullable(),
    numero: texto(60),
    descricao: textoObrigatorio(200),
    dataEmissao: dataIsoSchema.nullable(),
    dataCompetencia: dataIsoSchema,
    contaFinanceiraId: idUuidSchema.nullable(),
    /** Empresa que paga (16/12/2026); ausente = a tela não mostrou o campo, nada muda. */
    empresaId: idUuidSchema.nullable().optional(),
    observacao: texto(2_000),
    linhas: z
      .array(z.object({ categoriaId: idUuidSchema, descricao: texto(200), valorCentavos: centavosPositivos }).strict())
      .min(1)
      .max(50),
    vencimentos: z
      .array(z.object({ dataPrevista: dataIsoSchema, valorCentavos: centavosPositivos }).strict())
      .min(1)
      .max(360),
  })
  .strict();

export const baixarVencimentoDocumentoEntradaSchema = z
  .object({
    documentoId: idUuidSchema,
    vencimento: z.number().int().min(1).max(360),
    contaFinanceiraId: idUuidSchema,
    data: dataIsoSchema,
    valorCentavos: centavosPositivos,
    observacao: texto(2_000),
    chave: z.string().regex(/^[A-Za-z0-9_-]{8,120}$/),
  })
  .strict();

export const estornarBaixaEntradaSchema = z
  .object({
    baixaId: idUuidSchema,
    observacao: texto(2_000),
  })
  .strict();

// "AAAA-MM" (dia sempre 1, atribuído na camada de acesso ao banco - só o
// mês/ano vem do formulário de Estoque mensal).
export const competenciaMensalSchema = textoObrigatorio(7).refine((valor) => /^\d{4}-(0[1-9]|1[0-2])$/.test(valor));

export const estoqueMensalEntradaSchema = z
  .object({
    competencia: competenciaMensalSchema,
    receitaVendasProdutos: dinheiroObrigatorio,
    estoqueInicialMercadorias: dinheiroObrigatorio,
    estoqueInicialEmbalagens: dinheiroObrigatorio,
    estoqueFinalMercadorias: dinheiroObrigatorio,
    estoqueFinalEmbalagens: dinheiroObrigatorio,
  })
  .strict();

/** Metas da unidade (Painel M.E.G.A., Fase 3): campo nulo = sem meta nesse
 * indicador. Percentuais em fração (0.32 = 32%), entre 0 e 100% exclusivos,
 * igual ao `check` da tabela. Resultado pode ser negativo (meta de prejuízo
 * máximo é decisão da gestão, não do sistema). */
const fracaoMetaPercentual = z.number().finite().gt(0).lt(1).nullable();
export const metaUnidadeEntradaSchema = z
  .object({
    vigenteDesde: competenciaMensalSchema,
    faturamento: z.number().finite().gt(0).max(LIMITE_DINHEIRO).nullable(),
    cmvPercentual: fracaoMetaPercentual,
    custoFixoPercentual: fracaoMetaPercentual,
    resultado: z.number().finite().min(-LIMITE_DINHEIRO).max(LIMITE_DINHEIRO).nullable(),
    // Teto de custos variáveis em R$ no mês (farol por ritmo, 13/10).
    custosVariaveis: z.number().finite().gt(0).max(LIMITE_DINHEIRO).nullable(),
  })
  .strict();

export const tipoSaidaSemReceitaSchema = z.enum([
  "bonificacao_cortesia",
  "fidelidade",
  "doacao",
  "marketing_degustacao",
  "consumo_interno",
  "perda_desperdicio",
]);

export const saidaSemReceitaEntradaSchema = z
  .object({
    competencia: competenciaMensalSchema,
    tipo: tipoSaidaSemReceitaSchema,
    valor: dinheiroObrigatorio,
  })
  .strict();

// ── Meu Tempo (módulo pessoal, só master) ─────────────────────────────────

export const tipoFrenteTempoSchema = z.enum(["paga", "propria"]);
export const tipoTrabalhoTempoSchema = z.enum(["reuniao", "preparacao", "execucao", "followup", "outro"]);
const horaSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use o formato HH:MM");

export const frenteTempoEntradaSchema = z
  .object({
    nome: textoObrigatorio(120),
    tipo: tipoFrenteTempoSchema,
  })
  .strict();

export const editarFrenteTempoEntradaSchema = z
  .object({
    id: idUuidSchema,
    nome: textoObrigatorio(120),
    tipo: tipoFrenteTempoSchema,
    ativo: z.boolean(),
  })
  .strict();

export const valorHoraTempoEntradaSchema = z
  .object({
    valor: dinheiroPositivo,
    vigenteDesde: dataIsoSchema,
  })
  .strict();

export const metaMensalTempoEntradaSchema = z
  .object({
    frenteId: idUuidSchema,
    valorMensal: dinheiroPositivo,
    vigenteDesde: dataIsoSchema,
  })
  .strict();

export const iniciarCronometroTempoEntradaSchema = z
  .object({
    frenteId: idUuidSchema,
  })
  .strict();

export const idLancamentoTempoEntradaSchema = z
  .object({
    id: idUuidSchema,
  })
  .strict();

/** Ou (hora início/fim) ou (duração direta) - "ambos os jeitos são livres,
 * duração pura sem hora nenhuma é permitida" (decisão explícita de
 * Vinícius). Nunca os dois ao mesmo tempo - a UI mostra um jeito por vez. */
const tempoManualEntradaSchema = z.discriminatedUnion("modo", [
  z.object({ modo: z.literal("horario"), horaInicio: horaSchema, horaFim: horaSchema }).strict(),
  z.object({ modo: z.literal("duracao"), duracaoMinutos: z.number().int().min(1).max(1440) }).strict(),
]);

export const lancamentoTempoManualEntradaSchema = z
  .object({
    frenteId: idUuidSchema,
    data: dataIsoSchema,
    tempo: tempoManualEntradaSchema,
    tipoTrabalho: tipoTrabalhoTempoSchema,
    observacao: texto(2_000),
  })
  .strict();

// Não deriva de `lancamentoTempoManualEntradaSchema` via `.and()`: intersectar
// dois schemas `.strict()` faz cada lado rejeitar a chave que só existe no
// outro (`id` não existe no schema de criação) - schema próprio, mesmo shape
// + `id`, evita esse problema.
export const editarLancamentoTempoEntradaSchema = z
  .object({
    id: idUuidSchema,
    frenteId: idUuidSchema,
    data: dataIsoSchema,
    tempo: tempoManualEntradaSchema,
    tipoTrabalho: tipoTrabalhoTempoSchema,
    observacao: texto(2_000),
  })
  .strict();

// ── Agenda (módulo pessoal) ────────────────────────────────────────────────

const situacaoItemAgendaSchema = z.enum(["pendente", "feita", "nao_feita", "adiada"]);

export const tarefaAgendaEntradaSchema = z
  .object({
    data: dataIsoSchema,
    titulo: textoObrigatorio(200),
    detalhe: texto(2_000),
    prioridade: z.boolean(),
    rotinaId: idUuidSchema.nullable(),
  })
  .strict();

// Mesmo motivo do `editarLancamentoTempoEntradaSchema`: schema próprio em vez
// de intersecção, porque dois `.strict()` cruzados rejeitam a chave do outro.
export const editarTarefaAgendaEntradaSchema = z
  .object({
    id: idUuidSchema,
    data: dataIsoSchema,
    titulo: textoObrigatorio(200),
    detalhe: texto(2_000),
    prioridade: z.boolean(),
    rotinaId: idUuidSchema.nullable(),
  })
  .strict();

export const situacaoTarefaAgendaEntradaSchema = z
  .object({ id: idUuidSchema, situacao: situacaoItemAgendaSchema })
  .strict();

export const idTarefaAgendaEntradaSchema = z.object({ id: idUuidSchema }).strict();

export const execucaoRotinaAgendaEntradaSchema = z
  .object({
    data: dataIsoSchema,
    rotinaId: idUuidSchema,
    situacao: situacaoItemAgendaSchema,
  })
  .strict();

// ── Financeiro Gerencial V1 completa (22/09) ────────────────────────────────

const percentualSchema = z.number().finite().min(0).max(100);

export const parametrosProvisaoEntradaSchema = z
  .object({
    vigenteDesde: competenciaMensalSchema,
    percentualFerias: percentualSchema,
    percentualAdicionalTerco: percentualSchema,
    percentualEncargosFerias: percentualSchema,
    percentualDecimoTerceiro: percentualSchema,
    percentualEncargosDecimoTerceiro: percentualSchema,
    percentualMultaFgts: percentualSchema,
  })
  .strict();

export const tipoProvisaoSchema = z.enum(["ferias", "decimo_terceiro", "multa_fgts"]);

export const reversaoProvisaoEntradaSchema = z
  .object({
    tipo: tipoProvisaoSchema,
    competencia: competenciaMensalSchema,
    valor: z.number().finite().positive().max(LIMITE_DINHEIRO),
    motivo: z.string().trim().min(3).max(300),
  })
  .strict();

export const excluirReversaoProvisaoEntradaSchema = z.object({ id: idUuidSchema }).strict();

export const fechamentoMensalEntradaSchema = z
  .object({
    competencia: competenciaMensalSchema,
    fechado: z.boolean(),
    motivo: z.string().trim().max(300),
  })
  .strict()
  .refine((v) => v.fechado || v.motivo.length >= 3, { path: ["motivo"] });

export const encerrarRecorrenciaEntradaSchema = z
  .object({
    id: idUuidSchema,
    aPartirDe: dataIsoSchema,
  })
  .strict();

export const listarBaixasParcelaEntradaSchema = z.object({ parcelaId: idUuidSchema }).strict();

// --- Gestão de Clientes (Escritório > Clientes) ------------------------------
// Os ids de acompanhamento chegam da tela, mas nunca decidem acesso: o RLS
// (só master) e a busca por id no banco são a barreira. Organização nunca vem
// solta de formulário - só no "Iniciar acompanhamento", conferida no banco.

const idClienteSchema = z.string().uuid();
const dataOuNull = dataIsoSchema.nullable();
const etapaSchema = z.enum(["venda", "ativacao", "onboarding", "mapeia", "estrutura", "garante", "acompanha", "continuidade"]);
const responsavelSchema = z.enum(["vinicius", "vini", "eliandro", "cliente"]);

export const iniciarAcompanhamentoSchema = z.object({ organizacaoId: identificador }).strict();

export const visaoGeralClienteSchema = z
  .object({
    acompanhamentoId: idClienteSchema,
    objetivoContratado: texto(500),
    metaPrincipal: texto(500),
    saude: z.enum(["nao_avaliada", "boa", "atencao", "critica"]),
    prioridades: z.array(textoObrigatorio(200)).max(3),
    proximoMarco: texto(300),
    proximoMarcoData: dataOuNull,
    pessoas: z.array(z.object({ nome: textoObrigatorio(80), papel: texto(80) }).strict()).max(20),
    termoCalendario: texto(80),
    cadenciaReunioes: texto(200),
  })
  .strict();

export const etapaClienteSchema = z
  .object({
    acompanhamentoId: idClienteSchema,
    etapa: etapaSchema,
    responsavel: responsavelSchema,
    prazo: dataOuNull,
    situacao: z.enum(["nao_iniciada", "em_andamento", "concluida", "bloqueada"]),
    evidencia: texto(1000),
    pendencia: texto(1000),
    criterioConclusao: texto(1000),
    checklist: z.array(z.object({ texto: textoObrigatorio(200), feito: z.boolean() }).strict()).max(30),
    tornarAtual: z.boolean(),
  })
  .strict();

export const onboardingClienteSchema = z
  .object({
    acompanhamentoId: idClienteSchema,
    id: idClienteSchema.nullable(),
    bloco: z.enum(["empresarial", "financeiro", "operacional"]),
    item: textoObrigatorio(200),
    resposta: texto(1000),
    situacao: z.enum(["confirmado", "informado", "pendente", "nao_se_aplica", "precisa_decisao"]),
  })
  .strict();

export const itemClienteSchema = z
  .object({
    acompanhamentoId: idClienteSchema,
    id: idClienteSchema.nullable(),
    reuniaoId: idClienteSchema.nullable(),
    tipo: z.enum(["tarefa", "decisao", "fato", "pergunta", "risco"]),
    texto: textoObrigatorio(1000),
    responsavel: responsavelSchema.nullable(),
    prazo: dataOuNull,
    situacao: z.enum(["aberta", "concluida", "cancelada"]),
  })
  .strict()
  .refine((v) => v.tipo !== "tarefa" || v.responsavel !== null, { path: ["responsavel"] });

export const abrirReuniaoSchema = z
  .object({ acompanhamentoId: idClienteSchema, data: dataIsoSchema, titulo: textoObrigatorio(200) })
  .strict();

export const fecharReuniaoSchema = z
  .object({
    acompanhamentoId: idClienteSchema,
    reuniaoId: idClienteSchema,
    resumo: texto(4000),
    pautaProxima: texto(4000),
    /** Índices do checklist da etapa atual marcados como feitos na reunião. */
    checklistFeitos: z.array(z.number().int().min(0).max(29)).max(30),
  })
  .strict();

export const diagnosticoClienteSchema = z
  .object({
    acompanhamentoId: idClienteSchema,
    dimensao: z.enum(["financeiro", "cardapio", "operacional", "mercado", "marketing"]),
    situacao: z.enum(["nao_iniciado", "em_andamento", "concluido"]),
    resumo: texto(2000),
  })
  .strict();

export const indicadorClienteSchema = z
  .object({
    acompanhamentoId: idClienteSchema,
    id: idClienteSchema.nullable(),
    nome: textoObrigatorio(120),
    valor: textoObrigatorio(60),
    referencia: texto(40),
    fonte: texto(200),
  })
  .strict();

export const linkClienteSchema = z
  .object({
    acompanhamentoId: idClienteSchema,
    id: idClienteSchema.nullable(),
    tipo: z.enum(["documento", "acesso"]),
    titulo: textoObrigatorio(160),
    url: texto(500).refine((v) => v === "" || /^https:\/\/\S+$/.test(v)),
    observacao: texto(500),
  })
  .strict();

export const excluirRegistroClienteSchema = z
  .object({ acompanhamentoId: idClienteSchema, id: idClienteSchema })
  .strict();

// --- Comercial (Escritório > Comercial) --------------------------------------
// O id do lead chega da tela, mas nunca decide acesso: RLS (só master) e a RPC
// `zh_leads_atualizar` conferem. Organização do "Virou cliente" é conferida no banco.
const etapaComercialSchema = z.enum([
  "comecar_a_seguir", "mandar_primeira_mensagem", "abordado", "respondeu", "link_enviado", "preencheu_formulario", "comprou_livro",
  "comprou_raio_x", "comprou_diagnostico", "comprou_app", "em_acompanhamento", "reuniao_diagnostico", "consultoria_fechada",
]);
export const acaoLeadSchema = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("etapa"), leadId: idUuidSchema, paraEtapa: etapaComercialSchema }).strict(),
  z.object({ acao: z.literal("perdido"), leadId: idUuidSchema, motivo: texto(300, 3) }).strict(),
  z.object({ acao: z.literal("proxima_acao"), leadId: idUuidSchema, texto: texto(300), data: dataIsoSchema.nullable() }).strict(),
  z.object({ acao: z.literal("nota"), leadId: idUuidSchema, texto: textoObrigatorio(1000) }).strict(),
  z.object({ acao: z.literal("virou_cliente"), leadId: idUuidSchema, organizacaoId: identificador }).strict(),
]);

// Novo lead (prospecção pelo Instagram): basta o @ ou o WhatsApp. A RPC
// `zh_leads_criar` normaliza os dois, confere formato e não deixa duplicar.
const inteiroOuNull = z.number().int().min(0).max(LIMITE_QUANTIDADE).nullable();
export const novoLeadSchema = z
  .object({
    nome: texto(80),
    negocio: texto(80),
    instagram: texto(200),
    whatsapp: texto(30),
    origem: z.enum(["instagram", "whatsapp", "ligacao", "site", "indicacao", "teste", "prospeccao_fria", "reforma", "outra"]),
    cidadeBairro: texto(120),
    seguidores: inteiroOuNull,
    ultimoPostEm: dataIsoSchema.nullable(),
    notaGoogle: z.number().finite().min(0).max(5).nullable(),
    avaliacoesGoogle: inteiroOuNull,
    vendeDelivery: z.enum(["", "ifood", "proprio", "nao"]),
  })
  .strict()
  .refine((v) => v.instagram !== "" || v.whatsapp !== "", { message: "Informe o Instagram ou o WhatsApp." });

export function validarEntrada<T>(schema: z.ZodType<T>, entrada: unknown): T {
  const resultado = schema.safeParse(entrada);
  if (resultado.success) return resultado.data;

  const campo = resultado.error.issues[0]?.path.join(".");
  throw new ErroPublico(campo ? `Campo invalido: ${campo}` : "Dados invalidos");
}
