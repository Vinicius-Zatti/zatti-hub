export type TipoContaFinanceira = "banco" | "caixa" | "carteira_digital" | "cartao_credito";

export type ContaFinanceira = {
  id: string;
  nome: string;
  tipo: TipoContaFinanceira;
  saldoInicial: number;
  dataSaldoInicial: string;
  ativo: boolean;
  /** Identificação bancária opcional: a Conciliação confere o extrato por ela. */
  bancoCodigo?: string | null;
  agencia?: string | null;
  numeroConta?: string | null;
  /** Só no cartão de crédito: dia do mês em que a fatura fecha e em que vence. */
  diaFechamento?: number | null;
  diaVencimento?: number | null;
  /** Só no cartão de crédito: conta que costuma pagar a fatura (padrão do pagamento). */
  contaPagadoraId?: string | null;
};

/** Só pro cartão de Conta Financeira (`listarContasFinanceirasComSaldos`) -
 * `saldoAtual` soma as baixas já realizadas nessa conta, `saldoProjetado`
 * soma também o saldo em aberto das parcelas atribuídas a ela. Parcela sem
 * conta definida (lançamento sem conta financeira) nunca entra na
 * projeção de conta nenhuma. */
export type ContaFinanceiraComSaldos = ContaFinanceira & {
  saldoAtual: number;
  saldoProjetado: number;
};

export type NivelCategoria = "grupo_principal" | "grupo" | "subgrupo" | "conta";

/** Liga cada conta-folha ao bucket certo do cálculo (DRE/CMV/provisões) -
 * nunca decidido por nome de texto. As 3 contas de CMO com sufixo de
 * provisão (`cmo_ferias`/`cmo_decimo_terceiro`/`cmo_multa_fgts`) só recebem
 * valor do motor de Provisões (Fase 6), nunca de lançamento manual - ver
 * `PAPEIS_DRE_SOMENTE_PROVISAO`. */
export type PapelDre =
  | "receita"
  | "deducao_receita"
  | "custo_venda_variavel"
  | "cmc_mercadorias"
  | "cmc_embalagens"
  | "cmo"
  | "cmo_ferias"
  | "cmo_decimo_terceiro"
  | "cmo_multa_fgts"
  | "custo_ocupacao"
  | "custo_administrativo"
  | "custo_comercial"
  | "custo_venda_fixo"
  | "saida_nao_operacional";

export const PAPEIS_DRE_SOMENTE_PROVISAO: readonly PapelDre[] = [
  "cmo_ferias",
  "cmo_decimo_terceiro",
  "cmo_multa_fgts",
];

export type CategoriaFinanceira = {
  id: string;
  parentId: string | null;
  nivel: NivelCategoria;
  papelDre: PapelDre | null;
  nome: string;
  codigoSistema: string | null;
  padrao: boolean;
  ordem: number;
  arquivado: boolean;
};

export type NoArvoreCategoria = CategoriaFinanceira & { filhos: NoArvoreCategoria[] };

export type TipoLancamento = "receita" | "despesa";
export type StatusParcela = "aberto" | "parcial" | "quitado" | "cancelado";

export type Parcela = {
  id: string;
  lancamentoId: string;
  numero: number;
  totalParcelas: number;
  valor: number;
  dataPrevista: string;
  contaFinanceiraId: string | null;
  status: StatusParcela;
  valorBaixado: number;
  /** Vencimento da nota (1, 2...) quando a parcela é de nota: junta os Plano de Contas da mesma
   * nota numa linha só em Despesas/Receitas (03/12/2026). Só leitura. */
  vencimentoDocumento?: number | null;
};

export type TipoBaixa = "baixa" | "estorno";

export type Baixa = {
  id: string;
  parcelaId: string;
  tipo: TipoBaixa;
  estornoDeBaixaId: string | null;
  contaFinanceiraId: string;
  valor: number;
  data: string;
  observacao: string;
  criadoPorNome: string;
  criadoEm: string;
};

/** `freelancer` (22/11/2026) = diária conferida no módulo Freelancers (despesa na conta
 * Freelancers, criada pelo servidor). Entra no caixa e na DRE como um lançamento comum.
 * `liquidacao_provisao` = guia paga contra uma das 3 contas de provisão
 * (Férias, 13º salário, Provisão de multa do FGTS): entra no caixa pelas
 * parcelas/baixas, reduz o saldo da provisão e nunca entra na DRE (ver
 * `provisoes.ts`). O servidor decide a origem pela conta escolhida. */
export type OrigemLancamento = "comum" | "recorrencia" | "liquidacao_provisao" | "freelancer";

export type Lancamento = {
  id: string;
  tipo: TipoLancamento;
  categoriaId: string;
  categoriaNome: string;
  descricao: string;
  dataCompetencia: string;
  contaFinanceiraId: string | null;
  observacao: string;
  origem: OrigemLancamento;
  recorrenciaId: string | null;
  criadoPorNome: string;
  criadoEm: string;
  parcelas: Parcela[];
  /** Nota (fin_documentos) a que o lançamento pertence: editar abre a nota inteira (01/12/2026). */
  documentoId?: string | null;
  documentoNumero?: string | null;
  contraparteId?: string | null;
  contraparteNome?: string | null;
  contraparteDocumento?: string | null;
};

/** Uma linha manual do formulário de lançamento (Receita/Despesa) - "Vencimento
 * e Valor", sem número de parcelas perguntado: 1 linha = à vista, 2+ linhas =
 * parcelado, cada uma com data e valor próprios (ver item 6 da correção de
 * 25/08). */
