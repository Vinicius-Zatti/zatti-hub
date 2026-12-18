import type { ConsolidadoVenda } from "@/lib/types";

/** Somas do Consolidado de vendas (18/12/2026). Funções puras, sem I/O: o
 * Dashboard de Vendas (client) e o cartão Vendas do Dashboard do Início
 * (servidor) usam as mesmas, para nunca mostrarem número diferente. */

export type SomaConsolidado = {
  dias: number;
  faturamentoTotal: number;
  salao: number;
  deliveryProprio: number;
  ifood: number;
  food99: number;
};

/** Faturamento total = Salão + Delivery próprio + iFood + 99Food (o
 * `faturamentoTotal` gravado em cada dia já é essa soma). */
export function somarConsolidados(lista: readonly ConsolidadoVenda[]): SomaConsolidado {
  const soma: SomaConsolidado = { dias: 0, faturamentoTotal: 0, salao: 0, deliveryProprio: 0, ifood: 0, food99: 0 };
  for (const l of lista) {
    soma.dias += 1;
    soma.faturamentoTotal += l.faturamentoTotal;
    soma.salao += l.salao;
    soma.deliveryProprio += l.deliveryProprio;
    soma.ifood += l.ifood;
    soma.food99 += l.food99;
  }
  return soma;
}

// Conta de calendário em UTC: só datas, sem fuso para puxar o dia.
function paraUtc(iso: string): number {
  const [a, m, d] = iso.split("-").map(Number);
  return Date.UTC(a, m - 1, d);
}
function deUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}
export function somarDiasIso(iso: string, dias: number): string {
  return deUtc(paraUtc(iso) + dias * 86_400_000);
}
/** 0 = segunda ... 6 = domingo (mesma ordem do Dashboard de Vendas). */
function diaDaSemana(iso: string): number {
  return (new Date(paraUtc(iso)).getUTCDay() + 6) % 7;
}
function diasEntre(de: string, ate: string): string[] {
  const dias: string[] = [];
  for (let d = de; d <= ate; d = somarDiasIso(d, 1)) dias.push(d);
  return dias;
}
function noPeriodo(lista: readonly ConsolidadoVenda[], de: string, ate: string) {
  return lista.filter((l) => l.data >= de && l.data <= ate);
}

export const NOMES_DIA_SEMANA = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];

/** Semanas olhadas para decidir que um dia da semana é folga da loja. */
const SEMANAS_FOLGA = 8;

export type ResumoVendasDashboard = {
  /** Dia 1 do mês até ontem (hoje ainda está em andamento). */
  mes: { de: string; ate: string; soma: SomaConsolidado };
  /** Mesmos dias do mês anterior (dia 1 até o mesmo dia, limitado ao fim do mês). */
  mesAnterior: { de: string; ate: string; soma: SomaConsolidado };
  /** Variação do mês contra o mês anterior, em fração (0,1 = +10%); null sem base. */
  variacao: number | null;
  /** Últimos 7 dias até ontem. */
  semana: { de: string; ate: string; soma: SomaConsolidado };
  /** Os 7 dias antes desses, para a comparação. */
  semanaAnterior: { de: string; ate: string; soma: SomaConsolidado };
  /** Dias do mês até ontem sem lançamento, fora as folgas. */
  diasSemLancamento: string[];
  /** Dias da semana tratados como folga (0 = segunda). */
  folgas: number[];
};

