// Conta recorrente com rateio em vários Plano de Contas (Vinícius, 01/12/2026: contas da Betones divididas
// com a Tex, ex. aluguel 35% Betones e 65% Rateios Tex). Funções puras: a tela e o servidor fazem a mesma conta.

export type LinhaRateio = { categoriaId: string; percentual: number };

export const MAXIMO_LINHAS_RATEIO = 20;

/** Soma dos percentuais em centésimos de ponto, para comparar sem erro de vírgula flutuante. */
export function somaPercentuais(linhas: LinhaRateio[]): number {
  return linhas.reduce((a, l) => a + Math.round((l.percentual || 0) * 100), 0) / 100;
}

/** Mensagem do que falta para o rateio valer, ou null se está certo. */
export function problemaDoRateio(linhas: LinhaRateio[]): string | null {
  if (linhas.length < 2) return "O rateio precisa de pelo menos 2 Plano de Contas.";
  if (linhas.length > MAXIMO_LINHAS_RATEIO) return `No máximo ${MAXIMO_LINHAS_RATEIO} Plano de Contas no rateio.`;
  if (linhas.some((l) => !l.categoriaId)) return "Escolha o Plano de Contas de cada linha do rateio.";
  if (new Set(linhas.map((l) => l.categoriaId)).size !== linhas.length) return "O mesmo Plano de Contas aparece duas vezes no rateio.";
  if (linhas.some((l) => !(l.percentual > 0))) return "Cada linha do rateio precisa de um percentual maior que zero.";
  const soma = somaPercentuais(linhas);
  if (Math.round(soma * 100) !== 10000) return `Os percentuais somam ${soma.toLocaleString("pt-BR")}%. Precisam somar 100%.`;
  return null;
}

/** Valor de cada linha em centavos: percentual do total, arredondado para baixo; o que sobra do
 * arredondamento vai para a 1ª linha. A soma sempre fecha com o total. */
export function dividirPorRateio(totalCentavos: number, linhas: LinhaRateio[]): number[] {
  const partes = linhas.map((l) => Math.floor((totalCentavos * Math.round(l.percentual * 100)) / 10000));
  const resto = totalCentavos - partes.reduce((a, b) => a + b, 0);
  if (partes.length > 0) partes[0] += resto;
  return partes;
}

/** Linhas de cada ocorrência (centavos) a partir do modelo: rateio, ou um Plano de Contas só. */
export function linhasDaOcorrencia(
  valor: number,
  categoriaId: string,
  rateio: LinhaRateio[] | null | undefined,
): { categoriaId: string; valorCentavos: number }[] {
  const total = Math.round(valor * 100);
  if (!rateio || rateio.length < 2) return [{ categoriaId, valorCentavos: total }];
  return dividirPorRateio(total, rateio).map((valorCentavos, i) => ({ categoriaId: rateio[i].categoriaId, valorCentavos }));
}
