import "server-only";
import { registrarAuditoria, type AcessoAtual } from "@/lib/acesso";
import { chamarIa, type FinalizacaoIa } from "@/lib/conciliacao/ia-chamada";
import { MODELO_IA_FOLHA } from "@/lib/conciliacao/ia-custo";
import { criarPrazo } from "@/lib/conciliacao/prazo";
import {
  casarLeitura,
  ESQUEMA_FOLHA,
  interpretarRespostaFolha,
  SISTEMA_FOLHA,
  type ItemNumerado,
  type LeituraFolha,
} from "./leitura-folha";

/** A página da contagem declara 120 s. */
const PRAZO_MS = 110_000;
const TEMPO_MAXIMO_IA_MS = 90_000;

/** Lê uma foto (uma página). A foto não é guardada; uso e custo vão para o log de
 * auditoria da unidade. `null` = não deu para ler. */
export async function lerFotoDaFolha(
  acesso: AcessoAtual,
  foto: Uint8Array,
  tipo: "image/jpeg" | "image/webp",
  itens: ItemNumerado[],
): Promise<LeituraFolha | "nao_e_folha" | null> {
  const uso: { dados: FinalizacaoIa | null } = { dados: null };
  const lista = itens.map((i) => `${i.numero} | ${i.nome} | ${i.unidadeBase}`).join("\n");
  const resposta = await chamarIa({
    sistema: SISTEMA_FOLHA,
    conteudo: [
      { type: "image", source: { type: "base64", media_type: tipo, data: Buffer.from(foto).toString("base64") } },
      {
        type: "text",
        text:
          "Itens da contagem (Nº | Item | Unidade), para escrever o nome igual ao da lista. " +
          "Se o nome impresso na foto não estiver aqui, devolva o nome que está na foto.\n" +
          lista,
      },
    ],
    esquema: ESQUEMA_FOLHA,
    maxTokens: 16_000,
    esforco: "low",
    registro: {
      iniciar: async () => {},
      finalizar: async (_chave, dados) => {
        uso.dados = dados;
      },
    },
    tempoMaximoMs: TEMPO_MAXIMO_IA_MS,
    prazo: criarPrazo(PRAZO_MS),
    modelo: MODELO_IA_FOLHA,
    rotuloLog: "contagem_folha_ia_falhou",
  });
  await registrarAuditoria({
    acesso,
    acao: "ler_folha_ia",
    entidade: "contagem_folha",
    entidadeId: acesso.unidadeId,
    dadosNovos: { modelo: MODELO_IA_FOLHA, resultado: resposta.ok ? "ok" : resposta.codigo, ...(uso.dados ?? {}) },
  });
  if (!resposta.ok) return null;
  const lido = interpretarRespostaFolha(resposta.texto);
  if (!lido) return null;
  if (!lido.folhaDeContagem) return "nao_e_folha";
  return casarLeitura(lido, itens);
}
