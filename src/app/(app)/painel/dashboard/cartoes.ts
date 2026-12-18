import type { AreaDashboard, NumeroArea } from "@/components/navegacao-v2/dashboard-areas";
import { fichasAbaixoDaMargem, fichasComInsumoSemPreco, insumosQueSubiram } from "@/lib/cardapio-resumo";
import { NOMES_DIA_SEMANA, resumirVendasDashboard } from "@/lib/consolidado-resumo";
import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";
import { MESES_POR_EXTENSO } from "@/lib/financeiro-gerencial/dre-avisos";
import type { FichaTecnicaResumo, ConfiguracaoFinanceira, ConsolidadoVenda, Pedido } from "@/lib/types";
import { calcularMargemContribuicao } from "@/lib/fichas-tecnicas";

/** Cartões Vendas e Cardápio do Dashboard (18/12/2026): números de verdade,
 * nunca "proposta". Área sem dado devolve `undefined` e não aparece (`null`
 * no Dashboard quer dizer falha ao carregar). */

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const brl = (v: number) => moeda.format(v);
const pct = (v: number) =>
  `${v > 0 ? "+" : ""}${v.toLocaleString("pt-BR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
const pctSemSinal = (v: number) => v.toLocaleString("pt-BR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
const ddmm = (iso: string) => formatarDataBr(iso).slice(0, 5);
const nomeMes = (iso: string) => MESES_POR_EXTENSO[Number(iso.slice(5, 7)) - 1];

function listar(nomes: string[], max = 8): string {
  const parte = nomes.slice(0, max).join("; ");
  return nomes.length > max ? `${parte}; e mais ${nomes.length - max}.` : `${parte}.`;
}

const ORIGEM_VENDAS = "Mesmo número do Dashboard de Vendas filtrado nesse período.";

export function cartaoVendas(lista: ConsolidadoVenda[], hoje: string): AreaDashboard | undefined {
  const r = resumirVendasDashboard(lista, hoje);
  if (!r || (r.mes.soma.dias === 0 && r.mesAnterior.soma.dias === 0)) return undefined;
  const { mes, mesAnterior, semana, semanaAnterior } = r;
  const periodoMes = `${ddmm(mes.de)} a ${ddmm(mes.ate)}`;
  const periodoAnt = `${ddmm(mesAnterior.de)} a ${ddmm(mesAnterior.ate)}`;
  const periodoSemana = `${ddmm(semana.de)} a ${ddmm(semana.ate)}`;
  const periodoSemanaAnt = `${ddmm(semanaAnterior.de)} a ${ddmm(semanaAnterior.ate)}`;
  const variacaoSemana =
    semanaAnterior.soma.faturamentoTotal > 0 ? semana.soma.faturamentoTotal / semanaAnterior.soma.faturamentoTotal - 1 : null;
  const folgas = r.folgas.map((i) => NOMES_DIA_SEMANA[i]);
  const textoFolga = folgas.length
    ? ` Não entra ${folgas.join(", ")}: a loja não lançou nenhum dia assim nas últimas 8 semanas, então conta como folga.`
    : "";
  const totalSemana = semana.soma.faturamentoTotal;
  const canal = (rotulo: string, valor: number): NumeroArea => ({
    rotulo: `${rotulo} (7 dias)`,
    valor: brl(valor),
    complemento: totalSemana > 0 ? `${pctSemSinal(valor / totalSemana)} do faturamento dos 7 dias` : undefined,
    dica: `Soma do ${rotulo} lançado no Consolidado de vendas de ${periodoSemana}. A porcentagem é esse valor dividido pelo faturamento total dos mesmos 7 dias (${brl(totalSemana)}). ${ORIGEM_VENDAS}`,
  });

  return {
    area: "Vendas",
    icone: "financeiro",
    href: "/financeiro/consolidado/dashboard",
    rotuloLink: "Abrir Dashboard de Vendas",
    tipo: "dados",
    contexto: `Consolidado de vendas: ${nomeMes(mes.de)} até ${ddmm(mes.ate)} (hoje ainda não fechou)`,
    numeros: [
      {
        rotulo: "Faturamento do mês",
        valor: brl(mes.soma.faturamentoTotal),
        complemento: r.variacao === null ? `sem venda de ${periodoAnt} para comparar` : `${pct(r.variacao)} contra ${periodoAnt}`,
        dica:
          `Faturamento total (Salão + Delivery próprio + iFood + 99Food) lançado de ${periodoMes}, ${mes.soma.dias} dias com lançamento. Hoje fica de fora porque o dia ainda não fechou. ` +
          (r.variacao === null
            ? ""
            : `A porcentagem compara com os mesmos dias de ${nomeMes(mesAnterior.de)} (${brl(mesAnterior.soma.faturamentoTotal)}): este mês dividido pelo anterior, menos 1. `) +
          ORIGEM_VENDAS,
        alerta: r.variacao !== null && r.variacao < 0,
      },
      {
        rotulo: "Dias sem lançamento no mês",
        valor: String(r.diasSemLancamento.length),
        complemento: r.diasSemLancamento.length ? listar(r.diasSemLancamento.map(ddmm), 5).replace(/;/g, ",").replace(/\.$/, "") : folgas.length ? `${folgas.join(", ")} é folga` : undefined,
        dica:
          (r.diasSemLancamento.length
            ? `Dias de ${periodoMes} sem venda lançada: ${listar(r.diasSemLancamento.map(ddmm), 31)}`
            : `Todos os dias de ${periodoMes} têm venda lançada.`) + textoFolga,
        alerta: r.diasSemLancamento.length > 0,
      },
      {
        rotulo: "Faturamento 7 dias",
        valor: brl(totalSemana),
        complemento: variacaoSemana === null ? undefined : `${pct(variacaoSemana)} contra os 7 dias anteriores`,
        dica:
          `Faturamento total lançado de ${periodoSemana} (os 7 dias até ontem). ` +
          (variacaoSemana === null
            ? ""
            : `A porcentagem compara com ${periodoSemanaAnt} (${brl(semanaAnterior.soma.faturamentoTotal)}): estes 7 dias divididos pelos anteriores, menos 1. `) +
          ORIGEM_VENDAS,
        alerta: variacaoSemana !== null && variacaoSemana < 0,
      },
      canal("Salão", semana.soma.salao),
      canal("Delivery próprio", semana.soma.deliveryProprio),
      canal("iFood", semana.soma.ifood),
      canal("99Food", semana.soma.food99),
    ],
  };
}

export function cartaoCardapio(params: {
  fichas: FichaTecnicaResumo[];
  configuracao: ConfiguracaoFinanceira;
  pedidos: Pedido[] | null;
}): AreaDashboard | undefined {
  const { fichas, configuracao, pedidos } = params;
  const margem = calcularMargemContribuicao(configuracao);
  const numeros: NumeroArea[] = [];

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
  if (abaixo)
    numeros.push({
      rotulo: "Fichas abaixo da Margem Ideal",
      valor: String(abaixo.length),
      complemento: `${pctSemSinal(abaixo.length / ativasVenda)} das ${ativasVenda} fichas de venda ativas`,
      dica:
        `Fichas de venda ativas com algum canal em "Abaixo do Lucro" ou "Prejuízo" na Tabela de Precificação: preço praticado menos custo dos insumos e deduções, comparado à Margem Ideal. ` +
        (abaixo.length ? listar(abaixo.map((f) => `${f.nome} (${f.canais.join(", ")})`)) : "Nenhuma."),
      alerta: abaixo.length > 0,
    });

  const semPreco = fichasComInsumoSemPreco(fichas);
  const consideradas = fichas.filter((f) => f.status !== "inativa").length;
  if (consideradas > 0)
    numeros.push({
      rotulo: "Fichas com insumo sem preço",
      valor: String(semPreco.length),
      complemento: `${pctSemSinal(semPreco.length / consideradas)} das ${consideradas} fichas`,
      dica:
        `Fichas (rascunho ou ativa) com algum insumo sem preço cadastrado: o custo delas fica incompleto e a margem não fecha. ` +
        (semPreco.length ? listar(semPreco) : "Nenhuma."),
      alerta: semPreco.length > 0,
    });

  const subiram = pedidos ? insumosQueSubiram(pedidos) : null;
  if (subiram)
    numeros.push({
      rotulo: "Insumos que subiram na última cotação",
      valor: String(subiram.length),
      complemento: subiram.length ? `maior alta: ${subiram[0].nome} ${pct(subiram[0].variacao)}` : undefined,
      dica:
        `Insumos cujo preço confirmado na cotação mais recente ficou acima do preço anterior. ` +
        (subiram.length
          ? `Maiores altas: ${listar(subiram.map((i) => `${i.nome}: ${brl(i.precoAntigo)} para ${brl(i.precoNovo)} (${pct(i.variacao)})`), 5)}`
          : "Nenhum subiu."),
      alerta: subiram.length > 0,
    });

  if (numeros.length === 0) return undefined;
  return {
    area: "Cardápio",
    icone: "fichas",
    href: "/fichas-tecnicas/precificacao",
    rotuloLink: "Abrir Precificação",
    tipo: "dados",
    contexto: "Fichas técnicas, Margem Ideal e cotações",
    numeros,
  };
}
