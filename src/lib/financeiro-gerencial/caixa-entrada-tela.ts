/** Caixa de Entrada (Financeiro V2, 11/10/2026): funções puras da tela. Transformam o que a
 * leitura (XML ou IA) devolveu nos valores iniciais do formulário da nota. A pessoa sempre
 * revisa antes de lançar. */

import { semPagamento } from "@/lib/caixa-entrada/bonificacao";
import { sugerirPorItem, type ExtracaoDocumento, type Sugestao, type TipoDocumentoLido } from "@/lib/caixa-entrada/extracao";

export type ExtracaoComSugestao = ExtracaoDocumento & { sugestao: Sugestao; contraparteId: string | null };

const ROTULO_TIPO: Record<TipoDocumentoLido, string> = {
  nota_fiscal: "Nota fiscal",
  boleto: "Boleto",
  recibo: "Recibo",
  comprovante: "Comprovante",
  extrato: "Extrato bancário",
  fatura_cartao: "Fatura do cartão",
  outro: "Documento",
};

export function rotuloTipoDocumento(tipo: TipoDocumentoLido): string {
  return ROTULO_TIPO[tipo] ?? "Documento";
}

/** "2026-10-11T15:04:00Z" -> "11/10/2026 12:04" no fuso de São Paulo. */
export function formatarDataHoraBr(iso: string): string {
  const partes = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(iso));
  const p = (tipo: string) => partes.find((x) => x.type === tipo)?.value ?? "";
  const hora = p("hour") === "24" ? "00" : p("hour");
  return `${p("day")}/${p("month")}/${p("year")} ${hora}:${p("minute")}`;
}

/** Descrição padrão do lançamento: "Nota fiscal nº 123 - Atacadão". */
export function descricaoSugerida(e: ExtracaoDocumento): string {
  const base = e.numero ? `${rotuloTipoDocumento(e.tipoDocumento)} nº ${e.numero}` : rotuloTipoDocumento(e.tipoDocumento);
  return (e.contraparteNome ? `${base} - ${e.contraparteNome}` : base).slice(0, 200);
}

export type ValoresIniciaisDaEntrada = {
  tipo: "despesa";
  contraparteId: string | null;
  novaContraparte?: { nome: string; documento: string };
  documentoLido: string | null;
  /** CNPJ contra quem o documento foi emitido: sugere a "Empresa que paga" (16/12/2026). */
  pagadorDocumento: string | null;
  numero: string;
  descricao: string;
  dataEmissao: string | null;
  dataCompetencia: string;
  linhas?: { categoriaId: string; descricao: string; valor: number | null }[];
  vencimentos?: { dataPrevista: string; valor: number | null }[];
  /** Uma linha por item da nota; na gravação, itens do mesmo Plano de Contas viram uma linha. */
  itemAItem: true;
  /** O documento não trouxe vencimento (ex.: XML da BRF sem duplicata): o prazo do fornecedor prevê. */
  semVencimentoLido: boolean;
};

/** Valores iniciais do formulário a partir da extração: uma linha por item da nota (23/11/2026),
 * cada uma com o Plano de Contas sugerido, editável item a item. Plano de Contas sugerido que não
 * está entre os permitidos (`idsPlanoValidos`) fica em branco para a pessoa escolher. */
