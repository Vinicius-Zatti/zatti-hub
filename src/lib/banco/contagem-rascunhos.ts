/** Rascunho da contagem guardado no servidor (04/12/2026, caso do X-Tudo em
 * 02/12: o inventário digitado ficou só no celular e nada chegou ao Hub).
 *
 * Não é contagem: nada daqui entra em estoque, CMV ou pedido. Serve para a
 * pessoa retomar em qualquer aparelho (celular ou computador) e para o app
 * avisar, em toda tela, que existe contagem NÃO enviada. A linha some quando
 * a contagem é enviada ou quando a pessoa descarta. Quem pode ler e gravar
 * está no banco (RLS de `contagem_rascunhos`). */

import { createClient } from "@/lib/supabase/server";
import type { RascunhoContagemDados, RascunhoPendente } from "@/lib/contagem/rascunho";

const COLUNAS =
  "user_id, autor_nome, data, setor_chave, setor_nome, itens_preenchidos, itens_confirmados, total_itens, atualizado_em";

type LinhaRascunho = {
  user_id: string;
  autor_nome: string | null;
  data: string;
  setor_chave: string;
  setor_nome: string | null;
  itens_preenchidos: number;
  itens_confirmados: number;
  total_itens: number;
  atualizado_em: string;
};

function paraPendente(linha: LinhaRascunho, userId: string): RascunhoPendente {
  return {
    dataISO: linha.data,
    setorChave: linha.setor_chave,
    setorNome: linha.setor_nome,
    autorNome: linha.autor_nome,
    meu: linha.user_id === userId,
    itensPreenchidos: Number(linha.itens_preenchidos ?? 0),
    itensConfirmados: Number(linha.itens_confirmados ?? 0),
    totalItens: Number(linha.total_itens ?? 0),
    atualizadoEm: linha.atualizado_em,
  };
}

export type ResultadoGravacaoRascunho =
  | { ok: true; versao: number | null; atualizadoEm: string }
  | { conflito: true };

/** Grava só por cima da versão que o aparelho leu ou gravou por último
 * (`versaoBase`; null = ainda não existe no servidor). Se outro aparelho
 * gravou no meio, devolve conflito e não grava. `dados` null apaga (a lista
 * ficou vazia de novo), com a mesma regra de versão. */
export async function gravarRascunhoContagemBanco(entrada: {
  unidadeId: string;
  userId: string;
  autorNome: string | null;
  dataISO: string;
  setorChave: string;
  setorNome: string | null;
  totalItens: number;
  itensPreenchidos: number;
  itensConfirmados: number;
  dados: RascunhoContagemDados | null;
  versaoBase: number | null;
}): Promise<ResultadoGravacaoRascunho> {
  const supabase = await createClient();
  const atualizadoEm = new Date().toISOString();
  const chave = {
    unidade_id: entrada.unidadeId,
    user_id: entrada.userId,
    data: entrada.dataISO,
    setor_chave: entrada.setorChave,
  };

  if (entrada.dados === null) {
    // Sem versão conhecida não havia linha deste aparelho: nada a apagar (e
    // nunca apaga às cegas o que outro aparelho criou no meio).
    if (entrada.versaoBase === null) return { ok: true, versao: null, atualizadoEm };
    const { data, error } = await supabase
      .from("contagem_rascunhos")
      .delete()
      .match(chave)
      .eq("versao", entrada.versaoBase)
      .select("versao");
    if (error) throw new Error(`Não foi possível apagar o rascunho da contagem: ${error.message}`);
    if ((data ?? []).length === 0) return { conflito: true };
    return { ok: true, versao: null, atualizadoEm };
  }

  const colunas = {
    autor_nome: entrada.autorNome?.slice(0, 120) ?? null,
    setor_nome: entrada.setorNome?.slice(0, 120) ?? null,
    dados: entrada.dados,
    itens_preenchidos: entrada.itensPreenchidos,
    itens_confirmados: entrada.itensConfirmados,
    total_itens: entrada.totalItens,
    atualizado_em: atualizadoEm,
  };

  if (entrada.versaoBase === null) {
    const { data, error } = await supabase
      .from("contagem_rascunhos")
      .upsert({ ...chave, ...colunas, versao: 1 }, {
        onConflict: "unidade_id,user_id,data,setor_chave",
        ignoreDuplicates: true,
      })
      .select("versao");
    if (error) throw new Error(`Não foi possível guardar o rascunho da contagem: ${error.message}`);
    // Já existia (outro aparelho criou antes): não sobrescreve.
    if ((data ?? []).length === 0) return { conflito: true };
    return { ok: true, versao: 1, atualizadoEm };
  }

  const proxima = entrada.versaoBase + 1;
  const { data, error } = await supabase
    .from("contagem_rascunhos")
    .update({ ...colunas, versao: proxima })
    .match(chave)
    .eq("versao", entrada.versaoBase)
    .select("versao");
  if (error) throw new Error(`Não foi possível guardar o rascunho da contagem: ${error.message}`);
  if ((data ?? []).length === 0) return { conflito: true };
  return { ok: true, versao: proxima, atualizadoEm };
}

export async function lerRascunhoContagemBanco(
  unidadeId: string,
  userId: string,
  dataISO: string,
  setorChave: string,
): Promise<{ dados: RascunhoContagemDados; atualizadoEm: string; versao: number } | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contagem_rascunhos")
    .select("dados, atualizado_em, versao")
    .eq("unidade_id", unidadeId)
    .eq("user_id", userId)
    .eq("data", dataISO)
    .eq("setor_chave", setorChave)
    .maybeSingle();
  if (error) throw new Error(`Não foi possível ler o rascunho da contagem: ${error.message}`);
  if (!data) return null;
  return {
    dados: data.dados as RascunhoContagemDados,
    atualizadoEm: data.atualizado_em as string,
    versao: Number(data.versao),
  };
}

/** Descartar (botão da pessoa): só o próprio rascunho. */
export async function apagarRascunhoContagemBanco(
  unidadeId: string,
  userId: string,
  dataISO: string,
  setorChave: string,
): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase
    .from("contagem_rascunhos")
    .delete()
    .eq("unidade_id", unidadeId)
    .eq("user_id", userId)
    .eq("data", dataISO)
    .eq("setor_chave", setorChave);
  if (error) throw new Error(`Não foi possível apagar o rascunho da contagem: ${error.message}`);
}

/** Contagem enviada: some o rascunho de todos daquela data e setor (função
 * no banco, que confere Estoque "editar" de quem enviou). */
export async function apagarRascunhosDaContagemEnviadaBanco(
  unidadeId: string,
  dataISO: string,
  setorChave: string,
): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("apagar_rascunhos_contagem_enviada", {
    p_unidade: unidadeId,
    p_data: dataISO,
    p_setor_chave: setorChave,
  });
  if (error) throw new Error(`Não foi possível apagar os rascunhos da contagem enviada: ${error.message}`);
}

/** Contagens não enviadas da unidade que a pessoa pode ver: as próprias e,
 * para Gestão/master, as da equipe (a RLS decide). Falha de leitura vira
 * lista vazia: o aviso nunca derruba a tela. */
export async function listarRascunhosPendentesBanco(
  unidadeId: string,
  userId: string,
): Promise<RascunhoPendente[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("contagem_rascunhos")
      .select(COLUNAS)
      .eq("unidade_id", unidadeId)
      .order("atualizado_em", { ascending: false })
      .limit(20);
    if (error || !data) return [];
    return (data as LinhaRascunho[]).map((linha) => paraPendente(linha, userId));
  } catch {
    return [];
  }
}
