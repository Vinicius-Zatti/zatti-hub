import { z } from "zod";

/** Quadro Canais dos clientes (Vinícius, 07/12/2026): o Vini é dono do
 * cadastro; o Hub mostra e pede para ligar ou desligar as duas chaves. A
 * leitura é tolerante (linha fora do contrato sai e é contada) e a entrada é
 * estrita. Nunca chega telefone nem id de grupo: o Vini não manda. */

/** Inativo (07/12/2026): a pessoa saiu do cliente; o canal fica no quadro, só registrando. */
export type SituacaoCanal = "ativo" | "desligado" | "provisorio" | "inativo";
export type CanalCliente = {
  id: string;
  cliente: string;
  sigla: string;
  pessoa: string;
  tipo: "privado" | "grupo";
  nome: string;
  secao: "clientes" | "outros";
  atende: string;
  ler: boolean;
  guardar: boolean;
  guardarPadrao: boolean;
  quarentenaTheHouse: boolean;
  situacao: SituacaoCanal;
  ultimaMensagemEm: string | null;
  outrasGuardas: string[];
};
export type LeituraCanais = { canais: CanalCliente[]; ignorados: number };

type Obj = Record<string, unknown>;
const ehObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const texto = (v: unknown, max = 200): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const ID = /^[a-z0-9-]{2,80}$/;

function lerCanal(v: unknown): CanalCliente | null {
  if (!ehObj(v)) return null;
  const id = texto(v.id, 80);
  const cliente = texto(v.cliente);
  const nome = texto(v.nome);
  if (!id || !ID.test(id) || !cliente || !nome) return null;
  if (typeof v.ler !== "boolean" || typeof v.guardar !== "boolean") return null;
  const situacao: SituacaoCanal = v.situacao === "desligado" || v.situacao === "provisorio" || v.situacao === "inativo" ? v.situacao : "ativo";
  const em = texto(v.ultimaMensagemEm, 40);
  return {
    id,
    cliente,
    sigla: texto(v.sigla, 6) ?? "",
    pessoa: texto(v.pessoa) ?? "",
    tipo: v.tipo === "grupo" ? "grupo" : "privado",
    nome,
    secao: v.secao === "outros" ? "outros" : "clientes",
    atende: texto(v.atende, 80) ?? "Vini",
    ler: v.ler,
    guardar: v.guardar,
    guardarPadrao: v.guardarPadrao === true,
    quarentenaTheHouse: v.quarentenaTheHouse === true,
    situacao,
    ultimaMensagemEm: em && !Number.isNaN(Date.parse(em)) ? em : null,
    outrasGuardas: Array.isArray(v.outrasGuardas)
      ? v.outrasGuardas.map((g) => texto(g, 300)).filter((g): g is string => Boolean(g)).slice(0, 5)
      : [],
  };
}

export function lerRespostaCanais(json: unknown): LeituraCanais | null {
  if (!ehObj(json) || !Array.isArray(json.canais)) return null;
  const canais: CanalCliente[] = [];
  let ignorados = 0;
  for (const c of json.canais) {
    const lido = lerCanal(c);
    if (lido) canais.push(lido);
    else ignorados++;
  }
  return { canais, ignorados };
}

export const CAMPOS_CHAVE = ["ler", "guardar"] as const;
export const chaveCanalSchema = z
  .object({
    id: z.string().trim().regex(ID, { message: "Canal inválido" }),
    campo: z.enum(CAMPOS_CHAVE),
    valor: z.boolean(),
  })
  .strict();
export type EntradaChaveCanal = z.infer<typeof chaveCanalSchema>;

/** Texto do (i) de cada chave, em linguagem simples (regra de 25/09). */
export const DICA_LER =
  "Ligada: o Vini registra cada mensagem deste canal, avisa o agente que atende e abre demanda quando é pedido ou pergunta. Desligada: o Vini não registra nem avisa (o contato continua fora do SDR, nunca vira lead).";
export const DICA_GUARDAR =
  "Ligada: foto, documento e vídeo que chegam são baixados na hora e ficam guardados no Vini, porque o link do WhatsApp expira (o áudio já vira texto na própria mensagem). Desligada: nada é baixado; a mensagem chega ao agente com o aviso 'arquivo NÃO guardado' e, se for importante (extrato, nota, comprovante, contrato, vídeo de problema), o agente busca pelo WhatsApp Web.";
export const DICA_SITUACAO =
  "Ativo: pelo menos uma chave ligada. Desligado: as duas chaves desligadas. Provisório: contato que veio do SDR e ainda não tem cliente definido.";
export const DICA_ULTIMA =
  "Hora da última mensagem que o contato mandou neste canal (não conta a nossa). Começa a contar em 07/12/2026 e é registrada mesmo com a leitura desligada.";
export const DICA_ATENDE = "Agente responsável pelo cliente, de _conhecimento/zatti/responsavel-cliente.md. Sem agente próprio, quem atende é o Vini.";

/** Rótulo da coluna Canal (Vinícius, 14/12/2026): o nome do canal fica
 * sempre visível. Antes a linha mostrava só a pessoa, e os dois grupos do
 * Visconde (Consultoria e Financeiro, ambos com o Davide) pareciam a mesma
 * linha. A pessoa vai na segunda linha quando o nome já não a traz. */
export function rotuloCanal(c: Pick<CanalCliente, "nome" | "pessoa" | "tipo">): { titulo: string; detalhe: string } {
  const tipo = c.tipo === "grupo" ? "Grupo" : "Privado";
  const pessoa = c.pessoa.trim();
  const repetida = !pessoa || c.nome.toLowerCase().includes(pessoa.toLowerCase());
  return { titulo: c.nome, detalhe: repetida ? tipo : `${tipo} · ${pessoa}` };
}