export function valoresIniciaisDaExtracao(e: ExtracaoComSugestao, hoje: string, idsPlanoValidos: Set<string>): ValoresIniciaisDaEntrada {
  const sugestao = sugerirPorItem(e, hoje);
  const linhas = sugestao.linhas.map((l) => ({
    categoriaId: l.planoContasCodigo && idsPlanoValidos.has(l.planoContasCodigo) ? l.planoContasCodigo : "",
    descricao: l.descricao.slice(0, 200),
    valor: l.valorCentavos > 0 ? l.valorCentavos / 100 : null,
  }));
  const vencimentos = sugestao.vencimentos.map((v) => ({ dataPrevista: v.data, valor: v.valorCentavos > 0 ? v.valorCentavos / 100 : null }));
  return {
    tipo: "despesa",
    contraparteId: e.contraparteId,
    novaContraparte:
      !e.contraparteId && e.contraparteNome ? { nome: e.contraparteNome.slice(0, 160), documento: e.contraparteDocumento ?? "" } : undefined,
    documentoLido: e.contraparteDocumento,
    pagadorDocumento: e.pagadorDocumento ?? null,
    numero: (e.numero ?? "").slice(0, 60),
    descricao: descricaoSugerida(e),
    dataEmissao: e.dataEmissao,
    dataCompetencia: e.dataEmissao ?? hoje,
    linhas: linhas.length > 0 ? linhas : undefined,
    vencimentos: vencimentos.length > 0 ? vencimentos : undefined,
    itemAItem: true,
    semVencimentoLido: (e.vencimentos ?? []).length === 0,
  };
}

/** Total lido: soma dos vencimentos sugeridos, ou o total impresso. Nota toda bonificada não tem o que pagar. */
export function totalLido(e: ExtracaoComSugestao): number {
  if (semPagamento(e)) return 0;
  const venc = e.sugestao.vencimentos.reduce((a, v) => a + v.valorCentavos, 0);
  return (venc > 0 ? venc : e.valorTotalCentavos) / 100;
}

export function soDigitos(v: string | null | undefined): string {
  return (v ?? "").replace(/\D/g, "");
}

/** Cadastro com o mesmo CPF/CNPJ (comparando só os dígitos) lido do documento, se houver. */
export function contraparteDoDocumento<T extends { documento: string | null }>(contrapartes: T[], documento: string | null | undefined): T | null {
  const alvo = soDigitos(documento);
  if (alvo.length !== 11 && alvo.length !== 14) return null;
  return contrapartes.find((c) => soDigitos(c.documento) === alvo) ?? null;
}

/** "12345678000199" -> "12.345.678/0001-99"; CPF -> "123.456.789-01". */
export function formatarDocumento(d: string): string {
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return d;
}

/** Resumo do envio de arquivos (23/11/2026). Arquivo repetido que já foi lançado, anexado ou descartado
 * não aparece mais na lista da Caixa; dizer só "já estava na Caixa de Entrada" fazia a pessoa procurar
 * e achar que o envio falhou. Agora o aviso diz onde ele foi parar. */
export function resumoDoEnvio(resultados: { nome: string; novo: boolean; situacao: string }[]): string {
  const novos = resultados.filter((r) => r.novo).length;
  const repetidos = resultados.filter((r) => !r.novo);
  const partes: string[] = [];
  if (novos) partes.push(`${novos} documento${novos === 1 ? "" : "s"} recebido${novos === 1 ? "" : "s"}, lendo agora`);
  const grupo = (situacoes: string[]) => repetidos.filter((r) => situacoes.includes(r.situacao)).map((r) => r.nome);
  const lista = (nomes: string[]) => nomes.join(", ");
  const lancados = grupo(["lancado", "anexado"]);
  const descartados = grupo(["descartado"]);
  const naCaixa = repetidos.filter((r) => !["lancado", "anexado", "descartado"].includes(r.situacao)).map((r) => r.nome);
  if (lancados.length) {
    partes.push(`${lista(lancados)} já ${lancados.length === 1 ? "foi lançado" : "foram lançados"} antes; ${lancados.length === 1 ? "está" : "estão"} em Contas a Pagar e Receber`);
  }
  if (descartados.length) partes.push(`${lista(descartados)} já ${descartados.length === 1 ? "foi descartado" : "foram descartados"} antes`);
  if (naCaixa.length) partes.push(`${lista(naCaixa)} já ${naCaixa.length === 1 ? "estava" : "estavam"} na Caixa de Entrada`);
  return `${partes.join("; ")}.`;
}
