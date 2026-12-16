/** Contas a pagar e a receber (Financeiro V2, 11/10/2026): funções puras usadas pela tela
 * `/financeiro-gerencial/contas-pagar-receber`. Tudo que soma dinheiro trabalha em centavos
 * inteiros e só volta para reais no fim, para o total da aba bater com a soma das linhas.
 *
 * Título = uma parcela (`fin_parcelas`). Nota com vários Plano de Contas gera uma parcela por
 * linha em cada vencimento; aqui elas voltam a ser uma linha só (mesmo documento + mesmo
 * vencimento), que é como a pessoa enxerga a nota do fornecedor. */

import type { Titulo } from "@/lib/banco/financeiro-documentos";
import { campoCsv } from "@/lib/csv";
import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";
import type { TipoLancamento } from "@/lib/financeiro-gerencial/tipos";
import type { Empresa } from "@/lib/financeiro-gerencial/empresa-que-paga";
import { normalizarBusca } from "@/lib/busca";
import { formatarDocumento } from "@/lib/financeiro-gerencial/caixa-entrada-tela";

export type AbaTitulo = "vencidos" | "hoje" | "a_vencer" | "quitados";

export const ABAS_TITULO: readonly AbaTitulo[] = ["vencidos", "hoje", "a_vencer", "quitados"];

export type GrupoTitulo = {
  chave: string;
  /** Preenchido quando o grupo é de documento (baixa via `baixarVencimentoDocumentoAction`). */
  documentoId: string | null;
  vencimentoDocumento: number | null;
  /** Parcela única (baixa via `registrarBaixaAction`) quando não é documento. */
  parcelaId: string | null;
  titulos: Titulo[];
  dataPrevista: string;
  contraparteId: string | null;
  contraparteNome: string | null;
  descricao: string;
  documentoNumero: string | null;
  /** Empresa (CNPJ) que paga, em unidade com mais de um CNPJ (16/12/2026). */
  empresaId: string | null;
  numero: number;
  totalParcelas: number;
  categorias: { id: string; nome: string; valor: number }[];
  valor: number;
  valorBaixado: number;
  saldo: number;
  /** Pagamentos do grupo juntos por data e conta (nota: um pagamento vira uma baixa por linha). */
  pagamentos: { data: string; contaFinanceiraId: string; valor: number; baixaIds: string[] }[];
};

const centavos = (v: number) => Math.round(v * 100);
const reais = (c: number) => c / 100;

/** Junta os pagamentos das parcelas por data e conta, em centavos, mais recente primeiro. */
export function juntarPagamentos(lista: Titulo[]): GrupoTitulo["pagamentos"] {
  const porChave = new Map<string, { data: string; contaFinanceiraId: string; c: number; baixaIds: string[] }>();
  for (const t of lista) {
    for (const p of t.pagamentos ?? []) {
      const k = `${p.data}|${p.contaFinanceiraId}`;
      const g = porChave.get(k) ?? { data: p.data, contaFinanceiraId: p.contaFinanceiraId, c: 0, baixaIds: [] };
      g.c += centavos(p.valor);
      g.baixaIds.push(p.baixaId);
      porChave.set(k, g);
    }
  }
  return [...porChave.values()]
    .sort((a, b) => b.data.localeCompare(a.data))
    .map((g) => ({ data: g.data, contaFinanceiraId: g.contaFinanceiraId, valor: reais(g.c), baixaIds: g.baixaIds }));
}

/** Agrupa as parcelas do mesmo documento e do mesmo vencimento numa linha só. Parcela sem
 * documento continua sozinha. A ordem segue a primeira aparição (a lista já vem por data). */
export function agruparTitulos(titulos: Titulo[]): GrupoTitulo[] {
  const grupos = new Map<string, Titulo[]>();
  for (const t of titulos) {
    const chave =
      t.documentoId && t.vencimentoDocumento !== null ? `doc:${t.documentoId}:${t.vencimentoDocumento}` : `parcela:${t.parcelaId}`;
    const lista = grupos.get(chave);
    if (lista) lista.push(t);
    else grupos.set(chave, [t]);
  }
  return [...grupos.entries()].map(([chave, lista]) => {
    const primeiro = lista[0];
    const ehDocumento = chave.startsWith("doc:");
    const valorC = lista.reduce((a, t) => a + centavos(t.valor), 0);
    const baixadoC = lista.reduce((a, t) => a + centavos(t.valorBaixado), 0);
    const saldoC = lista.reduce((a, t) => a + centavos(t.saldo), 0);
    return {
      chave,
      documentoId: ehDocumento ? primeiro.documentoId : null,
      vencimentoDocumento: ehDocumento ? primeiro.vencimentoDocumento : null,
      parcelaId: ehDocumento ? null : primeiro.parcelaId,
      titulos: lista,
      dataPrevista: lista.reduce((min, t) => (t.dataPrevista < min ? t.dataPrevista : min), primeiro.dataPrevista),
      contraparteId: primeiro.contraparteId,
      contraparteNome: primeiro.contraparteNome,
      descricao: (ehDocumento ? primeiro.documentoDescricao : null) || primeiro.descricao,
      documentoNumero: primeiro.documentoNumero,
      empresaId: primeiro.empresaId ?? null,
      numero: primeiro.numero,
      totalParcelas: primeiro.totalParcelas,
      categorias: lista.map((t) => ({ id: t.categoriaId, nome: t.categoriaNome, valor: t.valor })),
      valor: reais(valorC),
      valorBaixado: reais(baixadoC),
      saldo: reais(saldoC),
      pagamentos: juntarPagamentos(lista),
    };
  });
}

