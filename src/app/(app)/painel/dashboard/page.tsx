import { redirect } from "next/navigation";
import { Dashboard } from "@/components/dashboard/dashboard";
import type { Alerta, Area, DadosDashboard } from "@/components/dashboard/tipos";
import { carregarResumoGarantePainel } from "@/app/(app)/garante/dados";
import { requireGestao, temPermissao } from "@/lib/acesso";
import { listarCategorias, listarContasFinanceiras, listarEstoqueMensal } from "@/lib/banco/financeiro-gerencial";
import { carregarBaseFinanceira, listarParametrosProvisao, listarReversoesProvisao } from "@/lib/banco/financeiro-gerencial-v1";
import { listarMetasUnidade } from "@/lib/banco/financeiro-metas";
import { resumirEstoque } from "@/lib/estoque/resumo";
import { formatarDataBr, hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";
import { montarDreAnualDaUnidade } from "@/lib/financeiro-gerencial/dre-unidade";
import { caixaProjetadoEmDias, montarPainelMega } from "@/lib/financeiro-gerencial/painel-mega";
import { intervaloNota } from "@/lib/garante/nota";
import { usaNavegacaoV2 } from "@/lib/navegacao/piloto";
import { listPedidosFeitos } from "@/lib/pedidos";
import { listInventario } from "@/lib/sheets/inventario";
import { listConsolidados } from "@/lib/consolidado-vendas";
import { somarDiasIso } from "@/lib/consolidado-resumo";
import { getConfiguracaoFinanceira, listarFichasTecnicas } from "@/lib/banco/fichas-tecnicas";
import { montarAvaliacoes, montarCardapio, montarEstoque, montarFinanceiro, montarGarante, montarVendas, type Montado } from "./montar";
import { carregarPesquisa, carregarRespostas, lerAvaliacoesHabilitado } from "@/lib/avaliacoes/servidor";
import { inicioAnterior, intervaloPeriodo, resumir } from "@/lib/avaliacoes/painel";
import { listProdutos } from "@/lib/sheets/produtos";
import type { AcessoAtual } from "@/lib/acesso";

export const dynamic = "force-dynamic";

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
  // DRE só de mês fechado (regra de Vinícius, 09/11): começa no mês anterior ao
  // de hoje. O mês aberto comparava meio mês com o mês anterior inteiro.
  let [ano, mes] = hoje.slice(0, 7).split("-").map(Number);
  mes -= 1;
  if (mes === 0) [ano, mes] = [ano - 1, 12];
  for (let volta = 1; volta <= 12; volta++) {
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
      return { painel, ano, mes, mesAtual: false, cmvValor: linha("cmv", dreAnual, mes - 1), faturamentoAnterior, mesAnterior: mesAnt };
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
  const { de, ate, desdeIso } = intervaloPeriodo("30");
  const { respostas, cortado } = await carregarRespostas(acesso, inicioAnterior("30", de));
  const desde = new Date(desdeIso).getTime();
  const atual = resumir(respostas.filter((x) => new Date(x.criadoEm).getTime() >= desde));
  const anterior = cortado ? null : resumir(respostas.filter((x) => new Date(x.criadoEm).getTime() < desde));
  return montarAvaliacoes(atual, anterior, { de, ate });
}

async function carregarCardapio(acesso: AcessoAtual) {
  const [fichas, configuracao, pedidos] = await Promise.all([
    listarFichasTecnicas(acesso.unidadeId),
    getConfiguracaoFinanceira(acesso.unidadeId),
    // Cotação fora do ar não derruba o cartão: só some a linha das altas.
    listPedidosFeitos(acesso.unidadeId).catch(() => null),
  ]);
  return montarCardapio({ fichas, configuracao, pedidos });
}

/** Dashboard do Início (Navegação V2): só gestão/master (`requireGestao`, que
 * aceita os dois). Usa só números que o app já calcula: Vendas
 * (`somarConsolidados`, o do Dashboard de Vendas), Financeiro
 * (`montarPainelMega`), Cardápio (`montarPrecosPorCanal` e a cotação), Avaliações
 * (`resumir`), Estoque (`resumirEstoque`) e Garante. Área sem dado não aparece;
 * área fora do ar mostra o aviso. Visual A da Helena, aprovado por Vinícius em
 * 18/12/2026. Fora do piloto a rota volta para o Painel geral. */
export default async function DashboardPage() {
  const acesso = await requireGestao();
  if (!usaNavegacaoV2(acesso)) redirect("/painel");
  const hoje = hojeIsoBrasil();

  // Área com "sem acesso" nas permissões por módulo não entra no Dashboard.
  const ve = (m: keyof typeof acesso.permissoes) => acesso.permissoes[m] !== "sem_acesso";
  const notaGarante = intervaloNota(7);
  const [vendas, estoque, painel, cardapio, garante, avaliacoes] = await Promise.all([
    acesso.consolidadoVendasHabilitado
      ? ouNull("vendas", listConsolidados(acesso.unidadeId, { de: somarDiasIso(hoje, -70) }).then((l) => montarVendas(l, hoje)))
      : undefined,
    ve("estoque") ? ouNull("estoque", carregarEstoque(acesso).then(montarEstoque)) : undefined,
    acesso.financeiroGerencialHabilitado && ve("financeiro")
      ? ouNull("financeiro", carregarPainelMegaRecente(acesso, hoje).then((r) => (r ? montarFinanceiro(r, hoje) : undefined)))
      : undefined,
    acesso.fichasTecnicasHabilitado ? ouNull("cardápio", carregarCardapio(acesso)) : undefined,
    acesso.garanteHabilitado && ve("garante")
      ? ouNull(
          "garante",
          carregarResumoGarantePainel(acesso).then((g) =>
            montarGarante(g, `${formatarDataBr(notaGarante.de).slice(0, 5)} a ${formatarDataBr(notaGarante.ate).slice(0, 5)}`),
          ),
        )
      : undefined,
    ouNull("avaliações", carregarAvaliacoes(acesso)),
  ]);

  // `null` = falha ao carregar (cartão com aviso); `undefined` = sem dado (some).
  const alertas: Alerta[] = [];
  function area<T>(m: Montado<T> | null | undefined): Area<T> | undefined {
    if (m === null) return { estado: "erro" };
    if (!m) return undefined;
    alertas.push(...m.alertas);
    return { estado: "dados", dados: m.dados };
  }
  const d: DadosDashboard = {
    hoje: formatarDataBr(hoje),
    alertas,
    textoSemAlerta: "Nada pedindo atenção hoje.",
    vendas: area(vendas),
    financeiro: area(painel),
    cardapio: area(cardapio),
    avaliacoes: area(avaliacoes),
    estoque: area(estoque),
    garante: area(garante),
  };
  return <Dashboard d={d} />;
}
