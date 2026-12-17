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

/** Preenchimento obrigatório (Vinícius, 17/12/2026 16h): todo lançamento novo, e a
 * edição de dia que já tinha a informação. Dia lançado antes de o quadro existir
 * pode ser corrigido sem ela, senão a loja teria de inventar o número. */
export function entregasObrigatorias(antes: EntregasDia | null): boolean {
  return antes === null || antes.entregasQuantidade !== null || antes.entregasValorPago !== null;
}

/** O que falta preencher, pelo nome do campo; `null` quando não falta nada. */
export function faltaNasEntregas({ entregasQuantidade, entregasValorPago }: EntregasDia): string | null {
  const falta = [
    entregasQuantidade === null ? "a quantidade de entregas" : null,
    entregasValorPago === null ? "o valor pago aos motoboys" : null,
  ].filter(Boolean);
  return falta.length === 0 ? null : `Falta preencher ${falta.join(" e ")}. Se não teve entrega, coloque 0.`;
}

/** `null` quando as entregas podem ser salvas; senão a mensagem para a tela. Na
 * edição, campo ausente (tela aberta antes da atualização) não apaga nada e passa. */
export function bloqueioEntregasDia(entregas: Partial<EntregasDia>, antes: EntregasDia | null): string | null {
  const { entregasQuantidade, entregasValorPago } = entregas;
  if (entregasQuantidade === undefined || entregasValorPago === undefined) {
    return antes === null ? "O fechamento agora pede as entregas do dia. Atualize a página para preencher." : null;
  }
  return entregasObrigatorias(antes) ? faltaNasEntregas({ entregasQuantidade, entregasValorPago }) : null;
}

export const EXPLICACAO_VALOR_PAGO_ENTREGAS =
  "Soma do valor pago aos motoboys nos dias em que ele foi informado. É só acompanhamento: não desconta do faturamento e não entra na DRE por aqui, porque o gasto já entra pelo extrato.";
export const EXPLICACAO_QUANTIDADE_ENTREGAS =
  "Soma das entregas nos dias em que a quantidade foi informada. Dia sem informação fica de fora, não conta como zero.";
export const EXPLICACAO_CUSTO_MEDIO_ENTREGA =
  "Valor pago aos motoboys ÷ quantidade de entregas. Usa só os dias que têm os dois números.";
