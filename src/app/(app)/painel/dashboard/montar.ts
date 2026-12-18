import type {
  Alerta,
  DadosAvaliacoes,
  DadosCardapio,
  DadosEstoque,
  DadosFinanceiro,
  DadosGarante,
  DadosVendas,
  Indicador,
  MedidorFichas,
  Variacao,
} from "@/components/dashboard/tipos";
import { DICAS_BLOCO_CONTAGEM } from "@/components/navegacao-v2/bloco-contagem";
import { DICAS, textoMedia, textoNps, type ResumoAvaliacoes } from "@/lib/avaliacoes/painel";
import { fichasAbaixoDaMargem, fichasComInsumoSemPreco, insumosQueSubiram } from "@/lib/cardapio-resumo";
import { NOMES_DIA_SEMANA, resumirVendasDashboard, serieAcumuladaDoMes } from "@/lib/consolidado-resumo";
import { DICA_PEDIDOS_PENDENTES, type ResumoEstoque } from "@/lib/estoque/resumo";
import { calcularMargemContribuicao } from "@/lib/fichas-tecnicas";
import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";
import { MESES_POR_EXTENSO } from "@/lib/financeiro-gerencial/dre-avisos";
import { EXPLICACAO_CALCULO } from "@/lib/financeiro-gerencial/explicacoes-dre";
import type { PainelMega } from "@/lib/financeiro-gerencial/painel-mega";
import { textoNota } from "@/lib/garante/nota";
import { DICA_CARD_GARANTE } from "@/lib/garante/planos";
import type { ConfiguracaoFinanceira, ConsolidadoVenda, FichaTecnicaResumo, Pedido } from "@/lib/types";

/** Monta os dados de cada área do Dashboard (18/12/2026). As contas são as das
 * telas de origem; aqui só textos, complementos e alertas. Área sem dado
 * devolve `undefined` e não aparece. */

