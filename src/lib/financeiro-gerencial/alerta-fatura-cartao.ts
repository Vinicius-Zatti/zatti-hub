import { ultimoDiaDoMes } from "./datas";
import type { ContaDoDia } from "./alerta-diario";

// Fatura do cartão no lembrete diário (Vinícius, 10/12/2026): "a fatura é uma conta recorrente,
// assim como a internet ou a CPFL; por mais que ninguém tenha validado o valor, a gente tem que ter
// o lembrete que tem essa conta vencendo". Todo cartão ativo gera a linha no dia do vencimento.

export type CartaoAlerta = { id: string; nome: string; diaVencimento: number };
/** Fatura já registrada no Hub (nasce quando entra compra no cartão ou na conciliação). */
export type FaturaRegistrada = { id: string; cartaoId: string; vencimento: string; saldoAbertoCentavos: number; pagoCentavos: number };
/** PDF de fatura lido na Caixa de Entrada e ainda não conciliado. */
export type FaturaLidaPendente = { vencimento: string | null; finalCartao: string | null; totalCentavos: number | null };

/** Valor abaixo disto numa conta recorrente é marcador de "conferir o boleto" (R$ 0,01, R$ 0,10). */
export const VALOR_SIMBOLICO_CENTAVOS = 100;

function vencimentoNominal(hoje: string, dia: number): string {
  const [a, m] = hoje.split("-").map(Number);
  const d = Math.min(dia, ultimoDiaDoMes(a, m - 1));
  return `${hoje.slice(0, 8)}${String(d).padStart(2, "0")}`;
}

/** O cartão vence hoje: pela data real da fatura do mês, se registrada; senão pelo dia do cadastro. */
export function cartaoVenceHoje(cartao: CartaoAlerta, hoje: string, faturas: FaturaRegistrada[]): boolean {
  const doMes = faturas.filter((f) => f.cartaoId === cartao.id && f.vencimento.slice(0, 7) === hoje.slice(0, 7));
  if (doMes.length > 0) return doMes.some((f) => f.vencimento === hoje);
  return vencimentoNominal(hoje, cartao.diaVencimento) === hoje;
}

function soDigitos(s: string): string {
  return s.replace(/\D/g, "");
}

/** Linhas das faturas que vencem hoje, uma por cartão. Fatura já paga não entra. */
export function faturasDoDia(hoje: string, cartoes: CartaoAlerta[], faturas: FaturaRegistrada[], pdfs: FaturaLidaPendente[]): ContaDoDia[] {
  const vencendo = cartoes.filter((c) => cartaoVenceHoje(c, hoje, faturas));
  const candidatos = pdfs.filter((p) => p.vencimento === hoje && p.totalCentavos !== null && p.totalCentavos > 0);
  const doCartao = (c: CartaoAlerta, p: FaturaLidaPendente) => !!p.finalCartao && soDigitos(c.nome).includes(p.finalCartao);
  const linhas: ContaDoDia[] = [];
  for (const c of vencendo) {
    const registrada = faturas.find((f) => f.cartaoId === c.id && f.vencimento === hoje) ?? null;
    const pago = registrada?.pagoCentavos ?? 0;
    const porFinal = candidatos.filter((p) => doCartao(c, p));
    const semDono = candidatos.filter((p) => !cartoes.some((o) => doCartao(o, p)));
    const pdf = porFinal.length === 1 ? porFinal[0] : vencendo.length === 1 && porFinal.length === 0 && semDono.length === 1 ? semDono[0] : null;
    const base = { contraparte: null, descricao: `Fatura ${c.nome}`, numero: null };
    if (pdf) {
      const saldo = (pdf.totalCentavos ?? 0) - pago;
      if (saldo > 0) linhas.push({ ...base, saldoCentavos: saldo, observacao: "fatura ainda não conciliada" });
    } else if (registrada && registrada.saldoAbertoCentavos > 0) {
      linhas.push({ ...base, saldoCentavos: registrada.saldoAbertoCentavos });
    } else if (!registrada || pago === 0) {
      linhas.push({ ...base, saldoCentavos: null });
    }
  }
  return linhas;
}
