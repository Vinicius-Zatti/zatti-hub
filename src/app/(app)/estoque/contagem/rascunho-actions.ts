"use server";

/** Rascunho da contagem no servidor (04/12/2026). Gravar acontece sozinho
 * enquanto a pessoa conta; ler acontece ao abrir a data; descartar só com
 * clique e confirmação. Nada aqui grava contagem: o que vale continua sendo o
 * "Enviar Inventário". */

import { revalidatePath } from "next/cache";
import { getAcessoAtual, exigirEdicao, registrarAuditoria, temPermissao } from "@/lib/acesso";
import {
  chaveRascunhoContagemSchema,
  rascunhoContagemSchema,
  validarEntrada,
} from "@/lib/validacao";
import {
  apagarRascunhoContagemBanco,
  lerRascunhoContagemBanco,
  listarRascunhosPendentesBanco,
  gravarRascunhoContagemBanco,
} from "@/lib/banco/contagem-rascunhos";
import {
  contarItensDoRascunho,
  type RascunhoContagemDados,
  type RascunhoPendente,
} from "@/lib/contagem/rascunho";
import { mensagemErroPublica } from "@/lib/erros";

export async function salvarRascunhoContagemAction(entrada: {
  dataISO: string;
  setorChave: string;
  setorNome?: string;
  totalItens: number;
  dados: RascunhoContagemDados;
  /** Versão que este aparelho leu ou gravou por último (null = ainda não existe). */
  versaoBase: number | null;
}): Promise<{ ok: true; versao: number | null; atualizadoEm: string } | { conflito: true } | { erro: string }> {
  try {
    const acesso = await getAcessoAtual();
    exigirEdicao(acesso, "estoque");
    const { versaoBase, ...resto } = entrada;
    const valido = validarEntrada(rascunhoContagemSchema, resto);
    if (versaoBase !== null && (!Number.isInteger(versaoBase) || versaoBase < 1)) {
      return { erro: "Versão do rascunho inválida." };
    }
    const { preenchidos, confirmados } = contarItensDoRascunho(valido.dados);
    // Lista vazia de novo (tudo apagado): não sobra aviso de "0 itens".
    const vazio = preenchidos === 0 && valido.dados.customItens.length === 0;
    return await gravarRascunhoContagemBanco({
      unidadeId: acesso.unidadeId,
      userId: acesso.userId,
      autorNome: acesso.usuarioNome || acesso.usuarioEmail || null,
      dataISO: valido.dataISO,
      setorChave: valido.setorChave,
      setorNome: valido.setorNome ?? null,
      totalItens: valido.totalItens,
      itensPreenchidos: preenchidos,
      itensConfirmados: confirmados,
      dados: vazio ? null : valido.dados,
      versaoBase,
    });
  } catch (erro) {
    return { erro: mensagemErroPublica(erro, "Não deu pra guardar o rascunho no servidor agora.") };
  }
}

export async function lerRascunhoContagemAction(
  dataISO: string,
  setorChave: string,
): Promise<{ rascunho: { dados: RascunhoContagemDados; atualizadoEm: string; versao: number } | null } | { erro: string }> {
  try {
    const acesso = await getAcessoAtual();
    exigirEdicao(acesso, "estoque");
    const chave = validarEntrada(chaveRascunhoContagemSchema, { dataISO, setorChave });
    const rascunho = await lerRascunhoContagemBanco(acesso.unidadeId, acesso.userId, chave.dataISO, chave.setorChave);
    return { rascunho };
  } catch (erro) {
    return { erro: mensagemErroPublica(erro, "Não deu pra buscar o rascunho no servidor agora.") };
  }
}

/** Descartar é decisão da pessoa (botão com confirmação): o digitado some do
 * servidor. Fica no rastro geral do app. */
export async function descartarRascunhoContagemAction(
  dataISO: string,
  setorChave: string,
): Promise<{ ok: true } | { erro: string }> {
  try {
    const acesso = await getAcessoAtual();
    exigirEdicao(acesso, "estoque");
    const chave = validarEntrada(chaveRascunhoContagemSchema, { dataISO, setorChave });
    await apagarRascunhoContagemBanco(acesso.unidadeId, acesso.userId, chave.dataISO, chave.setorChave);
    await registrarAuditoria({
      acesso,
      acao: "descartar",
      entidade: "contagem_rascunho",
      entidadeId: `${chave.dataISO} / ${chave.setorChave}`,
      dadosNovos: null,
    });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (erro) {
    return { erro: mensagemErroPublica(erro, "Não deu pra descartar o rascunho agora.") };
  }
}

/** Aviso "contagem NÃO enviada" no topo do app: as da própria pessoa e, para
 * Gestão/master, as da equipe (a RLS decide). Sem Estoque ou na área interna,
 * lista vazia. Nunca lança: o aviso não pode derrubar tela nenhuma. */
export async function listarRascunhosPendentesAction(): Promise<RascunhoPendente[]> {
  try {
    const acesso = await getAcessoAtual();
    if (acesso.areaInterna || !temPermissao(acesso, "estoque", "ver")) return [];
    return await listarRascunhosPendentesBanco(acesso.unidadeId, acesso.userId);
  } catch {
    return [];
  }
}
