"use server";

import { z } from "zod";
import { exigirEdicao, getAcessoAtual } from "@/lib/acesso";
import { leituraFolhaLiberada, TAMANHO_MAXIMO_FOTO_FOLHA, type LeituraFolha } from "@/lib/contagem/leitura-folha";
import { lerFotoDaFolha } from "@/lib/contagem/leitura-folha-servidor";
import { ErroPublico, mensagemErroPublica } from "@/lib/erros";
import { detectarTipoFoto } from "@/lib/foto-ficha";
import { exigirLimiteRequisicao } from "@/lib/rate-limit";

const itensSchema = z
  .array(
    z.object({
      sku: z.string().min(1).max(80),
      numero: z.number().int().min(1).max(2_000),
      nome: z.string().min(1).max(200),
      unidadeBase: z.string().max(30),
    }),
  )
  .min(1)
  .max(2_000);

/** Lê uma foto da folha preenchida e devolve as quantidades. Não grava contagem
 * nem rascunho: quem preenche os campos é a tela, e quem envia é a pessoa. */
export async function lerFolhaContagemAction(dados: FormData): Promise<{ leitura: LeituraFolha } | { erro: string }> {
  try {
    const acesso = await getAcessoAtual();
    exigirEdicao(acesso, "estoque");
    if (!leituraFolhaLiberada(acesso.organizacaoId, process.env.VERCEL_ENV)) {
      throw new ErroPublico("A leitura da folha por foto ainda não está liberada nesta unidade.");
    }
    const foto = dados.get("foto");
    const textoItens = dados.get("itens");
    if (!(foto instanceof Blob) || typeof textoItens !== "string") throw new ErroPublico("Foto inválida.");
    if (foto.size > TAMANHO_MAXIMO_FOTO_FOLHA) throw new ErroPublico("Essa foto ficou grande demais. Tire outra.");
    const bytes = new Uint8Array(await foto.arrayBuffer());
    const tipo = detectarTipoFoto(bytes);
    if (!tipo) throw new ErroPublico("Use uma foto JPG, PNG ou WebP.");
    const itens = itensSchema.parse(JSON.parse(textoItens));
    // Mesmo teto por hora da outra função de IA do Estoque (a lista de chaves mora no banco).
    await exigirLimiteRequisicao("sugerir_sku");
    const leitura = await lerFotoDaFolha(acesso, bytes, tipo, itens);
    if (leitura === "nao_e_folha") {
      return { erro: "Não parece uma folha de contagem legível. Tire de novo, de cima, com a folha inteira e boa luz." };
    }
    if (!leitura) return { erro: "Não deu para ler agora. Tente de novo." };
    return { leitura };
  } catch (erro) {
    return { erro: mensagemErroPublica(erro, "Não deu para ler a foto agora. Tente de novo.") };
  }
}
