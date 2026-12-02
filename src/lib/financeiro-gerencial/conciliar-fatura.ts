import { normalizarBusca } from "@/lib/busca";
import { corrigirDataInvertida, type FaturaLida, type LinhaFaturaLida } from "@/lib/caixa-entrada/extracao";
import { somarMesesClampado } from "@/lib/financeiro-gerencial/datas";

// Conciliar fatura do cartão (Vinícius, 01/12/2026). Funções puras: o que da fatura já está no Hub,
// o que é só informativo e como cada linha nova vira lançamento no cartão.

/** Compra feita antes desta data entra como "Arraste de contas antigas" (regra de Vinícius, 01/12/2026,
 * em `_execucao/betones/de-para-extrato.md`): registra o histórico sem mexer em mês fechado. */
export const CORTE_ARRASTE = "2026-10-01";
export const NOME_CONTA_ARRASTE = "Arraste de contas antigas";

/** Parcela de despesa já lançada neste cartão (perto da fatura). */
export type ParcelaNoCartao = {
  lancamentoId: string;
  descricao: string;
  dataCompetencia: string;
  numero: number;
  totalParcelas: number;
  valorCentavos: number;
};

export type SituacaoLinhaFatura =
  | { tipo: "ja_lancado"; lancamentoId: string; descricao: string; dataCompetencia: string }
  | { tipo: "informativo"; motivo: string }
  | { tipo: "novo"; plano: PlanoLancamento };

/** Como a linha nova vira lançamento. `categoria`: "arraste", "tarifas" ou o id sugerido pela IA. */
export type PlanoLancamento = {
  categoria: { tipo: "arraste" } | { tipo: "tarifas" } | { tipo: "sugerida"; id: string } | { tipo: "escolher" };
  dataCompetencia: string;
  parcelas: number;
  valorParcelaCentavos: number;
  arraste: boolean;
};

export type LinhaConciliada = { indice: number; linha: LinhaFaturaLida; situacao: SituacaoLinhaFatura };

function diasEntre(a: string, b: string): number {
  return Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;
}

function palavras(texto: string): Set<string> {
  return new Set(
    normalizarBusca(texto)
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length >= 4 && !/^parc$|^\d+$/.test(p)),
  );
}

/** Linha da fatura e parcela do Hub são a mesma compra: mesmo valor e (mesma descrição, data perto,
 * mesma parcela ou uma palavra em comum na descrição). */
function casa(linha: LinhaFaturaLida, p: ParcelaNoCartao): number {
  if (p.valorCentavos !== linha.valorCentavos) return 0;
  if (normalizarBusca(p.descricao) === normalizarBusca(linha.descricao)) return 4;
  if (linha.data && diasEntre(linha.data, p.dataCompetencia) <= 5) return 3;
  if (linha.parcelaAtual !== null && linha.parcelaAtual === p.numero && linha.parcelaTotal === p.totalParcelas) return 2;
  const a = palavras(linha.descricao);
  for (const w of palavras(p.descricao)) if (a.has(w)) return 1;
  return 0;
}

/** Lançamento sugerido para uma linha nova. */
export function planoDaLinha(linha: LinhaFaturaLida, fechamento: string): PlanoLancamento {
  const data = linha.data ?? fechamento;
  if (linha.natureza === "encargo") {
    return { categoria: { tipo: "tarifas" }, dataCompetencia: data, parcelas: 1, valorParcelaCentavos: linha.valorCentavos, arraste: false };
  }
  if (data < CORTE_ARRASTE) {
    // Só as parcelas que faltam (da desta fatura até a última), no mês desta fatura.
    const faltam = linha.parcelaAtual !== null && linha.parcelaTotal !== null ? linha.parcelaTotal - linha.parcelaAtual + 1 : 1;
    return { categoria: { tipo: "arraste" }, dataCompetencia: fechamento, parcelas: faltam, valorParcelaCentavos: linha.valorCentavos, arraste: true };
  }
  return {
    categoria: linha.planoContasCodigo ? { tipo: "sugerida", id: linha.planoContasCodigo } : { tipo: "escolher" },
    dataCompetencia: data,
    parcelas: linha.parcelaTotal ?? 1,
    valorParcelaCentavos: linha.valorCentavos,
    arraste: false,
  };
}

