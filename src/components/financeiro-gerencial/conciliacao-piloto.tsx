"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  confirmarContaAction,
  descartarImportacaoAction,
  importarDocumentoAction,
  linkArquivoImportacaoAction,
  reprocessarImportacaoAction,
  type RespostaImportacao,
} from "@/app/(app)/financeiro-gerencial/conciliacao/actions";
import { Th } from "@/components/tabela";
import { TabelaRolavel } from "@/components/tabela-rolavel";
import { ModalFlutuante } from "@/components/modal-flutuante";
import { Paginacao } from "@/components/paginacao";
import { DicaCalculo } from "@/components/dica-calculo";
import { SeletorComBusca } from "@/components/financeiro-gerencial/seletor-com-busca";
import { TAMANHO_MAXIMO_BYTES } from "@/lib/conciliacao/arquivo";
import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";
import { reduzirFotoGrande } from "@/lib/foto-no-aparelho";
import {
  descreverContaDetectada,
  textoAlertaConta,
  textoMotivo,
  TEXTO_CONFERENCIA,
  TEXTO_CONTA_NAO_VERIFICAVEL,
  TEXTO_DESCARTE,
  TEXTO_FONTE_SUGESTAO,
  TEXTO_MOTIVO_SUGESTAO,
  TEXTO_NATUREZA,
  TEXTO_SITUACAO,
} from "@/lib/conciliacao/textos";
import type { FiltrosFila, ImportacaoResumo, ItemFila } from "@/lib/banco/conciliacao";
import type { DecisaoResumo } from "@/lib/banco/conciliacao-decisoes";
import type { OpcaoBusca } from "@/components/financeiro-gerencial/seletor-com-busca";
import { ConciliarMovimento } from "@/components/financeiro-gerencial/conciliacao/modal-conciliar";
import { FilaLote } from "@/components/financeiro-gerencial/conciliacao/fila-lote";
import { Conciliados } from "@/components/financeiro-gerencial/conciliacao/conciliados";
import type { Aviso, ContextoDecisao } from "@/components/financeiro-gerencial/conciliacao/comum";
import { abrirEmNovaAba } from "@/components/botao-abrir-documento";
import {
  CONTA_NAO_CONFERIDA,
  CONTA_NAO_CONFERIDA_PADRAO,
  EXPLICACAO_COLUNA,
  importacaoDoArquivo,
  motivoDescarteSugerido,
  OPCOES_DESCARTE,
  periodoDaImportacao,
  TEXTO_VER_MOVIMENTOS,
  type FaixaDatas,
} from "@/lib/conciliacao/importacao-tela";

// Preflight de interface (AGENTS.md): tabela com Th + TabelaRolavel,
// criar/editar em ModalFlutuante, conta financeira no SeletorComBusca, data
// por formatarDataBr, todo número calculado com DicaCalculo, termo
// "Plano de Contas" (nunca "Categoria").

type Conta = { id: string; nome: string; ativo: boolean };

