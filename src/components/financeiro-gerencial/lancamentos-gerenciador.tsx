"use client";

import { BotaoTransferencia } from "@/components/financeiro-gerencial/transferencia-modal";
import { useEffect, useMemo, useState, useTransition, type FormEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  criarLancamentoAction,
  criarRecorrenciaAction,
  editarLancamentoAction,
  editarRecorrenciaAction,
  excluirLancamentoAction,
  obterRecorrenciaParaEdicaoAction,
  listarBaixasDaParcelaAction,
  registrarBaixaAction,
  registrarEstornoBaixaAction,
} from "@/app/(app)/financeiro-gerencial/lancamentos/actions";
import { CampoNumero } from "@/components/campo-numero";
import { Th } from "@/components/tabela";
import { DicaCalculo } from "@/components/dica-calculo";
import { TabelaRolavel } from "@/components/tabela-rolavel";
import { DicaVirarCelular } from "@/components/dica-virar-celular";
import { ModalFlutuante } from "@/components/modal-flutuante";
import { AvisoFalta } from "@/components/financeiro-gerencial/aviso-falta";
import { SeletorComBusca } from "@/components/financeiro-gerencial/seletor-com-busca";
import { DocumentoModal } from "@/components/financeiro-gerencial/documento-modal";
import { RateioPlanoContas } from "@/components/financeiro-gerencial/rateio-plano-contas";
import { problemaDoRateio, type LinhaRateio } from "@/lib/financeiro-gerencial/recorrencia-rateio";
import { ArquivosDaNota, EditarNotaLancada } from "@/components/financeiro-gerencial/nota-lancada";
import {
  arquivosDoLancamentoAction,
  listarContrapartesAction,
  trocarContraparteAction,
} from "@/app/(app)/financeiro-gerencial/lancamentos/documentos-actions";
import type { Contraparte, DocumentoParaEdicao } from "@/lib/banco/financeiro-documentos";
import { combinaBusca, textoBuscaLancamento } from "@/lib/financeiro-gerencial/busca-lancamentos";
import { partesDasNotas, type ParteDaNota } from "@/lib/financeiro-gerencial/partes-da-nota";
import { calcularSaldoAberto, somarValores } from "@/lib/financeiro-gerencial/parcelas";
import { formatarDataBr, hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";
import { listarContasComCaminho } from "@/lib/financeiro-gerencial/categorias";
import { contasQuePagam } from "@/lib/financeiro-gerencial/cartao";
import { planejarEdicaoRecorrencia, type OcorrenciaRecorrencia } from "@/lib/financeiro-gerencial/recorrencia";
import {
  entradaEditarLancamento,
  entradaEditarRecorrencia,
  estadoInicialEdicaoRecorrencia,
  modeloDaEdicaoRecorrencia,
  type EstadoEdicaoRecorrencia,
} from "@/lib/financeiro-gerencial/formularios-lancamento";
import type {
  Baixa,
  CategoriaFinanceira,
  ContaFinanceira,
  Lancamento,
  Parcela,
  StatusParcela,
  TipoLancamento,
} from "@/lib/financeiro-gerencial/tipos";

const STATUS_LABEL: Record<StatusParcela, string> = {
  aberto: "Em aberto",
  parcial: "Parcial",
  quitado: "Quitado",
  cancelado: "Cancelado",
};

const STATUS_CLASSE: Record<StatusParcela, string> = {
  aberto: "bg-ambar/20 text-azul-noite",
  parcial: "bg-azul-petroleo/20 text-azul-petroleo",
  quitado: "bg-verde/20 text-verde",
  cancelado: "bg-cinza-claro text-cinza-medio",
};

function formatarMoeda(v: number): string {
  return v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Fuso de Brasília - `toISOString()` (UTC) já dava o dia seguinte depois das 21h.
function hoje(): string {
  return hojeIsoBrasil();
}

function IconeEditar({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function IconeExcluir({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M3 6h18" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}

function IconeBaixa({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 3 3 5-6" />
    </svg>
  );
}

function IconeHistorico({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function IconeLupa({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}

function SetaOrdenacao({ ativa, direcao }: { ativa: boolean; direcao: "asc" | "desc" }) {
  if (!ativa) return null;
  return <span className="ml-1">{direcao === "asc" ? "▲" : "▼"}</span>;
}

type ColunaOrdenacao = "competencia" | "vencimento";
type LinhaTabela = { lancamento: Lancamento; parcela: Parcela };

/** Rótulo do vencimento da parcela muda pelo tipo - "Data de Recebimento"
 * numa receita, "Data de Pagamento" numa despesa (nunca "Vencimento" genérico
 * nem "1º vencimento" - ajuste pedido por Vinícius em 25/08 depois do teste
 * real). */
function rotuloDataParcela(tipo: TipoLancamento): string {
  return tipo === "receita" ? "Data de Recebimento" : "Data de Pagamento";
}

/** Botão de criar abre modal (item 1), Plano de Contas e Conta Financeira
 * viram seletor com busca (item 3), Conta Financeira é opcional (item 5),
 * parcelas viram linhas manuais de Vencimento/Valor com recorrência opcional
 * (item 6) - correção de 25/08 do Financeiro gerencial. Tabela segue o
 * padrão do resto do app (`Th` + cabeçalho `bg-azul-petroleo text-branco` +
 * `TabelaRolavel` pro zoom/scroll horizontal) e a ordem de colunas da
 * planilha modelo - ajustes pedidos por Vinícius depois do teste real. */
export function LancamentosGerenciador({
  tipo,
  lancamentos,
  categorias,
  contas,
  podeGerir,
}: {
  tipo: TipoLancamento;
  lancamentos: Lancamento[];
  categorias: CategoriaFinanceira[];
  contas: ContaFinanceira[];
  /** Só Gestão/master edita lançamento já salvo (RLS `fin_lancamentos_update_gestao`). */
  podeGerir: boolean;
}) {
  const titulo = tipo === "receita" ? "Receitas" : "Despesas";
  // Atalho "Nova despesa"/"Nova receita" (Início e busca do piloto) chega com
  // `?novo=1` e abre o modal de criação - também quando a pessoa já está nesta
  // tela (o Next não remonta o componente, só o parâmetro muda).
  const router = useRouter();
  const pathname = usePathname();
  const parametros = useSearchParams();
  const pedeNovo = parametros.get("novo") === "1";
  const [criando, setCriando] = useState(pedeNovo);
  const [pedeNovoAnterior, setPedeNovoAnterior] = useState(pedeNovo);
  if (pedeNovo !== pedeNovoAnterior) {
    setPedeNovoAnterior(pedeNovo);
    if (pedeNovo) setCriando(true);
  }
  // O `?novo=1` sai da URL pelo router (não volta depois de salvar e o F5 não reabre o modal).
  useEffect(() => {
    if (!pedeNovo) return;
    const restantes = new URLSearchParams(parametros.toString());
    restantes.delete("novo");
    const consulta = restantes.toString();
    router.replace(consulta ? `${pathname}?${consulta}` : pathname, { scroll: false });
  }, [pedeNovo, parametros, pathname, router]);
  const [criandoDocumento, setCriandoDocumento] = useState(false);
  const [editando, setEditando] = useState<Lancamento | null>(null);
  // `?editar=<id>` (detalhe da conta na DRE, 08/12/2026): abre a edição daquele lançamento
  // e o parâmetro sai da URL, para o F5 não reabrir.
  const pedeEditar = parametros.get("editar");
  const [pedeEditarAnterior, setPedeEditarAnterior] = useState<string | null>(null);
  if (pedeEditar !== pedeEditarAnterior) {
    setPedeEditarAnterior(pedeEditar);
    const alvo = pedeEditar ? lancamentos.find((l) => l.id === pedeEditar) : undefined;
    if (alvo) setEditando(alvo);
  }
  useEffect(() => {
    if (!pedeEditar) return;
    const restantes = new URLSearchParams(parametros.toString());
    restantes.delete("editar");
    const consulta = restantes.toString();
    router.replace(consulta ? `${pathname}?${consulta}` : pathname, { scroll: false });
  }, [pedeEditar, parametros, pathname, router]);
  const rotuloData = rotuloDataParcela(tipo);

  const opcoesCategoriaFiltro = useMemo(() => listarContasComCaminho(categorias, { incluirProvisao: tipo === "despesa" }), [categorias, tipo]);

  const [busca, setBusca] = useState("");
  const [filtroCategoriaId, setFiltroCategoriaId] = useState("");
  const [filtroStatus, setFiltroStatus] = useState<StatusParcela | "">("");
  const [competenciaDe, setCompetenciaDe] = useState("");
  const [competenciaAte, setCompetenciaAte] = useState("");
  const [vencimentoDe, setVencimentoDe] = useState("");
  const [vencimentoAte, setVencimentoAte] = useState("");
  const [coluna, setColuna] = useState<ColunaOrdenacao>("competencia");
  const [direcao, setDirecao] = useState<"asc" | "desc">("desc");

  function ordenarPor(c: ColunaOrdenacao) {
    if (coluna === c) {
      setDirecao((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setColuna(c);
      setDirecao("desc");
    }
  }

  function limparFiltros() {
    setBusca("");
    setFiltroCategoriaId("");
    setFiltroStatus("");
    setCompetenciaDe("");
    setCompetenciaAte("");
    setVencimentoDe("");
    setVencimentoAte("");
  }

  const filtrosAtivos =
    busca !== "" ||
    filtroCategoriaId !== "" ||
    filtroStatus !== "" ||
    competenciaDe !== "" ||
    competenciaAte !== "" ||
    vencimentoDe !== "" ||
    vencimentoAte !== "";

  const todasAsLinhas = useMemo<LinhaTabela[]>(
    () => lancamentos.flatMap((lancamento) => lancamento.parcelas.map((parcela) => ({ lancamento, parcela }))),
    [lancamentos],
  );

  // Nota dividida em vários Plano de Contas: cada linha diz que é parte dela (03/12/2026).
  const partes = useMemo(() => partesDasNotas(todasAsLinhas), [todasAsLinhas]);

  const nomeConta = useMemo(() => {
    const porId = new Map(contas.map((c) => [c.id, c.nome]));
    return (id: string | null) => (id ? (porId.get(id) ?? null) : null);
  }, [contas]);

  const linhasFiltradas = useMemo(() => {
    const termo = busca.trim();
    return todasAsLinhas.filter(({ lancamento, parcela }) => {
      if (termo && !combinaBusca(textoBuscaLancamento(lancamento, parcela, nomeConta), termo)) return false;
      if (filtroCategoriaId && lancamento.categoriaId !== filtroCategoriaId) return false;
      if (filtroStatus && parcela.status !== filtroStatus) return false;
      if (competenciaDe && lancamento.dataCompetencia < competenciaDe) return false;
      if (competenciaAte && lancamento.dataCompetencia > competenciaAte) return false;
      if (vencimentoDe && parcela.dataPrevista < vencimentoDe) return false;
      if (vencimentoAte && parcela.dataPrevista > vencimentoAte) return false;
      return true;
    });
  }, [todasAsLinhas, nomeConta, busca, filtroCategoriaId, filtroStatus, competenciaDe, competenciaAte, vencimentoDe, vencimentoAte]);

  const linhasOrdenadas = useMemo(() => {
    const sinal = direcao === "asc" ? 1 : -1;
    return [...linhasFiltradas].sort((a, b) => {
      const chaveA = coluna === "competencia" ? a.lancamento.dataCompetencia : a.parcela.dataPrevista;
      const chaveB = coluna === "competencia" ? b.lancamento.dataCompetencia : b.parcela.dataPrevista;
      return sinal * chaveA.localeCompare(chaveB);
    });
  }, [linhasFiltradas, coluna, direcao]);

  const totalValor = useMemo(() => somarValores(linhasOrdenadas.map((l) => l.parcela.valor)), [linhasOrdenadas]);

  return (
    // `data-tabela-larga`: com o celular deitado o shell solta cabeçalho e barra inferior.
    <div className="flex flex-col gap-5 pb-10" data-tabela-larga>
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold text-azul-noite">{titulo}</h1>
        <div className="flex flex-wrap justify-end gap-2">
          <BotaoTransferencia contas={contas} />
          <button
            type="button"
            onClick={() => setCriandoDocumento(true)}
            className="shrink-0 rounded-md border border-ambar px-3 py-1.5 text-xs font-bold text-azul-noite hover:bg-ambar/10"
          >
            + Nota com vários Plano de Contas
          </button>
          <button
            type="button"
            onClick={() => setCriando(true)}
            className="shrink-0 rounded-md bg-ambar px-3 py-1.5 text-xs font-bold text-azul-noite hover:brightness-95"
          >
            + {tipo === "receita" ? "Nova receita" : "Nova despesa"}
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-lg border border-cinza-claro bg-branco p-3">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-xs font-semibold text-cinza-medio">
            Buscar
            <div className="relative">
              <IconeLupa className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-cinza-medio" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder={`${tipo === "receita" ? "Cliente" : "Fornecedor"}, CNPJ, nº da nota, valor, data, descrição...`}
                className="w-full rounded-md border border-cinza-claro py-1.5 pl-8 pr-2 text-sm text-cinza focus:border-ambar focus:outline-none"
              />
            </div>
          </label>
          <label className="flex min-w-[220px] flex-col gap-1 text-xs font-semibold text-cinza-medio">
            Plano de Contas
            <SeletorComBusca
              value={filtroCategoriaId}
              opcoes={opcoesCategoriaFiltro.map((c) => ({ id: c.id, label: c.rotulo }))}
              onChange={setFiltroCategoriaId}
              placeholder="Todas"
              vazioLabel="Todas"
            />
          </label>
          <label className="flex min-w-[130px] flex-col gap-1 text-xs font-semibold text-cinza-medio">
            Status
            <select
              value={filtroStatus}
              onChange={(e) => setFiltroStatus(e.target.value as StatusParcela | "")}
              className="w-full rounded-md border border-cinza-claro px-2 py-1.5 text-sm text-cinza"
            >
              <option value="">Todos</option>
              {(Object.keys(STATUS_LABEL) as StatusParcela[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs font-semibold text-cinza-medio">
            Competência de
            <input
              type="date"
              value={competenciaDe}
              onChange={(e) => setCompetenciaDe(e.target.value)}
              className="rounded-md border border-cinza-claro px-2 py-1.5 text-sm text-cinza"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-cinza-medio">
            até
            <input
              type="date"
              value={competenciaAte}
              onChange={(e) => setCompetenciaAte(e.target.value)}
              className="rounded-md border border-cinza-claro px-2 py-1.5 text-sm text-cinza"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-cinza-medio">
            {rotuloData} de
            <input
              type="date"
              value={vencimentoDe}
              onChange={(e) => setVencimentoDe(e.target.value)}
              className="rounded-md border border-cinza-claro px-2 py-1.5 text-sm text-cinza"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-cinza-medio">
            até
            <input
              type="date"
              value={vencimentoAte}
              onChange={(e) => setVencimentoAte(e.target.value)}
              className="rounded-md border border-cinza-claro px-2 py-1.5 text-sm text-cinza"
            />
          </label>
          {filtrosAtivos && (
            <button
              type="button"
              onClick={limparFiltros}
              className="rounded-md border border-cinza-claro px-3 py-1.5 text-xs font-semibold text-cinza-medio hover:bg-off-white"
            >
              Limpar filtros
            </button>
          )}
        </div>
      </div>

      <DicaVirarCelular />
      <TabelaRolavel className="max-h-[70vh] rounded-lg border border-cinza-claro bg-branco" ariaLabel={`Tabela de ${titulo.toLowerCase()}`}>
        <table className="w-full min-w-[1140px] text-sm">
          <thead>
            <tr className="bg-azul-petroleo text-branco">
              <Th larguraFixa="96px">
                <button type="button" onClick={() => ordenarPor("competencia")} className="hover:underline">
                  Data de Competência
                  <SetaOrdenacao ativa={coluna === "competencia"} direcao={direcao} />
                </button>
              </Th>
              <Th larguraFixa="96px">
                <button type="button" onClick={() => ordenarPor("vencimento")} className="hover:underline">
                  {rotuloData}
                  <SetaOrdenacao ativa={coluna === "vencimento"} direcao={direcao} />
                </button>
              </Th>
              <Th align="right" larguraFixa="104px">
                <span className="inline-flex items-center gap-1">
                  Valor
                  <DicaCalculo
                    rotulo="Valor"
                    texto="Valor desta linha. Nota dividida em vários Plano de Contas aparece numa linha por Plano de Contas, cada uma com a sua parte do valor; o total da nota aparece embaixo do fornecedor."
                  />
                </span>
              </Th>
              <Th>Descrição / itens da nota</Th>
              <Th>{tipo === "receita" ? "Cliente" : "Fornecedor"}</Th>
              <Th align="center" larguraFixa="72px">
                Parcela
              </Th>
              <Th>Plano de Contas</Th>
              <Th align="center" larguraFixa="116px">
                Status
              </Th>
              <Th align="center" larguraFixa="96px">
                Ação
              </Th>
            </tr>
          </thead>
          <tbody>
            {linhasOrdenadas.map(({ lancamento, parcela }) => (
              <LinhaParcela
                key={parcela.id}
                lancamento={lancamento}
                parcela={parcela}
                contas={contas}
                podeGerir={podeGerir}
                onEditar={() => setEditando(lancamento)}
                parteDaNota={partes.get(parcela.id)}
              />
            ))}
            {lancamentos.length === 0 && (
              <tr>
                <td colSpan={9} className="p-4 text-center text-sm text-cinza-medio">
                  Nenhum lançamento ainda.
                </td>
              </tr>
            )}
            {lancamentos.length > 0 && linhasOrdenadas.length === 0 && (
              <tr>
                <td colSpan={9} className="p-4 text-center text-sm text-cinza-medio">
                  Nenhum lançamento encontrado com esses filtros.
                </td>
              </tr>
            )}
          </tbody>
          {linhasOrdenadas.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-azul-petroleo bg-off-white font-semibold text-cinza">
                <td colSpan={2} className="px-3 py-2 text-right text-xs uppercase tracking-wide text-cinza-medio">
                  Total ({linhasOrdenadas.length} {linhasOrdenadas.length === 1 ? "lançamento" : "lançamentos"})
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right">R$ {formatarMoeda(totalValor)}</td>
                <td colSpan={6}></td>
              </tr>
            </tfoot>
          )}
        </table>
      </TabelaRolavel>

      <ModalFlutuante aberto={criando} onFechar={() => setCriando(false)}>
        <FormularioLancamento tipo={tipo} categorias={categorias} contas={contas} onSalvo={() => setCriando(false)} onCancelar={() => setCriando(false)} />
      </ModalFlutuante>

      <DocumentoModal
        aberto={criandoDocumento}
        onFechar={() => setCriandoDocumento(false)}
        categorias={categorias}
        contas={contas}
        valoresIniciais={{ tipo }}
        tipoFixo
      />

      {/* Nota abre larga, como no Revisar e lançar (01/12/2026). */}
      <ModalFlutuante aberto={editando !== null} onFechar={() => setEditando(null)} larga={Boolean(editando?.documentoId)}>
        {editando && <EdicaoLancamento lancamento={editando} categorias={categorias} contas={contas} onFechar={() => setEditando(null)} />}
      </ModalFlutuante>
    </div>
  );
}

type LinhaValor = { valor: number | null; dataPrevista: string };

function FormularioLancamento({
  tipo,
  categorias,
  contas,
  onSalvo,
  onCancelar,
}: {
  tipo: TipoLancamento;
  categorias: CategoriaFinanceira[];
  contas: ContaFinanceira[];
  onSalvo: () => void;
  onCancelar: () => void;
}) {
  const opcoesCategoria = useMemo(() => listarContasComCaminho(categorias, { incluirProvisao: tipo === "despesa" }), [categorias, tipo]);
  const opcoesConta = useMemo(() => contas.map((c) => ({ id: c.id, label: c.nome })), [contas]);
  const rotuloData = rotuloDataParcela(tipo);

  const [categoriaId, setCategoriaId] = useState(opcoesCategoria[0]?.id ?? "");
  const [descricao, setDescricao] = useState("");
  const [dataCompetencia, setDataCompetencia] = useState(hoje());
  const [contaFinanceiraId, setContaFinanceiraId] = useState("");
  const [observacao, setObservacao] = useState("");
  const [recorrente, setRecorrente] = useState(false);
  // Rateio em 2+ Plano de Contas, só na conta recorrente (01/12/2026).
  const [rateio, setRateio] = useState<LinhaRateio[] | null>(null);
  const problemaRateio = recorrente && rateio ? problemaDoRateio(rateio) : null;
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Modo comum: linhas manuais de Vencimento/Valor - 1 linha = à vista, 2+ = parcelado.
  const [linhas, setLinhas] = useState<LinhaValor[]>([{ valor: null, dataPrevista: hoje() }]);

  // Modo recorrente: reaproveita Data de Competência, Data de Pagamento e
  // Valor já digitados (1ª linha) - nunca um segundo conjunto de campos que
  // nasce com a data de hoje (bug relatado em 25/09). Só "até quando" é próprio.
  const [modoFim, setModoFim] = useState<"data" | "quantidade">("quantidade");
  const [dataFim, setDataFim] = useState("");
  const [quantidadeOcorrencias, setQuantidadeOcorrencias] = useState(12);

  function adicionarLinha() {
    setLinhas((atual) => [...atual, { valor: null, dataPrevista: hoje() }]);
  }
  function removerLinha(indice: number) {
    setLinhas((atual) => atual.filter((_, i) => i !== indice));
  }
  function atualizarLinha(indice: number, patch: Partial<LinhaValor>) {
    setLinhas((atual) => atual.map((linha, i) => (i === indice ? { ...linha, ...patch } : linha)));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    startTransition(async () => {
      if (recorrente) {
        const fim =
          modoFim === "data"
            ? { modo: "data" as const, dataFim }
            : { modo: "quantidade" as const, quantidadeOcorrencias };
        const primeira = linhas[0];
        const resultado = await criarRecorrenciaAction({
          tipo,
          categoriaId: rateio ? rateio[0].categoriaId : categoriaId,
          rateio: rateio ?? null,
          descricao,
          valor: primeira.valor ?? 0,
          diaVencimento: Number(primeira.dataPrevista.slice(8, 10)),
          dataInicio: primeira.dataPrevista,
          dataCompetencia,
          fim,
        });
        if (!resultado.ok) {
          setErro(resultado.mensagem);
          return;
        }
        onSalvo();
        return;
      }

      const resultado = await criarLancamentoAction({
        tipo,
        categoriaId,
        descricao,
        dataCompetencia,
        contaFinanceiraId: contaFinanceiraId || null,
        observacao,
        parcelas: linhas.map((l) => ({ valor: l.valor ?? 0, dataPrevista: l.dataPrevista })),
      });
      if (!resultado.ok) {
        setErro(resultado.mensagem);
        return;
      }
      onSalvo();
    });
  }

  const rotuloAdicionar = tipo === "receita" ? "+ Adicionar recebimento" : "+ Adicionar pagamento";

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold text-azul-noite">
        {tipo === "receita" ? "Nova receita" : "Nova despesa"}
      </h2>

      {recorrente ? (
        <RateioPlanoContas
          opcoes={opcoesCategoria.map((c) => ({ id: c.id, label: c.rotulo }))}
          categoriaId={categoriaId}
          onCategoria={setCategoriaId}
          rateio={rateio}
          onRateio={setRateio}
          valor={linhas[0]?.valor ?? null}
        />
      ) : (
        <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
          Plano de Contas
          <SeletorComBusca
            value={categoriaId}
            opcoes={opcoesCategoria.map((c) => ({ id: c.id, label: c.rotulo }))}
            onChange={setCategoriaId}
            placeholder="Selecionar conta..."
          />
        </label>
      )}

      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        Descrição
        <input
          required
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          className="w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza"
        />
      </label>

      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        {recorrente ? "Data de Competência (1ª ocorrência)" : "Data de Competência"}
        <input
          type="date"
          required
          value={dataCompetencia}
          onChange={(e) => setDataCompetencia(e.target.value)}
          className="w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza"
        />
      </label>

      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        Conta financeira
        <SeletorComBusca
          value={contaFinanceiraId}
          opcoes={opcoesConta}
          onChange={setContaFinanceiraId}
          placeholder="Nenhuma (decidir na baixa)"
          vazioLabel="Nenhuma (decidir na baixa)"
        />
      </label>

      <div className="flex flex-col gap-2 rounded-lg border border-cinza-claro p-3">
        <div className="text-[11px] font-bold uppercase tracking-wide text-cinza-medio">
          {recorrente ? `${rotuloData} e valor da 1ª ocorrência` : linhas.length > 1 ? "Parcelas" : rotuloData}
        </div>
        {/* Recorrente usa só a 1ª linha; as demais ficam guardadas (nada
            digitado some ao marcar/desmarcar). */}
        {(recorrente ? linhas.slice(0, 1) : linhas).map((linha, indice) => (
          <div key={indice} className="flex items-end gap-2">
            <label className="flex flex-1 flex-col gap-1 text-xs font-semibold text-cinza-medio">
              {!recorrente && linhas.length > 1 ? `${rotuloData} ${indice + 1}/${linhas.length}` : rotuloData}
              <input
                type="date"
                required
                value={linha.dataPrevista}
                onChange={(e) => atualizarLinha(indice, { dataPrevista: e.target.value })}
                className="w-full rounded-md border border-cinza-claro px-2 py-1.5 text-sm text-cinza"
              />
            </label>
            <label className="flex flex-1 flex-col gap-1 text-xs font-semibold text-cinza-medio">
              Valor
              <CampoNumero value={linha.valor} onChange={(v) => atualizarLinha(indice, { valor: v })} className="w-full" />
            </label>
            {!recorrente && linhas.length > 1 && (
              <button
                type="button"
                onClick={() => removerLinha(indice)}
                className="mb-1.5 shrink-0 text-xs font-semibold text-vermelho"
              >
                Remover
              </button>
            )}
          </div>
        ))}
        {!recorrente && (
          <button type="button" onClick={adicionarLinha} className="self-start text-xs font-semibold text-azul-petroleo">
            {rotuloAdicionar}
          </button>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <label className="flex items-center gap-2 text-sm font-semibold text-cinza-medio">
          <input type="checkbox" checked={recorrente} onChange={(e) => setRecorrente(e.target.checked)} />
          Esta conta é recorrente?
        </label>
        <p className="pl-6 text-xs text-cinza-medio">
          Use aqui pra conta fixa que se repete todo mês (ex: aluguel) - cada mês vira um lançamento
          próprio: a competência começa na Data de Competência informada e o{" "}
          {tipo === "receita" ? "recebimento" : "pagamento"} na {rotuloData} acima, os dois avançando um mês por
          ocorrência. Diferente de parcelar (as linhas de{" "}
          {rotuloAdicionar.toLowerCase()} acima), que é um valor só dividido em parcelas dentro da
          mesma competência.
        </p>
      </div>

      {recorrente && (
        <div className="flex flex-col gap-3 rounded-lg border border-cinza-claro p-3">
          <div className="flex flex-col gap-1.5">
            <div className="text-xs font-semibold text-cinza-medio">Até quando</div>
            <div className="flex gap-3 text-xs text-cinza-medio">
              <label className="flex items-center gap-1.5">
                <input type="radio" checked={modoFim === "quantidade"} onChange={() => setModoFim("quantidade")} />
                Número de ocorrências
              </label>
              <label className="flex items-center gap-1.5">
                <input type="radio" checked={modoFim === "data"} onChange={() => setModoFim("data")} />
                Data final
              </label>
            </div>
            {modoFim === "quantidade" ? (
              <input
                type="number"
                min={1}
                max={360}
                required
                value={quantidadeOcorrencias}
                onChange={(e) => setQuantidadeOcorrencias(Math.max(1, Number(e.target.value)))}
                className="w-full rounded-md border border-cinza-claro px-2 py-1.5 text-sm text-cinza"
              />
            ) : (
              <input
                type="date"
                required
                value={dataFim}
                onChange={(e) => setDataFim(e.target.value)}
                className="w-full rounded-md border border-cinza-claro px-2 py-1.5 text-sm text-cinza"
              />
            )}
          </div>
        </div>
      )}

      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        Observação
        <textarea
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          rows={2}
          className="w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza"
        />
      </label>

      <AvisoFalta itens={[problemaRateio ?? (!categoriaId && "Escolher o Plano de Contas")]} />
      {erro && <p className="text-sm text-vermelho">{erro}</p>}
      <div className="mt-1 flex gap-2">
        <button
          type="submit"
          disabled={isPending || !categoriaId || problemaRateio !== null}
          className="flex-1 rounded-lg bg-ambar px-4 py-2.5 text-sm font-bold text-azul-noite disabled:opacity-50"
        >
          {isPending ? "Salvando..." : "Salvar"}
        </button>
        <button
          type="button"
          onClick={onCancelar}
          disabled={isPending}
          className="flex-1 rounded-lg border border-cinza-claro px-4 py-2.5 text-sm font-semibold text-cinza-medio"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

/** Porta de entrada do lápis de editar (redesenho de 25/09): lançamento que
 * pertence a uma recorrência pergunta ANTES o que editar - só este
 * lançamento ou o pagamento recorrente inteiro. Os dois caminhos ficam no
 * mesmo modal (padrão de confirmação de "Excluir lançamento"). */
export function EdicaoLancamento({
  lancamento,
  categorias,
  contas,
  onFechar,
}: {
  lancamento: Lancamento;
  categorias: CategoriaFinanceira[];
  contas: ContaFinanceira[];
  onFechar: () => void;
}) {
  const recorrenciaId = lancamento.origem === "recorrencia" ? lancamento.recorrenciaId : null;
  const [modo, setModo] = useState<"escolher" | "este" | "recorrente">(recorrenciaId ? "escolher" : "este");

  // Lançamento que veio de nota (Caixa de Entrada ou "Nota com vários Plano de Contas"): abre a nota
  // inteira, igual ao Revisar e lançar, com fornecedor, itens e o documento para abrir (01/12/2026).
  if (lancamento.documentoId && (!recorrenciaId || modo === "este")) {
    return <EditarNotaLancada documentoId={lancamento.documentoId} categorias={categorias} contas={contas} onFechar={onFechar} />;
  }

  if (modo === "escolher") {
    return (
      <div className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-bold text-azul-noite">Editar lançamento recorrente</h2>
        <p className="text-sm text-cinza">
          <strong>{lancamento.descricao}</strong> faz parte de um pagamento recorrente. O que você quer editar?
        </p>
        <button
          type="button"
          onClick={() => setModo("este")}
          className="rounded-lg border border-cinza-claro bg-branco px-4 py-3 text-left text-sm hover:border-ambar"
        >
          <span className="block font-bold text-azul-noite">Editar apenas este lançamento</span>
          <span className="block text-xs text-cinza-medio">Muda só esta parcela ({formatarDataBr(lancamento.dataCompetencia)}). As outras ficam como estão.</span>
        </button>
        <button
          type="button"
          onClick={() => setModo("recorrente")}
          className="rounded-lg border border-cinza-claro bg-branco px-4 py-3 text-left text-sm hover:border-ambar"
        >
          <span className="block font-bold text-azul-noite">Editar pagamento recorrente</span>
          <span className="block text-xs text-cinza-medio">
            Muda a regra inteira (plano de contas, valor, datas, quantidade). Parcelas já pagas ou recebidas nunca mudam.
          </span>
        </button>
        <button
          type="button"
          onClick={onFechar}
          className="rounded-lg border border-cinza-claro px-4 py-2.5 text-sm font-semibold text-cinza-medio"
        >
          Cancelar
        </button>
      </div>
    );
  }

  if (modo === "recorrente" && recorrenciaId) {
    return (
      <FormularioEditarRecorrencia
        recorrenciaId={recorrenciaId}
        tipo={lancamento.tipo}
        categorias={categorias}
        contas={contas}
        onSalvo={onFechar}
        onCancelar={onFechar}
      />
    );
  }

  return <FormularioEditarLancamento lancamento={lancamento} categorias={categorias} contas={contas} onSalvo={onFechar} onCancelar={onFechar} />;
}

/** "Editar pagamento recorrente": formulário da recorrência inteira,
 * preenchido com o que existe. Antes de salvar mostra o que vai acontecer
 * (quantas parcelas mudam, são criadas ou canceladas) e avisa quando a regra
 * nova conflita com parcela já paga/recebida - essa nunca muda. */
export function FormularioEditarRecorrencia({
  recorrenciaId,
  tipo,
  categorias,
  contas,
  onSalvo,
  onCancelar,
}: {
  recorrenciaId: string;
  tipo: TipoLancamento;
  categorias: CategoriaFinanceira[];
  contas: ContaFinanceira[];
  onSalvo: () => void;
  onCancelar: () => void;
}) {
  const opcoesCategoria = useMemo(() => listarContasComCaminho(categorias).map((c) => ({ id: c.id, label: c.rotulo })), [categorias]);
  const opcoesConta = useMemo(() => contas.map((c) => ({ id: c.id, label: c.nome })), [contas]);
  const rotuloData = rotuloDataParcela(tipo);
  const [carregado, setCarregado] = useState<{ ocorrencias: OcorrenciaRecorrencia[] } | null>(null);
  const [estado, setEstado] = useState<EstadoEdicaoRecorrencia | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let ativo = true;
    obterRecorrenciaParaEdicaoAction({ recorrenciaId }).then((resultado) => {
      if (!ativo) return;
      if (!resultado.ok) {
        setErro(resultado.mensagem);
        return;
      }
      setCarregado({ ocorrencias: resultado.ocorrencias });
      setEstado(estadoInicialEdicaoRecorrencia(resultado.recorrencia, resultado.ocorrencias));
    }).catch(() => {
      if (ativo) setErro("Não foi possível falar com o servidor. Confira a conexão e tente de novo.");
    });
    return () => {
      ativo = false;
    };
  }, [recorrenciaId]);

  const plano = useMemo(() => {
    if (!carregado || !estado) return null;
    try {
      return planejarEdicaoRecorrencia(carregado.ocorrencias, modeloDaEdicaoRecorrencia(estado));
    } catch (e) {
      return e instanceof Error ? e.message : "Regra inválida";
    }
  }, [carregado, estado]);

  function atualizar(patch: Partial<EstadoEdicaoRecorrencia>) {
    setEstado((atual) => (atual ? { ...atual, ...patch } : atual));
  }

  function salvar(e: FormEvent) {
    e.preventDefault();
    if (!estado) return;
    setErro(null);
    startTransition(async () => {
      const resultado = await editarRecorrenciaAction(entradaEditarRecorrencia(recorrenciaId, estado));
      if (!resultado.ok) {
        setErro(resultado.mensagem);
        return;
      }
      onSalvo();
    });
  }

  if (!estado) {
    return (
      <div className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-bold text-azul-noite">Editar pagamento recorrente</h2>
        {erro ? <p className="text-sm text-vermelho">{erro}</p> : <p className="text-sm text-cinza-medio">Carregando a recorrência...</p>}
        <button type="button" onClick={onCancelar} className="rounded-lg border border-cinza-claro px-4 py-2.5 text-sm font-semibold text-cinza-medio">
          Fechar
        </button>
      </div>
    );
  }

  const planoValido = plano !== null && typeof plano !== "string" ? plano : null;

  return (
    <form onSubmit={salvar} className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold text-azul-noite">Editar pagamento recorrente</h2>
      <RateioPlanoContas
        opcoes={opcoesCategoria}
        categoriaId={estado.categoriaId}
        onCategoria={(v) => atualizar({ categoriaId: v })}
        rateio={estado.rateio}
        onRateio={(r) => atualizar({ rateio: r })}
        valor={estado.valor}
      />
      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        Descrição
        <input
          required
          value={estado.descricao}
          onChange={(e) => atualizar({ descricao: e.target.value })}
          className="w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        Conta financeira
        <SeletorComBusca
          value={estado.contaFinanceiraId}
          opcoes={opcoesConta}
          onChange={(v) => atualizar({ contaFinanceiraId: v })}
          placeholder="Nenhuma (decidir na baixa)"
          vazioLabel="Nenhuma (decidir na baixa)"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        Valor de cada parcela
        <CampoNumero value={estado.valor} onChange={(v) => atualizar({ valor: v })} className="w-full" />
      </label>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
          Data de Competência (1ª parcela)
          <input
            type="date"
            required
            value={estado.dataCompetencia}
            onChange={(e) => atualizar({ dataCompetencia: e.target.value })}
            className="w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
          {rotuloData} (1ª parcela)
          <input
            type="date"
            required
            value={estado.dataPrimeiroVencimento}
            onChange={(e) => atualizar({ dataPrimeiroVencimento: e.target.value })}
            className="w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza"
          />
        </label>
      </div>
      <p className="-mt-1 text-xs text-cinza-medio">
        As próximas avançam um mês por parcela, no mesmo dia da {rotuloData.toLowerCase()} acima.
      </p>
      <div className="flex flex-col gap-1.5">
        <div className="text-sm font-semibold text-cinza-medio">Até quando</div>
        <div className="flex gap-3 text-xs text-cinza-medio">
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={estado.modoFim === "quantidade"} onChange={() => atualizar({ modoFim: "quantidade" })} />
            Quantidade de parcelas
          </label>
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={estado.modoFim === "data"} onChange={() => atualizar({ modoFim: "data" })} />
            Data final
          </label>
        </div>
        {estado.modoFim === "quantidade" ? (
          <input
            type="number"
            min={1}
            max={360}
            required
            value={estado.quantidadeOcorrencias}
            onChange={(e) => atualizar({ quantidadeOcorrencias: Math.max(1, Number(e.target.value)) })}
            className="w-full rounded-md border border-cinza-claro px-2 py-1.5 text-sm text-cinza"
          />
        ) : (
          <input
            type="date"
            required
            value={estado.dataFim}
            onChange={(e) => atualizar({ dataFim: e.target.value })}
            className="w-full rounded-md border border-cinza-claro px-2 py-1.5 text-sm text-cinza"
          />
        )}
      </div>

      {typeof plano === "string" && <p className="text-sm text-vermelho">{plano}</p>}
      {planoValido && (
        <div className="rounded-lg border border-cinza-claro bg-branco p-3 text-xs text-cinza">
          Ao salvar: {planoValido.atualizar.length} parcela(s) sem pagamento serão reescritas
          {planoValido.criar.length > 0 ? `, ${planoValido.criar.length} nova(s) serão criadas` : ""}
          {planoValido.cancelar.length > 0 ? `, ${planoValido.cancelar.length} serão canceladas (ficam no histórico como Cancelado)` : ""}.
        </div>
      )}
      {planoValido && planoValido.conflitos.length > 0 && (
        <div role="status" className="rounded-lg border border-ambar bg-ambar/10 p-3 text-xs text-cinza">
          <p className="font-semibold text-azul-noite">
            {planoValido.conflitos.length} parcela(s) já paga(s) ou recebida(s) não seguem a regra nova e vão continuar como estão:
          </p>
          <ul className="mt-1 list-disc pl-4">
            {planoValido.conflitos.map((c) => (
              <li key={c.lancamentoId}>
                Competência {formatarDataBr(c.competencia)}, {rotuloData.toLowerCase()} {formatarDataBr(c.dataPrevista)}: {c.motivo}.
              </li>
            ))}
          </ul>
          <p className="mt-1">Para corrigir uma delas, use &ldquo;Editar apenas este lançamento&rdquo; nela.</p>
        </div>
      )}

      <AvisoFalta itens={[estado.rateio ? problemaDoRateio(estado.rateio) : !estado.categoriaId && "Escolher o Plano de Contas"]} />
      {erro && <p className="text-sm text-vermelho">{erro}</p>}
      <div className="mt-1 flex gap-2">
        <button
          type="submit"
          disabled={isPending || !planoValido || !estado.categoriaId || (estado.rateio !== null && problemaDoRateio(estado.rateio) !== null)}
          className="flex-1 rounded-lg bg-azul-noite px-4 py-2.5 text-sm font-bold text-branco disabled:opacity-50"
        >
          {isPending ? "Salvando..." : planoValido && planoValido.conflitos.length > 0 ? "Salvar mesmo assim" : "Salvar"}
        </button>
        <button
          type="button"
          onClick={onCancelar}
          disabled={isPending}
          className="flex-1 rounded-lg border border-cinza-claro px-4 py-2.5 text-sm font-semibold text-cinza-medio"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

type LinhaParcelaEdicao = { id: string; valor: number | null; dataPrevista: string; contaFinanceiraId: string };

/** Edita os campos do lançamento e o valor/data/conta de cada parcela já
 * existente (Gestão/master, migração `20260825140000_...sql` - editar
 * sempre, mesmo com baixa, a pedido explícito de Vinícius em 25/08). Nunca
 * adiciona/remove parcela - reestruturar o parcelamento é excluir e lançar
 * de novo. */
function FormularioEditarLancamento({
  lancamento,
  categorias,
  contas,
  onSalvo,
  onCancelar,
}: {
  lancamento: Lancamento;
  categorias: CategoriaFinanceira[];
  contas: ContaFinanceira[];
  onSalvo: () => void;
  onCancelar: () => void;
}) {
  // Liquidação só troca por outra conta de provisão; despesa comum nunca vira
  // liquidação na edição (o servidor barra - é excluir e lançar de novo).
  const ehLiquidacao = lancamento.origem === "liquidacao_provisao";
  const opcoesCategoria = useMemo(() => {
    const todas = listarContasComCaminho(categorias, { incluirProvisao: ehLiquidacao });
    return ehLiquidacao ? todas.filter((o) => o.caminho.endsWith("(liquidação de provisão)")) : todas;
  }, [categorias, ehLiquidacao]);
  const opcoesConta = useMemo(() => contas.map((c) => ({ id: c.id, label: c.nome })), [contas]);
  const rotuloData = rotuloDataParcela(lancamento.tipo);

  const [categoriaId, setCategoriaId] = useState(lancamento.categoriaId);
  const [descricao, setDescricao] = useState(lancamento.descricao);
  const [dataCompetencia, setDataCompetencia] = useState(lancamento.dataCompetencia);
  const [contaFinanceiraId, setContaFinanceiraId] = useState(lancamento.contaFinanceiraId ?? "");
  const [observacao, setObservacao] = useState(lancamento.observacao);
  const [parcelas, setParcelas] = useState<LinhaParcelaEdicao[]>(
    lancamento.parcelas.map((p) => ({ id: p.id, valor: p.valor, dataPrevista: p.dataPrevista, contaFinanceiraId: p.contaFinanceiraId ?? "" })),
  );
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  // Fornecedor/cliente e documento anexado, como no Revisar e lançar (01/12/2026).
  const rotuloContraparte = lancamento.tipo === "receita" ? "Cliente" : "Fornecedor";
  const contraparteOriginal = lancamento.contraparteId ?? "";
  const [contraparteId, setContraparteId] = useState(contraparteOriginal);
  const [contrapartes, setContrapartes] = useState<Contraparte[] | null>(null);
  const [arquivos, setArquivos] = useState<DocumentoParaEdicao["arquivos"] | null>(null);

  useEffect(() => {
    let ativo = true;
    listarContrapartesAction()
      .then((lista) => {
        if (ativo) setContrapartes(lista);
      })
      .catch(() => {
        if (ativo) setContrapartes([]);
      });
    arquivosDoLancamentoAction(lancamento.id)
      .then((r) => {
        if (ativo) setArquivos(r.ok ? r.arquivos : []);
      })
      .catch(() => {
        if (ativo) setArquivos([]);
      });
    return () => {
      ativo = false;
    };
  }, [lancamento.id]);

  const opcoesContraparte = useMemo(() => {
    const papel = lancamento.tipo === "receita" ? "cliente" : "fornecedor";
    const lista = (contrapartes ?? [])
      .filter((c) => c.tipo === "ambos" || c.tipo === papel || c.id === contraparteId)
      .map((c) => ({ id: c.id, label: c.documento ? `${c.nome} (${c.documento})` : c.nome }));
    // Enquanto a lista carrega, o atual já aparece pelo nome.
    if (contraparteOriginal && !lista.some((o) => o.id === contraparteOriginal) && lancamento.contraparteNome) {
      lista.unshift({ id: contraparteOriginal, label: lancamento.contraparteNome });
    }
    return lista;
  }, [contrapartes, lancamento.tipo, lancamento.contraparteNome, contraparteId, contraparteOriginal]);

  function atualizarParcela(indice: number, patch: Partial<LinhaParcelaEdicao>) {
    setParcelas((atual) => atual.map((p, i) => (i === indice ? { ...p, ...patch } : p)));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    startTransition(async () => {
      const resultado = await editarLancamentoAction(
        entradaEditarLancamento(lancamento.id, { categoriaId, descricao, dataCompetencia, contaFinanceiraId, observacao, parcelas }),
      );
      if (!resultado.ok) {
        setErro(resultado.mensagem);
        return;
      }
      if (contraparteId !== contraparteOriginal) {
        const troca = await trocarContraparteAction({ lancamentoId: lancamento.id, contraparteId: contraparteId || null });
        if (!troca.ok) {
          setErro(`Lançamento salvo, mas o ${rotuloContraparte.toLowerCase()} não mudou: ${troca.mensagem}`);
          return;
        }
      }
      onSalvo();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold text-azul-noite">Editar lançamento</h2>
      {arquivos === null ? (
        <p className="text-xs text-cinza-medio">Procurando o documento...</p>
      ) : (
        arquivos.length > 0 && <ArquivosDaNota arquivos={arquivos} />
      )}
      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        {rotuloContraparte}
        <SeletorComBusca
          value={contraparteId}
          opcoes={opcoesContraparte}
          onChange={setContraparteId}
          placeholder={contrapartes === null ? "Carregando..." : "Selecionar..."}
          vazioLabel={`Sem ${rotuloContraparte.toLowerCase()}`}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        Plano de Contas
        <SeletorComBusca
          value={categoriaId}
          opcoes={opcoesCategoria.map((c) => ({ id: c.id, label: c.rotulo }))}
          onChange={setCategoriaId}
          placeholder="Selecionar conta..."
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        Descrição
        <input
          required
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          className="w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        Data de Competência
        <input
          type="date"
          required
          value={dataCompetencia}
          onChange={(e) => setDataCompetencia(e.target.value)}
          className="w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        Conta financeira do lançamento
        <SeletorComBusca
          value={contaFinanceiraId}
          opcoes={opcoesConta}
          onChange={setContaFinanceiraId}
          placeholder="Nenhuma (decidir na baixa)"
          vazioLabel="Nenhuma (decidir na baixa)"
        />
      </label>

      <div className="flex flex-col gap-2 rounded-lg border border-cinza-claro p-3">
        <div className="text-[11px] font-bold uppercase tracking-wide text-cinza-medio">
          {parcelas.length > 1 ? "Parcelas" : rotuloData}
        </div>
        {parcelas.map((parcela, indice) => (
          <div key={parcela.id} className="flex flex-col gap-2 border-b border-cinza-claro pb-2 last:border-b-0 last:pb-0">
            <div className="flex items-end gap-2">
              <label className="flex flex-1 flex-col gap-1 text-xs font-semibold text-cinza-medio">
                {parcelas.length > 1 ? `${rotuloData} ${indice + 1}/${parcelas.length}` : rotuloData}
                <input
                  type="date"
                  required
                  value={parcela.dataPrevista}
                  onChange={(e) => atualizarParcela(indice, { dataPrevista: e.target.value })}
                  className="w-full rounded-md border border-cinza-claro px-2 py-1.5 text-sm text-cinza"
                />
              </label>
              <label className="flex flex-1 flex-col gap-1 text-xs font-semibold text-cinza-medio">
                Valor
                <CampoNumero value={parcela.valor} onChange={(v) => atualizarParcela(indice, { valor: v })} className="w-full" />
              </label>
            </div>
            <label className="flex flex-col gap-1 text-xs font-semibold text-cinza-medio">
              Conta financeira da parcela
              <SeletorComBusca
                value={parcela.contaFinanceiraId}
                opcoes={opcoesConta}
                onChange={(v) => atualizarParcela(indice, { contaFinanceiraId: v })}
                placeholder="Nenhuma (decidir na baixa)"
                vazioLabel="Nenhuma (decidir na baixa)"
              />
            </label>
          </div>
        ))}
      </div>

      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        Observação
        <textarea
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          rows={2}
          className="w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza"
        />
      </label>
      {erro && <p className="text-sm text-vermelho">{erro}</p>}
      <div className="mt-1 flex gap-2">
        <button
          type="submit"
          disabled={isPending}
          className="flex-1 rounded-lg bg-azul-noite px-4 py-2.5 text-sm font-bold text-branco disabled:opacity-50"
        >
          {isPending ? "Salvando..." : "Salvar"}
        </button>
        <button
          type="button"
          onClick={onCancelar}
          disabled={isPending}
          className="flex-1 rounded-lg border border-cinza-claro px-4 py-2.5 text-sm font-semibold text-cinza-medio"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

function LinhaParcela({
  lancamento,
  parcela,
  contas,
  podeGerir,
  onEditar,
  parteDaNota,
}: {
  lancamento: Lancamento;
  parcela: Parcela;
  contas: ContaFinanceira[];
  podeGerir: boolean;
  onEditar: () => void;
  /** Linha que é parte de uma nota dividida em vários Plano de Contas. */
  parteDaNota?: ParteDaNota;
}) {
  const [baixando, setBaixando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [vendoBaixas, setVendoBaixas] = useState(false);
  const saldoAberto = calcularSaldoAberto(parcela.valor, parcela.valorBaixado);
  const podeBaixar = parcela.status === "aberto" || parcela.status === "parcial";
  // Hint de UI - a trava real é a trigger `impedir_exclusao_lancamento_com_baixa`,
  // que olha TODAS as parcelas do lançamento, não só esta linha.
  const semNenhumaBaixa = lancamento.parcelas.every((p) => p.valorBaixado === 0);

  return (
    <>
      <tr className="border-b border-cinza-claro">
        {/* Faixa âmbar à esquerda: linha que é parte de uma nota dividida (mesma nota, outra linha). */}
        <td className={`whitespace-nowrap px-3 py-2 ${parteDaNota ? "border-l-4 border-l-ambar" : ""}`}>
          {formatarDataBr(lancamento.dataCompetencia)}
        </td>
        <td className="whitespace-nowrap px-3 py-2">{formatarDataBr(parcela.dataPrevista)}</td>
        <td className="whitespace-nowrap px-3 py-2 text-right">R$ {formatarMoeda(parcela.valor)}</td>
        <td className="min-w-[180px] px-3 py-2">
          {lancamento.descricao}
          {lancamento.origem === "recorrencia" && (
            <span className="ml-1.5 rounded-full bg-azul-petroleo/10 px-1.5 py-0.5 text-[10px] font-semibold text-azul-petroleo">
              Recorrente
            </span>
          )}
          {lancamento.origem === "liquidacao_provisao" && (
            <span className="ml-1.5 rounded-full bg-azul-petroleo/10 px-1.5 py-0.5 text-[10px] font-semibold text-azul-petroleo" title="Guia paga contra a provisão: entra no caixa, não na DRE">
              Liquidação de provisão
            </span>
          )}
          {lancamento.origem === "freelancer" && (
            <span className="ml-1.5 rounded-full bg-azul-petroleo/10 px-1.5 py-0.5 text-[10px] font-semibold text-azul-petroleo" title="Diária conferida pelo gerente no módulo Freelancers">
              Freelancer
            </span>
          )}
        </td>
        <td className="max-w-[200px] px-3 py-2" title={lancamento.contraparteNome ?? ""}>
          {lancamento.contraparteNome ? (
            <span className="block truncate">{lancamento.contraparteNome}</span>
          ) : (
            <span className="text-cinza-medio">-</span>
          )}
          {lancamento.documentoNumero && <span className="block text-xs text-cinza-medio">Nota nº {lancamento.documentoNumero}</span>}
          {parteDaNota && (
            <span
              className="block text-xs font-semibold text-azul-petroleo"
              title={`A nota foi dividida em ${parteDaNota.partes} Plano de Contas: cada linha mostra a parte de um deles. Total da nota: R$ ${formatarMoeda(parteDaNota.totalNota)}.`}
            >
              Parte {parteDaNota.parte} de {parteDaNota.partes} da nota (total R$ {formatarMoeda(parteDaNota.totalNota)})
            </span>
          )}
        </td>
        <td className="px-3 py-2 text-center">
          {parcela.numero}/{parcela.totalParcelas}
        </td>
        <td className="max-w-[180px] truncate px-3 py-2" title={lancamento.categoriaNome}>
          {lancamento.categoriaNome}
        </td>
        <td className="whitespace-nowrap px-3 py-2 text-center">
          <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_CLASSE[parcela.status]}`}>
            {STATUS_LABEL[parcela.status]}
          </span>
        </td>
        <td className="whitespace-nowrap px-3 py-2 text-center">
          <div className="flex justify-center gap-1">
            {podeGerir && (
              <button
                type="button"
                onClick={onEditar}
                title="Editar lançamento"
                aria-label="Editar lançamento"
                className="rounded-md p-1.5 text-azul-petroleo hover:bg-azul-petroleo/10"
              >
                <IconeEditar />
              </button>
            )}
            {podeGerir && semNenhumaBaixa && (
              <button
                type="button"
                onClick={() => setExcluindo(true)}
                title="Excluir lançamento"
                aria-label="Excluir lançamento"
                className="rounded-md p-1.5 text-vermelho hover:bg-vermelho/10"
              >
                <IconeExcluir />
              </button>
            )}
            {parcela.valorBaixado !== 0 && (
              <button
                type="button"
                onClick={() => setVendoBaixas(true)}
                title="Ver baixas desta parcela"
                aria-label="Ver baixas desta parcela"
                className="rounded-md p-1.5 text-cinza-medio hover:bg-cinza-claro/60"
              >
                <IconeHistorico />
              </button>
            )}
            {podeBaixar && (
              <button
                type="button"
                onClick={() => setBaixando(true)}
                title={lancamento.tipo === "receita" ? "Registrar recebimento" : "Registrar pagamento"}
                aria-label={lancamento.tipo === "receita" ? "Registrar recebimento" : "Registrar pagamento"}
                className="rounded-md p-1.5 text-verde hover:bg-verde/10"
              >
                <IconeBaixa />
              </button>
            )}
          </div>
        </td>
      </tr>

      <ModalFlutuante aberto={baixando} onFechar={() => setBaixando(false)}>
        <FormularioBaixa
          lancamento={lancamento}
          parcela={parcela}
          contas={contas}
          saldoAberto={saldoAberto}
          onSalvo={() => setBaixando(false)}
          onCancelar={() => setBaixando(false)}
        />
      </ModalFlutuante>

      <ModalFlutuante aberto={vendoBaixas} onFechar={() => setVendoBaixas(false)}>
        {vendoBaixas && (
          <HistoricoBaixas lancamento={lancamento} parcela={parcela} contas={contas} podeGerir={podeGerir} onFechar={() => setVendoBaixas(false)} />
        )}
      </ModalFlutuante>

      <ModalFlutuante aberto={excluindo} onFechar={() => setExcluindo(false)}>
        <ConfirmarExclusaoLancamento lancamento={lancamento} onExcluido={() => setExcluindo(false)} onCancelar={() => setExcluindo(false)} />
      </ModalFlutuante>
    </>
  );
}

function ConfirmarExclusaoLancamento({
  lancamento,
  onExcluido,
  onCancelar,
}: {
  lancamento: Lancamento;
  onExcluido: () => void;
  onCancelar: () => void;
}) {
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function confirmar() {
    setErro(null);
    startTransition(async () => {
      const resultado = await excluirLancamentoAction({ id: lancamento.id });
      if (!resultado.ok) {
        setErro(resultado.mensagem);
        return;
      }
      onExcluido();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold text-azul-noite">Excluir lançamento</h2>
      <p className="text-sm text-cinza">
        Tem certeza que deseja excluir <strong>{lancamento.descricao}</strong>
        {lancamento.parcelas.length > 1 ? ` e as ${lancamento.parcelas.length} parcelas dele` : ""}? Essa ação não pode
        ser desfeita.
      </p>
      {erro && <p className="text-sm text-vermelho">{erro}</p>}
      <div className="mt-1 flex gap-2">
        <button
          type="button"
          onClick={confirmar}
          disabled={isPending}
          className="flex-1 rounded-lg bg-vermelho px-4 py-2.5 text-sm font-bold text-branco disabled:opacity-50"
        >
          {isPending ? "Excluindo..." : "Confirmar exclusão"}
        </button>
        <button
          type="button"
          onClick={onCancelar}
          disabled={isPending}
          className="flex-1 rounded-lg border border-cinza-claro px-4 py-2.5 text-sm font-semibold text-cinza-medio"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}

function FormularioBaixa({
  lancamento,
  parcela,
  contas,
  saldoAberto,
  onSalvo,
  onCancelar,
}: {
  lancamento: Lancamento;
  parcela: Parcela;
  contas: ContaFinanceira[];
  saldoAberto: number;
  onSalvo: () => void;
  onCancelar: () => void;
}) {
  // Baixa nunca sai do cartão: a compra no cartão é paga pela fatura (tela Cartões).
  const pagadoras = useMemo(() => contasQuePagam(contas), [contas]);
  const opcoesConta = useMemo(() => pagadoras.map((c) => ({ id: c.id, label: c.nome })), [pagadoras]);
  const [contaFinanceiraId, setContaFinanceiraId] = useState(() =>
    parcela.contaFinanceiraId && pagadoras.some((c) => c.id === parcela.contaFinanceiraId) ? parcela.contaFinanceiraId : (pagadoras[0]?.id ?? ""),
  );
  const [valor, setValor] = useState<number | null>(saldoAberto);
  const [data, setData] = useState(hoje());
  const [observacao, setObservacao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function confirmarBaixa(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    startTransition(async () => {
      const resultado = await registrarBaixaAction({
        parcelaId: parcela.id,
        contaFinanceiraId,
        valor: valor ?? 0,
        data,
        observacao,
      });
      if (!resultado.ok) {
        setErro(resultado.mensagem);
        return;
      }
      onSalvo();
    });
  }

  return (
    <form onSubmit={confirmarBaixa} className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold text-azul-noite">
        {lancamento.tipo === "receita" ? "Registrar recebimento" : "Registrar pagamento"}
      </h2>
      <p className="text-xs text-cinza-medio">
        {lancamento.descricao} - saldo em aberto R$ {formatarMoeda(saldoAberto)}
      </p>
      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        Conta financeira
        <SeletorComBusca value={contaFinanceiraId} opcoes={opcoesConta} onChange={setContaFinanceiraId} placeholder="Selecionar conta..." />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        Valor
        <CampoNumero value={valor} onChange={setValor} className="w-full" />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        Data
        <input
          type="date"
          required
          value={data}
          onChange={(e) => setData(e.target.value)}
          className="w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        Observação
        <input
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          className="w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza"
        />
      </label>
      {erro && <p className="text-sm text-vermelho">{erro}</p>}
      <div className="mt-1 flex gap-2">
        <button
          type="submit"
          disabled={isPending || !contaFinanceiraId}
          className="flex-1 rounded-lg bg-azul-noite px-4 py-2.5 text-sm font-bold text-branco disabled:opacity-50"
        >
          {isPending ? "Salvando..." : "Confirmar"}
        </button>
        <button
          type="button"
          onClick={onCancelar}
          disabled={isPending}
          className="flex-1 rounded-lg border border-cinza-claro px-4 py-2.5 text-sm font-semibold text-cinza-medio"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

/** Baixas da parcela (pagamentos/recebimentos e estornos). Gestão/master
 * estorna uma baixa inteira - nunca edita nem apaga (o gatilho
 * `proteger_baixa_financeira` é a barreira real). */
function HistoricoBaixas({
  lancamento,
  parcela,
  contas,
  podeGerir,
  onFechar,
}: {
  lancamento: Lancamento;
  parcela: Parcela;
  contas: ContaFinanceira[];
  podeGerir: boolean;
  onFechar: () => void;
}) {
  const [baixas, setBaixas] = useState<Baixa[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const nomeConta = useMemo(() => new Map(contas.map((c) => [c.id, c.nome])), [contas]);

  useEffect(() => {
    if (baixas !== null) return;
    let ativo = true;
    listarBaixasDaParcelaAction({ parcelaId: parcela.id }).then((resultado) => {
      if (!ativo) return;
      if (resultado.ok) setBaixas(resultado.baixas);
      else setErro(resultado.mensagem);
    }).catch(() => {
      if (ativo) setErro("Não foi possível falar com o servidor. Confira a conexão e tente de novo.");
    });
    return () => {
      ativo = false;
    };
  }, [baixas, parcela.id]);

  const estornadas = new Set((baixas ?? []).filter((b) => b.tipo === "estorno").map((b) => b.estornoDeBaixaId));

  function estornar(baixaId: string) {
    setErro(null);
    startTransition(async () => {
      const resultado = await registrarEstornoBaixaAction({ baixaId, observacao: "" });
      if (!resultado.ok) {
        setErro(resultado.mensagem);
        return;
      }
      setConfirmando(null);
      setBaixas(null);
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold text-azul-noite">Baixas da parcela</h2>
      <p className="text-xs text-cinza-medio">
        {lancamento.descricao} - parcela {parcela.numero}/{parcela.totalParcelas} de R$ {formatarMoeda(parcela.valor)}
      </p>
      {baixas === null ? (
        <p className="text-sm text-cinza-medio">{erro ?? "Carregando..."}</p>
      ) : baixas.length === 0 ? (
        <p className="text-sm text-cinza-medio">Nenhuma baixa registrada.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-cinza-claro rounded-md border border-cinza-claro">
          {baixas.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
              <div className="flex flex-col">
                <span className={b.tipo === "estorno" ? "font-semibold text-vermelho" : "font-semibold text-cinza"}>
                  {b.tipo === "estorno" ? "Estorno" : lancamento.tipo === "receita" ? "Recebimento" : "Pagamento"} - R$ {formatarMoeda(b.valor)}
                </span>
                <span className="text-xs text-cinza-medio">
                  {formatarDataBr(b.data)} - {nomeConta.get(b.contaFinanceiraId) ?? "Conta"} - {b.criadoPorNome}
                </span>
              </div>
              {podeGerir && b.tipo === "baixa" && !estornadas.has(b.id) &&
                (confirmando === b.id ? (
                  <div className="flex gap-1">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => estornar(b.id)}
                      className="rounded-md bg-vermelho px-2.5 py-1 text-xs font-bold text-branco disabled:opacity-50"
                    >
                      Confirmar estorno
                    </button>
                    <button type="button" onClick={() => setConfirmando(null)} className="rounded-md border border-cinza-claro px-2.5 py-1 text-xs text-cinza-medio">
                      Não
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmando(b.id)}
                    className="rounded-md border border-vermelho/40 px-2.5 py-1 text-xs font-semibold text-vermelho hover:bg-vermelho/10"
                  >
                    Estornar
                  </button>
                ))}
              {b.tipo === "baixa" && estornadas.has(b.id) && <span className="text-xs text-cinza-medio">Estornada</span>}
            </li>
          ))}
        </ul>
      )}
      {erro && baixas !== null && <p className="text-sm text-vermelho">{erro}</p>}
      <button type="button" onClick={onFechar} className="rounded-lg border border-cinza-claro px-4 py-2.5 text-sm font-semibold text-cinza-medio">
        Fechar
      </button>
    </div>
  );
}