/** Sem saldo (ou parcela quitada) = Pagos/Recebidos; senão pela data prevista contra hoje. */
export function classificarAba(item: { dataPrevista: string; saldo: number; status?: string }, hoje: string): AbaTitulo {
  if (item.status === "quitado" || centavos(item.saldo) <= 0) return "quitados";
  if (item.dataPrevista < hoje) return "vencidos";
  if (item.dataPrevista === hoje) return "hoje";
  return "a_vencer";
}

/** Cartões Vencidos / Vence hoje / A vencer / Pagos são filtro (Vinícius, 03/12/2026: "tem que ser um
 * filtro... isso é todas as contas"): a tela abre com todas (null); clicar num cartão filtra e clicar
 * de novo no mesmo tira o filtro. */
export function alternarCartao(atual: AbaTitulo | null, clicado: AbaTitulo): AbaTitulo | null {
  return atual === clicado ? null : clicado;
}

/** Contas da tabela: todas sem cartão; com cartão, só as dele. Pagos/Recebidos: mais recentes
 * primeiro; o resto, na ordem do vencimento. */
export function gruposDoCartao(grupos: GrupoTitulo[], cartao: AbaTitulo | null, hoje: string): GrupoTitulo[] {
  if (cartao === null) return grupos;
  const lista = grupos.filter((g) => classificarAba(g, hoje) === cartao);
  return cartao === "quitados" ? [...lista].reverse() : lista;
}

export type ResumoAba = { quantidade: number; total: number };

/** Total de cada aba: nas abertas soma o saldo; em Pagos/Recebidos soma o que foi baixado. */
export function resumirAbas(grupos: GrupoTitulo[], hoje: string): Record<AbaTitulo, ResumoAba> {
  const acumulado: Record<AbaTitulo, { quantidade: number; centavos: number }> = {
    vencidos: { quantidade: 0, centavos: 0 },
    hoje: { quantidade: 0, centavos: 0 },
    a_vencer: { quantidade: 0, centavos: 0 },
    quitados: { quantidade: 0, centavos: 0 },
  };
  for (const g of grupos) {
    const aba = classificarAba(g, hoje);
    acumulado[aba].quantidade++;
    acumulado[aba].centavos += centavos(aba === "quitados" ? g.valorBaixado : g.saldo);
  }
  const saida = {} as Record<AbaTitulo, ResumoAba>;
  for (const aba of ABAS_TITULO) saida[aba] = { quantidade: acumulado[aba].quantidade, total: reais(acumulado[aba].centavos) };
  return saida;
}

export type FiltroTitulos = {
  vencimentoDe?: string;
  vencimentoAte?: string;
  contraparteId?: string;
  categoriaId?: string;
  empresaId?: string;
  busca?: string;
};

/** "sem" no filtro de fornecedor/cliente = títulos sem contraparte. */
export const SEM_CONTRAPARTE = "sem";
/** "sem" no filtro de empresa = contas sem a empresa que paga definida. */
export const SEM_EMPRESA = "sem";

export function filtrarGrupos(grupos: GrupoTitulo[], filtro: FiltroTitulos): GrupoTitulo[] {
  const termo = normalizarBusca(filtro.busca ?? "");
  return grupos.filter((g) => {
    if (filtro.vencimentoDe && g.dataPrevista < filtro.vencimentoDe) return false;
    if (filtro.vencimentoAte && g.dataPrevista > filtro.vencimentoAte) return false;
    if (filtro.contraparteId) {
      if (filtro.contraparteId === SEM_CONTRAPARTE ? g.contraparteId !== null : g.contraparteId !== filtro.contraparteId) return false;
    }
    if (filtro.categoriaId && !g.categorias.some((c) => c.id === filtro.categoriaId)) return false;
    if (filtro.empresaId && (filtro.empresaId === SEM_EMPRESA ? g.empresaId !== null : g.empresaId !== filtro.empresaId)) return false;
    if (termo) {
      const alvo = normalizarBusca([g.descricao, g.contraparteNome ?? "", g.documentoNumero ?? "", ...g.categorias.map((c) => c.nome)]
        .join(" "));
      if (!alvo.includes(termo)) return false;
    }
    return true;
  });
}

