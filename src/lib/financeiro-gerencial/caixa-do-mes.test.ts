import { describe, expect, it } from "vitest";
import { aberturasDasContas, montarMovimentosCaixa } from "./caixa";
import { ehContaDeAporte, montarCaixaDosMeses, type CaixaDoMes } from "./caixa-do-mes";
import { calcularDre, lancamentosDaDre } from "./dre";
import { montarDreAnual } from "./dre-anual";
import { somarValores } from "./parcelas";
import { montarDfcAnual } from "./relatorios-caixa";
import type { BaixaBase, CategoriaFinanceira, ContaFinanceira, EstoqueMensal, LancamentoBase, TransferenciaBase } from "./tipos";

function categoria(over: Partial<CategoriaFinanceira> & { id: string }): CategoriaFinanceira {
  return { parentId: null, nivel: "conta", papelDre: null, nome: over.id, codigoSistema: null, padrao: true, ordem: 1, arquivado: false, ...over };
}
const CATEGORIAS = [
  categoria({ id: "venda", papelDre: "receita" }),
  categoria({ id: "compra", papelDre: "cmc_mercadorias" }),
  categoria({ id: "folha", papelDre: "cmo" }),
  categoria({ id: "decimo", papelDre: "cmo_decimo_terceiro" }),
  categoria({ id: "divida", papelDre: "saida_nao_operacional" }),
];
const HOJE = "2027-01-01";

function conta(id: string, nome: string, over: Partial<ContaFinanceira> = {}): ContaFinanceira {
  return { id, nome, tipo: "banco", saldoInicial: 0, dataSaldoInicial: "2026-10-01", ativo: true, ...over };
}

/** Cada parcela: valor, vencimento e as baixas [valor, data, conta]. */
type ParcelaTeste = { valor: number; vence: string; cancelada?: boolean; baixas?: [number, string, string?][] };
function montar(itens: { categoriaId: string; competencia: string; origem?: LancamentoBase["origem"]; parcelas: ParcelaTeste[] }[]) {
  const baixas: BaixaBase[] = [];
  const lancamentos: LancamentoBase[] = itens.map((item, i) => ({
    id: `l${i}`,
    tipo: item.categoriaId === "venda" ? "receita" : "despesa",
    categoriaId: item.categoriaId,
    descricao: "teste",
    dataCompetencia: item.competencia,
    origem: item.origem ?? "comum",
    recorrenciaId: null,
    parcelas: item.parcelas.map((p, n) => {
      const id = `l${i}p${n}`;
      for (const [valor, data, contaId] of p.baixas ?? [])
        baixas.push({ id: `b${baixas.length}`, parcelaId: id, tipo: valor < 0 ? "estorno" : "baixa", contaFinanceiraId: contaId ?? "bb", valor: Math.abs(valor), data });
      return { id, valor: p.valor, dataPrevista: p.vence, contaFinanceiraId: null, status: p.cancelada ? "cancelado" : "aberto", numero: n + 1, totalParcelas: item.parcelas.length };
    }),
  }));
  return { lancamentos, baixas };
}

function calcular(params: {
  lancamentos: LancamentoBase[];
  baixas: BaixaBase[];
  contas: ContaFinanceira[];
  transferencias?: TransferenciaBase[];
  provisao?: Record<string, number>;
  estoque?: Record<string, EstoqueMensal>;
  extratoPendente?: Record<string, number> | null;
  hoje?: string;
}) {
  const { lancamentos, baixas, contas, transferencias = [], provisao = {}, estoque = {}, extratoPendente = {}, hoje = HOJE } = params;
  const dres = Array.from({ length: 12 }, (_, i) => {
    const competencia = `2026-${String(i + 1).padStart(2, "0")}`;
    return calcularDre({
      competencia,
      lancamentos: lancamentosDaDre(lancamentos),
      categorias: CATEGORIAS,
      estoqueMensal: estoque[competencia] ?? null,
      valoresProvisao: new Map([["decimo", provisao[competencia] ?? 0]]),
    });
  });
  const dre = montarDreAnual(dres, 2026, Array(12).fill(0), new Date(`${hoje}T12:00:00`), { incluirMesesFuturos: true });
  const meses = montarCaixaDosMeses({ ano: 2026, linhasDre: dre.linhas, cmvProvisorioPorMes: dre.cmvProvisorioPorMes, lancamentos, baixas, contas, categorias: CATEGORIAS, transferencias, extratoPendente, hoje });
  const dfc = montarDfcAnual({
    ano: 2026,
    movimentos: montarMovimentosCaixa({ visao: "realizado", lancamentos, baixas, contas }),
    categorias: CATEGORIAS,
    aberturas: aberturasDasContas(contas),
    divisorMedia: 12,
  });
  return { meses, dre, dfc };
}

