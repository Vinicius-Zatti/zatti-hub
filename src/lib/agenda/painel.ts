/** Seções e tipo do painel diário da Agenda (08/12/2026). Sem import de servidor:
 * o componente do navegador usa daqui. */

export const SECOES_PAINEL = [
  { chave: "reunioes", titulo: "Reuniões do dia" },
  { chave: "prioridades", titulo: "Tarefas prioritárias" },
  { chave: "blocos", titulo: "Blocos de execução" },
  { chave: "retorno", titulo: "Precisa de retorno seu" },
  { chave: "emails", titulo: "E-mails importantes" },
  { chave: "prospeccao", titulo: "Prospecção do dia" },
  { chave: "afonso", titulo: "Conteúdo: o que o Afonso fez e deixou de fazer" },
  { chave: "outros", titulo: "Outros" },
] as const;

export type SecaoPainel = (typeof SECOES_PAINEL)[number]["chave"];

export type ItemPainel = {
  id: string;
  secao: SecaoPainel;
  chave: string;
  ordem: number;
  titulo: string;
  contexto: string;
  link: string | null;
  linkRotulo: string | null;
  opcoes: string[];
  respondivel: boolean;
  marcado: boolean;
  escolha: string | null;
  comentario: string;
  respondidoEm: string | null;
};

