import { aberturasDasContas, CATEGORIA_TRANSFERENCIA, competenciaDoMes, montarMovimentosCaixa, saldoAntesDe, saldoAte } from "./caixa";
import { formatarDataBr, ultimoDiaDoMes } from "./datas";
import { MESES_POR_EXTENSO } from "./dre-avisos";
import type { LinhaDreAnual } from "./dre-anual";
import { somarValores } from "./parcelas";
import { montarDfcAnual } from "./relatorios-caixa";
import type { BaixaBase, CategoriaFinanceira, ContaFinanceira, LancamentoBase, TransferenciaBase } from "./tipos";

/** "Ver caixa" da DRE (Vinícius, 01/01/2027): ao lado do Resultado Econômico, quanto sobrou ou faltou
 * de verdade no caixa do mês e por que os dois números são diferentes.
 * Nenhuma regra nova: o caixa sai das linhas da própria DFC Realizada e o resultado, as provisões e o
 * estoque saem das linhas da própria DRE. Aqui só se explica a diferença entre um e outro. */

export type LinhaCaixaDoMes = { id: string; rotulo: string; valor: number; dica?: string };

export type CaixaDoMes = {
  /** Índice do mês (0 = janeiro). */
  mes: number;
  caixa: number;
  entrou: number;
  saiu: number;
  /** Dinheiro de sócio (contas de aporte). Positivo = entrou na casa. */
  aportes: LinhaCaixaDoMes[];
  /** Saldo das contas da casa (sem as contas de aporte): `variacao` = caixa + aportes. */
  saldoContas: { inicio: number; fim: number; variacao: number };
  /** Do resultado econômico até o caixa: a soma das linhas é sempre o caixa. */
  resultadoEconomico: number;
  ponte: LinhaCaixaDoMes[];
  /** Nenhum pagamento nem recebimento no mês: não dá para dizer quanto sobrou ou faltou. */
  semBaixas: boolean;
  /** Dia do último lançamento do mês em cada banco ou carteira: mostra extrato lançado só até a metade. */
  ultimosLancamentos: { conta: string; data: string }[];
  /** Motivos para o caixa estar incompleto. Vazio = nada pendente encontrado. */
  avisos: string[];
};

/** Extrato importado que ninguém conciliou ainda, por competência (AAAA-MM). `null` = não deu para ler. */
export type ExtratoPendente = Record<string, number> | null;

/** Conta que registra dinheiro de sócio. O cadastro não tem um campo para isso: vale o nome dado à
 * conta ("Sergio - aportes"). Conta sem "aporte" no nome entra no saldo das contas. */
export function ehContaDeAporte(conta: Pick<ContaFinanceira, "nome">): boolean {
  return /\baportes?\b/i.test(conta.nome);
}

function ehBancoAtivo(conta: ContaFinanceira): boolean {
  return conta.ativo && (conta.tipo === "banco" || conta.tipo === "carteira_digital");
}

