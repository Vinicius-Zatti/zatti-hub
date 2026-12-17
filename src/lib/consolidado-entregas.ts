/** Entregas do dia no Consolidado de Vendas (17/12/2026): quantas foram e quanto
 * a loja pagou aos motoboys. É só acompanhamento: não entra no faturamento, na
 * conferência do caixa nem na DRE (o gasto já entra pelo extrato). Roda também no
 * navegador, por isso fica fora de `consolidado-vendas.ts`. */

/** Nulo = não informado, nunca zero. */
export type EntregasDia = { entregasQuantidade: number | null; entregasValorPago: number | null };

export type ResumoEntregas = {
  /** Soma dos dias informados; nulo quando nenhum dia foi informado. */
  quantidade: number | null;
  valorPago: number | null;
  /** Só com os dias que têm os dois números; nulo quando não há entrega neles. */
  custoMedio: number | null;
  diasLancados: number;
  /** Dias com os dois campos preenchidos. */
  diasCompletos: number;
};

function somar(valores: (number | null)[]): number | null {
  const informados = valores.filter((v): v is number => v !== null);
  if (informados.length === 0) return null;
  return informados.reduce((s, v) => s + Math.round(v * 100), 0) / 100;
}

export function custoMedioEntrega(dia: EntregasDia): number | null {
  if (dia.entregasQuantidade === null || dia.entregasValorPago === null || dia.entregasQuantidade === 0) return null;
  return dia.entregasValorPago / dia.entregasQuantidade;
}

export function resumirEntregas(dias: EntregasDia[]): ResumoEntregas {
  const completos = dias.filter((d) => d.entregasQuantidade !== null && d.entregasValorPago !== null);
  return {
    quantidade: somar(dias.map((d) => d.entregasQuantidade)),
    valorPago: somar(dias.map((d) => d.entregasValorPago)),
    custoMedio: custoMedioEntrega({
      entregasQuantidade: somar(completos.map((d) => d.entregasQuantidade)),
      entregasValorPago: somar(completos.map((d) => d.entregasValorPago)),
    }),
    diasLancados: dias.length,
    diasCompletos: completos.length,
  };
}

/** `null` quando a quantidade pode ser salva; senão a mensagem para a tela. */
export function bloqueioQuantidadeEntregas(quantidade: number | null): string | null {
  if (quantidade === null || (Number.isInteger(quantidade) && quantidade >= 0)) return null;
  return "A quantidade de entregas precisa ser um número inteiro, como 12.";
}

export const EXPLICACAO_VALOR_PAGO_ENTREGAS =
  "Soma do valor pago aos motoboys nos dias em que ele foi informado. É só acompanhamento: não desconta do faturamento e não entra na DRE por aqui, porque o gasto já entra pelo extrato.";
export const EXPLICACAO_QUANTIDADE_ENTREGAS =
  "Soma das entregas nos dias em que a quantidade foi informada. Dia sem informação fica de fora, não conta como zero.";
export const EXPLICACAO_CUSTO_MEDIO_ENTREGA =
  "Valor pago aos motoboys ÷ quantidade de entregas. Usa só os dias que têm os dois números.";
