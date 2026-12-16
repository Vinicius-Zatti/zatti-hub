"use client";

import { useEffect, useMemo, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  criarContraparteAction,
  criarDocumentoAction,
  editarCondicaoContraparteAction,
  listarContrapartesAction,
  listarEmpresasAction,
} from "@/app/(app)/financeiro-gerencial/lancamentos/documentos-actions";
import { CampoNumero } from "@/components/campo-numero";
import { DicaCalculo } from "@/components/dica-calculo";
import { ModalFlutuante } from "@/components/modal-flutuante";
import { AvisoFalta } from "@/components/financeiro-gerencial/aviso-falta";
import { SeletorComBusca } from "@/components/financeiro-gerencial/seletor-com-busca";
import { listarContasComCaminho } from "@/lib/financeiro-gerencial/categorias";
import { hojeIsoBrasil, somarMesesClampado } from "@/lib/financeiro-gerencial/datas";
import { linhaIncompleta, pendenciasDaNota } from "@/lib/financeiro-gerencial/pendencias";
import { dividirEmVencimentos, paraCentavos } from "@/lib/financeiro-gerencial/rateio";
import { agruparLinhasPorPlano } from "@/lib/caixa-entrada/extracao";
import { contraparteDoDocumento, formatarDocumento, soDigitos } from "@/lib/financeiro-gerencial/caixa-entrada-tela";
import { empresaDoDocumento, rotuloEmpresa, type Empresa } from "@/lib/financeiro-gerencial/empresa-que-paga";
import type { Contraparte, FormaPagamento } from "@/lib/banco/financeiro-documentos";
import { FORMAS_PAGAMENTO, observacaoComPrevisto, rotuloCondicao, vencimentoPrevisto } from "@/lib/financeiro-gerencial/prazo-fornecedor";
import type { CategoriaFinanceira, ContaFinanceira, TipoLancamento } from "@/lib/financeiro-gerencial/tipos";

/** Valores iniciais em reais (a Caixa de Entrada preenche com o que a IA leu da nota). */
export type ValoresIniciaisDocumento = {
  tipo?: TipoLancamento;
  contraparteId?: string | null;
  numero?: string;
  descricao?: string;
  dataEmissao?: string | null;
  dataCompetencia?: string;
  contaFinanceiraId?: string | null;
  observacao?: string;
  linhas?: { categoriaId: string; descricao: string; valor: number | null }[];
  vencimentos?: { dataPrevista: string; valor: number | null }[];
  /** Sem `contraparteId`: abre o bloco de novo fornecedor/cliente já preenchido (ex.: lido da nota).
   * Se o CPF/CNPJ já estiver cadastrado, o cadastro é sugerido e o bloco fica fechado (23/11/2026). */
  novaContraparte?: { nome: string; documento: string };
  /** CPF/CNPJ lido do documento: com ele a tela avisa que o fornecedor foi reconhecido. */
  documentoLido?: string | null;
  /** Empresa que paga já gravada na nota, e o CNPJ do pagador lido do documento (16/12/2026). */
  empresaId?: string | null;
  pagadorDocumento?: string | null;
  /** Uma linha por item da nota, cada uma com o seu Plano de Contas; ao salvar, itens do mesmo
   * Plano de Contas viram uma linha só do documento. */
  itemAItem?: boolean;
  /** Documento sem vencimento lido: o prazo do fornecedor prevê a Data de Pagamento (01/12/2026). */
  semVencimentoLido?: boolean;
};

/** O que o formulário envia (formato de `documentoFinanceiroEntradaSchema`). */
export type DocumentoParaSalvar = {
  chave: string;
  tipo: TipoLancamento;
  contraparteId: string | null;
  numero: string;
  descricao: string;
  dataEmissao: string | null;
  dataCompetencia: string;
  contaFinanceiraId: string | null;
  observacao: string;
  linhas: { categoriaId: string; descricao: string; valorCentavos: number }[];
  vencimentos: { dataPrevista: string; valorCentavos: number }[];
  /** Só em unidade com mais de um CNPJ; ausente = campo não mostrado, nada muda. */
  empresaId?: string | null;
};

export type ResultadoSalvarDocumento = { ok: true; documentoId: string } | { ok: false; mensagem: string };

type LinhaForm = { categoriaId: string; descricao: string; valor: number | null };
type VencimentoForm = { dataPrevista: string; valor: number | null };

