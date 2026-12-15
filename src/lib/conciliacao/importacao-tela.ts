// Regras de tela da lista de importações da Conciliação (14/12/2026, pedido de
// Vinícius: "a aba de conciliação não traz clareza nenhuma"). Neutro: servidor
// e navegador; testado em importacao-tela.test.ts.

/** Campos da importação que estas regras usam. */
export type ImportacaoParaTela = {
  situacao: string;
  periodoInicio: string | null;
  periodoFim: string | null;
  movimentosNovos: number;
  possiveisDuplicidades: number;
  mesmoIdentificador: number;
  conflitosIdentificador: number;
  duplicadaDeId: string | null;
  caminhoArquivo: string | null;
  arquivoGuardado: boolean;
};

export type FaixaDatas = { inicio: string; fim: string };

function dataCurta(iso: string, comAno: boolean): string {
  const [a, m, d] = iso.slice(0, 10).split("-");
  return comAno ? `${d}/${m}/${a}` : `${d}/${m}`;
}

/** Período que o extrato cobre: o que o próprio documento declara (cabeçalho do
 * extrato); sem isso, da primeira à última data dos movimentos lidos.
 * "07/12 a 14/12"; um dia só, "10/12"; anos diferentes levam o ano. */
export function periodoDaImportacao(i: ImportacaoParaTela, movimentos: FaixaDatas | null | undefined): string | null {
  const inicio = i.periodoInicio ?? movimentos?.inicio ?? null;
  const fim = i.periodoFim ?? movimentos?.fim ?? null;
  if (!inicio || !fim) return null;
  const comAno = inicio.slice(0, 4) !== fim.slice(0, 4);
  if (inicio.slice(0, 10) === fim.slice(0, 10)) return dataCurta(inicio, false);
  return `${dataCurta(inicio, comAno)} a ${dataCurta(fim, comAno)}`;
}

/** O sistema já viu este conteúdo: o mesmo arquivo (mesma impressão digital) ou
 * um arquivo em que nada é novo, só movimentos que já estavam em outro. */
export function pareceArquivoRepetido(i: ImportacaoParaTela): boolean {
  if (i.duplicadaDeId) return true;
  const repetidos = i.possiveisDuplicidades + i.mesmoIdentificador + i.conflitosIdentificador;
  return i.movimentosNovos === 0 && repetidos > 0;
}

/** Qual importação guarda o arquivo a abrir. Arquivo repetido não é guardado de
 * novo: abre o original, que é o mesmo conteúdo. */
export function importacaoDoArquivo(i: ImportacaoParaTela & { id: string }): string | null {
  if (i.arquivoGuardado && i.caminhoArquivo) return i.id;
  if (i.duplicadaDeId) return i.duplicadaDeId;
  return null;
}

export type MotivoDescarteTela = "arquivo_repetido" | "conta_errada" | "arquivo_errado" | "outro";

export const OPCOES_DESCARTE: { valor: MotivoDescarteTela; rotulo: string }[] = [
  { valor: "arquivo_repetido", rotulo: "Arquivo repetido (já tinha sido enviado)" },
  { valor: "conta_errada", rotulo: "Enviei na conta errada" },
  { valor: "arquivo_errado", rotulo: "Enviei o arquivo errado" },
  { valor: "outro", rotulo: "Outro motivo" },
];

/** Motivo que já vem marcado ao abrir o Descartar. */
export function motivoDescarteSugerido(i: ImportacaoParaTela & { contaConferencia: string | null }): MotivoDescarteTela | "" {
  if (pareceArquivoRepetido(i)) return "arquivo_repetido";
  if (i.contaConferencia === "divergente") return "conta_errada";
  return "";
}

/** "Conta não conferida": por que e o que fazer, em linguagem simples. */
export const CONTA_NAO_CONFERIDA: Record<string, { porque: string; comoResolver: string }> = {
  documento_sem_conta: {
    porque: "Este documento não mostra o número da conta (é comum em comprovante e em alguns extratos em PDF). Por isso o Hub não teve como comparar com a conta que você escolheu.",
    comoResolver:
      "Nada trava: os movimentos entram na fila do mesmo jeito. Só confira que escolheu a conta certa. Se puder, baixe o extrato em OFX ou no PDF completo do banco, que trazem agência e conta, e o Hub passa a conferir sozinho.",
  },
  conta_sem_numero_cadastrado: {
    porque: "O documento traz o número da conta, mas a conta escolhida no Hub está sem banco, agência e número cadastrados. Sem isso não há com o que comparar.",
    comoResolver: "Vá em Financeiro > Contas financeiras, abra esta conta e preencha banco, agência e número. Os próximos extratos passam a ser conferidos sozinhos.",
  },
};

export const CONTA_NAO_CONFERIDA_PADRAO = {
  porque: "O Hub não conseguiu comparar o número da conta do documento com a conta escolhida.",
  comoResolver: "Confira que escolheu a conta certa. Os movimentos entram na fila normalmente.",
};

/** Explicação de cada número da leitura, para o (i) de cada coluna. */
export const EXPLICACAO_COLUNA = {
  periodo:
    "Período que o extrato cobre. Vem do próprio documento (cabeçalho do extrato); quando o documento não diz, é da primeira à última data dos movimentos lidos.",
  lidas: "Lidas = todas as linhas que o Hub leu no arquivo: movimentos, linhas de saldo e linhas com erro.",
  novos: "Novos = movimentos que ainda não existiam no Hub para esta conta. São eles que entram na fila de revisão para você conciliar.",
  duplicidade:
    "Possível duplicidade = movimento com mesma data, valor e descrição de um que já veio de outro arquivo desta conta. Se o outro já está conciliado, o Hub casa os dois sozinho e não lança de novo (aparece em Conciliados, com Desfazer). Se não, entra na fila como Revisar para você decidir.",
  identificador:
    "Mesmo identificador = o banco mandou o código da transação, e esse código já tinha sido importado nesta conta. O Hub não cria o movimento de novo. Inclui os casos em que o código é igual mas os dados mudaram.",
  saldos: "Saldos = linhas de saldo do extrato (saldo anterior, saldo do dia). Não viram movimento; servem só para conferir se a leitura fechou.",
  erros: "Erros = linhas que o Hub não conseguiu ler (data ou valor ilegível). Clique no número para ver quais linhas foram.",
} as const;

export const TEXTO_VER_MOVIMENTOS =
  "Filtra a Fila de revisão, logo abaixo, para mostrar só os movimentos que vieram deste arquivo e ainda esperam conciliação. Para voltar a ver tudo, clique em \"Só este arquivo ✕\".";