function brl(v: number): string {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function dataHoraBr(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
}

/** Cabeçalho de coluna com o (i) da explicação (regra do Hub: (i) em todo número calculado). */
function ThDica({ rotulo, texto, align }: { rotulo: string; texto: string; align?: "right" }) {
  return (
    <Th align={align}>
      <span className="inline-flex items-center gap-1">
        {rotulo} <DicaCalculo texto={texto} rotulo={rotulo} />
      </span>
    </Th>
  );
}

export function ConciliacaoPiloto(props: {
  contas: Conta[];
  importacoes: ImportacaoResumo[];
  /** Primeira e última data dos movimentos, por importação sem período declarado. */
  faixasMovimentos: Record<string, FaixaDatas>;
  totalImportacoes: number;
  paginaImportacoes: number;
  importacoesPorPagina: number;
  fila: ItemFila[];
  totalFila: number;
  pagina: number;
  itensPorPagina: number;
  filtros: FiltrosFila;
  planoDeContas: Record<string, string>;
  iaDocumentos: boolean;
  ehMaster: boolean;
  planoReceita: OpcaoBusca[];
  planoDespesa: OpcaoBusca[];
  /** Gestão ou master (acesso.role). */
  podeGestao: boolean;
  decisoes: DecisaoResumo[];
}) {
  const [importando, setImportando] = useState(false);
  const [errosDe, setErrosDe] = useState<ImportacaoResumo | null>(null);
  const [conciliarDe, setConciliarDe] = useState<ItemFila | null>(null);
  const [visao, setVisao] = useState<"lista" | "lote" | "conciliados">("lista");
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const contexto: ContextoDecisao = {
    contas: props.contas,
    planoReceita: props.planoReceita,
    planoDespesa: props.planoDespesa,
    podeGestao: props.podeGestao,
  };
  function concluir(texto: string) {
    setConciliarDe(null);
    setAviso({ tipo: "ok", texto });
  }
  const [descartarDe, setDescartarDe] = useState<ImportacaoResumo | null>(null);
  const [alertaDe, setAlertaDe] = useState<ImportacaoResumo | null>(null);
  const [naoConferidaDe, setNaoConferidaDe] = useState<ImportacaoResumo | null>(null);
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);
  const nomeConta = new Map(props.contas.map((c) => [c.id, c.nome]));
  const importacaoFiltrada = props.filtros.importacaoId ? props.importacoes.find((i) => i.id === props.filtros.importacaoId) ?? null : null;

  function abrirArquivo(i: ImportacaoResumo) {
    setErroArquivo(null);
    abrirEmNovaAba(() => linkArquivoImportacaoAction(i.id), (m) => setErroArquivo(`${i.nomeOriginal}: ${m}`));
  }

  function href(parcial: Partial<{ pagina: number; estado: string; direcao: string; importacao: string | null; pimp: number }>) {
    const p = new URLSearchParams();
    const estado = parcial.estado ?? props.filtros.estado;
    const direcao = parcial.direcao ?? props.filtros.direcao;
    const importacao = parcial.importacao === undefined ? props.filtros.importacaoId : parcial.importacao;
    if (estado !== "todos") p.set("estado", estado);
    if (direcao !== "todas") p.set("direcao", direcao);
    if (importacao) p.set("importacao", importacao);
    const pagina = parcial.pagina ?? 1;
    if (pagina > 1) p.set("pagina", String(pagina));
    const pimp = parcial.pimp ?? props.paginaImportacoes;
    if (pimp > 1) p.set("pimp", String(pimp));
    const q = p.toString();
    return `/financeiro-gerencial/conciliacao${q ? `?${q}` : ""}`;
  }

  const totalPaginas = Math.max(1, Math.ceil(props.totalFila / props.itensPorPagina));
  const totalPaginasImp = Math.max(1, Math.ceil(props.totalImportacoes / props.importacoesPorPagina));

  return (
    <div className="flex flex-col gap-5 pb-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-azul-noite">Conciliação</h1>
          <p className="text-sm text-cinza-medio">Envie extratos e comprovantes. Cada movimentação entra na fila de revisão com a sugestão de Plano de Contas.</p>
        </div>
        <div className="flex items-center gap-2">
          {props.ehMaster && (
            <Link href="/financeiro-gerencial/conciliacao/uso-ia" className="rounded-md border border-cinza-claro px-3 py-1.5 text-xs font-semibold text-azul-noite hover:bg-cinza-claro/40">
              Uso de IA
            </Link>
          )}
          <button type="button" onClick={() => setImportando(true)} className="rounded-md bg-ambar px-3 py-1.5 text-xs font-bold text-azul-noite hover:brightness-95">
            + Importar documento
          </button>
        </div>
      </div>

      <p role="note" className="rounded-lg border border-ambar bg-ambar/10 p-3 text-sm text-azul-noite">
        Nada novo é lançado em Receitas, Despesas, baixas e DRE sem você clicar em &quot;Conciliar&quot; e confirmar: a regra e a IA
        apenas sugerem o Plano de Contas. Pagamento que já estava registrado é só ligado ao extrato, e dá para desfazer.
      </p>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold text-azul-noite">Importações</h2>
        <p className="text-xs text-cinza-medio">
          Cada linha é um arquivo enviado. Clique no nome para abrir o arquivo. O (i) de cada coluna explica o número.
        </p>
        {erroArquivo && (
          <p role="status" className="rounded-md border border-vermelho bg-vermelho/5 p-2 text-sm text-vermelho">
            {erroArquivo}
          </p>
        )}
        {props.importacoes.length === 0 ? (
          <p className="rounded-lg border border-cinza-claro bg-branco p-4 text-sm text-cinza-medio">Nenhum documento importado ainda.</p>
        ) : (
          <TabelaRolavel className="max-h-[50vh] rounded-lg border border-cinza-claro bg-branco" ariaLabel="Tabela de importações">
            <table className="w-full min-w-[1240px] text-sm">
              <thead>
                <tr className="bg-azul-petroleo text-branco">
                  <Th fixo soTelaLarga>Arquivo</Th>
                  <Th larguraFixa="120px">Enviado em</Th>
                  <Th>Conta financeira</Th>
                  <ThDica rotulo="Período" texto={EXPLICACAO_COLUNA.periodo} />
                  <Th>Situação</Th>
                  <ThDica rotulo="Lidas" texto={EXPLICACAO_COLUNA.lidas} align="right" />
                  <ThDica rotulo="Novos" texto={EXPLICACAO_COLUNA.novos} align="right" />
                  <ThDica rotulo="Possível duplicidade" texto={EXPLICACAO_COLUNA.duplicidade} align="right" />
                  <ThDica rotulo="Mesmo identificador" texto={EXPLICACAO_COLUNA.identificador} align="right" />
                  <ThDica rotulo="Saldos" texto={EXPLICACAO_COLUNA.saldos} align="right" />
                  <ThDica rotulo="Erros" texto={EXPLICACAO_COLUNA.erros} align="right" />
                  <Th>Leitura</Th>
                  <Th> </Th>
                </tr>
              </thead>
              <tbody>
                {props.importacoes.map((i) => {
                  const periodo = periodoDaImportacao(i, props.faixasMovimentos[i.id]);
                  const temArquivo = importacaoDoArquivo(i) !== null;
                  return (
                  <tr key={i.id} className={`border-t border-cinza-claro align-top ${i.situacao === "descartada" ? "text-cinza-medio" : ""}`}>
                    <td className="z-10 max-w-[240px] min-w-[240px] bg-branco px-3 py-2 md:sticky md:left-0 md:border-r md:border-cinza-claro">
                      {temArquivo ? (
                        <button
                          type="button"
                          onClick={() => abrirArquivo(i)}
                          title={`Abrir ${i.nomeOriginal} em outra aba`}
                          className="block max-w-full truncate text-left font-semibold text-azul-petroleo underline"
                        >
                          {i.nomeOriginal}
                        </button>
                      ) : (
                        <span className="block truncate" title={i.nomeOriginal}>{i.nomeOriginal}</span>
                      )}
                      {i.duplicadaDeId && <span className="block text-xs text-cinza-medio">Mesmo arquivo de um envio anterior: abre o original</span>}
                      {!temArquivo && <span className="block text-xs text-cinza-medio">Arquivo não ficou guardado</span>}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{dataHoraBr(i.criadoEm)}</td>
                    <td className="px-3 py-2">
                      {nomeConta.get(i.contaFinanceiraId) ?? "-"}
                      {i.situacao !== "descartada" && (
                        <SeloConta importacao={i} onAbrirAlerta={() => setAlertaDe(i)} onAbrirNaoConferida={() => setNaoConferidaDe(i)} />
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{periodo ?? <span className="text-cinza-medio">-</span>}</td>
                    <td className="px-3 py-2">
                      <span className="font-semibold">{TEXTO_SITUACAO[i.situacao] ?? i.situacao}</span>
                      {i.situacao === "descartada" ? (
                        <div className="text-xs">
                          {TEXTO_DESCARTE[i.descarteMotivo ?? ""] ?? ""}
                          {i.descartadaEm && ` em ${dataHoraBr(i.descartadaEm)}`}
                        </div>
                      ) : (
                        i.motivoCodigo && <div className="text-xs text-cinza-medio">{textoMotivo(i.motivoCodigo)}</div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">{i.linhasLidas}</td>
                    <td className="px-3 py-2 text-right">{i.movimentosNovos}</td>
                    <td className="px-3 py-2 text-right">{i.possiveisDuplicidades}</td>
                    <td className="px-3 py-2 text-right">{i.mesmoIdentificador + i.conflitosIdentificador}</td>
                    <td className="px-3 py-2 text-right">{i.linhasSaldo}</td>
                    <td className="px-3 py-2 text-right">
                      {i.linhasComErro > 0 ? (
                        <button type="button" onClick={() => setErrosDe(i)} className="font-semibold text-vermelho underline">{i.linhasComErro}</button>
                      ) : (
                        0
                      )}
                    </td>
                    <td className="min-w-[220px] px-3 py-2 text-xs">
                      {i.fonteExtracao === "ia" ? "IA (documento inteiro)" : i.fonteExtracao === "deterministica" ? "Leitura local" : "-"}
                      {i.conferenciaAritmetica && (
                        <div className="text-cinza-medio">
                          {TEXTO_CONFERENCIA[i.conferenciaAritmetica]}
                          {i.fonteExtracao === "ia" && " (consistência da própria leitura)"}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-xs">
                      <div className="flex flex-col items-start gap-1">
                        {(i.situacao === "concluida" || i.situacao === "parcial") && (
                          <span className="inline-flex items-center gap-1">
                            <Link href={`${href({ importacao: i.id })}#fila-revisao`} className="font-semibold text-azul-petroleo underline">
                              Ver na fila só este arquivo
                            </Link>
                            <DicaCalculo texto={TEXTO_VER_MOVIMENTOS} rotulo="Ver na fila só este arquivo" />
                          </span>
                        )}
                        {i.situacao === "processando" && <BotaoReprocessar importacaoId={i.id} />}
                        {i.situacao !== "descartada" && i.situacao !== "processando" && (
                          <button type="button" onClick={() => setDescartarDe(i)} className="font-semibold text-vermelho underline">
                            Descartar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaRolavel>
        )}
        <Paginacao atual={props.paginaImportacoes} total={totalPaginasImp} link={(n) => href({ pimp: n, pagina: props.pagina })} />
      </section>

      <section id="fila-revisao" className="flex scroll-mt-4 flex-col gap-2">
        {props.filtros.importacaoId && (
          <div role="note" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-azul-petroleo bg-azul-petroleo/5 p-2 text-sm text-azul-noite">
            <span>
              Mostrando só os movimentos do arquivo <strong>{importacaoFiltrada?.nomeOriginal ?? "escolhido"}</strong> que ainda esperam conciliação.
            </span>
            <Link href={href({ importacao: null })} className="text-xs font-semibold underline">Ver a fila inteira</Link>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-azul-noite">Fila de revisão ({props.totalFila})</h2>
            <div role="tablist" className="flex gap-1 text-xs">
              {(
                [
                  ["lista", "Um a um"],
                  ["lote", "Em lote"],
                  ["conciliados", `Conciliados (${props.decisoes.length})`],
                ] as const
              ).map(([valor, rotulo]) => (
                <button
                  key={valor}
                  type="button"
                  role="tab"
                  aria-selected={visao === valor}
                  onClick={() => setVisao(valor)}
                  className={`rounded-md border px-2.5 py-1 font-semibold ${visao === valor ? "border-ambar bg-ambar text-azul-noite" : "border-cinza-claro text-azul-noite"}`}
                >
                  {rotulo}
                </button>
              ))}
            </div>
          </div>
          <div className={`flex flex-wrap gap-1 text-xs ${visao === "conciliados" ? "hidden" : ""}`}>
            {[
              ["todos", "Todos"],
              ["pendente", "Pendentes"],
              ["revisar", "Revisar"],
            ].map(([valor, rotulo]) => (
              <Filtro key={valor} ativo={props.filtros.estado === valor} href={href({ estado: valor })}>{rotulo}</Filtro>
            ))}
            <span className="mx-1 text-cinza-medio">|</span>
            {[
              ["todas", "Entradas e saídas"],
              ["entrada", "Entradas"],
              ["saida", "Saídas"],
            ].map(([valor, rotulo]) => (
              <Filtro key={valor} ativo={props.filtros.direcao === valor} href={href({ direcao: valor })}>{rotulo}</Filtro>
            ))}
            {props.filtros.importacaoId && <Filtro ativo href={href({ importacao: null })}>Só este arquivo ✕</Filtro>}
          </div>
        </div>
        {aviso && (
          <div role="status" className={`flex items-start justify-between gap-2 rounded-md border p-2 text-sm ${aviso.tipo === "ok" ? "border-verde bg-verde/10 text-verde" : "border-vermelho bg-vermelho/5 text-vermelho"}`}>
            <span>{aviso.texto}</span>
            <button type="button" onClick={() => setAviso(null)} className="text-xs underline">Fechar</button>
          </div>
        )}
        {visao === "conciliados" ? (
          <Conciliados decisoes={props.decisoes} podeGestao={props.podeGestao} aoConcluir={(texto) => setAviso({ tipo: "ok", texto })} />
        ) : props.fila.length === 0 ? (
          <p className="rounded-lg border border-cinza-claro bg-branco p-4 text-sm text-cinza-medio">
            {props.filtros.importacaoId
              ? "Nenhum movimento deste arquivo esperando conciliação: os que vieram dele já foram conciliados ou ignorados (veja a aba Conciliados)."
              : "Nada na fila com estes filtros."}
          </p>
        ) : visao === "lote" ? (
          <FilaLote fila={props.fila} contexto={contexto} aoConcluir={(texto) => setAviso({ tipo: "ok", texto })} />
        ) : (
          <TabelaRolavel className="max-h-[75vh] rounded-lg border border-cinza-claro bg-branco" ariaLabel="Fila de revisão">
            <table className="w-full min-w-[1200px] text-sm">
              <thead>
                <tr className="bg-azul-petroleo text-branco">
                  <Th fixo soTelaLarga larguraFixa="104px">Data</Th>
                  <Th fixo soTelaLarga esquerda="104px">Descrição</Th>
                  <Th align="right">Valor</Th>
                  <Th>Natureza</Th>
                  <Th>Situação</Th>
                  <Th>Plano de Contas sugerido</Th>
                  <Th>Confiança</Th>
                  <Th>Motivo</Th>
                  <Th>Leitura</Th>
                  <Th> </Th>
                </tr>
              </thead>
              <tbody>
                {props.fila.map((m) => (
                  <tr key={m.id} className="border-t border-cinza-claro whitespace-nowrap">
                    <td className="z-10 w-[104px] min-w-[104px] bg-branco px-3 py-2 md:sticky md:left-0">{formatarDataBr(m.data)}</td>
                    <td
                      className="z-10 max-w-[220px] min-w-[220px] truncate bg-branco px-3 py-2 md:sticky md:left-[104px] md:max-w-[300px] md:min-w-[300px] md:border-r md:border-cinza-claro"
                      title={m.descricaoOriginal}
                    >
                      {m.descricaoOriginal}
                    </td>
                    <td className={`px-3 py-2 text-right whitespace-nowrap font-semibold ${m.direcao === "saida" ? "text-vermelho" : "text-verde"}`}>
                      {m.direcao === "saida" ? "-" : "+"} {brl(m.valor)}
                    </td>
                    <td className="px-3 py-2">{TEXTO_NATUREZA[m.natureza] ?? m.natureza}</td>
                    <td className="max-w-[200px] truncate px-3 py-2" title={m.motivoRevisao ? textoMotivo(m.motivoRevisao) : undefined}>
                      {m.estado === "revisar" ? <span className="font-semibold text-azul-noite underline decoration-ambar decoration-2">Revisar</span> : "Pendente"}
                      {m.motivoRevisao && <span className="text-xs text-cinza-medio"> · {textoMotivo(m.motivoRevisao)}</span>}
                    </td>
                    <td
                      className="max-w-[240px] truncate px-3 py-2"
                      title={m.sugestao?.categoriaId ? props.planoDeContas[m.sugestao.categoriaId] : "O Hub ainda não tem regra nem histórico para sugerir"}
                    >
                      {m.sugestao?.categoriaId ? props.planoDeContas[m.sugestao.categoriaId] ?? "-" : <span className="text-cinza-medio">Sem sugestão</span>}
                    </td>
                    <td className="px-3 py-2">
                      {rotuloConfianca(m.sugestao?.confianca)}
                      <SeloSugestao sugestao={m.sugestao} />
                    </td>
                    <td className="max-w-[280px] truncate px-3 py-2 text-xs" title={m.sugestao ? TEXTO_MOTIVO_SUGESTAO[m.sugestao.motivoCodigo] : undefined}>
                      {m.sugestao ? TEXTO_FONTE_SUGESTAO[m.sugestao.fonte] ?? m.sugestao.fonte : "-"}
                      {m.sugestao && TEXTO_MOTIVO_SUGESTAO[m.sugestao.motivoCodigo] && (
                        <span className="text-cinza-medio"> · {TEXTO_MOTIVO_SUGESTAO[m.sugestao.motivoCodigo]}</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs">{m.fonteExtracao === "ia" ? "IA" : "Local"}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-xs">
                      <button type="button" onClick={() => setConciliarDe(m)} className="rounded-md bg-ambar px-2.5 py-1 font-bold text-azul-noite hover:brightness-95">
                        Conciliar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaRolavel>
        )}
        {visao !== "conciliados" && <Paginacao atual={props.pagina} total={totalPaginas} link={(n) => href({ pagina: n })} />}
      </section>

      <ModalFlutuante aberto={importando} onFechar={() => setImportando(false)}>
        <FormularioImportacao
          contas={props.contas.filter((c) => c.ativo)}
          nomeConta={nomeConta}
          iaDocumentos={props.iaDocumentos}
          onFechar={() => setImportando(false)}
        />
      </ModalFlutuante>
      <ModalFlutuante aberto={descartarDe !== null} onFechar={() => setDescartarDe(null)}>
        {descartarDe && (
          <Descartar importacao={descartarDe} nomeConta={nomeConta.get(descartarDe.contaFinanceiraId) ?? ""} onFechar={() => setDescartarDe(null)} />
        )}
      </ModalFlutuante>
      <ModalFlutuante aberto={alertaDe !== null} onFechar={() => setAlertaDe(null)}>
        {alertaDe && (
          <AlertaConta
            importacaoId={alertaDe.id}
            texto={textoAlertaConta({
              escolhida: nomeConta.get(alertaDe.contaFinanceiraId) ?? "",
              motivo: alertaDe.contaConferenciaMotivo,
              detectada: alertaDe.contaDetectada,
              sugerida: alertaDe.contaSugeridaId ? nomeConta.get(alertaDe.contaSugeridaId) ?? null : null,
            })}
            onDescartar={() => {
              setDescartarDe(alertaDe);
              setAlertaDe(null);
            }}
            onFechar={() => setAlertaDe(null)}
          />
        )}
      </ModalFlutuante>
      <ModalFlutuante aberto={naoConferidaDe !== null} onFechar={() => setNaoConferidaDe(null)}>
        {naoConferidaDe && (
          <ContaNaoConferida
            importacao={naoConferidaDe}
            nomeConta={nomeConta.get(naoConferidaDe.contaFinanceiraId) ?? ""}
            onFechar={() => setNaoConferidaDe(null)}
          />
        )}
      </ModalFlutuante>
      <ModalFlutuante aberto={errosDe !== null} onFechar={() => setErrosDe(null)}>
        {errosDe && <ErrosImportacao importacao={errosDe} onFechar={() => setErrosDe(null)} />}
      </ModalFlutuante>
      <ModalFlutuante aberto={conciliarDe !== null} onFechar={() => setConciliarDe(null)} larga semBotaoFechar>
        {conciliarDe && (
          <ConciliarMovimento key={conciliarDe.id} movimento={conciliarDe} contexto={contexto} aoConcluir={concluir} onFechar={() => setConciliarDe(null)} />
        )}
      </ModalFlutuante>
    </div>
  );
}

/** Selo da origem da sugestão: regra confirmada da unidade (com o nome, se houver) ou IA. */
function SeloSugestao({ sugestao }: { sugestao: ItemFila["sugestao"] }) {
  if (!sugestao?.categoriaId) return null;
  if (sugestao.fonte === "regra_unidade") {
    return (
      <span className="ml-1 rounded-full bg-azul-petroleo/10 px-2 py-0.5 text-xs font-semibold text-azul-petroleo" title={sugestao.regraNome ?? "Regra confirmada da unidade"}>
        por regra{sugestao.regraNome ? `: ${sugestao.regraNome}` : ""}
      </span>
    );
  }
  if (sugestao.fonte === "ia") {
    return <span className="ml-1 rounded-full bg-ambar/20 px-2 py-0.5 text-xs font-semibold text-azul-noite" title="Sugestão da IA: confira antes de confirmar">IA</span>;
  }
  return null;
}

function rotuloConfianca(c: string | undefined): string {
  return c === "alta" ? "Alta" : c === "media" ? "Média" : c === "baixa" ? "Baixa" : "-";
}

function Filtro({ ativo, href, children }: { ativo: boolean; href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={`rounded-full border px-2.5 py-1 ${ativo ? "border-azul-petroleo bg-azul-petroleo text-branco" : "border-cinza-claro text-azul-noite"}`}>
      {children}
    </Link>
  );
}

function BotaoReprocessar({ importacaoId }: { importacaoId: string }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [mensagem, setMensagem] = useState<string | null>(null);
  return (
    <span className="flex flex-col gap-1">
      <button
        type="button"
        disabled={pendente}
        onClick={() =>
          iniciar(async () => {
            const r = await reprocessarImportacaoAction(importacaoId);
            setMensagem(r.ok ? null : r.mensagem);
            // Sucesso já vem revalidado pela action; só a falha busca de novo.
            if (!r.ok) router.refresh();
          })
        }
        className="font-semibold text-azul-petroleo underline disabled:opacity-50"
      >
        {pendente ? "Lendo..." : "Ler de novo"}
      </button>
      {mensagem && <span className="max-w-[160px] whitespace-normal text-vermelho">{mensagem}</span>}
    </span>
  );
}

function SeloConta({ importacao: i, onAbrirAlerta, onAbrirNaoConferida }: {
  importacao: ImportacaoResumo;
  onAbrirAlerta: () => void;
  onAbrirNaoConferida: () => void;
}) {
  if (i.contaConferencia === "divergente" && !i.contaConfirmadaEm) {
    return (
      <button type="button" onClick={onAbrirAlerta} className="mt-0.5 block text-left text-xs font-bold text-vermelho underline">
        A conta não bate com o extrato
      </button>
    );
  }
  if (i.contaConferencia === "divergente") return <div className="text-xs text-cinza-medio">Conta confirmada por você apesar do alerta</div>;
  if (i.contaConferencia === "confere") {
    return <div className="text-xs text-verde">Conta conferida ({descreverContaDetectada(i.contaDetectada)})</div>;
  }
  if (i.contaConferencia === "nao_verificavel") {
    return (
      <button
        type="button"
        onClick={onAbrirNaoConferida}
        title={TEXTO_CONTA_NAO_VERIFICAVEL[i.contaConferenciaMotivo ?? ""] ?? "Conta não conferida"}
        className="mt-0.5 block text-left text-xs text-cinza-medio underline decoration-dotted"
      >
        Conta não conferida: por quê?
      </button>
    );
  }
  return null;
}

function ContaNaoConferida({ importacao: i, nomeConta, onFechar }: { importacao: ImportacaoResumo; nomeConta: string; onFechar: () => void }) {
  const t = CONTA_NAO_CONFERIDA[i.contaConferenciaMotivo ?? ""] ?? CONTA_NAO_CONFERIDA_PADRAO;
  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold text-azul-noite">Conta não conferida</h2>
      <p className="text-sm text-cinza-medio">
        {i.nomeOriginal} · enviado na conta {nomeConta}
      </p>
      <div className="flex flex-col gap-1">
        <span className="text-[11px] font-bold uppercase tracking-wide text-cinza-medio">Por que</span>
        <p className="text-sm">{t.porque}</p>
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-[11px] font-bold uppercase tracking-wide text-cinza-medio">O que fazer</span>
        <p className="text-sm">{t.comoResolver}</p>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        {i.contaConferenciaMotivo === "conta_sem_numero_cadastrado" && (
          <Link href="/financeiro-gerencial/contas" className="rounded-md bg-ambar px-3 py-1.5 text-sm font-bold text-azul-noite">
            Abrir Contas financeiras
          </Link>
        )}
        <button type="button" onClick={onFechar} className="rounded-md px-3 py-1.5 text-sm text-cinza-medio">Fechar</button>
      </div>
    </div>
  );
}

function AlertaConta({ importacaoId, texto, onDescartar, onFechar }: {
  importacaoId: string;
  texto: string;
  onDescartar: () => void;
  onFechar: () => void;
}) {
  const [pendente, iniciar] = useTransition();
  const [mensagem, setMensagem] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold text-vermelho">A conta não bate com o extrato</h2>
      <p className="text-sm">{texto}</p>
      <p className="text-sm font-semibold">Tem certeza de que este extrato é da conta que você escolheu?</p>
      <p className="text-xs text-cinza-medio">Enquanto não houver resposta, esta importação não pode ser consolidada no financeiro.</p>
      {mensagem && <p role="status" className="text-sm text-vermelho">{mensagem}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onFechar} className="rounded-md px-3 py-1.5 text-sm text-cinza-medio">Decidir depois</button>
        <button type="button" onClick={onDescartar} className="rounded-md border border-vermelho px-3 py-1.5 text-sm font-semibold text-vermelho">
          Não, descartar importação
        </button>
        <button
          type="button"
          disabled={pendente}
          onClick={() =>
            iniciar(async () => {
              const r = await confirmarContaAction(importacaoId);
              if (!r.ok) {
                setMensagem(r.mensagem);
                return;
              }
              onFechar();
            })
          }
          className="rounded-md bg-ambar px-3 py-1.5 text-sm font-bold text-azul-noite disabled:opacity-50"
        >
          {pendente ? "Confirmando..." : "Sim, é desta conta"}
        </button>
      </div>
    </div>
  );
}

function Descartar({ importacao, nomeConta, onFechar }: { importacao: ImportacaoResumo; nomeConta: string; onFechar: () => void }) {
  const sugerido = motivoDescarteSugerido(importacao);
  const [motivo, setMotivo] = useState<string>(sugerido);
  const [pendente, iniciar] = useTransition();
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [feito, setFeito] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold text-azul-noite">Descartar importação</h2>
      <p className="text-sm">
        {importacao.nomeOriginal} · {nomeConta}
        {importacao.movimentosNovos > 0 && ` · ${importacao.movimentosNovos} movimentos saem da fila`}
      </p>
      <p className="text-xs text-cinza-medio">
        A importação continua na lista como descartada, para histórico. Você pode enviar o mesmo arquivo de novo na conta certa.
      </p>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-semibold">Motivo</span>
        <select value={motivo} onChange={(e) => setMotivo(e.target.value)} disabled={feito} className="rounded-md border border-cinza-claro bg-branco px-3 py-2">
          <option value="" disabled>Escolha o motivo</option>
          {OPCOES_DESCARTE.map((o) => (
            <option key={o.valor} value={o.valor}>{o.rotulo}</option>
          ))}
        </select>
      </label>
      {sugerido === "arquivo_repetido" && (
        <p className="text-xs text-azul-noite">
          O Hub já marcou &quot;Arquivo repetido&quot;: {importacao.duplicadaDeId
            ? "este é o mesmo arquivo de um envio anterior."
            : "nada deste arquivo é novo, os movimentos já tinham vindo em outro arquivo desta conta."}
        </p>
      )}
      {mensagem && <p role="status" className={`text-sm ${feito ? "text-verde" : "text-vermelho"}`}>{mensagem}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onFechar} className="rounded-md px-3 py-1.5 text-sm text-cinza-medio">{feito ? "Fechar" : "Cancelar"}</button>
        {!feito && (
          <button
            type="button"
            disabled={pendente || !motivo}
            onClick={() =>
              iniciar(async () => {
                const r = await descartarImportacaoAction({ importacaoId: importacao.id, motivo });
                setMensagem(r.mensagem);
                if (r.ok) setFeito(true);
              })
            }
            className="rounded-md bg-vermelho px-3 py-1.5 text-sm font-bold text-branco disabled:opacity-50"
          >
            {pendente ? "Descartando..." : "Descartar"}
          </button>
        )}
      </div>
    </div>
  );
}

function descreverResultado(r: RespostaImportacao): string {
  if (!r.ok) return r.mensagem;
  const x = r.resultado;
  if (x.tipo === "quarentena") return `Arquivo em quarentena: ${textoMotivo(x.motivo)}. Nada foi lido.`;
  if (x.tipo === "duplicada") return "Este arquivo já foi importado nesta conta. Nada novo foi criado.";
  const s = x.resultado;
  if (s.situacao === "falhou") return `A leitura falhou: ${textoMotivo(s.motivo)}. Nenhuma movimentação foi gravada.`;
  return `${s.situacao === "parcial" ? "Importação parcial" : "Importação concluída"}: ${s.movimentos_novos ?? 0} novos, ${s.possiveis_duplicidades ?? 0} possíveis duplicidades, ${s.linhas_com_erro ?? 0} linhas com erro.${s.casados ? ` ${s.casados} já estavam registradas e foram casadas sozinhas: veja em Conciliados.` : ""}`;
}

function FormularioImportacao({ contas, nomeConta, iaDocumentos, onFechar }: {
  contas: Conta[];
  nomeConta: Map<string, string>;
  iaDocumentos: boolean;
  onFechar: () => void;
}) {
  const router = useRouter();
  const [conta, setConta] = useState("");
  const [pendente, iniciar] = useTransition();
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [alerta, setAlerta] = useState<{ importacaoId: string; texto: string } | null>(null);
  const [confirmando, iniciarConfirmacao] = useTransition();

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const dados = new FormData(e.currentTarget);
    dados.set("contaFinanceiraId", conta);
    setAlerta(null);
    iniciar(async () => {
      // Acima de 4 MB o envio nem chega ao servidor: foto é reduzida aqui; PDF precisa vir em partes.
      const arquivo = dados.get("arquivo");
      if (arquivo instanceof File && arquivo.size > TAMANHO_MAXIMO_BYTES) {
        const menor = /\.(jpe?g|png|webp)$/i.test(arquivo.name) ? await reduzirFotoGrande(arquivo, TAMANHO_MAXIMO_BYTES) : null;
        if (!menor) {
          setMensagem("O arquivo passa de 4 MB, o limite da Conciliação. Baixe o extrato do banco em OFX ou mande um período menor por vez.");
          return;
        }
        dados.set("arquivo", menor);
      }
      const r = await importarDocumentoAction(dados);
      setMensagem(descreverResultado(r));
      if (r.ok && r.resultado.tipo === "registrada" && r.resultado.conta?.conferencia === "divergente") {
        const c = r.resultado.conta;
        setAlerta({
          importacaoId: r.resultado.importacaoId,
          texto: textoAlertaConta({
            escolhida: nomeConta.get(conta) ?? "",
            motivo: c.motivo,
            detectada: c.detectada,
            sugerida: c.sugerida ? nomeConta.get(c.sugerida) ?? null : null,
          }),
        });
      }
      // Sucesso já vem revalidado pela action; só a falha busca de novo.
      if (!r.ok) router.refresh();
    });
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold text-azul-noite">Importar documento</h2>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-semibold">Conta financeira</span>
        <SeletorComBusca value={conta} opcoes={contas.map((c) => ({ id: c.id, label: c.nome }))} onChange={setConta} placeholder="Escolha a conta do extrato" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-semibold">Tipo de documento</span>
        <select name="tipoDocumento" defaultValue="extrato" className="rounded-md border border-cinza-claro bg-branco px-3 py-2">
          <option value="extrato">Extrato do período</option>
          <option value="comprovante">Comprovante de um pagamento</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-semibold">Arquivo (OFX, CSV, PDF ou imagem, até 4 MB)</span>
        <input name="arquivo" type="file" required accept=".ofx,.csv,.pdf,.jpg,.jpeg,.png,.webp" className="text-sm" />
      </label>
      <p className="text-xs text-cinza-medio">
        O sistema lê primeiro no próprio servidor. {iaDocumentos
          ? "Se o layout não tiver leitura local (ou for imagem), o documento inteiro é enviado à IA da Anthropic, com custo registrado."
          : "A leitura por IA está desligada para esta unidade: PDF sem leitura local e imagem não são lidos."}
      </p>
      {mensagem && <p role="status" className="rounded-md bg-cinza-claro/40 p-2 text-sm">{mensagem}</p>}
      {alerta && (
        <div role="alert" className="flex flex-col gap-2 rounded-md border-2 border-vermelho bg-vermelho/5 p-3 text-sm">
          <p className="font-bold text-vermelho">A conta não bate com o extrato</p>
          <p>{alerta.texto}</p>
          <p className="font-semibold">Tem certeza de que este extrato é da conta que você escolheu?</p>
          <p className="text-xs text-cinza-medio">Se não for, feche e use &quot;Descartar&quot; na lista de importações. Depois envie de novo na conta certa.</p>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={confirmando}
              onClick={() =>
                iniciarConfirmacao(async () => {
                  const r = await confirmarContaAction(alerta.importacaoId);
                  setMensagem(r.mensagem);
                  if (r.ok) setAlerta(null);
                  else router.refresh();
                })
              }
              className="rounded-md bg-ambar px-3 py-1.5 text-xs font-bold text-azul-noite disabled:opacity-50"
            >
              {confirmando ? "Confirmando..." : "Sim, é desta conta"}
            </button>
          </div>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onFechar} className="rounded-md px-3 py-1.5 text-sm text-cinza-medio">Fechar</button>
        <button type="submit" disabled={pendente || !conta} className="rounded-md bg-ambar px-3 py-1.5 text-sm font-bold text-azul-noite disabled:opacity-50">
          {pendente ? "Lendo o documento..." : "Importar"}
        </button>
      </div>
    </form>
  );
}

function ErrosImportacao({ importacao, onFechar }: { importacao: ImportacaoResumo; onFechar: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold text-azul-noite">Linhas que não foram lidas</h2>
      <p className="text-sm text-cinza-medio">{importacao.nomeOriginal}. Posição = ordem da linha no arquivo, começando em 1.</p>
      <ul className="max-h-[50vh] overflow-auto text-sm">
        {importacao.erros.map((e) => (
          <li key={e.posicao} className="border-t border-cinza-claro py-1">
            Linha {e.posicao + 1}: {textoMotivo(e.codigo)}
          </li>
        ))}
      </ul>
      {importacao.linhasComErro > importacao.erros.length && (
        <p className="text-xs text-cinza-medio">Mostrando as primeiras {importacao.erros.length} de {importacao.linhasComErro}.</p>
      )}
      <div className="flex justify-end">
        <button type="button" onClick={onFechar} className="rounded-md px-3 py-1.5 text-sm text-cinza-medio">Fechar</button>
      </div>
    </div>
  );
}