const valor = (c: CaixaDoMes, id: string) => c.ponte.find((l) => l.id === id)?.valor;

/** Vale para qualquer mês: o caixa é o da DFC, o resultado é o da DRE e as duas contas fecham. */
function conferirQueFecha(r: ReturnType<typeof calcular>) {
  for (const c of r.meses) {
    if (!c) continue;
    expect(c.caixa).toBe(r.dfc.find((l) => l.id === "geracao_caixa")!.valoresPorMes[c.mes]);
    expect(c.resultadoEconomico).toBe(r.dre.linhas.find((l) => l.id === "resultado_economico")!.valoresPorMes[c.mes]);
    expect(somarValores([c.entrou, -c.saiu])).toBe(c.caixa);
    expect(somarValores([c.resultadoEconomico, ...c.ponte.map((l) => l.valor)])).toBe(c.caixa);
    expect(somarValores([c.caixa, ...c.aportes.map((l) => l.valor)])).toBe(c.saldoContas.variacao);
    expect(somarValores([c.saldoContas.inicio, c.saldoContas.variacao])).toBe(c.saldoContas.fim);
  }
}

describe("Caixa do mês ao lado do Resultado Econômico", () => {
  it("outubro da reunião de 29/12: resultado -46.710,99, mas no caixa faltaram 8.094,18", () => {
    const { lancamentos, baixas } = montar([
      { categoriaId: "venda", competencia: "2026-10-01", parcelas: [{ valor: 236280.48, vence: "2026-10-20", baixas: [[236280.48, "2026-10-20"]] }] },
      { categoriaId: "venda", competencia: "2026-10-31", parcelas: [{ valor: 43160.97, vence: "2026-11-03", baixas: [[43160.97, "2026-11-03"]] }] },
      {
        categoriaId: "folha",
        competencia: "2026-10-10",
        parcelas: [
          { valor: 173689.22, vence: "2026-10-10", baixas: [[173689.22, "2026-10-10"]] },
          { valor: 80362.82, vence: "2026-11-10", baixas: [[80362.82, "2026-11-10"]] },
        ],
      },
      { categoriaId: "divida", competencia: "2026-10-15", parcelas: [{ valor: 67451.76, vence: "2026-10-15", baixas: [[67451.76, "2026-10-15"]] }] },
      { categoriaId: "decimo", competencia: "2026-10-20", origem: "liquidacao_provisao", parcelas: [{ valor: 3233.68, vence: "2026-10-20", baixas: [[3233.68, "2026-10-20"]] }] },
    ]);
    const r = calcular({
      lancamentos,
      baixas,
      contas: [conta("bb", "Banco", { saldoInicial: 13494.1 }), conta("socio", "Sócio - aportes", { tipo: "caixa" })],
      transferencias: [{ id: "t", contaOrigemId: "socio", contaDestinoId: "bb", valor: 5000, data: "2026-10-16" }],
      provisao: { "2026-10": 4648.64 },
    });
    conferirQueFecha(r);
    const out = r.meses[9]!;
    expect(out).toMatchObject({ caixa: -8094.18, entrou: 236280.48, saiu: 244374.66, resultadoEconomico: -46710.99, avisos: [], semBaixas: false });
    expect(out.ponte.map((l) => [l.id, l.valor])).toEqual([
      ["nao_pagos", 80362.82],
      ["provisoes", 1414.96],
      ["nao_recebidos", -43160.97],
    ]);
    expect(out.aportes.map((l) => l.valor)).toEqual([5000]);
    expect(out.saldoContas).toEqual({ inicio: 13494.1, fim: 10399.92, variacao: -3094.18 });
  });

  it("fecha com tudo misturado: outros meses, adiantado, provisão paga, estoque, estorno, parcela cancelada e conta nova", () => {
    const { lancamentos, baixas } = montar([
      { categoriaId: "folha", competencia: "2026-10-05", parcelas: [{ valor: 100, vence: "2026-11-05", baixas: [[100, "2026-11-05"]] }] },
      { categoriaId: "folha", competencia: "2026-11-05", parcelas: [{ valor: 70, vence: "2026-10-20", baixas: [[70, "2026-10-20"]] }] },
      { categoriaId: "venda", competencia: "2026-11-02", parcelas: [{ valor: 33.33, vence: "2026-10-30", baixas: [[33.33, "2026-10-30"]] }] },
      { categoriaId: "venda", competencia: "2026-10-31", parcelas: [{ valor: 500, vence: "2026-11-03", baixas: [[500, "2026-11-03"], [-500, "2026-11-04"], [450.01, "2026-11-06"]] }] },
      { categoriaId: "decimo", competencia: "2026-11-20", origem: "liquidacao_provisao", parcelas: [{ valor: 40, vence: "2026-11-20", baixas: [[40, "2026-11-20"]] }] },
      { categoriaId: "compra", competencia: "2026-11-10", parcelas: [{ valor: 200, vence: "2026-11-10", baixas: [[120, "2026-11-10"]] }] },
      { categoriaId: "compra", competencia: "2026-11-02", parcelas: [{ valor: 15, vence: "2026-11-02", baixas: [[15, "2026-11-02", "nova"]] }] },
      { categoriaId: "folha", competencia: "2026-11-12", parcelas: [{ valor: 9, vence: "2026-11-12", cancelada: true, baixas: [[9, "2026-11-12"]] }] },
      { categoriaId: "folha", competencia: "2026-11-13", parcelas: [{ valor: 60, vence: "2026-11-13", baixas: [[60, "2026-11-13", "socio"]] }] },
    ]);
    const estoque = (over: Partial<EstoqueMensal>) => ({ estoqueInicialMercadorias: 0, estoqueInicialEmbalagens: 0, estoqueFinalMercadorias: 0, estoqueFinalEmbalagens: 0, receitaVendasProdutos: 0, ...over }) as EstoqueMensal;
    const r = calcular({
      lancamentos,
      baixas,
      contas: [conta("bb", "Banco", { saldoInicial: 1000 }), conta("nova", "Banco novo", { saldoInicial: 50, dataSaldoInicial: "2026-11-07" }), conta("socio", "Maria aporte", { tipo: "caixa" })],
      transferencias: [
        { id: "t1", contaOrigemId: "bb", contaDestinoId: "socio", valor: 25, data: "2026-11-15" },
        { id: "t2", contaOrigemId: "bb", contaDestinoId: "nova", valor: 30, data: "2026-11-03" },
      ],
      provisao: { "2026-11": 12.5 },
      estoque: { "2026-11": estoque({ estoqueInicialMercadorias: 80, estoqueFinalMercadorias: 100 }) },
    });
    conferirQueFecha(r);
    const nov = r.meses[10]!;
    expect(valor(nov, "nao_pagos")).toBe(80);
    // Provisão de 12,50 no resultado menos 40,00 pagos com a reserva.
    expect(valor(nov, "provisoes")).toBe(-27.5);
    expect(valor(nov, "nao_recebidos")).toBe(0);
    expect(valor(nov, "pagos_de_outros")).toBe(-100);
    expect(valor(nov, "recebidos_de_outros")).toBe(450.01);
    expect(valor(nov, "pagos_antes")).toBe(70);
    expect(valor(nov, "recebidos_antes")).toBe(-33.33);
    expect(valor(nov, "estoque")).toBe(-20);
    expect(valor(nov, "antes_do_saldo")).toBe(15);
    // Parcela cancelada com baixa: o dinheiro saiu, a DRE não conta. Aparece, não some.
    expect(valor(nov, "sem_explicacao")).toBe(-9);
    expect(Object.fromEntries(nov.aportes.map((l) => [l.id, l.valor]))).toEqual({ socio_voltou: -25, socio_pagou: 60, origem_outros: -30 });
  });

  it("mês sem nenhuma baixa não diz quanto sobrou; mês que não começou não tem botão", () => {
    const { lancamentos, baixas } = montar([{ categoriaId: "venda", competencia: "2026-10-05", parcelas: [{ valor: 100, vence: "2026-10-05" }] }]);
    const r = calcular({ lancamentos, baixas, contas: [conta("bb", "Banco")], hoje: "2026-11-15" });
    conferirQueFecha(r);
    expect(r.meses[9]!.semBaixas).toBe(true);
    expect(r.meses[9]!.avisos).toEqual(["1 parcela com data em outubro continua em aberto, somando R$ 100,00. Se alguma já foi paga ou recebida, falta dar baixa."]);
    expect(r.meses[10]!.avisos).toContain("O mês de novembro ainda não terminou. Este é o caixa até agora.");
    expect(r.meses[11]).toBeNull();
  });

  it("avisa extrato sem conciliar, conta parada e falha ao conferir o extrato", () => {
    const { lancamentos, baixas } = montar([{ categoriaId: "venda", competencia: "2026-11-05", parcelas: [{ valor: 100, vence: "2026-11-05", baixas: [[100, "2026-11-05"]] }] }]);
    const contas = [conta("bb", "Banco"), conta("cora", "Cora"), conta("cartao", "Cartão", { tipo: "cartao_credito" }), conta("velha", "Antiga", { ativo: false })];
    expect(calcular({ lancamentos, baixas, contas, extratoPendente: { "2026-11": 10 } }).meses[10]!.avisos).toEqual([
      "10 movimentos do extrato de novembro ainda sem conciliar.",
      "Nenhum pagamento ou recebimento lançado em novembro em: Cora. Confira se falta o extrato.",
    ]);
    expect(calcular({ lancamentos, baixas, contas: [contas[0]], extratoPendente: null }).meses[10]!.avisos).toEqual(["Não foi possível conferir se há extrato sem conciliar."]);
  });

  it("não parece completo: conta que começa no meio, baixa antes do saldo e banco só com transferência", () => {
    const { lancamentos, baixas } = montar([{ categoriaId: "venda", competencia: "2026-10-05", parcelas: [{ valor: 100, vence: "2026-10-05", baixas: [[100, "2026-10-05"]] }] }]);
    const meio = calcular({ lancamentos, baixas, contas: [conta("bb", "Banco", { dataSaldoInicial: "2026-10-15" })] }).meses[9]!;
    expect(meio.semBaixas).toBe(true);
    expect(meio.avisos).toEqual(["O que aconteceu antes do saldo inicial da conta não entra neste caixa: Banco (começa em 15/10/2026)."]);

    const parado = calcular({
      lancamentos,
      baixas,
      contas: [conta("bb", "Banco"), conta("cora", "Cora")],
      transferencias: [{ id: "t", contaOrigemId: "bb", contaDestinoId: "cora", valor: 10, data: "2026-10-09" }],
    }).meses[9]!;
    expect(parado.avisos).toEqual(["Nenhum pagamento ou recebimento lançado em outubro em: Cora. Confira se falta o extrato."]);
    expect(parado.ultimosLancamentos).toEqual([{ conta: "Banco", data: "2026-10-09" }, { conta: "Cora", data: "2026-10-09" }]);
  });

  it("estoque sem o final e venda recebida na conta do sócio têm o nome certo", () => {
    const { lancamentos, baixas } = montar([{ categoriaId: "venda", competencia: "2026-10-05", parcelas: [{ valor: 500, vence: "2026-10-05", baixas: [[500, "2026-10-05", "socio"]] }] }]);
    const estoque = { estoqueInicialMercadorias: 80, estoqueInicialEmbalagens: 0, estoqueFinalMercadorias: 0, estoqueFinalEmbalagens: 0, receitaVendasProdutos: 0 } as EstoqueMensal;
    const r = calcular({ lancamentos, baixas, contas: [conta("bb", "Banco"), conta("socio", "Sócio - aportes", { tipo: "caixa" })], estoque: { "2026-10": estoque } });
    conferirQueFecha(r);
    expect(r.meses[9]!.ponte.find((l) => l.id === "estoque")).toMatchObject({ rotulo: "Estoque inicial do mês (falta informar o estoque final)", valor: 80 });
    expect(r.meses[9]!.aportes).toMatchObject([{ id: "socio_recebeu", valor: -500 }]);
  });

  it("conta de aporte é reconhecida pelo nome", () => {
    expect(["Sergio - aportes", "Aporte Andrea"].map((nome) => ehContaDeAporte({ nome }))).toEqual([true, true]);
    expect(["Banco do Brasil", "Ingrid - adiantamentos"].map((nome) => ehContaDeAporte({ nome }))).toEqual([false, false]);
  });
});