export type Montado<T> = { dados: T; alertas: Alerta[] };

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const brl = (v: number | null) => (v === null ? "-" : moeda.format(v));
const pctSemSinal = (v: number | null) =>
  v === null ? "-" : v.toLocaleString("pt-BR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct = (v: number) => `${v > 0 ? "+" : ""}${pctSemSinal(v)}`;
const ddmm = (iso: string) => formatarDataBr(iso).slice(0, 5);
const nomeMes = (iso: string) => MESES_POR_EXTENSO[Number(iso.slice(5, 7)) - 1];
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const maiuscula = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

function listar(nomes: string[], max = 8): string {
  const parte = nomes.slice(0, max).join("; ");
  return nomes.length > max ? `${parte}; e mais ${nomes.length - max}.` : `${parte}.`;
}
function juntar(itens: string[]): string {
  return itens.length <= 1 ? (itens[0] ?? "") : `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`;
}

const ORIGEM_VENDAS = "Mesmo número do Dashboard de Vendas filtrado nesse período.";

// ── Vendas ───────────────────────────────────────────────────────────────

export function montarVendas(lista: ConsolidadoVenda[], hoje: string): Montado<DadosVendas> | undefined {
  const r = resumirVendasDashboard(lista, hoje);
  if (!r || (r.mes.soma.dias === 0 && r.mesAnterior.soma.dias === 0)) return undefined;
  const { mes, mesAnterior, semana, semanaAnterior } = r;
  const periodoMes = `${ddmm(mes.de)} a ${ddmm(mes.ate)}`;
  const periodoAnt = `${ddmm(mesAnterior.de)} a ${ddmm(mesAnterior.ate)}`;
  const periodoSemana = `${ddmm(semana.de)} a ${ddmm(semana.ate)}`;
  const periodoSemanaAnt = `${ddmm(semanaAnterior.de)} a ${ddmm(semanaAnterior.ate)}`;
  const totalSemana = semana.soma.faturamentoTotal;
  const variacaoSemana = semanaAnterior.soma.faturamentoTotal > 0 ? totalSemana / semanaAnterior.soma.faturamentoTotal - 1 : null;
  const folgas = r.folgas.map((i) => NOMES_DIA_SEMANA[i]);
  const textoFolga = folgas.length
    ? ` Não entra ${juntar(folgas)}: a loja não lançou nenhum dia assim nas últimas 8 semanas, então conta como folga.`
    : "";
  const mesNome = nomeMes(mes.de);
  const anteriorNome = nomeMes(mesAnterior.de);
  const datasSem = r.diasSemLancamento.map(ddmm);

  const variacaoMes: Variacao | null =
    r.variacao === null
      ? null
      : {
          texto: `${pct(r.variacao)} vs. ${anteriorNome}`,
          sobe: r.variacao >= 0,
          dica: `Faturamento de ${periodoMes} (${brl(mes.soma.faturamentoTotal)}) dividido pelo de ${periodoAnt} (${brl(mesAnterior.soma.faturamentoTotal)}), menos 1. Mesmos dias do mês, não o mês inteiro.`,
        };

  const canais = (
    [
      ["Salão", "salao", semana.soma.salao],
      ["Delivery próprio", "deliveryProprio", semana.soma.deliveryProprio],
      ["iFood", "ifood", semana.soma.ifood],
      ["99Food", "food99", semana.soma.food99],
    ] as const
  ).map(([nome, chave, valor]) => ({
    nome,
    chave,
    numero: valor,
    valor: brl(valor),
    pct: totalSemana > 0 ? pctSemSinal(valor / totalSemana) : "-",
    dica: `Soma do ${nome} lançado no Consolidado de vendas de ${periodoSemana}. A porcentagem é esse valor dividido pelo faturamento total dos mesmos 7 dias (${brl(totalSemana)}). ${ORIGEM_VENDAS}`,
  }));

  const dicaDias =
    (datasSem.length ? `Dias de ${periodoMes} sem venda lançada: ${listar(datasSem, 31)}` : `Todos os dias de ${periodoMes} têm venda lançada.`) +
    textoFolga;

  const alertas: Alerta[] = datasSem.length
    ? [
        {
          texto: plural(datasSem.length, "dia sem lançamento", "dias sem lançamento"),
          area: `Vendas: ${juntar(datasSem.slice(0, 4))}${datasSem.length > 4 ? "..." : ""}`,
          href: "/financeiro/consolidado",
        },
      ]
    : [];

  return {
    alertas,
    dados: {
      contexto: `Consolidado de vendas, ${periodoMes} (hoje ainda não fechou)`,
      faturamento: {
        rotulo: "Faturamento do mês",
        valor: brl(mes.soma.faturamentoTotal),
        dica: `Faturamento total (Salão + Delivery próprio + iFood + 99Food) lançado de ${periodoMes}, ${mes.soma.dias} dias com lançamento. Hoje fica de fora porque o dia ainda não fechou. ${ORIGEM_VENDAS}`,
      },
      variacaoMes,
      notaAnterior: mesAnterior.soma.dias > 0 ? `${maiuscula(anteriorNome)} nos mesmos dias: ${brl(mesAnterior.soma.faturamentoTotal)}` : null,
      nomeMes: mesNome,
      nomeMesAnterior: anteriorNome,
      mesAbrev: mes.de.slice(5, 7),
      serie: serieAcumuladaDoMes(lista, r),
      semana: {
        rotulo: "Últimos 7 dias por canal",
        valor: brl(totalSemana),
        dica: `Faturamento total lançado de ${periodoSemana} (os 7 dias até ontem). ${ORIGEM_VENDAS}`,
        variacao:
          variacaoSemana === null
            ? null
            : {
                texto: `${pct(variacaoSemana)} contra os 7 dias anteriores`,
                sobe: variacaoSemana >= 0,
                dica: `Faturamento de ${periodoSemana} (${brl(totalSemana)}) dividido pelo de ${periodoSemanaAnt} (${brl(semanaAnterior.soma.faturamentoTotal)}), menos 1.`,
              },
        canais,
      },
      diasSemLancamento: datasSem.length
        ? { titulo: `${plural(datasSem.length, "dia sem lançamento", "dias sem lançamento")} no mês:`, datas: juntar(datasSem) + ".", dica: dicaDias }
        : null,
    },
  };
}

// ── Financeiro ───────────────────────────────────────────────────────────

export type PainelRecente = {
  painel: PainelMega;
  ano: number;
  mes: number;
  mesAtual: boolean;
  cmvValor: number | null;
  faturamentoAnterior: number | null;
  mesAnterior: number;
};

export function montarFinanceiro(r: PainelRecente, hoje: string): Montado<DadosFinanceiro> {
  const { painel: p, ano, mes, mesAtual, cmvValor, faturamentoAnterior, mesAnterior } = r;
  const nome = MESES_POR_EXTENSO[mes - 1];
  const nomeAnterior = MESES_POR_EXTENSO[mesAnterior - 1];
  const fat = p.faturamento.valor;
  const variacao = faturamentoAnterior && faturamentoAnterior > 0 && fat !== null ? fat / faturamentoAnterior - 1 : null;
  const cmvFechado = p.cmvPercentual.percentualCmvFechado;
  const rotuloCmv = cmvFechado ? "CMV" : "CMC";
  const resultado = p.resultado.valor;
  return {
    alertas: [],
    dados: {
      contexto: `Painel M.E.G.A. de ${nome}/${ano}${cmvFechado ? "" : " (CMV provisório)"}`,
      href: mesAtual ? "/financeiro-gerencial/painel-mega" : `/financeiro-gerencial/painel-mega?mes=${ano}-${String(mes).padStart(2, "0")}`,
      rotuloLink: `Abrir Painel M.E.G.A. de ${nome}`,
      faturamento: { rotulo: `Faturamento de ${nome}`, valor: brl(fat), dica: EXPLICACAO_CALCULO.painel_faturamento },
      variacao:
        variacao === null
          ? null
          : {
              texto: `${pct(variacao)} vs. ${nomeAnterior}`,
              sobe: variacao >= 0,
              dica: `Faturamento de ${nome} na DRE dividido pelo de ${nomeAnterior} (${brl(faturamentoAnterior)}), menos 1.`,
            },
      // Mesmo % do Painel (a base dele é a receita de vendas de produtos, não o faturamento todo).
      fracaoCmv: p.cmvPercentual.valor,
      rotuloCmv:
        p.cmvPercentual.valor !== null && p.cmvPercentual.valor > 1
          ? `${rotuloCmv} ${pctSemSinal(p.cmvPercentual.valor)}: acima do faturamento`
          : `${rotuloCmv} ${pctSemSinal(p.cmvPercentual.valor)}`,
      cmv: {
        rotulo: cmvFechado ? "% CMV" : "% CMC (provisório)",
        valor: pctSemSinal(p.cmvPercentual.valor),
        complemento: cmvValor === null ? undefined : brl(Math.abs(cmvValor)),
        dica: `${EXPLICACAO_CALCULO.painel_cmv_percentual} O valor embaixo é o ${rotuloCmv} do mês em reais, na DRE. A barra acima mostra esse mesmo %.`,
      },
      resultado: {
        rotulo: "Resultado",
        valor: brl(resultado),
        complemento: p.resultado.percentual === null ? undefined : `${pctSemSinal(p.resultado.percentual)} do faturamento`,
        dica: `${EXPLICACAO_CALCULO.painel_resultado} A porcentagem embaixo é o resultado dividido pelo faturamento do mês (linha % Resultado Líquido da DRE).`,
        tom: resultado === null ? "neutro" : resultado >= 0 ? "positivo" : "negativo",
      },
      caixa: {
        rotulo: "Caixa projetado em 30 dias (a partir de hoje)",
        valor: brl(p.caixaProjetado30Dias.saldo),
        complemento: `até ${formatarDataBr(p.caixaProjetado30Dias.data)}`,
        dica: EXPLICACAO_CALCULO.painel_caixa_30,
        tom: p.caixaProjetado30Dias.saldo < 0 ? "negativo" : "neutro",
      },
      aviso: mesAtual
        ? null
        : `${maiuscula(nome)} é o último mês fechado com receita na DRE. ${maiuscula(nomeMes(hoje))} entra depois que o mês fechar e o extrato for lançado.`,
    },
  };
}

// ── Cardápio ─────────────────────────────────────────────────────────────

export function montarCardapio(params: {
  fichas: FichaTecnicaResumo[];
  configuracao: ConfiguracaoFinanceira;
  pedidos: Pedido[] | null;
}): Montado<DadosCardapio> | undefined {
  const { fichas, configuracao, pedidos } = params;
  const margem = calcularMargemContribuicao(configuracao);
  const medidores: MedidorFichas[] = [];
  const alertas: Alerta[] = [];

  const ativasVenda = fichas.filter((f) => f.camada === "VEN" && f.status === "ativa").length;
  const abaixo =
    ativasVenda > 0
      ? fichasAbaixoDaMargem(fichas, {
          margemNecessaria: margem.margemNecessaria,
          margemPontoEquilibrio: margem.margemPontoEquilibrio,
          deducoesSalao: margem.deducoesTotal,
          deducoesIfood: configuracao.comissaoIfood + configuracao.aliquotaImposto,
          deducoes99Food: configuracao.comissao99Food + configuracao.aliquotaImposto,
        })
      : null;
  if (abaixo) {
    medidores.push({
      rotulo: "Fichas abaixo da Margem Ideal",
      valor: String(abaixo.length),
      complemento: `${pctSemSinal(abaixo.length / ativasVenda)} das ${ativasVenda} fichas de venda ativas`,
      fracao: abaixo.length / ativasVenda,
      dica:
        `Fichas de venda ativas com algum canal em "Abaixo do Lucro" ou "Prejuízo" na Tabela de Precificação: preço praticado menos custo dos insumos e deduções, comparado à Margem Ideal. ` +
        (abaixo.length ? listar(abaixo.map((f) => `${f.nome} (${f.canais.join(", ")})`)) : "Nenhuma."),
      tom: abaixo.length > 0 ? "alerta" : "neutro",
    });
    if (abaixo.length)
      alertas.push({ texto: plural(abaixo.length, "ficha abaixo da Margem Ideal", "fichas abaixo da Margem Ideal"), area: "Cardápio", href: "/fichas-tecnicas/precificacao" });
  }

  const semPreco = fichasComInsumoSemPreco(fichas);
  const consideradas = fichas.filter((f) => f.status !== "inativa").length;
  if (consideradas > 0)
    medidores.push({
      rotulo: "Fichas com insumo sem preço",
      valor: String(semPreco.length),
      complemento: `${pctSemSinal(semPreco.length / consideradas)} das ${consideradas} fichas`,
      fracao: semPreco.length / consideradas,
      dica:
        `Fichas (rascunho ou ativa) com algum insumo sem preço cadastrado: o custo delas fica incompleto e a margem não fecha. ` +
        (semPreco.length ? listar(semPreco) : "Nenhuma."),
      tom: semPreco.length > 0 ? "alerta" : "neutro",
    });

  const subiram = pedidos ? insumosQueSubiram(pedidos) : null;
  if (subiram?.length)
    alertas.push({
      texto: plural(subiram.length, "insumo subiu de preço", "insumos subiram de preço"),
      area: "Cardápio: última cotação",
      href: "/estoque/pedidos/cotacoes",
      serio: true,
    });

  if (medidores.length === 0 && !subiram) return undefined;
  return {
    alertas,
    dados: {
      altas: subiram
        ? {
            indicador: {
              rotulo: "Insumos que subiram na última cotação",
              valor: String(subiram.length),
              complemento: subiram.length ? undefined : "Nenhum insumo subiu na última cotação.",
              dica: "Insumos cujo preço confirmado na cotação mais recente ficou acima do preço anterior. A lista mostra as maiores altas.",
            },
            lista: subiram.slice(0, 5).map((i) => ({ nome: i.nome, antes: brl(i.precoAntigo), depois: brl(i.precoNovo), variacao: pct(i.variacao) })),
            restantes: Math.max(0, subiram.length - 5),
          }
        : null,
      fichas: medidores,
    },
  };
}

// ── Avaliações ───────────────────────────────────────────────────────────

export function montarAvaliacoes(
  atual: ResumoAvaliacoes,
  anterior: ResumoAvaliacoes | null,
  periodo: { de: string; ate: string },
): Montado<DadosAvaliacoes> | undefined {
  if (atual.total === 0) return undefined;
  const difNps = atual.nps.nps !== null && anterior?.nps.nps != null ? atual.nps.nps - anterior.nps.nps : null;
  const { promotores, neutros, detratores } = atual.nps;
  const lado: Indicador[] = [
    {
      rotulo: "Avaliações",
      valor: String(atual.total),
      complemento: `${atual.porOrigem.salao} salão · ${atual.porOrigem.delivery} delivery · ${atual.porOrigem.app} apps`,
      dica: DICAS.total,
    },
  ];
  if (atual.pedidoCerto.total > 0)
    lado.push({
      rotulo: "Pedido certo",
      valor: `${Math.round((atual.pedidoCerto.certos / atual.pedidoCerto.total) * 100)}%`,
      complemento: `${atual.pedidoCerto.total - atual.pedidoCerto.certos} vieram errados ou faltando`,
      dica: DICAS.pedidoCerto,
    });
  lado.push({
    rotulo: "Notas baixas",
    valor: String(atual.notasBaixas),
    complemento: `${pctSemSinal(atual.notasBaixas / atual.total)} das avaliações`,
    dica: DICAS.notasBaixas,
    tom: atual.notasBaixas > 0 ? "alerta" : "neutro",
  });
  return {
    alertas: atual.notasBaixas
      ? [{ texto: plural(atual.notasBaixas, "nota baixa nas avaliações", "notas baixas nas avaliações"), area: "Avaliações: 30 dias", href: "/avaliacoes?periodo=30" }]
      : [],
    dados: {
      contexto: `Pesquisa da loja, últimos 30 dias (${formatarDataBr(periodo.de)} a ${formatarDataBr(periodo.ate)}), salão, delivery e apps`,
      nps: {
        rotulo: "NPS",
        valor: textoNps(atual.nps.nps),
        dica: `${DICAS.nps} Mesmo número da tela Avaliações em "Últimos 30 dias", todas as origens.`,
      },
      variacaoNps:
        difNps === null
          ? null
          : {
              texto: `${difNps > 0 ? "+" : ""}${difNps} ${Math.abs(difNps) === 1 ? "ponto" : "pontos"} vs. 30 dias anteriores`,
              sobe: difNps >= 0,
              dica: `NPS destes 30 dias (${atual.nps.nps}) menos o dos 30 dias anteriores (${anterior!.nps.nps}).`,
            },
      distribuicao: { promotores, neutros, detratores },
      notas: atual.medias.flatMap((m) => (m.media === null ? [] : [{ nome: m.nome, media: m.media, texto: textoMedia(m.media) }])),
      dicaNotas: `${DICAS.media} Barra âmbar quando a média fica abaixo de 4,3.`,
      lado,
    },
  };
}

// ── Estoque e Garante ────────────────────────────────────────────────────

export function montarEstoque(e: ResumoEstoque): Montado<DadosEstoque> {
  return {
    alertas: e.alertasCompra
      ? [{ texto: plural(e.alertasCompra, "item pede compra", "itens pedem compra"), area: "Estoque", href: "/estoque/visao-geral" }]
      : [],
    dados: {
      contexto: e.ultimaContagem ? `Última contagem em ${e.ultimaContagem}` : "Ainda sem contagem",
      principal: {
        rotulo: "Valor em estoque",
        valor: e.ultimaContagem ? brl(e.valorEstoque) : "-",
        complemento: e.ultimaContagem ? `${e.itensContados} itens contados em ${e.ultimaContagem}` : "Ainda sem contagem",
        dica: DICAS_BLOCO_CONTAGEM.valor,
      },
      outros: [
        {
          rotulo: "Itens que pedem compra",
          valor: String(e.alertasCompra),
          complemento: e.itensContados > 0 ? `de ${e.itensContados} itens` : undefined,
          dica: DICAS_BLOCO_CONTAGEM.compra,
          tom: e.alertasCompra > 0 ? "alerta" : "neutro",
        },
        {
          rotulo: "Pedidos aguardando receber",
          valor: String(e.pedidosPendentes),
          complemento: e.pedidosPendentes === 0 ? "nenhum em aberto" : brl(e.valorPedidosPendentes),
          dica: DICA_PEDIDOS_PENDENTES,
        },
      ],
    },
  };
}

export type ResumoGarante = { nota: number | null; atrasadosHoje: number; criticosFora: number; planosAbertos: number; planosAtrasados: number };

export function montarGarante(g: ResumoGarante, periodoNota: string): Montado<DadosGarante> {
  return {
    alertas: g.atrasadosHoje
      ? [{ texto: plural(g.atrasadosHoje, "tarefa atrasada hoje", "tarefas atrasadas hoje"), area: "Garante", href: "/garante/quadro" }]
      : [],
    dados: {
      nota: { rotulo: "Nota 7 dias", valor: textoNota(g.nota) === "-" ? "-" : `${textoNota(g.nota)} / 100`, complemento: periodoNota, dica: DICA_CARD_GARANTE.nota },
      notaNumero: g.nota,
      outros: [
        { rotulo: "Atrasados hoje", valor: String(g.atrasadosHoje), complemento: "no Quadro do dia", dica: DICA_CARD_GARANTE.atrasados, tom: g.atrasadosHoje > 0 ? "alerta" : "neutro" },
        { rotulo: "Críticos fora da meta (7 dias)", valor: String(g.criticosFora), dica: DICA_CARD_GARANTE.criticos, tom: g.criticosFora > 0 ? "alerta" : "neutro" },
        {
          rotulo: "Planos abertos",
          valor: String(g.planosAbertos),
          complemento: g.planosAtrasados > 0 ? plural(g.planosAtrasados, "atrasado", "atrasados") : "nenhum atrasado",
          dica: DICA_CARD_GARANTE.planos,
          tom: g.planosAtrasados > 0 ? "alerta" : "neutro",
        },
      ],
    },
  };
}
