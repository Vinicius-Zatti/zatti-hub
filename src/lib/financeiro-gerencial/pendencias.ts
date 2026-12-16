// O que falta para salvar (Vinícius, 16/12/2026): botão travado sem motivo parece defeito. A mesma lista
// trava o botão e aparece na tela, então nunca existe trava sem explicação.
import { paraCentavos } from "@/lib/financeiro-gerencial/rateio";

export type LinhaConferida = { categoriaId: string; descricao: string; valor: number | null };
export type VencimentoConferido = { dataPrevista: string; valor: number | null };

const MAXIMO_NOMES = 5;

function reais(centavos: number): string {
  return `R$ ${(Math.abs(centavos) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "linha 2 (Guardanapo), linha 5 e mais 3": sempre com o número, porque a descrição pode estar vazia. */
function nomear(linhas: { descricao: string }[], indices: number[]): string {
  const nomes = indices.slice(0, MAXIMO_NOMES).map((i) => {
    const d = linhas[i].descricao.trim();
    return d ? `linha ${i + 1} (${d})` : `linha ${i + 1}`;
  });
  const resto = indices.length - nomes.length;
  return nomes.join(", ") + (resto > 0 ? ` e mais ${resto}` : "");
}

function indicesDe<T>(lista: T[], falta: (x: T) => boolean): number[] {
  return lista.flatMap((x, i) => (falta(x) ? [i] : []));
}

const semValor = (x: { valor: number | null }) => !(paraCentavos(x.valor ?? 0) > 0);

export function linhaIncompleta(l: LinhaConferida): boolean {
  return !l.categoriaId || semValor(l);
}

/** Plano de Contas e valor de cada linha da nota. */
export function pendenciasDasLinhas(linhas: LinhaConferida[]): string[] {
  const faltas: string[] = [];
  const plano = indicesDe(linhas, (l) => !l.categoriaId);
  const valor = indicesDe(linhas, semValor);
  const uma = linhas.length === 1;
  if (plano.length > 0) faltas.push(uma ? "Escolher o Plano de Contas" : `Escolher o Plano de Contas: ${nomear(linhas, plano)}`);
  if (valor.length > 0) faltas.push(uma ? "Informar o valor" : `Informar o valor: ${nomear(linhas, valor)}`);
  return faltas;
}

/** Tudo que impede salvar a nota. Lista vazia = pode salvar. */
export function pendenciasDaNota(nota: {
  descricao: string;
  dataCompetencia: string;
  linhas: LinhaConferida[];
  vencimentos: VencimentoConferido[];
  /** "Data de Pagamento" ou "Data de Recebimento", como está escrito na tela. */
  rotuloData: string;
}): string[] {
  const { linhas, vencimentos, rotuloData } = nota;
  const faltas: string[] = [];
  if (nota.descricao.trim() === "") faltas.push("Preencher a Descrição");
  if (nota.dataCompetencia === "") faltas.push("Preencher a Data de Competência");
  faltas.push(...pendenciasDasLinhas(linhas));

  const parcelas = (indices: number[]) => {
    const mostradas = indices.slice(0, MAXIMO_NOMES).map((i) => `${i + 1}/${vencimentos.length}`);
    const resto = indices.length - mostradas.length;
    return mostradas.join(", ") + (resto > 0 ? ` e mais ${resto}` : "");
  };
  const uma = vencimentos.length === 1;
  const semData = indicesDe(vencimentos, (v) => !v.dataPrevista);
  if (semData.length > 0) faltas.push(uma ? `Definir o vencimento (${rotuloData})` : `Definir o vencimento (${rotuloData}) das parcelas ${parcelas(semData)}`);

  // Com linha sem valor, o total ainda vai mudar: pedir o valor das parcelas agora só confundiria.
  if (linhas.some(semValor)) return faltas;
  const parcelaSemValor = indicesDe(vencimentos, semValor);
  if (parcelaSemValor.length > 0) {
    faltas.push(uma ? "Informar o valor do vencimento" : `Informar o valor das parcelas ${parcelas(parcelaSemValor)}`);
    return faltas;
  }
  const soma = (lista: { valor: number | null }[]) => lista.reduce((a, x) => a + paraCentavos(x.valor ?? 0), 0);
  const diferenca = soma(linhas) - soma(vencimentos);
  if (diferenca !== 0) {
    faltas.push(`Acertar a diferença: os vencimentos somam ${reais(diferenca)} a ${diferenca > 0 ? "menos" : "mais"} que o Plano de Contas`);
  }
  return faltas;
}
