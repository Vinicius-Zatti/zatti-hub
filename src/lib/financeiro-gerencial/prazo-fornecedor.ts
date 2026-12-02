// Prazo de pagamento do fornecedor (Vinícius, 01/12/2026): nota que chega sem duplicata (ex.: XML da BRF,
// pago por boleto) ganha vencimento previsto = emissão + prazo, para confirmar no boleto.

export const OBS_VENCIMENTO_PREVISTO = "Vencimento previsto, confirmar no boleto.";

export const FORMAS_PAGAMENTO = [
  { id: "boleto", rotulo: "Boleto" },
  { id: "pix", rotulo: "Pix" },
  { id: "cartao", rotulo: "Cartão" },
  { id: "transferencia", rotulo: "Transferência" },
  { id: "dinheiro", rotulo: "Dinheiro" },
] as const;

/** Emissão + dias corridos (sábado e domingo não mudam nada: Vinícius não pediu ajuste de dia útil). */
export function vencimentoPrevisto(emissao: string | null | undefined, prazoDias: number | null | undefined): string | null {
  if (!emissao || !/^\d{4}-\d{2}-\d{2}$/.test(emissao) || prazoDias == null || !Number.isInteger(prazoDias) || prazoDias < 0 || prazoDias > 180) return null;
  const [a, m, d] = emissao.split("-").map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d + prazoDias));
  return dt.toISOString().slice(0, 10);
}

/** "7 dias, boleto" / "à vista, pix" / "sem prazo cadastrado". */
export function rotuloCondicao(prazoDias: number | null | undefined, forma: string | null | undefined): string {
  const f = FORMAS_PAGAMENTO.find((x) => x.id === forma)?.rotulo.toLowerCase();
  if (prazoDias == null) return f ? `sem prazo cadastrado, ${f}` : "sem prazo cadastrado";
  const p = prazoDias === 0 ? "à vista" : prazoDias === 1 ? "1 dia" : `${prazoDias} dias`;
  return f ? `${p}, ${f}` : p;
}

/** Observação com o aviso de vencimento previsto, sem repetir. */
export function observacaoComPrevisto(observacao: string): string {
  if (observacao.includes(OBS_VENCIMENTO_PREVISTO)) return observacao;
  return observacao.trim() ? `${observacao.trim()} ${OBS_VENCIMENTO_PREVISTO}` : OBS_VENCIMENTO_PREVISTO;
}
