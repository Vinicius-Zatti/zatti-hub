import type { DetalheItem, ItemOperacao, TarefaAta } from "@/lib/operacao/tipos";

/** Página de atas (Vinícius, 10/12/2026: "já pode parar de enviar ata pelo
 * WhatsApp"). As atas vêm da mesma leitura do painel de operação no Vini; aqui
 * só ficam as funções puras de lista, situação e tarefas por lado. */

export type DetalheAta = Extract<DetalheItem, { tipo: "ata" }>;
export type ItemAta = ItemOperacao & { detalhe: DetalheAta };

/** Opções do item da ata no painel do dia (mesmo texto de agenda-painel.mjs). */
export const OPCAO_AJUSTAR = "Ajustar";

export const RE_CODIGO_ATA = /^ATA-\d{3,4}$/;

export function ehAta(item: ItemOperacao): item is ItemAta {
  return item.tipo === "ata" && item.detalhe.tipo === "ata";
}

/** Esperando a decisão dele: a que ainda tem ação e não foi decidida. */
export function ataAberta(item: ItemAta): boolean {
  const s = item.detalhe.situacao;
  return s ? s === "aberta" : item.coluna !== "resolvida";
}

/** Abertas primeiro (mais antiga no topo: é a que está esperando há mais tempo),
 * depois as decididas, da mais nova para a mais antiga. */
export function ordenarAtas(itens: ItemOperacao[]): ItemAta[] {
  const atas = itens.filter(ehAta);
  const quando = (a: ItemAta) => a.criadoEm ?? 0;
  const abertas = atas.filter(ataAberta).sort((a, b) => quando(a) - quando(b));
  const outras = atas.filter((a) => !ataAberta(a)).sort((a, b) => quando(b) - quando(a));
  return [...abertas, ...outras];
}

const SITUACOES: Record<string, { rotulo: string; tom: "atencao" | "bom" | "critico" | "neutro" }> = {
  aberta: { rotulo: "Esperando sua decisão", tom: "atencao" },
  aprovada: { rotulo: "Aprovada, nada foi ao cliente", tom: "bom" },
  enviada: { rotulo: "Aprovada e enviada ao cliente", tom: "bom" },
  enviada_editada: { rotulo: "Aprovada e enviada com o seu texto", tom: "bom" },
  enviando: { rotulo: "Enviando ao cliente", tom: "atencao" },
  envio_incerto: { rotulo: "Envio sem confirmação: confira na conversa", tom: "critico" },
  descartada: { rotulo: "Descartada", tom: "neutro" },
};

export function situacaoAta(item: ItemAta): { rotulo: string; tom: "atencao" | "bom" | "critico" | "neutro" } {
  const s = item.detalhe.situacao;
  if (s && SITUACOES[s]) return SITUACOES[s];
  return ataAberta(item) ? SITUACOES.aberta : { rotulo: "Decidida", tom: "neutro" };
}

export type TarefasPorLado = { cliente: TarefaAta[]; zatti: TarefaAta[]; semDono: TarefaAta[] };

/** Tarefas do cliente, nossas e sem dono (lado não definido ou sem responsável). */
export function tarefasPorLado(tarefas: TarefaAta[]): TarefasPorLado {
  const semDono = (t: TarefaAta) => t.lado === "indefinido" || !t.responsavel.trim();
  return {
    cliente: tarefas.filter((t) => t.lado === "cliente" && !semDono(t)),
    zatti: tarefas.filter((t) => t.lado === "zatti" && !semDono(t)),
    semDono: tarefas.filter(semDono),
  };
}

export function acharAta(itens: ItemOperacao[], codigo: string): ItemAta | null {
  return itens.filter(ehAta).find((a) => a.codigo === codigo) ?? null;
}