export type ParcelaManualEntrada = {
  valor: number;
  dataPrevista: string;
};

/** Controle manual mensal de estoque + Receita de Vendas de Produtos
 * (`fin_estoque_mensal`) - vive na seção "Dados Complementares da DRE", nunca
 * integra com o módulo de Estoque (contagem/produtos) já existente.
 * `competencia` sempre dia 1 do mês ("AAAA-MM-01"). Os 4 campos de estoque
 * entram na fórmula do CMV em R$; `receitaVendasProdutos` nunca entra nessa
 * fórmula nem soma na Receita Operacional Bruta - serve só de denominador do
 * % CMV. */
export type EstoqueMensal = {
  id: string;
  competencia: string;
  receitaVendasProdutos: number;
  estoqueInicialMercadorias: number;
  estoqueInicialEmbalagens: number;
  estoqueFinalMercadorias: number;
  estoqueFinalEmbalagens: number;
  criadoPorNome: string;
  atualizadoEm: string;
};

/** As 6 categorias fixas de "Saídas de Produtos sem Receita" - dado
 * exclusivamente gerencial (`fin_saidas_sem_receita`): nunca soma Receita,
 * nunca altera o CMV, nunca duplica custo. Só explica consumo de estoque sem
 * venda associada (ex: CMV alto num mês com muita cortesia/perda). */
export type TipoSaidaSemReceita =
  | "bonificacao_cortesia"
  | "fidelidade"
  | "doacao"
  | "marketing_degustacao"
  | "consumo_interno"
  | "perda_desperdicio";

export type SaidaSemReceita = {
  id: string;
  competencia: string;
  tipo: TipoSaidaSemReceita;
  valor: number;
  criadoPorNome: string;
  atualizadoEm: string;
};

/** Template que gera lançamento/parcela futuros de verdade (`fin_recorrencias`,
 * migração `20260825090000_...sql`) - nunca "pra sempre": sempre termina numa
 * data ou depois de N ocorrências. */
export type Recorrencia = {
  id: string;
  tipo: TipoLancamento;
  categoriaId: string;
  categoriaNome: string;
  descricao: string;
  valor: number;
  diaVencimento: number;
  dataInicio: string;
  dataFim: string | null;
  quantidadeOcorrencias: number | null;
  ativa: boolean;
  criadoEm: string;
  /** Rateio em 2+ Plano de Contas (01/12/2026); null = só `categoriaId`. */
  rateio?: { categoriaId: string; percentual: number }[] | null;
};

// ── V1 completa (22/09): Provisões, Fechamento, Caixa ─────────────────────

/** Os 3 baldes de provisão - cada um é uma das 3 contas de CMO só-de-provisão
 * (`PAPEIS_DRE_SOMENTE_PROVISAO`). */
export type TipoProvisao = "ferias" | "decimo_terceiro" | "multa_fgts";

export const PAPEL_POR_TIPO_PROVISAO: Record<TipoProvisao, PapelDre> = {
  ferias: "cmo_ferias",
  decimo_terceiro: "cmo_decimo_terceiro",
  multa_fgts: "cmo_multa_fgts",
};

/** Percentuais em % (8.333333 = 8,333333%). Histórico = as próprias linhas
 * (`fin_provisoes_parametros`, só insert). */
export type ParametrosProvisao = {
  percentualFerias: number;
  percentualAdicionalTerco: number;
  percentualEncargosFerias: number;
  percentualDecimoTerceiro: number;
  percentualEncargosDecimoTerceiro: number;
  percentualMultaFgts: number;
};

export type ParametrosProvisaoRegistro = ParametrosProvisao & {
  id: string;
  vigenteDesde: string;
  criadoPorNome: string;
  criadoEm: string;
};

export type ReversaoProvisao = {
  id: string;
  tipo: TipoProvisao;
  competencia: string;
  valor: number;
  motivo: string;
  criadoPorNome: string;
  criadoEm: string;
};

export type FechamentoMensal = {
  competencia: string;
  fechado: boolean;
  motivoReabertura: string;
  atualizadoPorNome: string;
  atualizadoEm: string;
};

export type RegistroAuditoria = {
  id: string;
  criadoEm: string;
  acao: string;
  entidade: string;
  entidadeId: string;
  autor: string;
  dadosAntigos: Record<string, unknown> | null;
  dadosNovos: Record<string, unknown> | null;
};

/** Lançamento no mínimo que DRE, Provisões, Fluxo e DFC precisam - carregado
 * inteiro da unidade por `carregarBaseFinanceira` (paginado, sem teto de
 * 1000 linhas). */
export type LancamentoBase = Pick<Lancamento, "id" | "tipo" | "categoriaId" | "descricao" | "dataCompetencia" | "origem" | "recorrenciaId"> & {
  parcelas: Pick<Parcela, "id" | "valor" | "dataPrevista" | "contaFinanceiraId" | "status" | "numero" | "totalParcelas">[];
};

export type BaixaBase = Pick<Baixa, "id" | "parcelaId" | "tipo" | "contaFinanceiraId" | "valor" | "data">;

/** Financeiro V2 (11/10/2026): transferência entre contas próprias (não cancelada). Fica fora da
 * DRE e da DFC; no caixa só aparece quando se olha uma conta específica (no total se anula). */
export type TransferenciaBase = { id: string; contaOrigemId: string; contaDestinoId: string; valor: number; data: string };

export type RecorrenciaResumo = Recorrencia & { ocorrencias: number; ocorrenciasEmAberto: number };