function reais(v: number): string {
  return `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function valorDaLinha(linhas: LinhaDreAnual[], id: string, mes: number): number {
  for (const l of linhas) {
    if (l.id === id) return l.valoresPorMes[mes] ?? 0;
    const noFilho = l.filhos ? valorDaLinha(l.filhos, id, mes) : 0;
    if (noFilho !== 0) return noFilho;
  }
  return 0;
}

export function montarCaixaDosMeses(params: {
  ano: number;
  /** Linhas da DRE do ano, como estão na tela. */
  linhasDre: LinhaDreAnual[];
  /** Meses sem estoque final informado (CMV e resultado provisórios). */
  cmvProvisorioPorMes: boolean[];
  lancamentos: LancamentoBase[];
  baixas: BaixaBase[];
  contas: ContaFinanceira[];
  categorias: CategoriaFinanceira[];
  transferencias: TransferenciaBase[];
  extratoPendente: ExtratoPendente;
  /** AAAA-MM-DD no fuso de Brasília. Mês que ainda não começou vem `null`. */
  hoje: string;
}): (CaixaDoMes | null)[] {
  const { ano, linhasDre, cmvProvisorioPorMes, lancamentos, baixas, contas, categorias, transferencias, extratoPendente, hoje } = params;
  const movimentos = montarMovimentosCaixa({ visao: "realizado", lancamentos, baixas, contas });
  const dfc = montarDfcAnual({ ano, movimentos, categorias, aberturas: aberturasDasContas(contas), divisorMedia: null });
  const porConta = contas.map((conta) => ({
    conta,
    aporte: ehContaDeAporte(conta),
    aberturas: aberturasDasContas(contas, conta.id),
    movimentos: montarMovimentosCaixa({ visao: "realizado", lancamentos, baixas, contas, contaFinanceiraId: conta.id, transferencias }),
  }));
  const inicioDaConta = new Map(contas.map((c) => [c.id, c.dataSaldoInicial]));
  const baixasPorParcela = new Map<string, { data: string; valor: number; antesDoSaldo: boolean }[]>();
  for (const b of baixas) {
    const inicio = inicioDaConta.get(b.contaFinanceiraId);
    const lista = baixasPorParcela.get(b.parcelaId) ?? [];
    lista.push({ data: b.data, valor: b.tipo === "estorno" ? -b.valor : b.valor, antesDoSaldo: !!inicio && b.data < inicio });
    baixasPorParcela.set(b.parcelaId, lista);
  }

  return Array.from({ length: 12 }, (_, mes) => {
    const competencia = competenciaDoMes(ano, mes);
    const inicio = `${competencia}-01`;
    const fim = `${competencia}-${String(ultimoDiaDoMes(ano, mes)).padStart(2, "0")}`;
    if (inicio > hoje) return null;
    const noMes = (data: string) => data >= inicio && data <= fim;
    const ateOFim = `até ${formatarDataBr(fim).slice(0, 5)}`;

    const entrou = valorDaLinha(dfc, "recebimentos", mes);
    const saiu = somarValores(["pagamentos", "investimento", "financiamento"].map((id) => valorDaLinha(dfc, id, mes)));
    const caixa = valorDaLinha(dfc, "geracao_caixa", mes);

    // ── De onde veio o dinheiro: contas de aporte e saldo das outras contas ──
    const aportes: LinhaCaixaDoMes[] = [];
    const saldoInicio: number[] = [];
    const saldoFim: number[] = [];
    for (const { conta, aporte, aberturas, movimentos: daConta } of porConta) {
      if (!aporte) {
        // Conta cadastrada no meio do mês: o saldo inicial dela não é dinheiro que entrou.
        saldoInicio.push(saldoAntesDe(aberturas, daConta, inicio), ...aberturas.filter((a) => a.data > inicio && a.data <= fim).map((a) => a.valor));
        saldoFim.push(saldoAte(aberturas, daConta, fim));
        continue;
      }
      const doMes = daConta.filter((m) => noMes(m.data));
      const soma = (filtro: (m: (typeof doMes)[number]) => boolean) => -somarValores(doMes.filter(filtro).map((m) => m.valor));
      const ehTransferencia = (m: (typeof doMes)[number]) => m.categoriaId === CATEGORIA_TRANSFERENCIA;
      aportes.push(
        { id: `${conta.id}_colocou`, rotulo: `Dinheiro que veio de "${conta.nome}"`, valor: soma((m) => ehTransferencia(m) && m.valor < 0) },
        { id: `${conta.id}_voltou`, rotulo: `Dinheiro que foi para "${conta.nome}"`, valor: soma((m) => ehTransferencia(m) && m.valor > 0) },
        {
          id: `${conta.id}_pagou`,
          rotulo: `Gastos da casa pagos direto por "${conta.nome}"`,
          valor: soma((m) => !ehTransferencia(m) && m.tipo === "despesa"),
          dica: "Pagos por essa conta, sem passar pelas contas da casa.",
        },
        {
          id: `${conta.id}_recebeu`,
          rotulo: `Vendas da casa recebidas direto em "${conta.nome}"`,
          valor: soma((m) => !ehTransferencia(m) && m.tipo === "receita"),
          dica: "Entraram nessa conta, sem passar pelas contas da casa.",
        },
      );
    }
    const inicioContas = somarValores(saldoInicio);
    const fimContas = somarValores(saldoFim);
    const variacao = somarValores([fimContas, -inicioContas]);
    aportes.push({
      id: "origem_outros",
      rotulo: "Outros movimentos entre contas",
      valor: somarValores([variacao, -caixa, ...aportes.map((a) => -a.valor)]),
      dica: "Diferença que sobra quando uma transferência aparece só em uma das contas, por exemplo porque a outra foi cadastrada depois.",
    });

    // ── Por que o caixa é diferente do resultado econômico ──
    const resultadoEconomico = valorDaLinha(linhasDre, "resultado_economico", mes);
    const naoPagos: number[] = [];
    const naoRecebidos: number[] = [];
    const pagosAntes: number[] = [];
    const recebidosAntes: number[] = [];
    const pagosDeOutros: number[] = [];
    const recebidosDeOutros: number[] = [];
    const provisaoPaga: number[] = [];
    const antesDoSaldo: number[] = [];
    const vencidosSemBaixa: number[] = [];
    for (const l of lancamentos) {
      const despesa = l.tipo === "despesa";
      const liquidacao = l.origem === "liquidacao_provisao";
      const doMes = !liquidacao && l.dataCompetencia.startsWith(competencia);
      for (const p of l.parcelas) {
        const doTitulo = baixasPorParcela.get(p.id) ?? [];
        if (p.status !== "cancelado" && noMes(p.dataPrevista) && p.dataPrevista < hoje) {
          const abertoHoje = somarValores([p.valor, ...doTitulo.map((b) => -b.valor)]);
          if (abertoHoje > 0) vencidosSemBaixa.push(abertoHoje);
        }
        if (doMes) {
          if (p.status !== "cancelado") {
            (despesa ? naoPagos : naoRecebidos).push(p.valor, ...doTitulo.filter((b) => b.data <= fim).map((b) => -b.valor));
          }
          for (const b of doTitulo) {
            if (b.data < inicio) (despesa ? pagosAntes : recebidosAntes).push(b.valor);
            else if (b.data <= fim && b.antesDoSaldo) antesDoSaldo.push(despesa ? b.valor : -b.valor);
          }
          continue;
        }
        for (const b of doTitulo) {
          if (!noMes(b.data) || b.antesDoSaldo) continue;
          (liquidacao ? provisaoPaga : despesa ? pagosDeOutros : recebidosDeOutros).push(b.valor);
        }
      }
    }
    const menos = (valores: number[]) => somarValores(valores.map((v) => -v));
    const provisao = valorDaLinha(linhasDre, "cmo_provisionamento", mes);
    const provisaoPagaNoMes = somarValores(provisaoPaga);
    const ponte: LinhaCaixaDoMes[] = [
      {
        id: "nao_pagos",
        rotulo: `Gastos do mês que não tinham sido pagos ${ateOFim}`,
        valor: somarValores(naoPagos),
        dica: "Entram no resultado porque são gastos do mês, mas o dinheiro ainda não tinha saído da conta.",
      },
      {
        id: "provisoes",
        rotulo: "Provisões de férias, 13º e multa do FGTS, menos o que foi pago",
        valor: somarValores([provisao, -provisaoPagaNoMes]),
        dica: `A provisão é uma reserva no cálculo do resultado: o dinheiro só sai quando a guia é paga. No resultado do mês: ${reais(provisao)}. Pago no mês: ${reais(provisaoPagaNoMes)}.`,
      },
      {
        id: "nao_recebidos",
        rotulo: `Vendas do mês que não tinham entrado ${ateOFim}`,
        valor: menos(naoRecebidos),
        dica: "Entram no resultado porque são vendas do mês, mas o dinheiro ainda não tinha caído na conta.",
      },
      {
        id: "pagos_de_outros",
        rotulo: "Gastos de outros meses pagos neste mês",
        valor: menos(pagosDeOutros),
        dica: "Saíram da conta neste mês, mas estão no resultado de outro mês. Pagamento estornado volta a somar.",
      },
      {
        id: "recebidos_de_outros",
        rotulo: "Vendas de outros meses que entraram neste mês",
        valor: somarValores(recebidosDeOutros),
        dica: "Entraram na conta neste mês, mas estão no resultado de outro mês. Recebimento estornado desconta.",
      },
      { id: "pagos_antes", rotulo: "Gastos deste mês que já tinham sido pagos antes", valor: somarValores(pagosAntes) },
      { id: "recebidos_antes", rotulo: "Vendas deste mês que já tinham entrado antes", valor: menos(recebidosAntes) },
      {
        id: "estoque",
        rotulo: cmvProvisorioPorMes[mes] ? "Estoque inicial do mês (falta informar o estoque final)" : "Mudança no estoque",
        valor: somarValores([valorDaLinha(linhasDre, "cmv", mes), -valorDaLinha(linhasDre, "cmc", mes)]),
        dica: cmvProvisorioPorMes[mes]
          ? "Sem o estoque final, o estoque inicial inteiro entra como custo e o resultado econômico é provisório. Isso não mexe na conta."
          : "Estoque inicial menos estoque final. Muda o CMV do resultado, mas não mexe na conta.",
      },
      {
        id: "antes_do_saldo",
        rotulo: "Pagos ou recebidos antes do saldo inicial da conta",
        valor: somarValores(antesDoSaldo),
        dica: "Aconteceram antes da data do saldo inicial cadastrado na conta. Já estão dentro desse saldo, por isso a DFC não conta de novo.",
      },
    ];
    ponte.push({
      id: "sem_explicacao",
      rotulo: "Diferença ainda sem explicação",
      valor: somarValores([caixa, -resultadoEconomico, ...ponte.map((l) => -l.valor)]),
      dica: "É o que sobra depois de todas as linhas acima. Pode ser pagamento ou estorno de uma parcela cancelada. Vale conferir os lançamentos do mês.",
    });

    // ── O que pode estar faltando ──
    const nomeMes = MESES_POR_EXTENSO[mes];
    const semBaixas = !movimentos.some((m) => noMes(m.data));
    const avisos: string[] = [];
    if (hoje <= fim) avisos.push(`O mês de ${nomeMes} ainda não terminou. Este é o caixa até agora.`);
    if (vencidosSemBaixa.length > 0) {
      const n = vencidosSemBaixa.length;
      avisos.push(
        `${n} ${n === 1 ? "parcela com data" : "parcelas com data"} em ${nomeMes} ${n === 1 ? "continua" : "continuam"} em aberto, somando ${reais(somarValores(vencidosSemBaixa))}. Se alguma já foi paga ou recebida, falta dar baixa.`,
      );
    }
    const pendentes = extratoPendente?.[competencia] ?? 0;
    if (extratoPendente === null) avisos.push("Não foi possível conferir se há extrato sem conciliar.");
    if (pendentes > 0) avisos.push(`${pendentes} ${pendentes === 1 ? "movimento" : "movimentos"} do extrato de ${nomeMes} ainda sem conciliar.`);
    const paradas = porConta.filter(
      ({ conta, movimentos: daConta }) =>
        ehBancoAtivo(conta) && conta.dataSaldoInicial <= inicio && !daConta.some((m) => noMes(m.data) && m.categoriaId !== CATEGORIA_TRANSFERENCIA),
    );
    // A DFC não conta o que veio antes do saldo inicial: conta que começa no meio do mês traz só uma parte dele.
    const comecaramDepois = contas.filter(
      (c) =>
        c.dataSaldoInicial > inicio &&
        ((ehBancoAtivo(c) && c.dataSaldoInicial <= fim) || baixas.some((b) => b.contaFinanceiraId === c.id && noMes(b.data) && b.data < c.dataSaldoInicial)),
    );
    if (comecaramDepois.length > 0) {
      avisos.push(
        `O que aconteceu antes do saldo inicial da conta não entra neste caixa: ${comecaramDepois.map((c) => `${c.nome} (começa em ${formatarDataBr(c.dataSaldoInicial)})`).join(", ")}.`,
      );
    }
    if (!semBaixas && paradas.length > 0) {
      avisos.push(`Nenhum pagamento ou recebimento lançado em ${nomeMes} em: ${paradas.map((c) => c.conta.nome).join(", ")}. Confira se falta o extrato.`);
    }

    const fixas = new Set(["nao_pagos", "provisoes", "nao_recebidos"]);
    return {
      mes,
      caixa,
      entrou,
      saiu,
      aportes: aportes.filter((l) => l.valor !== 0),
      saldoContas: { inicio: inicioContas, fim: fimContas, variacao },
      resultadoEconomico,
      ponte: ponte.filter((l) => fixas.has(l.id) || l.valor !== 0),
      semBaixas,
      ultimosLancamentos: porConta
        .filter(({ conta }) => ehBancoAtivo(conta))
        .flatMap(({ conta, movimentos: daConta }) => {
          const datas = daConta.map((m) => m.data).filter(noMes).sort();
          return datas.length > 0 ? [{ conta: conta.nome, data: datas[datas.length - 1] }] : [];
        }),
      avisos,
    };
  });
}