/** `null` no dia 1 (ainda não há dia fechado no mês). */
export function resumirVendasDashboard(lista: readonly ConsolidadoVenda[], hoje: string): ResumoVendasDashboard | null {
  const ontem = somarDiasIso(hoje, -1);
  const inicioMes = `${hoje.slice(0, 7)}-01`;
  if (ontem < inicioMes) return null;

  const inicioAnterior = `${somarDiasIso(inicioMes, -1).slice(0, 7)}-01`;
  const fimDoAnterior = somarDiasIso(inicioMes, -1);
  const mesmoDia = `${inicioAnterior.slice(0, 8)}${ontem.slice(8, 10)}`;
  const fimAnterior = mesmoDia < fimDoAnterior ? mesmoDia : fimDoAnterior;

  const mes = somarConsolidados(noPeriodo(lista, inicioMes, ontem));
  const anterior = somarConsolidados(noPeriodo(lista, inicioAnterior, fimAnterior));
  const inicioSemana = somarDiasIso(ontem, -6);

  // Folga: dia da semana sem nenhum lançamento nas 8 semanas antes de hoje,
  // só quando a loja já lança há 8 semanas (loja nova não tem histórico).
  const lancados = new Set(lista.map((l) => l.data));
  const inicioFolga = somarDiasIso(hoje, -7 * SEMANAS_FOLGA);
  const primeiroLancamento = lista.reduce<string | null>((min, l) => (!min || l.data < min ? l.data : min), null);
  const folgas: number[] = [];
  if (primeiroLancamento && primeiroLancamento <= inicioFolga) {
    const lancouNoDia = new Array(7).fill(false);
    for (const d of diasEntre(inicioFolga, ontem)) if (lancados.has(d)) lancouNoDia[diaDaSemana(d)] = true;
    lancouNoDia.forEach((lancou, i) => {
      if (!lancou) folgas.push(i);
    });
  }

  return {
    mes: { de: inicioMes, ate: ontem, soma: mes },
    mesAnterior: { de: inicioAnterior, ate: fimAnterior, soma: anterior },
    variacao: anterior.faturamentoTotal > 0 ? mes.faturamentoTotal / anterior.faturamentoTotal - 1 : null,
    semana: { de: inicioSemana, ate: ontem, soma: somarConsolidados(noPeriodo(lista, inicioSemana, ontem)) },
    semanaAnterior: {
      de: somarDiasIso(inicioSemana, -7),
      ate: somarDiasIso(inicioSemana, -1),
      soma: somarConsolidados(noPeriodo(lista, somarDiasIso(inicioSemana, -7), somarDiasIso(inicioSemana, -1))),
    },
    diasSemLancamento: diasEntre(inicioMes, ontem).filter((d) => !lancados.has(d) && !folgas.includes(diaDaSemana(d))),
    folgas,
  };
}

export type PontoSerieMes = {
  /** Dia do mês (1 a 31). */
  dia: number;
  data: string;
  /** Faturamento do dia; `null` quando o dia não tem lançamento (folga, sem lançamento ou ainda não chegou). */
  valorDia: number | null;
  situacao: "lancado" | "folga" | "sem_lancamento" | "futuro";
  /** Acumulado do mês até o dia; `null` depois de ontem. */
  acumulado: number | null;
  /** Acumulado do mês anterior até o mesmo dia (limitado ao fim dele); `null` se o mês anterior não tem esse dia. */
  acumuladoAnterior: number | null;
};

/** Série do gráfico do Dashboard (18/12/2026): acumulado do mês até ontem
 * contra o mês anterior nos mesmos dias, um ponto por dia até o fim do mês.
 * O último acumulado é igual a `resumo.mes.soma.faturamentoTotal`. */
export function serieAcumuladaDoMes(lista: readonly ConsolidadoVenda[], resumo: ResumoVendasDashboard): PontoSerieMes[] {
  const porDia = new Map<string, number>();
  for (const l of lista) porDia.set(l.data, (porDia.get(l.data) ?? 0) + l.faturamentoTotal);
  const [ano, mes] = resumo.mes.de.split("-").map(Number);
  const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const [anoAnt, mesAnt] = resumo.mesAnterior.de.split("-").map(Number);
  const ultimoDiaAnt = new Date(Date.UTC(anoAnt, mesAnt, 0)).getUTCDate();
  const semLanc = new Set(resumo.diasSemLancamento);
  const pontos: PontoSerieMes[] = [];
  let acumulado = 0;
  let acumuladoAnt = 0;
  for (let dia = 1; dia <= ultimoDia; dia++) {
    const data = `${resumo.mes.de.slice(0, 8)}${String(dia).padStart(2, "0")}`;
    const futuro = data > resumo.mes.ate;
    const valor = porDia.get(data);
    if (!futuro && valor !== undefined) acumulado += valor;
    if (dia <= ultimoDiaAnt) acumuladoAnt += porDia.get(`${resumo.mesAnterior.de.slice(0, 8)}${String(dia).padStart(2, "0")}`) ?? 0;
    pontos.push({
      dia,
      data,
      valorDia: futuro ? null : (valor ?? null),
      situacao: futuro ? "futuro" : valor !== undefined ? "lancado" : semLanc.has(data) ? "sem_lancamento" : "folga",
      acumulado: futuro ? null : acumulado,
      acumuladoAnterior: dia <= ultimoDiaAnt ? acumuladoAnt : null,
    });
  }
  return pontos;
}
