// Contas a pagar de um período curto (aviso de véspera da The House, PED-062, 18/12/2026). Função pura.

export type ParcelaPeriodo = {
  id: string;
  valor: number | string;
  data_prevista: string;
  vencimento_documento: number | null;
  fatura_id: string | null;
  fin_lancamentos: {
    tipo: string;
    descricao: string;
    recorrencia_id: string | null;
    documento_id: string | null;
    fin_contrapartes: { nome: string } | null;
    fin_empresas: { nome: string } | null;
    fin_documentos: { numero: string | null; descricao: string; fin_empresas: { nome: string } | null } | null;
  };
};

export type ContaPeriodo = {
  vencimento: string;
  contraparte: string | null;
  descricao: string;
  numero: string | null;
  saldoCentavos: number;
  empresa: string | null;
  recorrente: boolean;
};

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Período de no máximo 10 dias, de <= ate. */
export function periodoValido(de: string, ate: string): boolean {
  if (!DIA.test(de) || !DIA.test(ate) || de > ate) return false;
  const dias = (Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000;
  return Number.isFinite(dias) && dias <= 10;
}

/** Uma conta por documento e vencimento, com saldo aberto (valor menos baixas, estorno devolve). */
export function contasDoPeriodo(parcelas: ParcelaPeriodo[], baixas: { parcela_id: string; valor: number | string; tipo: string }[]): ContaPeriodo[] {
  const baixado = new Map<string, number>();
  for (const b of baixas) baixado.set(b.parcela_id, (baixado.get(b.parcela_id) ?? 0) + (b.tipo === "estorno" ? -1 : 1) * Math.round(Number(b.valor) * 100));
  const agrupado = new Map<string, ContaPeriodo>();
  for (const p of parcelas) {
    if (p.fatura_id || p.fin_lancamentos.tipo !== "despesa") continue;
    const saldo = Math.round(Number(p.valor) * 100) - (baixado.get(p.id) ?? 0);
    if (saldo <= 0) continue;
    const l = p.fin_lancamentos;
    const chave = l.documento_id ? `${l.documento_id}:${p.vencimento_documento}:${p.data_prevista}` : p.id;
    const atual = agrupado.get(chave);
    if (atual) {
      atual.saldoCentavos += saldo;
      continue;
    }
    agrupado.set(chave, {
      vencimento: p.data_prevista,
      contraparte: l.fin_contrapartes?.nome ?? null,
      descricao: l.fin_documentos?.descricao ?? l.descricao,
      numero: l.fin_documentos?.numero ?? null,
      saldoCentavos: saldo,
      empresa: l.fin_empresas?.nome ?? l.fin_documentos?.fin_empresas?.nome ?? null,
      recorrente: !!l.recorrencia_id,
    });
  }
  return Array.from(agrupado.values()).sort((a, b) => a.vencimento.localeCompare(b.vencimento) || b.saldoCentavos - a.saldoCentavos);
}
