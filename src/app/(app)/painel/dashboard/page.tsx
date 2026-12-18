import { redirect } from "next/navigation";
import { DICAS_BLOCO_CONTAGEM } from "@/components/navegacao-v2/bloco-contagem";
import { DashboardAreas, type AreaDashboard } from "@/components/navegacao-v2/dashboard-areas";
import { carregarResumoGarantePainel } from "@/app/(app)/garante/dados";
import { requireGestao, temPermissao } from "@/lib/acesso";
import { listarCategorias, listarContasFinanceiras, listarEstoqueMensal } from "@/lib/banco/financeiro-gerencial";
import { carregarBaseFinanceira, listarParametrosProvisao, listarReversoesProvisao } from "@/lib/banco/financeiro-gerencial-v1";
import { listarMetasUnidade } from "@/lib/banco/financeiro-metas";
import { DICA_PEDIDOS_PENDENTES, resumirEstoque } from "@/lib/estoque/resumo";
import { formatarDataBr, hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";
import { MESES_POR_EXTENSO } from "@/lib/financeiro-gerencial/dre-avisos";
import { montarDreAnualDaUnidade } from "@/lib/financeiro-gerencial/dre-unidade";
import { EXPLICACAO_CALCULO } from "@/lib/financeiro-gerencial/explicacoes-dre";
import { caixaProjetadoEmDias, montarPainelMega } from "@/lib/financeiro-gerencial/painel-mega";
import { DICA_CARD_GARANTE } from "@/lib/garante/planos";
import { textoNota } from "@/lib/garante/nota";
import { usaNavegacaoV2 } from "@/lib/navegacao/piloto";
import { listPedidosFeitos } from "@/lib/pedidos";
import { listInventario } from "@/lib/sheets/inventario";
import { listConsolidados } from "@/lib/consolidado-vendas";
import { somarDiasIso } from "@/lib/consolidado-resumo";
import { getConfiguracaoFinanceira, listarFichasTecnicas } from "@/lib/banco/fichas-tecnicas";
import { cartaoAvaliacoes, cartaoCardapio, cartaoVendas } from "./cartoes";
import { carregarPesquisa, carregarRespostas, lerAvaliacoesHabilitado } from "@/lib/avaliacoes/servidor";
import { inicioAnterior, intervaloPeriodo, resumir } from "@/lib/avaliacoes/painel";
import { listProdutos } from "@/lib/sheets/produtos";
import type { AcessoAtual } from "@/lib/acesso";

export const dynamic = "force-dynamic";

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function formatarMoeda(valor: number | null): string {
  return valor === null ? "-" : moeda.format(valor);
}

function formatarPercentual(valor: number | null): string {
  if (valor === null) return "-";
  return valor.toLocaleString("pt-BR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Uma área fora do ar não derruba o Dashboard: o cartão dela avisa e os outros aparecem. */
async function ouNull<T>(rotulo: string, promessa: Promise<T>): Promise<T | null> {
  try {
    return await promessa;
  } catch (erro) {
    console.error(`[dashboard] falha ao carregar ${rotulo}:`, erro);
    return null;
  }
}

async function carregarEstoque(acesso: AcessoAtual) {
  const [produtos, inventario, pedidos] = await Promise.all([
    listProdutos(acesso.spreadsheetId),
    listInventario(acesso.spreadsheetId),
    listPedidosFeitos(acesso.unidadeId),
  ]);
  return resumirEstoque(produtos, inventario, pedidos);
}

/** Exatamente o cálculo da página do Painel M.E.G.A. (`?mes=AAAA-MM`), no mês
 * mais recente cuja DRE já tem receita (18/12/2026). A receita do mês só entra
 * na DRE com o extrato, no mês seguinte: mostrar o mês aberto dava Faturamento
 * R$ 0,00 e Resultado só com despesa. Volta até 12 meses; sem receita nenhuma,
 * devolve `undefined` e o cartão não aparece. */
async function carregarPainelMegaRecente(acesso: AcessoAtual, hoje: string) {
  const [{ lancamentos: todosLancamentos, baixas }, categorias, contas, estoques, parametros, reversoes, metas] = await Promise.all([
    carregarBaseFinanceira(acesso.unidadeId),
    listarCategorias(acesso.unidadeId),
    listarContasFinanceiras(acesso.unidadeId),
    listarEstoqueMensal(acesso.unidadeId),
    listarParametrosProvisao(acesso.unidadeId),
    listarReversoesProvisao(acesso.unidadeId),
    listarMetasUnidade(acesso.unidadeId),
  ]);
  const caixaProjetado30Dias = caixaProjetadoEmDias({ hoje, dias: 30, lancamentos: todosLancamentos, baixas, contas });
  const drePorAno = new Map<number, ReturnType<typeof montarDreAnualDaUnidade>>();
  let [ano, mes] = hoje.slice(0, 7).split("-").map(Number);
  for (let volta = 0; volta < 12; volta++) {
    if (!drePorAno.has(ano))
      drePorAno.set(ano, montarDreAnualDaUnidade({ ano, todosLancamentos, categorias, estoques, parametros, reversoes }));
    const { dreAnual, receitaVendasProdutosPorMes } = drePorAno.get(ano)!;
    const painel = montarPainelMega({
      dreAnual,
      mesIndice: mes - 1,
      receitaVendasProdutosPorMes,
      metas,
      caixaProjetado30Dias,
      hoje,
      lancamentos: todosLancamentos,
      categorias,
    });
    if ((painel.faturamento.valor ?? 0) > 0) {
      // Complementos (Vinícius, 18/12): CMV em R$ e faturamento do mês anterior,
      // lidos das mesmas linhas da DRE que o Painel usa.
      const linha = (id: string, dre: typeof dreAnual, indice: number) => dre.linhas.find((l) => l.id === id)?.valoresPorMes[indice] ?? null;
      const [anoAnt, mesAnt] = mes === 1 ? [ano - 1, 12] : [ano, mes - 1];
      if (!drePorAno.has(anoAnt))
        drePorAno.set(anoAnt, montarDreAnualDaUnidade({ ano: anoAnt, todosLancamentos, categorias, estoques, parametros, reversoes }));
      const faturamentoAnterior = linha("receita_bruta", drePorAno.get(anoAnt)!.dreAnual, mesAnt - 1);
      return { painel, ano, mes, mesAtual: volta === 0, cmvValor: linha("cmv", dreAnual, mes - 1), faturamentoAnterior, mesAnterior: mesAnt };
    }
    mes -= 1;
    if (mes === 0) [ano, mes] = [ano - 1, 12];
  }
  return undefined;
}

/** Mesma barreira de `requireAvaliacoes`, sem redirecionar: módulo ligado e permissão de ver. */
async function carregarAvaliacoes(acesso: AcessoAtual) {
  if (acesso.areaInterna || !temPermissao(acesso, "avaliacoes", "ver")) return undefined;
  if (!(await lerAvaliacoesHabilitado(acesso.unidadeId))) return undefined;
  if (!(await carregarPesquisa(acesso))) return undefined;
  // Igual à tela Avaliações em "Últimos 30 dias", todas as origens.
  const { de, desdeIso } = intervaloPeriodo("30");
  const { respostas, cortado } = await carregarRespostas(acesso, inicioAnterior("30", de));
  const desde = new Date(desdeIso).getTime();
  const atual = resumir(respostas.filter((x) => new Date(x.criadoEm).getTime() >= desde));
  const anterior = cortado ? null : resumir(respostas.filter((x) => new Date(x.criadoEm).getTime() < desde));
  return cartaoAvaliacoes(atual, anterior);
}

async function carregarCardapio(acesso: AcessoAtual) {
  const [fichas, configuracao, pedidos] = await Promise.all([
    listarFichasTecnicas(acesso.unidadeId),
    getConfiguracaoFinanceira(acesso.unidadeId),
    // Cotação fora do ar não derruba o cartão: só some a linha das altas.
    listPedidosFeitos(acesso.unidadeId).catch(() => null),
  ]);
  return cartaoCardapio({ fichas, configuracao, pedidos });
}

/** Dashboard por área (Navegação V2, fase 3, 24/10/2026): aba do Início do
 * piloto, só gestão/master (`requireGestao`, que aceita os dois). Usa só
 * números que o app já calcula: Vendas (`somarConsolidados`, o do Dashboard de
 * Vendas), Financeiro (`montarPainelMega`, o do Painel M.E.G.A.), Cardápio
 * (`montarPrecosPorCanal`, o da Precificação), Estoque (`resumirEstoque`, o do
 * Painel geral) e Garante (`carregarResumoGarantePainel`). Área sem dado não
 * aparece; nada de "proposta" (Vinícius, 18/12/2026). Fora do piloto a rota
 * volta para o Painel geral. */
export default async function DashboardPage() {
  const acesso = await requireGestao();
  if (!usaNavegacaoV2(acesso)) redirect("/painel");
  const hoje = hojeIsoBrasil();
  const nomeMes = `${MESES_POR_EXTENSO[Number(hoje.slice(5, 7)) - 1]}/${hoje.slice(0, 4)}`;

  // Área com "sem acesso" nas permissões por módulo não entra no Dashboard.
  const ve = (m: keyof typeof acesso.permissoes) => acesso.permissoes[m] !== "sem_acesso";
  const [vendas, estoque, painel, cardapio, garante, avaliacoes] = await Promise.all([
    acesso.consolidadoVendasHabilitado
      ? ouNull("vendas", listConsolidados(acesso.unidadeId, { de: somarDiasIso(hoje, -70) }).then((l) => cartaoVendas(l, hoje)))
      : undefined,
    ve("estoque") ? ouNull("estoque", carregarEstoque(acesso)) : undefined,
    acesso.financeiroGerencialHabilitado && ve("financeiro") ? ouNull("financeiro", carregarPainelMegaRecente(acesso, hoje)) : undefined,
    acesso.fichasTecnicasHabilitado ? ouNull("cardápio", carregarCardapio(acesso)) : undefined,
    acesso.garanteHabilitado && ve("garante") ? ouNull("garante", carregarResumoGarantePainel(acesso)) : undefined,
    ouNull("avaliações", carregarAvaliacoes(acesso)),
  ]);

  const areas: AreaDashboard[] = [];

  const baseVendas = { area: "Vendas", icone: "financeiro" as const, href: "/financeiro/consolidado/dashboard", rotuloLink: "Abrir Dashboard de Vendas" };
  if (vendas === null) areas.push({ ...baseVendas, tipo: "erro" });
  else if (vendas) areas.push(vendas);

  const baseFinanceiro = {
    area: "Financeiro",
    icone: "financeiroGerencial" as const,
    href: "/financeiro-gerencial/painel-mega",
    rotuloLink: "Abrir Painel M.E.G.A.",
  };
  if (painel === null) areas.push({ ...baseFinanceiro, tipo: "erro" });
  else if (painel) {
    const { painel: p, ano, mes, mesAtual, cmvValor, faturamentoAnterior, mesAnterior } = painel;
    const nomeAnterior = MESES_POR_EXTENSO[mesAnterior - 1];
    const variacaoFaturamento =
      faturamentoAnterior && faturamentoAnterior > 0 && p.faturamento.valor !== null ? p.faturamento.valor / faturamentoAnterior - 1 : null;
    const sinal = (v: number) => `${v > 0 ? "+" : ""}${formatarPercentual(v)}`;
    const competencia = `${ano}-${String(mes).padStart(2, "0")}`;
    const mesDoPainel = `${MESES_POR_EXTENSO[mes - 1]}/${ano}`;
    const cmvFechado = p.cmvPercentual.percentualCmvFechado;
    areas.push({
      ...baseFinanceiro,
      href: mesAtual ? baseFinanceiro.href : `${baseFinanceiro.href}?mes=${competencia}`,
      rotuloLink: `Abrir Painel M.E.G.A. de ${MESES_POR_EXTENSO[mes - 1]}`,
      tipo: "dados",
      contexto: mesAtual
        ? `Painel M.E.G.A. de ${mesDoPainel}${cmvFechado ? "" : " (CMV provisório)"}`
        : `Painel M.E.G.A. de ${mesDoPainel}, último mês com receita na DRE. ${nomeMes.charAt(0).toUpperCase()}${nomeMes.slice(1)} entra quando o extrato do mês for lançado.`,
      // Sem cor: o Painel M.E.G.A. só colore pelo farol da meta, que fica na tela de origem.
      numeros: [
        {
          rotulo: `Faturamento de ${MESES_POR_EXTENSO[mes - 1]}`,
          valor: formatarMoeda(p.faturamento.valor),
          complemento: variacaoFaturamento === null ? undefined : `${sinal(variacaoFaturamento)} contra ${nomeAnterior}`,
          dica:
            EXPLICACAO_CALCULO.painel_faturamento +
            (variacaoFaturamento === null
              ? ""
              : ` A porcentagem compara com o faturamento de ${nomeAnterior} na DRE (${formatarMoeda(faturamentoAnterior)}): este mês dividido pelo anterior, menos 1.`),
          alerta: variacaoFaturamento !== null && variacaoFaturamento < 0,
        },
        {
          rotulo: cmvFechado ? "% CMV" : "% CMC (provisório)",
          valor: formatarPercentual(p.cmvPercentual.valor),
          complemento: cmvValor === null ? undefined : formatarMoeda(Math.abs(cmvValor)),
          dica: `${EXPLICACAO_CALCULO.painel_cmv_percentual} O valor embaixo é o ${cmvFechado ? "CMV" : "CMC"} do mês em reais, na DRE.`,
        },
        {
          rotulo: "Resultado",
          valor: formatarMoeda(p.resultado.valor),
          complemento: p.resultado.percentual === null ? undefined : `${formatarPercentual(p.resultado.percentual)} do faturamento`,
          dica: `${EXPLICACAO_CALCULO.painel_resultado} A porcentagem embaixo é o resultado dividido pelo faturamento do mês (linha % Resultado Líquido da DRE).`,
        },
        {
          rotulo: "Caixa projetado em 30 dias (a partir de hoje)",
          valor: formatarMoeda(p.caixaProjetado30Dias.saldo),
          complemento: `saldo previsto em ${formatarDataBr(p.caixaProjetado30Dias.data)}`,
          dica: EXPLICACAO_CALCULO.painel_caixa_30,
        },
      ],
    });
  }

  const baseCardapio = { area: "Cardápio", icone: "fichas" as const, href: "/fichas-tecnicas/precificacao", rotuloLink: "Abrir Precificação" };
  if (cardapio === null) areas.push({ ...baseCardapio, tipo: "erro" });
  else if (cardapio) areas.push(cardapio);

  const baseAvaliacoes = { area: "Avaliações", icone: "avaliacoes" as const, href: "/avaliacoes?periodo=30", rotuloLink: "Abrir Avaliações" };
  if (avaliacoes === null) areas.push({ ...baseAvaliacoes, tipo: "erro" });
  else if (avaliacoes) areas.push(avaliacoes);

  const baseEstoque = { area: "Estoque", icone: "estoque" as const, href: "/estoque/visao-geral", rotuloLink: "Abrir Estoque" };
  if (estoque === null) areas.push({ ...baseEstoque, tipo: "erro" });
  else if (estoque)
    areas.push({
      ...baseEstoque,
      tipo: "dados",
      contexto: estoque.ultimaContagem ? `Última contagem em ${estoque.ultimaContagem}` : "Ainda sem contagem",
      numeros: [
        {
          rotulo: "Valor em estoque",
          valor: formatarMoeda(estoque.ultimaContagem ? estoque.valorEstoque : null),
          complemento: estoque.ultimaContagem ? `${estoque.itensContados} itens contados em ${estoque.ultimaContagem}` : undefined,
          dica: DICAS_BLOCO_CONTAGEM.valor,
        },
        {
          rotulo: "Itens que pedem compra",
          valor: String(estoque.alertasCompra),
          complemento: estoque.itensContados > 0 ? `${formatarPercentual(estoque.alertasCompra / estoque.itensContados)} dos itens contados` : undefined,
          dica: DICAS_BLOCO_CONTAGEM.compra,
          alerta: estoque.alertasCompra > 0,
        },
        { rotulo: "Itens contados", valor: String(estoque.itensContados), dica: DICAS_BLOCO_CONTAGEM.itens },
        {
          rotulo: "Pedidos aguardando receber",
          valor: String(estoque.pedidosPendentes),
          complemento: estoque.pedidosPendentes === 0 ? "nenhum em aberto" : undefined,
          dica: DICA_PEDIDOS_PENDENTES,
          alerta: estoque.pedidosPendentes > 0,
        },
      ],
    });

  if (garante !== undefined) {
    const baseGarante = { area: "Garante", icone: "tarefas" as const, href: "/garante/quadro", rotuloLink: "Abrir Quadro do dia" };
    if (!garante) areas.push({ ...baseGarante, tipo: "erro" });
    else
      areas.push({
        ...baseGarante,
        tipo: "dados",
        contexto: "Rotina da unidade: últimos 7 dias e hoje",
        numeros: [
          { rotulo: "Nota 7 dias", valor: textoNota(garante.nota), dica: DICA_CARD_GARANTE.nota },
          { rotulo: "Atrasados hoje", valor: String(garante.atrasadosHoje), complemento: "no Quadro do dia", dica: DICA_CARD_GARANTE.atrasados, alerta: garante.atrasadosHoje > 0 },
          {
            rotulo: "Críticos fora da meta (7 dias)",
            valor: String(garante.criticosFora),
            dica: DICA_CARD_GARANTE.criticos,
            alerta: garante.criticosFora > 0,
          },
          {
            rotulo: "Planos abertos",
            valor: String(garante.planosAbertos),
            complemento: garante.planosAtrasados > 0 ? `${garante.planosAtrasados} atrasados` : "nenhum atrasado",
            dica: DICA_CARD_GARANTE.planos,
            alerta: garante.planosAtrasados > 0,
          },
        ],
      });
  }

  return <DashboardAreas areas={areas} mes={nomeMes} />;
}
