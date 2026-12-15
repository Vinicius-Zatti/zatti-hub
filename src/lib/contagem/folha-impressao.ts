import { GRUPO_ORDEM, nomeGrupo } from "@/lib/grupos";

/** Folha de contagem para imprimir (Vinícius, 15/12/2026): mesmos itens, mesma
 * ordem e mesmos grupos da tela, sempre a lista inteira (a busca não corta
 * nada). Só leva nome e unidade: a quantidade digitada, o preço e o total
 * nunca entram aqui, porque a folha sai em branco. */
export type ItemFolha = { sku: string; nome: string; unidadeBase: string };
/** `numero`: posição na folha, de 1 até o fim. Ajuda a leitura por foto a não
 * trocar de linha (`leitura-folha.ts`). */
export type SecaoFolha = { titulo: string; itens: (ItemFolha & { numero: number })[] };

/** Coluna "Contar em": por extenso, como na folha que a The House já usou. */
export function contarEm(unidadeBase: string): string {
  return { KG: "kg", UN: "unidade", LT: "litro" }[unidadeBase.toUpperCase()] ?? unidadeBase;
}

type ItemComGrupo = ItemFolha & { grupo: string };

/** Grupos dos itens sem posição, na ordem em que a tela mostra. */
export function gruposDosSemPosicao(semPosicao: readonly { grupo: string }[]): string[] {
  const presentes = new Set(semPosicao.map((p) => p.grupo));
  return [
    ...GRUPO_ORDEM.filter((g) => presentes.has(g)),
    ...[...presentes].filter((g) => !GRUPO_ORDEM.includes(g)),
  ];
}

function soOQueSeImprime({ sku, nome, unidadeBase }: ItemFolha): ItemFolha {
  return { sku, nome, unidadeBase };
}

export function montarSecoesFolha(entrada: {
  comPosicao: readonly ItemFolha[];
  semPosicao: readonly ItemComGrupo[];
  avulsos: readonly ItemFolha[];
}): SecaoFolha[] {
  const { comPosicao, semPosicao, avulsos } = entrada;
  let numero = 0;
  return [
    { titulo: "Ordem de contagem", itens: comPosicao.map(soOQueSeImprime) },
    ...gruposDosSemPosicao(semPosicao).map((g) => ({
      titulo: nomeGrupo(g),
      itens: semPosicao.filter((p) => p.grupo === g).map(soOQueSeImprime),
    })),
    { titulo: "Itens adicionados", itens: avulsos.map(soOQueSeImprime) },
  ]
    .filter((secao) => secao.itens.length > 0)
    .map((secao) => ({ ...secao, itens: secao.itens.map((item) => ({ ...item, numero: ++numero })) }));
}
