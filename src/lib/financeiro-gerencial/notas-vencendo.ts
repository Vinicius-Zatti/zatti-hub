/**
 * Aviso de nota da Sefaz que vence sem ter sido lançada (Vinícius, 14/12/2026 11h01: "vamos pra cima").
 * A duplicata (cobr/dup do XML) já vem na leitura da Caixa de Entrada; se a nota ainda não virou
 * lançamento, o boleto dela não aparece em Contas a pagar e pode vencer sem ninguém ver.
 *
 * Corte (critério técnico do Anderson): vencida, vence hoje ou vence nos próximos 3 dias corridos.
 * Três dias cobrem o fim de semana (na sexta já aparece o que vence na segunda) e dão tempo de lançar
 * e pagar no banco. A linha digitável não é nossa: o cliente paga pelo DDA ou pelo boleto que recebeu.
 */
import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";

export const DIAS_DE_ANTECEDENCIA = 3;

export type EntradaComVencimentos = {
  id: string;
  canal: string;
  situacao: string;
  extracao: {
    contraparteNome?: string | null;
    contraparteId?: string | null;
    observacao?: string | null;
    numero?: string | null;
    vencimentos?: { data: string; valorCentavos: number }[] | null;
  } | null;
};

export type NotaVencendo = {
  entradaId: string;
  fornecedor: string;
  numero: string | null;
  vencimento: string;
  valorCentavos: number;
  /** Outras parcelas da mesma nota dentro do corte, além da primeira. */
  outrasParcelas: number;
};

const PENDENTES = new Set(["recebido", "lendo", "lido", "falhou"]);

/** AAAA-MM-DD + n dias, sem fuso (meio-dia UTC evita virada de horário). */
export function somarDias(dataIso: string, dias: number): string {
  const d = new Date(`${dataIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function notasSefazVencendo(entradas: EntradaComVencimentos[], hoje: string, dias = DIAS_DE_ANTECEDENCIA): NotaVencendo[] {
  const limite = somarDias(hoje, dias);
  const avisos: NotaVencendo[] = [];
  for (const e of entradas) {
    if (e.canal !== "sefaz" || !PENDENTES.has(e.situacao)) continue;
    const parcelas = (e.extracao?.vencimentos ?? [])
      .filter((v) => /^\d{4}-\d{2}-\d{2}$/.test(v?.data ?? "") && v.data <= limite)
      .sort((a, b) => a.data.localeCompare(b.data));
    if (parcelas.length === 0) continue;
    avisos.push({
      entradaId: e.id,
      fornecedor: e.extracao?.contraparteNome?.trim() || "Fornecedor não identificado",
      numero: e.extracao?.numero ?? null,
      vencimento: parcelas[0].data,
      valorCentavos: parcelas[0].valorCentavos,
      outrasParcelas: parcelas.length - 1,
    });
  }
  return avisos.sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.fornecedor.localeCompare(b.fornecedor));
}

/** "vence hoje", "venceu em 10/12", "vence amanhã", "vence em 16/12". */
export function quandoVence(vencimento: string, hoje: string): string {
  if (vencimento === hoje) return "vence hoje";
  if (vencimento < hoje) return `venceu em ${formatarDataBr(vencimento).slice(0, 5)}`;
  if (vencimento === somarDias(hoje, 1)) return "vence amanhã";
  return `vence em ${formatarDataBr(vencimento).slice(0, 5)}`;
}

/** Frase do topo do aviso, no texto que Vinícius pediu, no singular ou no plural. */
export function fraseDoAviso(avisos: NotaVencendo[], hoje: string): string {
  if (avisos.length === 1) {
    return `Tem uma nota na Caixa de Entrada, ainda não lançada, que ${quandoVence(avisos[0].vencimento, hoje)}. Ela foi buscada na Sefaz contra o CNPJ de vocês. Requer atenção.`;
  }
  const vencidas = avisos.filter((a) => a.vencimento <= hoje).length;
  const prazo = vencidas === avisos.length ? "que vencem hoje ou já venceram" : `que vencem até ${formatarDataBr(avisos[avisos.length - 1].vencimento).slice(0, 5)}`;
  return `Tem ${avisos.length} notas na Caixa de Entrada, ainda não lançadas, ${prazo}. Elas foram buscadas na Sefaz contra o CNPJ de vocês. Requer atenção.`;
}
