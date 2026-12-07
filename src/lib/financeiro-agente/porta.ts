import { z } from "zod";

// Pedidos da porta do agente financeiro (07/12/2026). Os campos de `dados` são os mesmos da tela e passam
// pelo mesmo schema dela na rota; aqui só a casca do pedido. Valores de conciliação em centavos.

const uuid = z.string().uuid();
const unidade = z.string().min(1).max(120);
const simular = z.boolean().optional().default(false);

const pedidoSchema = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("unidades") }).strict(),
  z.object({ acao: z.literal("contas"), unidade_id: unidade }).strict(),
  z.object({ acao: z.literal("plano"), unidade_id: unidade }).strict(),
  z.object({
    acao: z.literal("fila"),
    unidade_id: unidade,
    estado: z.enum(["todos", "pendente", "revisar"]).optional().default("todos"),
    importacao_id: uuid.nullable().optional().default(null),
    pagina: z.number().int().min(1).max(500).optional().default(1),
  }).strict(),
  z.object({
    acao: z.literal("candidatos"),
    unidade_id: unidade,
    movimento_id: uuid,
    fora_da_janela: z.boolean().optional().default(false),
    pagina: z.number().int().min(1).max(500).optional().default(1),
  }).strict(),
  z.object({
    acao: z.literal("conciliar"),
    unidade_id: unidade,
    movimento_id: uuid,
    parcelas: z.array(z.object({
      parcela_id: uuid,
      valor_centavos: z.number().int().min(1).max(9_999_999_999).optional(),
      quitar_restante: z.boolean().optional(),
    }).strict()).min(1).max(50),
    simular,
  }).strict(),
  z.object({ acao: z.literal("baixar"), unidade_id: unidade, dados: z.unknown(), simular }).strict(),
  z.object({ acao: z.literal("criar_conta"), unidade_id: unidade, dados: z.unknown(), simular }).strict(),
  z.object({ acao: z.literal("criar_lancamento"), unidade_id: unidade, dados: z.unknown(), simular }).strict(),
  z.object({ acao: z.literal("criar_recorrencia"), unidade_id: unidade, dados: z.unknown(), simular }).strict(),
  z.object({
    acao: z.literal("marcar_validar"),
    unidade_id: unidade,
    lancamento_id: uuid,
    motivo: z.string().trim().min(3).max(300),
    simular,
  }).strict(),
]);

export type PedidoAgente = z.infer<typeof pedidoSchema>;

export function validarPedidoAgente(corpo: unknown): { ok: true; pedido: PedidoAgente } | { ok: false; erro: string } {
  const r = pedidoSchema.safeParse(corpo);
  if (!r.success) {
    const campo = r.error.issues[0]?.path.join(".") || "pedido";
    return { ok: false, erro: `pedido_invalido:${campo}` };
  }
  return { ok: true, pedido: r.data };
}

const importacaoSchema = z.object({
  unidade_id: unidade,
  conta_financeira_id: uuid,
  tipo_documento: z.enum(["extrato", "comprovante"]),
  simular: z.enum(["true", "false"]).optional().default("false"),
}).strict();

export type PedidoImportacao = { unidadeId: string; contaFinanceiraId: string; tipoDocumento: "extrato" | "comprovante"; simular: boolean };

/** Campos de texto do multipart da importação (o arquivo é conferido à parte). */
export function validarPedidoImportacao(campos: Record<string, string>): { ok: true; pedido: PedidoImportacao } | { ok: false; erro: string } {
  const r = importacaoSchema.safeParse(campos);
  if (!r.success) return { ok: false, erro: `pedido_invalido:${r.error.issues[0]?.path.join(".") || "pedido"}` };
  return {
    ok: true,
    pedido: {
      unidadeId: r.data.unidade_id,
      contaFinanceiraId: r.data.conta_financeira_id,
      tipoDocumento: r.data.tipo_documento,
      simular: r.data.simular === "true",
    },
  };
}

/** Chave idempotente da conciliação: o mesmo pedido repetido devolve a mesma decisão em vez de duplicar. */
export function chaveConciliacao(
  movimentoId: string,
  parcelas: { parcelaId: string; valorCentavos: number; quitarRestante: boolean }[],
  hash: (t: string) => string,
): string {
  const base = [movimentoId, ...parcelas.map((p) => `${p.parcelaId}:${p.valorCentavos}:${p.quitarRestante ? 1 : 0}`).sort()].join("|");
  return `agente-${hash(base).slice(0, 40)}`;
}

/** Observação com a marca VALIDAR na frente, sem duplicar a marca nem passar do limite da tela (2.000). */
export function observacaoComValidar(atual: string, motivo: string): string {
  const marca = `VALIDAR: ${motivo.trim()}`;
  const resto = (atual ?? "").trim();
  if (resto.startsWith(marca)) return resto;
  return (resto ? `${marca}\n${resto}` : marca).slice(0, 2_000);
}

/** Competências (AAAA-MM) de uma lista de datas que caem em mês fechado. */
export function mesesFechadosEntre(datas: string[], fechadas: Set<string>): string[] {
  return [...new Set(datas.map((d) => d.slice(0, 7)))].filter((c) => fechadas.has(c));
}