function formatarMoeda(v: number): string {
  return v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function novaChave(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `doc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Plano de Contas permitido por tipo: despesa nunca usa conta de receita, receita só
 * `papel_dre = receita`, e as 3 contas de provisão ficam fora (já excluídas pelas lançáveis). */
export function opcoesPlanoDeContas(categorias: CategoriaFinanceira[], tipo: TipoLancamento) {
  const porId = new Map(categorias.map((c) => [c.id, c]));
  return listarContasComCaminho(categorias)
    .filter((c) => {
      const papel = porId.get(c.id)?.papelDre ?? null;
      return tipo === "receita" ? papel === "receita" : papel !== "receita";
    })
    .map((c) => ({ id: c.id, label: c.rotulo }));
}

/** Gera N vencimentos mensais a partir da primeira data, dividindo o total ao centavo. */
function gerarVencimentos(totalCentavos: number, quantidade: number, primeiraData: string): VencimentoForm[] {
  const n = Math.max(1, Math.min(360, Math.floor(quantidade) || 1));
  const valores = totalCentavos > 0 ? dividirEmVencimentos(totalCentavos, n) : Array<number>(n).fill(0);
  return valores.map((c, i) => ({ dataPrevista: somarMesesClampado(primeiraData, i), valor: c > 0 ? c / 100 : null }));
}

/** Modal "Nota com vários Plano de Contas" (Financeiro V2). Reaproveitável: recebe valores
 * iniciais e devolve o id do documento salvo em `onSalvo`. */
export function DocumentoModal({
  aberto,
  onFechar,
  onSalvo,
  categorias,
  contas,
  valoresIniciais,
  tipoFixo = false,
  aoSalvar,
  cabecalho,
  titulo,
}: {
  aberto: boolean;
  onFechar: () => void;
  onSalvo?: (documentoId: string) => void;
  categorias: CategoriaFinanceira[];
  contas: ContaFinanceira[];
  valoresIniciais?: ValoresIniciaisDocumento;
  /** Esconde a troca de tipo (ex.: aberto da tela de Despesas). */
  tipoFixo?: boolean;
  /** Troca o salvar padrão (`criarDocumentoAction`), ex.: lançar pela Caixa de Entrada. */
  aoSalvar?: (documento: DocumentoParaSalvar) => Promise<ResultadoSalvarDocumento>;
  /** Conteúdo mostrado acima do formulário (avisos, itens lidos). */
  cabecalho?: ReactNode;
  titulo?: string;
}) {
  return (
    <ModalFlutuante aberto={aberto} onFechar={onFechar} larga>
      {aberto && (
        <FormularioDocumento
          categorias={categorias}
          contas={contas}
          valoresIniciais={valoresIniciais}
          tipoFixo={tipoFixo}
          aoSalvar={aoSalvar}
          cabecalho={cabecalho}
          titulo={titulo}
          onCancelar={onFechar}
          onSalvo={(id) => {
            onSalvo?.(id);
            onFechar();
          }}
        />
      )}
    </ModalFlutuante>
  );
}

const CAMPO = "w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza";
const ROTULO = "flex flex-col gap-1 text-sm font-semibold text-cinza-medio";

/** Exportado para reabrir a nota já lançada dentro de "Editar conta" (24/11/2026). */
export function FormularioDocumento({
  categorias,
  contas,
  valoresIniciais: vi = {},
  tipoFixo,
  aoSalvar,
  cabecalho,
  titulo = "Nota com vários Plano de Contas",
  onCancelar,
  onSalvo,
}: {
  categorias: CategoriaFinanceira[];
  contas: ContaFinanceira[];
  valoresIniciais?: ValoresIniciaisDocumento;
  tipoFixo: boolean;
  aoSalvar?: (documento: DocumentoParaSalvar) => Promise<ResultadoSalvarDocumento>;
  cabecalho?: ReactNode;
  titulo?: string;
  onCancelar: () => void;
  onSalvo: (documentoId: string) => void;
}) {
  const router = useRouter();
  const hoje = hojeIsoBrasil();
  // Gerada uma vez ao abrir: clicar duas vezes em Salvar não duplica a nota.
  const [chave] = useState(novaChave);
  const [tipo, setTipo] = useState<TipoLancamento>(vi.tipo ?? "despesa");
  const [contraparteId, setContraparteId] = useState(vi.contraparteId ?? "");
  const [numero, setNumero] = useState(vi.numero ?? "");
  const [descricao, setDescricao] = useState(vi.descricao ?? "");
  const [dataEmissao, setDataEmissao] = useState(vi.dataEmissao ?? "");
  const [dataCompetencia, setDataCompetencia] = useState(vi.dataCompetencia ?? hoje);
  const [contaFinanceiraId, setContaFinanceiraId] = useState(vi.contaFinanceiraId ?? "");
  const [observacao, setObservacao] = useState(vi.observacao ?? "");
  const [linhas, setLinhas] = useState<LinhaForm[]>(
    vi.linhas && vi.linhas.length > 0 ? vi.linhas : [{ categoriaId: "", descricao: "", valor: null }],
  );
  const [quantidade, setQuantidade] = useState(Math.max(1, vi.vencimentos?.length ?? 1));
  const [primeiraData, setPrimeiraData] = useState(vi.vencimentos?.[0]?.dataPrevista ?? hoje);
  // null = vencimentos gerados automaticamente pelo total; lista = editados à mão.
  const [vencimentosEditados, setVencimentosEditados] = useState<VencimentoForm[] | null>(
    vi.vencimentos && vi.vencimentos.length > 0 ? vi.vencimentos : null,
  );
  const [contrapartes, setContrapartes] = useState<Contraparte[]>([]);
  // Empresa que paga (16/12/2026): vazio em unidade de um CNPJ só, e aí o campo nem aparece.
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [empresaId, setEmpresaId] = useState(vi.empresaId ?? "");
  // Com CPF/CNPJ lido, o bloco de novo cadastro só abre depois de conferir que ele não existe.
  const documentoNovo = soDigitos(vi.novaContraparte?.documento);
  const conferirDocumento = !vi.contraparteId && (documentoNovo.length === 11 || documentoNovo.length === 14);
  const [criandoContraparte, setCriandoContraparte] = useState(Boolean(vi.novaContraparte && !vi.contraparteId && !conferirDocumento));
  const [novoNome, setNovoNome] = useState(vi.novaContraparte?.nome ?? "");
  const [novoDocumento, setNovoDocumento] = useState(vi.novaContraparte?.documento ?? "");
  const [erroContraparte, setErroContraparte] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [salvandoContraparte, startContraparte] = useTransition();
  // Prazo do fornecedor (01/12/2026): vencimento previsto e edição do prazo ali mesmo.
  const [previsto, setPrevisto] = useState<{ data: string; dias: number } | null>(null);
  const [editandoPrazo, setEditandoPrazo] = useState(false);
  const [prazoDias, setPrazoDias] = useState<number | null>(null);
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamento | "">("");
  const [erroPrazo, setErroPrazo] = useState<string | null>(null);
  const [salvandoPrazo, startPrazo] = useTransition();

  function aplicarPrazo(c: Contraparte | null | undefined) {
    if (!vi.semVencimentoLido) return;
    const data = c ? vencimentoPrevisto(vi.dataEmissao, c.prazoDias) : null;
    if (!c || !data || c.prazoDias == null) {
      setPrevisto(null);
      return;
    }
    setQuantidade(1);
    setPrimeiraData(data);
    setVencimentosEditados(null);
    setPrevisto({ data, dias: c.prazoDias });
  }

  function escolherContraparte(id: string) {
    setContraparteId(id);
    setEditandoPrazo(false);
    aplicarPrazo(contrapartes.find((c) => c.id === id));
  }

  function abrirPrazo(c: Contraparte) {
    setPrazoDias(c.prazoDias ?? null);
    setFormaPagamento(c.formaPagamento ?? "");
    setErroPrazo(null);
    setEditandoPrazo(true);
  }

  function salvarPrazo(c: Contraparte) {
    setErroPrazo(null);
    startPrazo(async () => {
      const r = await editarCondicaoContraparteAction({
        contraparteId: c.id,
        prazoDias: prazoDias === null ? null : Math.round(prazoDias),
        formaPagamento: formaPagamento || null,
      });
      if (!r.ok) {
        setErroPrazo(r.mensagem);
        return;
      }
      setContrapartes((atual) => atual.map((x) => (x.id === r.contraparte.id ? r.contraparte : x)));
      setEditandoPrazo(false);
      aplicarPrazo(r.contraparte);
    });
  }

  useEffect(() => {
    let ativo = true;
    listarEmpresasAction()
      .then((lista) => {
        if (!ativo) return;
        setEmpresas(lista);
        const lida = empresaDoDocumento(lista, vi.pagadorDocumento);
        if (!vi.empresaId && lida) setEmpresaId((atual) => atual || lida.id);
      })
      // Sem a lista, o campo não aparece e a empresa da nota fica como está.
      .catch(() => {});
    listarContrapartesAction()
      .then((lista) => {
        if (!ativo) return;
        setContrapartes(lista);
        if (vi.contraparteId) aplicarPrazo(lista.find((c) => c.id === vi.contraparteId));
        if (!conferirDocumento) return;
        const existente = contraparteDoDocumento(lista, documentoNovo);
        if (existente) {
          // CNPJ já cadastrado: sugere o cadastro, sem abrir o quadro de novo fornecedor.
          setContraparteId(existente.id);
          setNovoNome("");
          setNovoDocumento("");
          aplicarPrazo(existente);
        } else {
          setCriandoContraparte(true);
        }
      })
      .catch(() => {
        if (!ativo) return;
        setErroContraparte("Não foi possível carregar fornecedores e clientes.");
        if (conferirDocumento) setCriandoContraparte(true);
      });
    return () => {
      ativo = false;
    };
    // Roda só ao abrir: os valores lidos do documento não mudam com o formulário aberto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rotuloContraparte = tipo === "receita" ? "Cliente" : "Fornecedor";
  const opcoesContraparte = useMemo(
    () =>
      contrapartes
        .filter((c) => c.tipo === "ambos" || c.tipo === (tipo === "receita" ? "cliente" : "fornecedor") || c.id === contraparteId)
        .map((c) => ({ id: c.id, label: c.documento ? `${c.nome} (${c.documento})` : c.nome })),
    [contrapartes, tipo, contraparteId],
  );
  const opcoesCategoria = useMemo(() => opcoesPlanoDeContas(categorias, tipo), [categorias, tipo]);
  const selecionada = contrapartes.find((c) => c.id === contraparteId) ?? null;
  const documentoLido = soDigitos(vi.documentoLido ?? vi.novaContraparte?.documento);
  const reconhecidaPeloDocumento = selecionada !== null && documentoLido !== "" && soDigitos(selecionada.documento) === documentoLido;
  const mostraEmpresa = tipo === "despesa" && empresas.length > 0;
  const pagadorLido = soDigitos(vi.pagadorDocumento);
  const empresaLida = empresaDoDocumento(empresas, pagadorLido);
  const itemAItem = Boolean(vi.itemAItem);
  const opcoesConta = useMemo(() => contas.map((c) => ({ id: c.id, label: c.nome })), [contas]);

  const totalLinhasC = linhas.reduce((a, l) => a + paraCentavos(l.valor ?? 0), 0);
  const vencimentos = vencimentosEditados ?? gerarVencimentos(totalLinhasC, quantidade, primeiraData);
  const totalVencC = vencimentos.reduce((a, v) => a + paraCentavos(v.valor ?? 0), 0);
  const diferencaC = totalLinhasC - totalVencC;

  function trocarTipo(novo: TipoLancamento) {
    setTipo(novo);
    // Plano de Contas de despesa não vale em receita (e vice-versa): limpa o que não serve.
    const validos = new Set(opcoesPlanoDeContas(categorias, novo).map((o) => o.id));
    setLinhas((atual) => atual.map((l) => (validos.has(l.categoriaId) ? l : { ...l, categoriaId: "" })));
  }

  function atualizarLinha(i: number, patch: Partial<LinhaForm>) {
    setLinhas((atual) => atual.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  }

  function atualizarVencimento(i: number, patch: Partial<VencimentoForm>) {
    setVencimentosEditados(vencimentos.map((v, j) => (j === i ? { ...v, ...patch } : v)));
  }

  function salvarContraparte() {
    setErroContraparte(null);
    startContraparte(async () => {
      const r = await criarContraparteAction({
        nome: novoNome,
        documento: novoDocumento,
        tipo: tipo === "receita" ? "cliente" : "fornecedor",
      });
      if (!r.ok) {
        setErroContraparte(r.mensagem);
        return;
      }
      setContrapartes((atual) => (atual.some((c) => c.id === r.contraparte.id) ? atual : [...atual, r.contraparte]));
      setContraparteId(r.contraparte.id);
      setCriandoContraparte(false);
      setNovoNome("");
      setNovoDocumento("");
    });
  }

  const rotuloData = tipo === "receita" ? "Data de Recebimento" : "Data de Pagamento";
  // A mesma lista trava o botão e aparece acima dele.
  const faltas = pendenciasDaNota({ descricao, dataCompetencia, linhas, vencimentos, rotuloData });
  const podeSalvar = !isPending && faltas.length === 0;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!podeSalvar) return;
    setErro(null);
    const porLinha = linhas.map((l) => ({ categoriaId: l.categoriaId, descricao: l.descricao, valorCentavos: paraCentavos(l.valor ?? 0) }));
    const linhasParaSalvar = itemAItem ? agruparLinhasPorPlano(porLinha) : porLinha;
    if (linhasParaSalvar.length > 50) {
      setErro("A nota passa de 50 Plano de Contas diferentes. Junte itens parecidos no mesmo Plano de Contas.");
      return;
    }
    startTransition(async () => {
      const documento: DocumentoParaSalvar = {
        chave,
        tipo,
        contraparteId: contraparteId || null,
        numero,
        descricao,
        dataEmissao: dataEmissao || null,
        dataCompetencia,
        contaFinanceiraId: contaFinanceiraId || null,
        // Vencimento previsto pelo prazo e não mudado: a observação avisa para confirmar no boleto.
        observacao:
          previsto && vencimentos.length > 0 && vencimentos.every((v) => v.dataPrevista === previsto.data) ? observacaoComPrevisto(observacao) : observacao,
        linhas: linhasParaSalvar,
        vencimentos: vencimentos.map((v) => ({ dataPrevista: v.dataPrevista, valorCentavos: paraCentavos(v.valor ?? 0) })),
        ...(mostraEmpresa ? { empresaId: empresaId || null } : {}),
      };
      const r = aoSalvar ? await aoSalvar(documento) : await criarDocumentoAction(documento);
      if (!r.ok) {
        setErro(r.mensagem);
        return;
      }
      router.refresh();
      onSalvo(r.documentoId);
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold text-azul-noite">{titulo}</h2>
      {cabecalho}

      {!tipoFixo && (
        <div className="flex gap-2" role="group" aria-label="Tipo">
          {(["despesa", "receita"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => trocarTipo(t)}
              className={`flex-1 rounded-md border px-3 py-1.5 text-sm font-semibold ${
                tipo === t ? "border-azul-noite bg-azul-noite text-branco" : "border-cinza-claro text-cinza-medio"
              }`}
            >
              {t === "despesa" ? "Despesa" : "Receita"}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className={ROTULO}>
          <span>{rotuloContraparte}</span>
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <SeletorComBusca
                value={contraparteId}
                opcoes={opcoesContraparte}
                onChange={escolherContraparte}
                placeholder="Selecionar..."
                vazioLabel={`Sem ${rotuloContraparte.toLowerCase()}`}
              />
            </div>
            {!criandoContraparte && (
              <button
                type="button"
                onClick={() => setCriandoContraparte(true)}
                className="shrink-0 rounded-md border border-cinza-claro px-2 py-2 text-xs font-semibold text-azul-petroleo hover:bg-off-white"
              >
                Salvar novo {rotuloContraparte.toLowerCase()}
              </button>
            )}
          </div>
          {reconhecidaPeloDocumento && (
            <span className="text-xs font-normal text-verde">
              Reconhecido pelo {documentoLido.length === 11 ? "CPF" : "CNPJ"} {formatarDocumento(documentoLido)} da nota. Se não for este, troque
              na lista.
            </span>
          )}
          {selecionada && tipo === "despesa" && !editandoPrazo && (
            <span className="text-xs font-normal text-cinza-medio">
              Prazo: {rotuloCondicao(selecionada.prazoDias, selecionada.formaPagamento)}{" "}
              <button type="button" onClick={() => abrirPrazo(selecionada)} className="font-semibold text-azul-petroleo hover:underline">
                (editar)
              </button>
            </span>
          )}
        </div>
        <label className={ROTULO}>
          Número da nota
          <input value={numero} onChange={(e) => setNumero(e.target.value)} maxLength={60} className={CAMPO} />
        </label>
      </div>

      {mostraEmpresa && (
        <div className={ROTULO}>
          <span>Empresa que paga</span>
          <SeletorComBusca
            value={empresaId}
            opcoes={empresas.map((e) => ({ id: e.id, label: rotuloEmpresa(e) }))}
            onChange={setEmpresaId}
            placeholder="Escolher a empresa..."
            vazioLabel="Sem empresa definida"
          />
          {empresaLida && empresaLida.id === empresaId ? (
            <span className="text-xs font-normal text-verde">Lido do documento: emitido contra o CNPJ {formatarDocumento(pagadorLido)}.</span>
          ) : empresaLida ? (
            <span className="text-xs font-normal text-vermelho">
              O documento foi emitido contra {rotuloEmpresa(empresaLida)}. Confira antes de salvar.
            </span>
          ) : (
            !empresaId && (
              <span className="text-xs font-normal text-cinza-medio">
                {pagadorLido
                  ? `O CNPJ lido no documento (${formatarDocumento(pagadorLido)}) não é de nenhuma empresa cadastrada. Confira e escolha.`
                  : "Escolha o CNPJ contra quem a nota ou o boleto foi emitido."}
              </span>
            )
          )}
        </div>
      )}

      {selecionada && editandoPrazo && (
        <div className="flex flex-col gap-2 rounded-lg border border-azul-petroleo/40 bg-azul-petroleo/5 p-3">
          <div className="text-xs font-bold uppercase tracking-wide text-cinza-medio">Prazo de pagamento de {selecionada.nome}</div>
          <p className="text-xs text-cinza-medio">
            Dias entre a emissão da nota e o pagamento. Quando a nota chega sem vencimento, o Hub prevê a data por aqui.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-semibold text-cinza-medio">
              Prazo (dias)
              <CampoNumero value={prazoDias} onChange={setPrazoDias} decimais={0} className="w-full" />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-cinza-medio">
              Forma de pagamento
              <select value={formaPagamento} onChange={(e) => setFormaPagamento(e.target.value as FormaPagamento | "")} className={CAMPO}>
                <option value="">Não informada</option>
                {FORMAS_PAGAMENTO.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.rotulo}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {erroPrazo && <p className="text-xs text-vermelho">{erroPrazo}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => salvarPrazo(selecionada)}
              disabled={salvandoPrazo || (prazoDias !== null && (prazoDias < 0 || prazoDias > 180))}
              className="rounded-md bg-azul-noite px-3 py-1.5 text-xs font-bold text-branco disabled:opacity-50"
            >
              {salvandoPrazo ? "Salvando..." : "Salvar prazo"}
            </button>
            <button
              type="button"
              onClick={() => setEditandoPrazo(false)}
              className="rounded-md border border-cinza-claro px-3 py-1.5 text-xs font-semibold text-cinza-medio"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {vi.semVencimentoLido && selecionada && tipo === "despesa" ? (
        previsto && vencimentos.length === 1 && vencimentos[0].dataPrevista === previsto.data ? (
          <p className="rounded-md bg-ambar/15 p-2 text-xs font-semibold text-azul-noite">
            Vencimento previsto pelo prazo do fornecedor ({previsto.dias} {previsto.dias === 1 ? "dia" : "dias"}). Confirme no boleto.
          </p>
        ) : selecionada.prazoDias == null && !editandoPrazo ? (
          <p className="rounded-md bg-ambar/15 p-2 text-xs font-semibold text-azul-noite">
            Este fornecedor não tem prazo cadastrado. Cadastre para o Hub prever o vencimento.{" "}
            <button type="button" onClick={() => abrirPrazo(selecionada)} className="text-azul-petroleo underline">
              Cadastrar prazo
            </button>
          </p>
        ) : null
      ) : null}

      {criandoContraparte && (
        <div className="flex flex-col gap-2 rounded-lg border border-ambar/60 bg-ambar/5 p-3">
          <div className="text-xs font-bold uppercase tracking-wide text-cinza-medio">Novo {rotuloContraparte.toLowerCase()}</div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-semibold text-cinza-medio">
              Nome
              <input value={novoNome} onChange={(e) => setNovoNome(e.target.value)} maxLength={160} className={CAMPO} />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-cinza-medio">
              CPF/CNPJ (opcional)
              <input value={novoDocumento} onChange={(e) => setNovoDocumento(e.target.value)} maxLength={18} inputMode="numeric" className={CAMPO} />
            </label>
          </div>
          {erroContraparte && <p className="text-xs text-vermelho">{erroContraparte}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={salvarContraparte}
              disabled={salvandoContraparte || novoNome.trim() === ""}
              className="rounded-md bg-azul-noite px-3 py-1.5 text-xs font-bold text-branco disabled:opacity-50"
            >
              {salvandoContraparte ? "Salvando..." : `Salvar ${rotuloContraparte.toLowerCase()}`}
            </button>
            <button
              type="button"
              onClick={() => {
                setCriandoContraparte(false);
                setErroContraparte(null);
              }}
              className="rounded-md border border-cinza-claro px-3 py-1.5 text-xs font-semibold text-cinza-medio"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      <label className={ROTULO}>
        Descrição
        <input required value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={200} className={CAMPO} />
      </label>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className={ROTULO}>
          Data de Emissão
          <input type="date" value={dataEmissao} onChange={(e) => setDataEmissao(e.target.value)} className={CAMPO} />
        </label>
        <label className={ROTULO}>
          Data de Competência
          <input type="date" required value={dataCompetencia} onChange={(e) => setDataCompetencia(e.target.value)} className={CAMPO} />
        </label>
        <label className={ROTULO}>
          Conta financeira
          <SeletorComBusca
            value={contaFinanceiraId}
            opcoes={opcoesConta}
            onChange={setContaFinanceiraId}
            placeholder="Nenhuma (decidir na baixa)"
            vazioLabel="Nenhuma (decidir na baixa)"
          />
        </label>
      </div>

      <div className="flex flex-col gap-2 rounded-lg border border-cinza-claro p-3">
        <div className="text-[11px] font-bold uppercase tracking-wide text-cinza-medio">
          {itemAItem ? `Itens da nota (${linhas.length}) - Plano de Contas de cada item` : "Plano de Contas da nota"}
        </div>
        {itemAItem && (
          <p className="text-xs text-cinza-medio">
            O Plano de Contas de cada item veio sugerido. Confira item por item e troque o que precisar. Ao salvar, itens do mesmo Plano de
            Contas são somados numa linha do lançamento.
          </p>
        )}
        {linhas.map((linha, i) => (
          <div
            key={i}
            className={`grid items-end gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1fr)_auto] ${
              linhas.length > 1 && linhaIncompleta(linha) ? "rounded-md border border-ambar bg-ambar/10 p-2" : ""
            }`}
          >
            <label className="flex flex-col gap-1 text-xs font-semibold text-cinza-medio">
              {linhas.length > 1 ? `Plano de Contas - linha ${i + 1}` : "Plano de Contas"}
              <SeletorComBusca
                value={linha.categoriaId}
                opcoes={opcoesCategoria}
                onChange={(v) => atualizarLinha(i, { categoriaId: v })}
                placeholder="Selecionar conta..."
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-cinza-medio">
              {itemAItem ? "Item" : "Descrição (opcional)"}
              <input
                value={linha.descricao}
                onChange={(e) => atualizarLinha(i, { descricao: e.target.value })}
                maxLength={200}
                className="w-full rounded-md border border-cinza-claro px-2 py-1.5 text-sm text-cinza"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-cinza-medio">
              Valor
              <CampoNumero value={linha.valor} onChange={(v) => atualizarLinha(i, { valor: v })} className="w-full" />
            </label>
            <button
              type="button"
              onClick={() => setLinhas((atual) => atual.filter((_, j) => j !== i))}
              disabled={linhas.length === 1}
              className="mb-1.5 text-xs font-semibold text-vermelho disabled:opacity-30"
            >
              Remover
            </button>
          </div>
        ))}
        {linhas.length < (itemAItem ? 300 : 50) && (
          <button
            type="button"
            onClick={() => setLinhas((atual) => [...atual, { categoriaId: "", descricao: "", valor: null }])}
            className="self-start text-xs font-semibold text-azul-petroleo"
          >
            {itemAItem ? "+ Adicionar linha" : "+ Adicionar Plano de Contas"}
          </button>
        )}
      </div>

      <div className="flex flex-col gap-2 rounded-lg border border-cinza-claro p-3">
        <div className="text-[11px] font-bold uppercase tracking-wide text-cinza-medio">Vencimentos</div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex w-28 flex-col gap-1 text-xs font-semibold text-cinza-medio">
            Parcelas
            <input
              type="number"
              min={1}
              max={360}
              value={quantidade}
              onChange={(e) => {
                setQuantidade(Math.max(1, Math.min(360, Number(e.target.value) || 1)));
                setVencimentosEditados(null);
              }}
              className="w-full rounded-md border border-cinza-claro px-2 py-1.5 text-sm text-cinza"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-cinza-medio">
            Primeira {rotuloData}
            <input
              type="date"
              value={primeiraData}
              onChange={(e) => {
                setPrimeiraData(e.target.value);
                setVencimentosEditados(null);
              }}
              className="rounded-md border border-cinza-claro px-2 py-1.5 text-sm text-cinza"
            />
          </label>
          <span className="pb-2 text-xs text-cinza-medio">Intervalo mensal</span>
          {vencimentosEditados && (
            <button
              type="button"
              onClick={() => setVencimentosEditados(null)}
              className="pb-2 text-xs font-semibold text-azul-petroleo"
            >
              Recalcular pelo total
            </button>
          )}
        </div>
        <div className="flex max-h-64 flex-col gap-2 overflow-auto">
          {vencimentos.map((v, i) => (
            <div key={i} className="flex items-end gap-2">
              <label className="flex flex-1 flex-col gap-1 text-xs font-semibold text-cinza-medio">
                {vencimentos.length > 1 ? `${rotuloData} ${i + 1}/${vencimentos.length}` : rotuloData}
                <input
                  type="date"
                  required
                  value={v.dataPrevista}
                  onChange={(e) => atualizarVencimento(i, { dataPrevista: e.target.value })}
                  className="w-full rounded-md border border-cinza-claro px-2 py-1.5 text-sm text-cinza"
                />
              </label>
              <label className="flex flex-1 flex-col gap-1 text-xs font-semibold text-cinza-medio">
                Valor
                <CampoNumero value={v.valor} onChange={(valor) => atualizarVencimento(i, { valor })} className="w-full" />
              </label>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 rounded-lg bg-branco p-3 text-sm">
        <div className="flex flex-col">
          <span className="flex items-center gap-1 text-xs text-cinza-medio">
            Total do Plano de Contas
            <DicaCalculo rotulo="Total do Plano de Contas" texto="Soma dos valores de todas as linhas de Plano de Contas da nota." />
          </span>
          <span className="font-semibold text-azul-noite">R$ {formatarMoeda(totalLinhasC / 100)}</span>
        </div>
        <div className="flex flex-col">
          <span className="flex items-center gap-1 text-xs text-cinza-medio">
            Total dos vencimentos
            <DicaCalculo
              rotulo="Total dos vencimentos"
              texto="Soma dos valores de todos os vencimentos. Ao gerar, o total é dividido igualmente e os centavos que sobram vão para as primeiras parcelas."
            />
          </span>
          <span className="font-semibold text-azul-noite">R$ {formatarMoeda(totalVencC / 100)}</span>
        </div>
        <div className="flex flex-col">
          <span className="flex items-center gap-1 text-xs text-cinza-medio">
            Diferença
            <DicaCalculo rotulo="Diferença" texto="Total do Plano de Contas menos total dos vencimentos. Só dá para salvar com diferença zero." />
          </span>
          <span className={`font-semibold ${diferencaC === 0 ? "text-verde" : "text-vermelho"}`}>R$ {formatarMoeda(diferencaC / 100)}</span>
        </div>
      </div>

      <label className={ROTULO}>
        Observação
        <input value={observacao} onChange={(e) => setObservacao(e.target.value)} maxLength={2000} className={CAMPO} />
      </label>

      <AvisoFalta itens={faltas} acao="salvar a nota" />
      {erro && <p className="text-sm text-vermelho">{erro}</p>}
      <div className="mt-1 flex gap-2">
        <button
          type="submit"
          disabled={!podeSalvar}
          className="flex-1 rounded-lg bg-azul-noite px-4 py-2.5 text-sm font-bold text-branco disabled:opacity-50"
        >
          {isPending ? "Salvando..." : "Salvar nota"}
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
