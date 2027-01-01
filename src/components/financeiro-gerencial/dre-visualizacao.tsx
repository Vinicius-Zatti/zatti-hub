"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Th } from "@/components/tabela";
import {
  BotaoExpandirTudo,
  CartaoIndicador,
  COLUNAS_NUMERICAS_ANUAIS,
  formatarNumero,
  formatarPercentual,
  LinhaTabelaAnual as LinhaTabela,
} from "@/components/financeiro-gerencial/tabela-anual";
import { TabelaRolavel } from "@/components/tabela-rolavel";
import { DicaVirarCelular } from "@/components/dica-virar-celular";
import { BotaoColunasDre, useColunasVisiveis, type ColunaDre } from "@/components/financeiro-gerencial/dre-colunas-menu";
import { DicaCalculo } from "@/components/dica-calculo";
import { DadosComplementaresDre } from "@/components/financeiro-gerencial/dados-complementares-dre";
import { SaidasSemReceitaDre } from "@/components/financeiro-gerencial/saidas-sem-receita-dre";
import { MESES_ABREVIADOS, type DreAnual, type LinhaDreAnual } from "@/lib/financeiro-gerencial/dre-anual";
import { DreCaixaDoMes } from "@/components/financeiro-gerencial/dre-caixa-do-mes";
import type { CaixaDoMes } from "@/lib/financeiro-gerencial/caixa-do-mes";
import { DreDetalheConta } from "@/components/financeiro-gerencial/dre-detalhe-conta";
import { contasDetalhaveis, lancamentosDaConta, type LancamentoDetalhe } from "@/lib/financeiro-gerencial/dre-detalhe";
import { mesDoResumo, montarQuadrosDre, type Quadro, type ValorQuadro } from "@/lib/financeiro-gerencial/quadros-dre";
import { EXPLICACAO_CALCULO } from "@/lib/financeiro-gerencial/explicacoes-dre";
import { avisosDre, mesesConsiderados, mesesJaIniciados, MESES_POR_EXTENSO } from "@/lib/financeiro-gerencial/dre-avisos";
import type { EstoqueMensal, SaidaSemReceita } from "@/lib/financeiro-gerencial/tipos";
import type { SugestaoEstoqueContagem } from "@/lib/financeiro-gerencial/sugestao-estoque-contagem";

function formatarValorQuadro(v: ValorQuadro | null): string {
  if (!v) return "-";
  if (v.semMargem) return "Sem margem";
  return formatarNumero(v.valor);
}

function formatarDiferenca(atual: number | null, referencia: number | null): string {
  if (atual === null || referencia === null) return "";
  const diferenca = Math.round((atual - referencia) * 100) / 100;
  return ` (${diferenca >= 0 ? "+" : ""}${formatarNumero(diferenca)})`;
}

/** Um quadro do topo: valor e % do mês do resumo, e abaixo o comparativo com
 * o mês anterior e com a média do trimestre anterior (valor e diferença). */
function QuadroResumo({
  titulo,
  quadro,
  mes,
  mesesTrimestre,
  rotuloPercentual,
  dica,
  acao,
}: {
  titulo: string;
  quadro: Quadro;
  mes: string;
  mesesTrimestre: number[];
  rotuloPercentual: string;
  dica: string;
  /** Botão no fim do quadro. */
  acao?: React.ReactNode;
}) {
  const { atual } = quadro;
  const detalhe = atual.semMargem
    ? `${mes}: margem de contribuição zero ou negativa, sem ponto de equilíbrio.`
    : atual.valor === null
      ? `${mes}: sem lançamentos no mês.`
      : `${formatarPercentual(atual.percentual)} ${rotuloPercentual} - ${mes}`;
  const rotuloTrimestre = mesesTrimestre.length > 0 ? `Média ${mesesTrimestre.map((i) => MESES_ABREVIADOS[i]).join("/")}` : "Média do trimestre";
  return (
    <CartaoIndicador titulo={titulo} valor={formatarValorQuadro(atual)} detalhe={detalhe} dica={dica}>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 border-t border-cinza-claro pt-2 text-xs text-cinza-medio">
        <dt>Mês anterior</dt>
        <dd className="text-right font-mono">
          {formatarValorQuadro(quadro.mesAnterior)}
          {formatarDiferenca(atual.valor, quadro.mesAnterior?.valor ?? null)}
        </dd>
        <dt>{rotuloTrimestre}</dt>
        <dd className="text-right font-mono">
          {formatarValorQuadro(quadro.mediaTrimestre)}
          {formatarDiferenca(atual.valor, quadro.mediaTrimestre?.valor ?? null)}
        </dd>
      </dl>
      {acao}
    </CartaoIndicador>
  );
}

