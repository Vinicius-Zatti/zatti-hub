import { requireRelatorioFinanceiro, temPermissao } from "@/lib/acesso";
import { listarCategorias, listarContasFinanceiras, listarEstoqueMensal, listarLancamentos, listarSaidasSemReceita } from "@/lib/banco/financeiro-gerencial";
import { contarExtratoPendentePorMes } from "@/lib/banco/conciliacao";
import { carregarBaseFinanceira, carregarTransferencias, listarParametrosProvisao, listarReversoesProvisao } from "@/lib/banco/financeiro-gerencial-v1";
import { carregarSugestoesEstoqueContagem } from "@/lib/banco/financeiro-contagem";
import { montarDreAnualDaUnidade } from "@/lib/financeiro-gerencial/dre-unidade";
import { DreVisualizacao } from "@/components/financeiro-gerencial/dre-visualizacao";
import { montarCaixaDosMeses } from "@/lib/financeiro-gerencial/caixa-do-mes";
import { hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";
import { lancamentosParaDetalhe } from "@/lib/financeiro-gerencial/dre-detalhe";

const PAPEIS_PROVISAO = new Set(["cmo_decimo_terceiro", "cmo_ferias", "cmo_multa_fgts"]);

export const dynamic = "force-dynamic";

// `?visao=` (Realizada/Projetada/Completa) saiu em 25/09 - link antigo com ele
// continua abrindo, o parâmetro só é ignorado.
export default async function DrePage({ searchParams }: { searchParams: Promise<{ ano?: string }> }) {
  const acesso = await requireRelatorioFinanceiro();
  const { ano: anoParam } = await searchParams;
  const ano = anoParam && /^\d{4}$/.test(anoParam) ? Number(anoParam) : new Date().getFullYear();
  const podeGerir = acesso.role !== "operacional" && temPermissao(acesso, "financeiro", "editar");

  // Carga completa (não só o ano): o saldo das provisões depende do
  // histórico inteiro da unidade.
  const [{ lancamentos: todosLancamentos, baixas }, categorias, estoques, saidasSemReceita, parametros, reversoes, sugestoesContagem, lancamentosDoAno, contas, transferencias, extratoPendente] = await Promise.all([
    carregarBaseFinanceira(acesso.unidadeId),
    listarCategorias(acesso.unidadeId),
    listarEstoqueMensal(acesso.unidadeId),
    listarSaidasSemReceita(acesso.unidadeId),
    listarParametrosProvisao(acesso.unidadeId),
    listarReversoesProvisao(acesso.unidadeId),
    // Fase 3 (13/10): sugestão de estoque final vinda da Contagem, só leitura.
    carregarSugestoesEstoqueContagem(acesso, ano),
    // Detalhe das contas (08/12/2026): clicar no valor mostra os lançamentos que o formam.
    listarLancamentos(acesso.unidadeId, { de: `${ano}-01-01`, ate: `${ano}-12-31` }),
    // "Ver caixa" do Resultado Econômico (01/01/2027).
    // Leitura só do "Ver caixa": se falhar, a DRE abre sem o botão.
    listarContasFinanceiras(acesso.unidadeId).catch(() => null),
    carregarTransferencias(acesso.unidadeId).catch(() => null),
    contarExtratoPendentePorMes(acesso.unidadeId, ano, temPermissao(acesso, "financeiro", "editar")),
  ]);

  // Mesmo cálculo do Painel M.E.G.A. (função compartilhada, sem fórmula nova).
  const { dreAnual, estoquesDoAno } = montarDreAnualDaUnidade({ ano, todosLancamentos, categorias, estoques, parametros, reversoes });

  // Quem abre a DRE abre a DFC (mesma barreira, `requireRelatorioFinanceiro`): o caixa não mostra nada a mais.
  const caixaPorMes = !contas || !transferencias ? [] : montarCaixaDosMeses({
    ano,
    linhasDre: dreAnual.linhas,
    cmvProvisorioPorMes: dreAnual.cmvProvisorioPorMes,
    lancamentos: todosLancamentos,
    baixas,
    contas,
    categorias,
    transferencias,
    extratoPendente,
    hoje: hojeIsoBrasil(),
  });

  const detalheLancamentos = lancamentosParaDetalhe(lancamentosDoAno, baixas, ano);
  // Provisões vêm do motor de Provisões, não de lançamento: não abrem detalhe.
  const contasLancaveis = categorias.filter((c) => c.nivel === "conta" && !(c.papelDre && PAPEIS_PROVISAO.has(c.papelDre))).map((c) => c.id);

  const saidasSemReceitaDoAno = saidasSemReceita.filter((s) => s.competencia.startsWith(`${ano}-`));

  return (
    <DreVisualizacao
      dreAnual={dreAnual}
      ano={ano}
      estoquesDoAno={estoquesDoAno}
      sugestoesContagem={sugestoesContagem}
      saidasSemReceitaDoAno={saidasSemReceitaDoAno}
      podeGerir={podeGerir}
      detalheLancamentos={detalheLancamentos}
      contasLancaveis={contasLancaveis}
      caixaPorMes={caixaPorMes}
    />
  );
}
