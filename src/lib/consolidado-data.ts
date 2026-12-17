/** Quem escolhe a data do fechamento de vendas. Fica fora de
 * `consolidado-vendas.ts` porque aquele arquivo importa o Supabase do servidor
 * e isto roda também no navegador.
 *
 * Lançar (17/12/2026, pedido do Vinícius): a loja lança hoje ou um dia anterior
 * que ainda não foi lançado, do dia 1º do mês anterior até hoje. Mês fechado no
 * Fechamento mensal do Financeiro não recebe lançamento da loja. O master
 * (consultor da Zatti, com segundo fator) lança qualquer data passada. Data
 * futura não existe para ninguém.
 *
 * Trocar a data de um dia já lançado (06/11/2026): só o master.
 *
 * O banco repete as duas regras no gatilho `proteger_escrita_consolidado`, que é
 * a barreira que vale de verdade. */
import type { Role } from "@/lib/acesso";
import { janelaAvisoDivergencia } from "@/lib/consolidado-divergencias";
import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";

/** Datas aceitas num lançamento novo (AAAA-MM-DD, inclusive nas pontas).
 * `de` nulo = sem limite para trás (master). */
export type JanelaLancamento = { de: string | null; ate: string };

export function podeTrocarDataLancada(role: Role): boolean {
  return role === "master";
}

/** `hoje` no fuso de Brasília; `mesesFechados` em AAAA-MM. O começo é o mesmo do
 * aviso de divergências (mês anterior enquanto não fechar). Hoje sempre entra,
 * mesmo com o mês corrente já fechado, como era antes. */
export function janelaLancamento(role: Role, hoje: string, mesesFechados: ReadonlySet<string>): JanelaLancamento {
  if (role === "master") return { de: null, ate: hoje };
  if (mesesFechados.has(hoje.slice(0, 7))) return { de: hoje, ate: hoje };
  return { de: janelaAvisoDivergencia(hoje, mesesFechados).de, ate: hoje };
}

/** `null` quando a data pode ser lançada; senão a mensagem para a tela. */
export function bloqueioDataLancamento(janela: JanelaLancamento, data: string): string | null {
  if (data > janela.ate) return "Essa data ainda não chegou. Escolha hoje ou um dia anterior.";
  if (janela.de && data < janela.de) {
    return `No seu acesso dá para lançar a partir de ${formatarDataBr(janela.de)}. Para um dia antes disso, peça à Zatti.`;
  }
  return null;
}

/** `null` quando a troca de data é permitida (ou a data não mudou); senão a
 * mensagem para a tela. */
export function bloqueioTrocaDataConsolidado(
  role: Role,
  dataAtual: string,
  dataNova: string,
  hoje: string,
): string | null {
  if (dataAtual === dataNova) return null;
  if (!podeTrocarDataLancada(role)) return "A data de um dia já lançado não pode ser trocada no seu acesso. Peça à Zatti.";
  return bloqueioDataLancamento({ de: null, ate: hoje }, dataNova);
}