/** Aviso de pendência - mesmo visual de aviso âmbar já usado no app
 * (`calculadora-cmv.tsx`, `erro-carregamento.tsx`). */
function AvisoPendenciaDre({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div role="status" className="rounded-lg border border-ambar bg-ambar/10 p-4 text-sm text-cinza">
      <p className="font-semibold text-azul-noite">{titulo}.</p>
      <p className="mt-1">{texto}</p>
    </div>
  );
}

// Média/Total + 12 meses - "Mês de Competência" (a coluna de rótulo) nunca
// entra aqui, nunca pode ser ocultada (regra do botão "Colunas").
const COLUNAS_NUMERICAS: ColunaDre[] = COLUNAS_NUMERICAS_ANUAIS;

/** Visualização anual da DRE - único seletor é o Ano (nunca mês). Cada grupo
 * principal abre a própria seta, hierarquicamente (CMC dentro de CMV, contas
 * dentro de subgrupo), e o botão Expandida/Resumida (mesmo das outras
 * tabelas anuais) abre ou recolhe tudo de uma vez (pedido de 25/09). Saídas Não
 * Operacionais e Resultado Econômico vêm na mesma tabela, não numa seção à
 * parte. */
export function DreVisualizacao({
  dreAnual,
  ano,
  estoquesDoAno,
  sugestoesContagem,
  saidasSemReceitaDoAno,
  podeGerir,
  detalheLancamentos = [],
  contasLancaveis = [],
  caixaPorMes,
}: {
  /** "Ver caixa" do Resultado Econômico (01/01/2027); `null` = mês que ainda não começou. */
  caixaPorMes: (CaixaDoMes | null)[];
  /** Lançamentos do ano para o detalhe ao clicar numa conta (08/12/2026). */
  detalheLancamentos?: LancamentoDetalhe[];
  /** Ids das contas que vêm de lançamento (provisões ficam de fora). */
  contasLancaveis?: string[];
  dreAnual: DreAnual;
  ano: number;
  estoquesDoAno: (EstoqueMensal | null)[];
  /** Sugestão de estoque final por mês vinda da Contagem; null = não deu pra ler. */
  sugestoesContagem: (SugestaoEstoqueContagem | null)[] | null;
  saidasSemReceitaDoAno: SaidaSemReceita[];
  podeGerir: boolean;
}) {
  const router = useRouter();
  const navegar = (novoAno: number) => router.push(`/financeiro-gerencial/dre?ano=${novoAno}`);
  const [expandidas, setExpandidas] = useState<Set<string>>(new Set());
  const { visiveis, alternar: alternarColunaBase, mostrarTodas: mostrarTodasBase, desmarcarTodas: desmarcarTodasBase } = useColunasVisiveis(COLUNAS_NUMERICAS);
  // Mês escolhido à mão para os quadros; mexer nas Colunas volta a seguir as Colunas.
  const [mesQuadrosEscolhido, setMesQuadrosEscolhido] = useState<number | null>(null);
  const alternarColuna = (id: string) => {
    setMesQuadrosEscolhido(null);
    alternarColunaBase(id);
  };
  const mostrarTodas = () => {
    setMesQuadrosEscolhido(null);
    mostrarTodasBase();
  };
  const desmarcarTodas = () => {
    setMesQuadrosEscolhido(null);
    desmarcarTodasBase();
  };
  const [detalhe, setDetalhe] = useState<{ linha: LinhaDreAnual; meses: number[] } | null>(null);
  const [mesDoCaixa, setMesDoCaixa] = useState<number | null>(null);
  const botaoCaixa = (mes: number, rotulo: string, classe: string) =>
    caixaPorMes[mes] && (
      <button
        type="button"
        onClick={() => setMesDoCaixa(mes)}
        title="Mostra quanto dinheiro sobrou ou faltou de verdade no mês"
        aria-label={`Ver o caixa de ${MESES_POR_EXTENSO[mes]} de ${ano}`}
        className={`rounded-md border border-azul-petroleo font-sans font-semibold text-azul-petroleo hover:bg-azul-petroleo/10 ${classe}`}
      >
        {rotulo}
      </button>
    );
  const detalhaveis = useMemo(() => contasDetalhaveis(dreAnual.linhas, new Set(contasLancaveis)), [dreAnual.linhas, contasLancaveis]);

  function alternar(id: string) {
    setExpandidas((atual) => {
      const proximo = new Set(atual);
      if (proximo.has(id)) proximo.delete(id);
      else proximo.add(id);
      return proximo;
    });
  }

  // Com um mês só (ou nenhum) selecionado nas Colunas sobra espaço - o nome
  // da linha aparece inteiro, sem reticências (pedido de 25/09).
  const mesesMarcados = MESES_ABREVIADOS.map((_, indice) => indice).filter((indice) => visiveis.has(`mes_${indice}`));
  const nomeCompleto = mesesMarcados.length <= 1;

  // Quadros do topo: o resumo de UM mês de competência, com comparativo contra o
  // mês anterior e a média do trimestre. Qual mês (Vinícius, 08/12/2026): o escolhido no
  // seletor dos quadros; senão, com um mês só marcado nas Colunas, esse mês; senão o padrão
  // de 25/09 (mês corrente; em outro ano, o último mês com receita).
  const mesResumo = mesQuadrosEscolhido ?? (mesesMarcados.length === 1 ? mesesMarcados[0] : mesDoResumo(ano, dreAnual.linhas));
  const quadros = montarQuadrosDre(dreAnual.linhas, mesResumo);
  const nomeMesResumo = `${MESES_POR_EXTENSO[mesResumo]} de ${ano}`;
  // Inventário e Venda de Produtos só são cobrados de mês que já começou
  // (Projetada/Completa mostram meses futuros, que ainda não têm como ter);
  // o mês do resumo sempre entra.
  const mesesIniciados = mesesJaIniciados(ano);
  const mesesComInventarioCobravel = Array.from(
    new Set([...mesesConsiderados(mesesMarcados, mesesIniciados), ...(mesResumo < mesesIniciados ? [mesResumo] : [])]),
  ).sort((a, b) => a - b);
  const avisos = avisosDre({
    ano,
    meses: mesesComInventarioCobravel,
    cmvProvisorio: dreAnual.cmvProvisorioPorMes,
    semReceitaVendasProdutos: estoquesDoAno.map((e) => !e || e.receitaVendasProdutos === 0),
    caminhoCadastro: podeGerir
      ? "Dados Complementares da DRE, no fim desta página"
      : "Dados Complementares da DRE, no fim desta página (peça à Gestão)",
  });
  const avisosPorLinha: Record<string, string> = dreAnual.cmvProvisorioPorMes.some((s, i) => s && mesesComInventarioCobravel.includes(i))
    ? { cmv: "provisório" }
    : {};

  // "% Linha" aparece logo abaixo da própria linha (antes das contas-filhas
  // quando ela está expandida) - pedido de 25/09.
  const percentualPorId = new Map(dreAnual.linhas.filter((l) => l.percentual).map((l) => [l.id, l]));
  const linhasPrincipais = dreAnual.linhas.filter((l) => !l.percentual);

  const anoAtual = new Date().getFullYear();
  const anos = Array.from({ length: 7 }, (_, i) => anoAtual + 1 - i);

  return (
    // `data-tabela-larga`: com o celular deitado o shell solta cabeçalho e barra inferior.
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 pb-10" data-tabela-larga>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-azul-noite">
            DRE - {ano}
          </h1>
          <p className="text-sm text-cinza-medio">
            Demonstrativo de Resultado por Data de Competência (pago ou não), ano completo, mês a mês.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={ano}
            onChange={(e) => navegar(Number(e.target.value))}
            className="rounded-md border border-cinza-claro px-3 py-1.5 text-sm text-cinza"
          >
            {anos.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
      </div>

      {avisos.map((aviso) => (
        <AvisoPendenciaDre key={aviso.id} titulo={aviso.titulo} texto={aviso.texto} />
      ))}

      <div className="flex flex-wrap items-center gap-2 text-sm text-cinza">
        <label htmlFor="mes-quadros" className="font-semibold text-azul-noite">
          Mês dos quadros
        </label>
        <select
          id="mes-quadros"
          value={mesResumo}
          onChange={(e) => setMesQuadrosEscolhido(Number(e.target.value))}
          className="rounded-md border border-cinza-claro px-3 py-1.5 text-sm text-cinza"
        >
          {MESES_POR_EXTENSO.map((nome, indice) => (
            <option key={nome} value={indice}>
              {nome}
            </option>
          ))}
        </select>
        <span className="text-xs text-cinza-medio">Com um mês só marcado em Colunas, os quadros seguem esse mês.</span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <QuadroResumo
          titulo="Resultado Líquido do Exercício"
          quadro={quadros.resultadoLiquido}
          mes={nomeMesResumo}
          mesesTrimestre={quadros.mesesTrimestre}
          rotuloPercentual="da Receita Operacional Bruta"
          dica={EXPLICACAO_CALCULO.quadro_resultado_liquido}
        />
        <QuadroResumo
          titulo="Resultado Econômico"
          quadro={quadros.resultadoEconomico}
          mes={nomeMesResumo}
          mesesTrimestre={quadros.mesesTrimestre}
          rotuloPercentual="da Receita Operacional Bruta"
          dica={EXPLICACAO_CALCULO.quadro_resultado_economico}
          acao={botaoCaixa(mesResumo, `Ver caixa de ${MESES_POR_EXTENSO[mesResumo]}`, "mt-3 w-full px-3 py-2 text-sm")}
        />
        <QuadroResumo
          titulo="Ponto de Equilíbrio"
          quadro={quadros.pontoDeEquilibrio}
          mes={nomeMesResumo}
          mesesTrimestre={quadros.mesesTrimestre}
          rotuloPercentual="do ponto de equilíbrio coberto pela receita"
          dica={EXPLICACAO_CALCULO.quadro_ponto_equilibrio}
        />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-azul-noite">Resultado</h2>
          <div className="flex items-center gap-2">
            <BotaoExpandirTudo linhas={dreAnual.linhas} expandidas={expandidas} onDefinir={setExpandidas} />
            <BotaoColunasDre colunas={COLUNAS_NUMERICAS} visiveis={visiveis} onAlternar={alternarColuna} onMostrarTodas={mostrarTodas} onDesmarcarTodas={desmarcarTodas} />
          </div>
        </div>
        <DicaVirarCelular />
        <TabelaRolavel ariaLabel="Tabela de resultado da DRE">
          <table className="w-full min-w-[1180px] text-sm">
            <thead>
              <tr className="bg-azul-petroleo text-branco">
                <Th larguraFixa="240px" fixo>
                  Mês de Competência
                </Th>
                {visiveis.has("media") && (
                  <Th align="right" larguraFixa="100px">
                    <span className="inline-flex items-center gap-1">
                      Média
                      <DicaCalculo texto={EXPLICACAO_CALCULO.coluna_media} rotulo="Média" />
                    </span>
                  </Th>
                )}
                {visiveis.has("total") && (
                  <Th align="right" larguraFixa="100px">
                    <span className="inline-flex items-center gap-1">
                      Total
                      <DicaCalculo texto={EXPLICACAO_CALCULO.coluna_total} rotulo="Total" />
                    </span>
                  </Th>
                )}
                {MESES_ABREVIADOS.map(
                  (mes, indice) =>
                    visiveis.has(`mes_${indice}`) && (
                      <Th key={mes} align="right" larguraFixa="88px">
                        <span className={indice >= dreAnual.primeiroMesPrevisto ? "opacity-60" : ""}>{mes}</span>
                      </Th>
                    ),
                )}
              </tr>
            </thead>
            <tbody>
              {linhasPrincipais.map((linha) => (
                <LinhaTabela
                  key={linha.id}
                  linha={linha}
                  linhaPercentual={percentualPorId.get(`${linha.id}_percentual`)}
                  expandidas={expandidas}
                  alternar={alternar}
                  visiveis={visiveis}
                  nomeCompleto={nomeCompleto}
                  avisos={avisosPorLinha}
                  dicas={EXPLICACAO_CALCULO}
                  primeiroMesPrevisto={dreAnual.primeiroMesPrevisto}
                  detalhaveis={detalhaveis}
                  acaoDoMes={(l, mes) => l.id === "resultado_economico" && botaoCaixa(mes, "Ver caixa", "ml-auto mt-1 block px-2 py-1 text-xs")}
                  onAbrirDetalhe={(linha, meses) => {
                    const realizados = Array.from({ length: Math.min(dreAnual.primeiroMesPrevisto, 12) }, (_, i) => i);
                    // Clique no nome: os meses marcados em Colunas (ou o ano até agora).
                    const escolhidos = meses ?? (mesesMarcados.length > 0 && mesesMarcados.length < 12 ? mesesMarcados : realizados);
                    setDetalhe({ linha, meses: escolhidos });
                  }}
                />
              ))}
            </tbody>
          </table>
        </TabelaRolavel>
        {dreAnual.primeiroMesPrevisto < 12 && (
          <p className="text-xs text-cinza-medio">Meses futuros em cinza: previsão com o que já está lançado.</p>
        )}
      </div>

      <DreCaixaDoMes ano={ano} caixa={mesDoCaixa === null ? null : caixaPorMes[mesDoCaixa]} onFechar={() => setMesDoCaixa(null)} />

      {detalhe && (
        <DreDetalheConta
          aberto
          onFechar={() => setDetalhe(null)}
          conta={detalhe.linha.rotulo}
          periodo={
            detalhe.meses.length === 1
              ? `${MESES_POR_EXTENSO[detalhe.meses[0]]} de ${ano}`
              : `${MESES_ABREVIADOS[detalhe.meses[0]]} a ${MESES_ABREVIADOS[detalhe.meses[detalhe.meses.length - 1]]} de ${ano}`
          }
          valorNaDre={detalhe.meses.reduce<number | null>((soma, i) => {
            const v = detalhe.linha.valoresPorMes[i];
            return v === null || v === undefined ? soma : Math.round(((soma ?? 0) + v) * 100) / 100;
          }, null)}
          lancamentos={lancamentosDaConta(detalheLancamentos, detalhe.linha.id, ano, detalhe.meses)}
        />
      )}

      <DadosComplementaresDre ano={ano} estoquesDoAno={estoquesDoAno} sugestoesContagem={sugestoesContagem} podeGerir={podeGerir} />
      <SaidasSemReceitaDre ano={ano} saidasSemReceitaDoAno={saidasSemReceitaDoAno} podeGerir={podeGerir} />
    </div>
  );
}