/** Situação de cada linha da fatura. Cada parcela do Hub casa com uma linha só (a de maior nota). */
export function conciliarFatura(fatura: FaturaLida, existentes: ParcelaNoCartao[], hoje: string): LinhaConciliada[] {
  const fechamento = fatura.fechamento ?? hoje;
  const usadas = new Set<number>();
  // Leitura já gravada com dia e mês trocados (fatura da Betones, 01/12) se corrige aqui, sem ler de novo.
  const linhas = fatura.linhas.map((l) => ({
    ...l,
    data: corrigirDataInvertida(l.data, fatura.fechamento, l.natureza !== "compra" || !l.parcelaAtual || l.parcelaAtual <= 1),
  }));
  return linhas.map((linha, indice) => {
    if (linha.natureza === "saldo_anterior") return { indice, linha, situacao: { tipo: "informativo", motivo: "Saldo da fatura anterior" } };
    if (linha.natureza === "pagamento") return { indice, linha, situacao: { tipo: "informativo", motivo: "Pagamento da fatura anterior (sai pelo extrato do banco)" } };
    if (linha.natureza === "estorno" || linha.valorCentavos < 0) {
      return { indice, linha, situacao: { tipo: "informativo", motivo: "Estorno ou crédito: confira e ajuste a compra à mão" } };
    }
    let melhor = -1;
    let nota = 0;
    existentes.forEach((p, k) => {
      if (usadas.has(k)) return;
      const n = casa(linha, p);
      if (n > nota) {
        nota = n;
        melhor = k;
      }
    });
    if (melhor >= 0) {
      usadas.add(melhor);
      const p = existentes[melhor];
      return { indice, linha, situacao: { tipo: "ja_lancado", lancamentoId: p.lancamentoId, descricao: p.descricao, dataCompetencia: p.dataCompetencia } };
    }
    return { indice, linha, situacao: { tipo: "novo", plano: planoDaLinha(linha, fechamento) } };
  });
}

/** Parcelas do lançamento novo: a data é só a base (o banco põe cada parcela no vencimento da fatura dela). */
export function parcelasDoPlano(plano: PlanoLancamento, vencimento: string): { valor: number; dataPrevista: string }[] {
  return Array.from({ length: plano.parcelas }, (_, i) => ({
    valor: plano.valorParcelaCentavos / 100,
    dataPrevista: somarMesesClampado(vencimento, i),
  }));
}

/** Cartão mais provável: o que tem o final no nome; depois o do mesmo dia de vencimento; só ativos. */
export function sugerirCartao<T extends { id: string; nome: string; diaVencimento?: number | null }>(
  cartoes: T[],
  fatura: Pick<FaturaLida, "finalCartao" | "vencimento">,
): T | null {
  if (fatura.finalCartao) {
    const porFinal = cartoes.find((c) => c.nome.includes(fatura.finalCartao as string));
    if (porFinal) return porFinal;
  }
  const dia = fatura.vencimento ? Number(fatura.vencimento.slice(8, 10)) : null;
  return cartoes.find((c) => dia !== null && c.diaVencimento === dia) ?? (cartoes.length === 1 ? cartoes[0] : null);
}

/** "2026-11-23" -> "2026-11-01" (a referência da fatura é o mês do fechamento). */
export function referenciaDoFechamento(fechamento: string): string {
  return `${fechamento.slice(0, 7)}-01`;
}

export function resumoConciliacao(linhas: LinhaConciliada[]): { jaLancados: number; novos: number; informativos: number } {
  return {
    jaLancados: linhas.filter((l) => l.situacao.tipo === "ja_lancado").length,
    novos: linhas.filter((l) => l.situacao.tipo === "novo").length,
    informativos: linhas.filter((l) => l.situacao.tipo === "informativo").length,
  };
}