/** Dias corridos entre duas datas ISO, sem passar por fuso (UTC puro). */
export function diasEntre(deIso: string, ateIso: string): number {
  const [a1, m1, d1] = deIso.split("-").map(Number);
  const [a2, m2, d2] = ateIso.split("-").map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86_400_000);
}

export const FAIXAS_ENVELHECIMENTO = ["1 a 30 dias", "31 a 60 dias", "61 a 90 dias", "Mais de 90 dias"] as const;

/** Índice da faixa (0 a 3) para quantos dias de atraso; null quando não está vencido. */
export function faixaEnvelhecimento(diasAtraso: number): number | null {
  if (diasAtraso < 1) return null;
  if (diasAtraso <= 30) return 0;
  if (diasAtraso <= 60) return 1;
  if (diasAtraso <= 90) return 2;
  return 3;
}

export type LinhaEnvelhecimento = { contraparteId: string | null; nome: string; faixas: number[]; total: number };

/** Saldo vencido por fornecedor/cliente em cada faixa de atraso, do maior total para o menor. */
export function calcularEnvelhecimento(
  grupos: GrupoTitulo[],
  hoje: string,
): { linhas: LinhaEnvelhecimento[]; totais: number[]; total: number } {
  const porContraparte = new Map<string, { contraparteId: string | null; nome: string; faixas: number[] }>();
  const totaisC = [0, 0, 0, 0];
  for (const g of grupos) {
    const saldoC = centavos(g.saldo);
    if (saldoC <= 0) continue;
    const faixa = faixaEnvelhecimento(diasEntre(g.dataPrevista, hoje));
    if (faixa === null) continue;
    const chave = g.contraparteId ?? SEM_CONTRAPARTE;
    let linha = porContraparte.get(chave);
    if (!linha) {
      linha = { contraparteId: g.contraparteId, nome: g.contraparteNome ?? "Sem fornecedor/cliente", faixas: [0, 0, 0, 0] };
      porContraparte.set(chave, linha);
    }
    linha.faixas[faixa] += saldoC;
    totaisC[faixa] += saldoC;
  }
  const linhas = [...porContraparte.values()]
    .map((l) => ({
      contraparteId: l.contraparteId,
      nome: l.nome,
      faixas: l.faixas.map(reais),
      total: reais(l.faixas.reduce((a, b) => a + b, 0)),
    }))
    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR"));
  return { linhas, totais: totaisC.map(reais), total: reais(totaisC.reduce((a, b) => a + b, 0)) };
}

/** Rótulo da situação mostrado na tabela e no CSV. */
export function rotuloSituacao(grupo: GrupoTitulo, hoje: string, tipo: TipoLancamento): string {
  const aba = classificarAba(grupo, hoje);
  if (aba === "quitados") return tipo === "receita" ? "Recebido" : "Pago";
  const base = aba === "vencidos" ? "Vencido" : aba === "hoje" ? "Vence hoje" : "A vencer";
  return centavos(grupo.valorBaixado) > 0 ? `${base} (parcial)` : base;
}

/** 1234.5 -> "1234,50" (sem ponto de milhar, para planilha abrir como número). */
export function formatarValorCsv(valor: number): string {
  const c = centavos(valor);
  const sinal = c < 0 ? "-" : "";
  const abs = Math.abs(c);
  return `${sinal}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}

/** CSV com BOM UTF-8 e separador ";" (o Excel em português abre direto). Com `empresas` (unidade de mais de
 * um CNPJ), saem também a empresa que paga e o CNPJ dela. */
export function gerarCsvTitulos(grupos: GrupoTitulo[], tipo: TipoLancamento, hoje: string, empresas: Empresa[] = []): string {
  const porId = new Map(empresas.map((e) => [e.id, e]));
  const cabecalho = [
    "Vencimento",
    tipo === "receita" ? "Cliente" : "Fornecedor",
    "Descrição",
    "Número da nota",
    "Plano de Contas",
    "Valor",
    tipo === "receita" ? "Recebido" : "Pago",
    "Saldo",
    "Situação",
    ...(empresas.length > 0 ? ["Empresa que paga", "CNPJ de quem paga"] : []),
  ];
  const linhas = grupos.map((g) =>
    [
      formatarDataBr(g.dataPrevista),
      g.contraparteNome ?? "",
      g.descricao,
      g.documentoNumero ?? "",
      g.categorias.map((c) => c.nome).join(" | "),
      formatarValorCsv(g.valor),
      formatarValorCsv(g.valorBaixado),
      formatarValorCsv(g.saldo),
      rotuloSituacao(g, hoje, tipo),
      ...(empresas.length > 0 ? [porId.get(g.empresaId ?? "")?.nome ?? "", formatarDocumento(porId.get(g.empresaId ?? "")?.cnpj ?? "")] : []),
    ]
      .map(campoCsv)
      .join(";"),
  );
  return `﻿${[cabecalho.map(campoCsv).join(";"), ...linhas].join("\r\n")}\r\n`;
}
