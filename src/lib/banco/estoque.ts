import type { CamposProdutoBanco } from "@/lib/produto-alteracoes";
import { createClient } from "@/lib/supabase/server";
import { CONTAGEM_POR_SETOR_ATIVA } from "@/lib/contagem/ativacao";
import { buscarTudo, buscarTudoEmLotes } from "@/lib/banco/paginacao";
import type { Fornecedor, ItemInventario, Produto } from "@/lib/types";
import { ErroPublico } from "@/lib/erros";

export type NovaContagemBanco = {
  sku: string;
  quantidade: number;
  nomeAvulso?: string;
  unidadeAvulso?: string;
};

type ProdutoRow = {
  sku: string;
  posicao: number | string | null;
  grupo: string;
  nome: string;
  unidade_base: string;
  preco_unitario: number | string | null;
  estoque_necessario_semana: number | string | null;
  estoque_minimo: number | string | null;
  nome_compra: string;
  unidade_embalagem_fornecedor: string;
  qtd_unidade_base_por_embalagem: number | string | null;
  preco_fornecedor: number | string | null;
  fornecedor_1: string;
  fornecedor_2: string;
  fornecedor_3: string;
  fornecedor_4: string;
  observacoes: string;
  ativo: boolean;
  revenda: boolean;
};

type FornecedorRow = {
  codigo: string;
  razao_social: string;
  nome_fantasia: string;
  grupos: string[] | null;
  nome_vendedor: string;
  whatsapp: string;
  condicoes_pagamento: string;
  prazo_boleto: string;
  limite_credito: number | string | null;
  pedido_minimo: number | string | null;
  dias_entrega: string;
  observacoes: string;
};

function numeroOuNull(valor: number | string | null): number | null {
  if (valor === null || valor === "") return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

function produtoDaLinha(row: ProdutoRow): Produto {
  return {
    sku: row.sku,
    posicao: numeroOuNull(row.posicao),
    grupo: row.grupo,
    nome: row.nome,
    unidadeBase: row.unidade_base,
    precoUnitario: numeroOuNull(row.preco_unitario),
    estoqueNecessarioSemana: numeroOuNull(row.estoque_necessario_semana),
    estoqueMinimo: numeroOuNull(row.estoque_minimo),
    nomeCompra: row.nome_compra,
    unidadeEmbalagemFornecedor: row.unidade_embalagem_fornecedor,
    qtdUnidadeBasePorEmbalagem: numeroOuNull(row.qtd_unidade_base_por_embalagem),
    precoFornecedor: numeroOuNull(row.preco_fornecedor),
    fornecedor1: row.fornecedor_1,
    fornecedor2: row.fornecedor_2,
    fornecedor3: row.fornecedor_3,
    fornecedor4: row.fornecedor_4,
    observacoes: row.observacoes,
    ativo: row.ativo,
    revenda: row.revenda,
  };
}

function fornecedorDaLinha(row: FornecedorRow): Fornecedor {
  return {
    codigo: row.codigo,
    razaoSocial: row.razao_social,
    nomeFantasia: row.nome_fantasia,
    grupos: row.grupos ?? [],
    nomeVendedor: row.nome_vendedor,
    whatsapp: row.whatsapp,
    condicoesPagamento: row.condicoes_pagamento,
    prazoBoleto: row.prazo_boleto,
    limiteCredito: numeroOuNull(row.limite_credito),
    pedidoMinimo: numeroOuNull(row.pedido_minimo),
    diasEntrega: row.dias_entrega,
    observacoes: row.observacoes,
  };
}

export async function listarProdutosBanco(unidadeId: string): Promise<Produto[]> {
  const supabase = await createClient();
  // Leitura completa (sem o teto de 1.000 linhas do PostgREST), mesma ordem de
  // antes - `id` só desempata a paginação.
  const linhas = await buscarTudo<ProdutoRow>((de, ate) =>
    supabase
      .from("produtos")
      .select("sku, posicao, grupo, nome, unidade_base, preco_unitario, estoque_necessario_semana, estoque_minimo, nome_compra, unidade_embalagem_fornecedor, qtd_unidade_base_por_embalagem, preco_fornecedor, fornecedor_1, fornecedor_2, fornecedor_3, fornecedor_4, observacoes, ativo, revenda")
      .eq("unidade_id", unidadeId)
      .order("ordem")
      .order("id")
      .range(de, ate),
  ).catch((erro: Error) => {
    throw new Error(`Não foi possível carregar os produtos: ${erro.message}`);
  });
  return linhas.map(produtoDaLinha);
}

export function linhaProdutoBanco(produto: Produto, unidadeId: string) {
  return {
    unidade_id: unidadeId,
    sku: produto.sku,
    posicao: produto.posicao,
    grupo: produto.grupo,
    nome: produto.nome,
    unidade_base: produto.unidadeBase,
    preco_unitario: produto.precoUnitario,
    estoque_necessario_semana: produto.estoqueNecessarioSemana,
    estoque_minimo: produto.estoqueMinimo,
    nome_compra: produto.nomeCompra,
    unidade_embalagem_fornecedor: produto.unidadeEmbalagemFornecedor,
    qtd_unidade_base_por_embalagem: produto.qtdUnidadeBasePorEmbalagem,
    preco_fornecedor: produto.precoFornecedor,
    fornecedor_1: produto.fornecedor1,
    fornecedor_2: produto.fornecedor2,
    fornecedor_3: produto.fornecedor3,
    fornecedor_4: produto.fornecedor4,
    observacoes: produto.observacoes,
    ativo: produto.ativo,
    revenda: produto.revenda,
    atualizado_em: new Date().toISOString(),
  };
}

/** Grava só os campos alterados de cada produto, numa transação (ver
 * `salvar_produtos_campos` em 20261026150000_salvar_produtos_campos.sql). É o
 * Salvar / Salvar todos da Edição de Dados: um vínculo de fornecedor ou preço
 * gravado depois de a grade carregar não é apagado. Uma chamada só, como o
 * upsert de antes. Sem a função no banco, falha: nunca volta a gravar a linha
 * inteira. */
export async function salvarCamposProdutosBanco(
  linhas: { sku: string; campos: CamposProdutoBanco }[],
  unidadeId: string,
): Promise<void> {
  if (linhas.length === 0) return;
  const supabase = await createClient();
  const { error } = await supabase.rpc("salvar_produtos_campos", {
    p_unidade_id: unidadeId,
    p_linhas: linhas,
  });
  if (error?.code === "P0001") throw new ErroPublico(error.message);
  if (error) throw new Error(`Não foi possível salvar os produtos: ${error.message}`);
}

/** Liga o fornecedor ao produto numa transação com a linha travada (ver
 * 20261024120000_vincular_fornecedor_produto.sql): duas confirmações ao mesmo
 * tempo nunca escolhem a mesma vaga e nada além da vaga é regravado. Sem a
 * função no banco (PGRST202) falha como qualquer outro erro: não existe mais
 * caminho alternativo que regrave a linha inteira. */
export async function vincularFornecedorProdutoBanco(
  unidadeId: string,
  sku: string,
  fornecedor: string,
): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("vincular_fornecedor_produto", {
    p_unidade_id: unidadeId,
    p_sku: sku,
    p_fornecedor: fornecedor,
  });
  if (error) throw new Error(`Não foi possível ligar o fornecedor ao produto: ${error.message}`);
  return String(data);
}

/** Grava só o Fornecedor 1, sem regravar o resto da linha. */
export async function atualizarFornecedor1ProdutoBanco(unidadeId: string, sku: string, fornecedor1: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase
    .from("produtos")
    .update({ fornecedor_1: fornecedor1, atualizado_em: new Date().toISOString() })
    .eq("unidade_id", unidadeId)
    .eq("sku", sku);
  if (error?.code === "P0001") throw new ErroPublico(error.message);
  if (error) throw new Error(`Não foi possível definir o fornecedor do produto: ${error.message}`);
}

/** Atualiza só o preço do produto, sem regravar o resto da linha (um vínculo
 * de fornecedor gravado no meio não se perde). */
export async function atualizarPrecoProdutoBanco(unidadeId: string, sku: string, preco: number): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase
    .from("produtos")
    .update({ preco_unitario: preco, atualizado_em: new Date().toISOString() })
    .eq("unidade_id", unidadeId)
    .eq("sku", sku);
  if (error?.code === "P0001") throw new ErroPublico(error.message);
  if (error) throw new Error(`Não foi possível salvar o preço do produto: ${error.message}`);
}

/** Só cria: SKU que já existe na unidade é recusado pela unicidade
 * (unidade_id, sku) do banco, nunca sobrescrito - vale mesmo com duas
 * criações chegando ao mesmo tempo. */
export async function inserirProdutoBanco(produto: Produto, unidadeId: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.from("produtos").insert(linhaProdutoBanco(produto, unidadeId));
  if (error?.code === "23505") {
    throw new ErroPublico(`Já existe um produto com o SKU ${produto.sku}. Escolha outro SKU.`);
  }
  if (error) throw new Error(`Não foi possível criar o produto: ${error.message}`);
}

/** Resolve as linhas avulsas (PENDENTE-) de um nome em todas as contagens da
 * unidade, numa transação (20261210170000_contagem_resolver_pendencia.sql):
 * renomear, juntar num produto cadastrado ou excluir. Devolve quantas linhas
 * mudaram. Recusa com explicação (unidade de medida diferente, sem permissão)
 * vira mensagem para a pessoa. */
export async function resolverPendenciaContagemBanco(
  unidadeId: string,
  entrada:
    | { acao: "renomear"; nome: string; nomeNovo: string }
    | { acao: "juntar"; nome: string; skuDestino: string }
    | { acao: "excluir"; nome: string },
): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("resolver_pendencia_contagem", {
    p_unidade_id: unidadeId,
    p_nome: entrada.nome,
    p_acao: entrada.acao,
    p_sku_destino: entrada.acao === "juntar" ? entrada.skuDestino : null,
    p_nome_novo: entrada.acao === "renomear" ? entrada.nomeNovo : null,
  });
  if (error?.code === "P0001" || error?.code === "42501") throw new ErroPublico(error.message);
  if (error) throw new Error(`Não foi possível resolver a pendência da contagem: ${error.message}`);
  return Number(data ?? 0);
}

/** Exclui o produto e, na mesma transação, remove a conversão de unidade
 * (se houver) e qualquer componente de Ficha Técnica que aponte pra esse
 * SKU - o cliente pediu que excluir remova também da(s) F.T., em vez de
 * bloquear (diferente de excluir uma ficha, que aí sim bloqueia se estiver
 * em uso). Ver `excluir_produto_estoque` em
 * 20260819130000_produtos_excluir.sql. Devolve quantos componentes de
 * ficha foram removidos, pra UI avisar. */
export async function excluirProdutoBanco(unidadeId: string, sku: string): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("excluir_produto_estoque", {
    p_unidade_id: unidadeId,
    p_sku: sku,
  });
  // Produto com lançamento no extrato do estoque: o banco recusa com a
  // explicação (P0001) e orienta a desativar.
  if (error?.code === "P0001") throw new ErroPublico(error.message);
  if (error) throw new Error(`Não foi possível excluir o produto: ${error.message}`);
  return (data as number | null) ?? 0;
}

export async function listarFornecedoresBanco(unidadeId: string): Promise<Fornecedor[]> {
  const supabase = await createClient();
  const linhas = await buscarTudo<FornecedorRow>((de, ate) =>
    supabase
      .from("fornecedores")
      .select("codigo, razao_social, nome_fantasia, grupos, nome_vendedor, whatsapp, condicoes_pagamento, prazo_boleto, limite_credito, pedido_minimo, dias_entrega, observacoes")
      .eq("unidade_id", unidadeId)
      .order("ordem")
      .order("id")
      .range(de, ate),
  ).catch((erro: Error) => {
    throw new Error(`Não foi possível carregar os fornecedores: ${erro.message}`);
  });
  return linhas.map(fornecedorDaLinha);
}

export async function salvarFornecedoresBanco(
  fornecedores: Fornecedor[],
  unidadeId: string,
): Promise<void> {
  if (fornecedores.length === 0) return;
  const supabase = await createClient();
  const { error } = await supabase.from("fornecedores").upsert(
    fornecedores.map((fornecedor) => ({
      unidade_id: unidadeId,
      codigo: fornecedor.codigo,
      razao_social: fornecedor.razaoSocial,
      nome_fantasia: fornecedor.nomeFantasia,
      grupos: fornecedor.grupos,
      nome_vendedor: fornecedor.nomeVendedor,
      whatsapp: fornecedor.whatsapp,
      condicoes_pagamento: fornecedor.condicoesPagamento,
      prazo_boleto: fornecedor.prazoBoleto,
      limite_credito: fornecedor.limiteCredito,
      pedido_minimo: fornecedor.pedidoMinimo,
      dias_entrega: fornecedor.diasEntrega,
      observacoes: fornecedor.observacoes,
      atualizado_em: new Date().toISOString(),
    })),
    { onConflict: "unidade_id,codigo" },
  );
  if (error) throw new Error(`Não foi possível salvar os fornecedores: ${error.message}`);
}

function dataBrParaIso(data: string): string {
  const [dia, mes, ano] = data.split("/").map(Number);
  if (!dia || !mes || !ano) throw new Error("Data de contagem inválida.");
  return `${String(ano).padStart(4, "0")}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

function dataIsoParaBr(data: string): string {
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano}`;
}

function calcularAlerta(
  quantidade: number | null,
  precoUnitario: number | null,
  produto: Produto | undefined,
): string {
  if (quantidade === null) return "";
  if (precoUnitario === null) return "Falta preço no cadastro";
  if (!produto) return "";
  if (
    produto.estoqueNecessarioSemana !== null &&
    quantidade > produto.estoqueNecessarioSemana * 2
  ) {
    return "Possível erro de contagem";
  }
  if (produto.estoqueMinimo !== null && quantidade < produto.estoqueMinimo) {
    return "Comprar emergencial";
  }
  return "";
}

type ContagemItemRow = {
  id: string;
  contagem_id: string;
  setor_id: string | null;
  sku: string;
  grupo: string;
  nome: string;
  unidade_base: string;
  quantidade: number | string | null;
  preco_unitario: number | string | null;
  total: number | string | null;
  alerta: string;
  ordem: number;
};

/** Mesma ordem que o banco dava numa consulta só: `ordem`, depois contagem e
 * id (uuid compara como o texto hexadecimal minúsculo). */
function compararItensContagem(a: ContagemItemRow, b: ContagemItemRow): number {
  const ordemA = Number(a.ordem);
  const ordemB = Number(b.ordem);
  if (ordemA !== ordemB) return ordemA - ordemB;
  if (a.contagem_id !== b.contagem_id) return a.contagem_id < b.contagem_id ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

export async function listarInventarioBanco(unidadeId: string): Promise<ItemInventario[]> {
  const supabase = await createClient();
  // Cabeçalhos também lidos por completo: uma unidade com mais de 1.000
  // contagens perderia as que passassem do teto do PostgREST.
  const contagens = await buscarTudo<{ id: string; data: string; mes: string }>((de, ate) =>
    supabase.from("contagens").select("id, data, mes").eq("unidade_id", unidadeId).order("id").range(de, ate),
  ).catch((erro: Error) => {
    throw new Error(`Não foi possível carregar as contagens: ${erro.message}`);
  });
  if (!contagens.length) return [];

  const contagemPorId = new Map(
    contagens.map((contagem) => [contagem.id, { data: contagem.data, mes: contagem.mes }]),
  );
  const [itens, nomePorSetor] = await Promise.all([
    // Paginado: a unidade soma itens de todas as contagens e passa fácil do
    // teto de 1.000 linhas do PostgREST (Dom Quixote, 28/09/2026 - as
    // contagens mais recentes sumiam). `.in()` em lotes de contagens, cada
    // lote paginado; a ordem global de antes (`ordem`, contagem, id) é
    // refeita depois de juntar os lotes.
    buscarTudoEmLotes<ContagemItemRow>(
      contagens.map((contagem) => contagem.id),
      (lote, de, ate) =>
        supabase
          .from("contagem_itens")
          .select(
            "id, contagem_id, setor_id, sku, grupo, nome, unidade_base, quantidade, preco_unitario, total, alerta, ordem",
          )
          .in("contagem_id", lote)
          .order("ordem")
          .order("contagem_id")
          .order("id")
          .range(de, ate),
    )
      .then((linhas) => linhas.sort(compararItensContagem))
      .catch((erro: Error) => {
        throw new Error(`Não foi possível carregar os itens contados: ${erro.message}`);
      }),
    nomesDeSetor(unidadeId),
  ]);

  return itens.map((item) => {
    const contagem = contagemPorId.get(item.contagem_id)!;
    return {
      data: dataIsoParaBr(contagem.data),
      mes: contagem.mes,
      sku: item.sku,
      grupo: item.grupo,
      nome: item.nome,
      unidadeBase: item.unidade_base,
      quantidade: numeroOuNull(item.quantidade),
      precoUnitario: numeroOuNull(item.preco_unitario),
      total: numeroOuNull(item.total),
      alerta: item.alerta,
      id: item.id,
      setorId: item.setor_id,
      // Linha legada (anterior à contagem por setor) fica sem nome mesmo.
      setorNome: item.setor_id ? (nomePorSetor.get(item.setor_id) ?? "") : null,
  };
  });
}

/** Nome de cada setor da unidade, inclusive os desativados - contagem antiga
 * precisa continuar mostrando o setor que a fez.
 *
 * Com a contagem por setor desligada, nem consulta: assim a listagem de
 * estoque não passa a depender da tabela `setores`, e a ordem entre migração
 * e deploy deixa de poder quebrar o fluxo que já existia. */
async function nomesDeSetor(unidadeId: string): Promise<Map<string, string>> {
  if (!CONTAGEM_POR_SETOR_ATIVA) return new Map();
  const supabase = await createClient();
  const setores = await buscarTudo<{ id: string; nome: string }>((de, ate) =>
    supabase.from("setores").select("id, nome").eq("unidade_id", unidadeId).order("id").range(de, ate),
  ).catch((erro: Error) => {
    throw new Error(`Não foi possível carregar os setores: ${erro.message}`);
  });
  return new Map(setores.map((setor) => [setor.id, setor.nome]));
}

export async function registrarContagemBanco(
  data: string,
  mes: string,
  linhas: NovaContagemBanco[],
  unidadeId: string,
  userId: string,
): Promise<void> {
  if (linhas.length === 0) return;
  const supabase = await createClient();
  const dataIso = dataBrParaIso(data);

  const { data: contagemEncontrada, error: erroContagem } = await supabase
    .from("contagens")
    .select("id, modalidade")
    .eq("unidade_id", unidadeId)
    .eq("data", dataIso)
    .maybeSingle();

  if (erroContagem) throw new Error(`Não foi possível localizar a contagem: ${erroContagem.message}`);
  // Legado e setor nunca se misturam na mesma data (o banco também recusa).
  if (contagemEncontrada?.modalidade === "setor") {
    throw new ErroPublico(MENSAGEM_DATA_POR_SETOR);
  }
  let contagem: { id: string } | null = contagemEncontrada;
  let criadaAgora = false;
  if (!contagem) {
    const criada = await supabase
      .from("contagens")
      .insert({ unidade_id: unidadeId, data: dataIso, mes, criado_por: userId })
      .select("id")
      .single();
    if (criada.error) throw new Error(`Não foi possível criar a contagem: ${criada.error.message}`);
    contagem = criada.data;
    criadaAgora = true;
  }

  const produtos = await listarProdutosBanco(unidadeId);
  const porSku = new Map(produtos.map((produto) => [produto.sku, produto]));
  const { error: erroItens } = await supabase.from("contagem_itens").insert(
    linhasDaContagemLegada(contagem.id, linhas, porSku),
  );
  if (erroItens) {
    // Cabeçalho criado agora e sem item nenhum não pode ficar (caso X-Tudo 06/12:
    // a data aparecia como contada, vazia). O de antes, se havia, fica.
    if (criadaAgora) {
      const { error: erroLimpeza } = await supabase.from("contagens").delete().eq("id", contagem.id);
      if (erroLimpeza) console.error("[contagem] cabeçalho vazio não foi apagado", erroLimpeza.message);
    }
    console.error("[contagem] itens recusados pelo banco", erroItens.code, erroItens.message);
    throw new Error(`Não foi possível registrar os itens: ${erroItens.message}`);
  }
}

/** Linhas do envio legado, TODAS com as mesmas colunas. Num lote, o PostgREST
 * grava como nulo a coluna que falta em alguma linha: item avulso sem `grupo`
 * e item do cadastro sem `avulso` faziam o banco recusar o lote inteiro
 * (not-null), e a contagem com qualquer avulso nunca entrava (X-Tudo, 06/12). */
export function linhasDaContagemLegada(
  contagemId: string,
  linhas: NovaContagemBanco[],
  porSku: Map<string, Produto>,
) {
  return linhas.map(({ sku, quantidade, nomeAvulso, unidadeAvulso }) => {
    if (nomeAvulso) {
      return {
        contagem_id: contagemId,
        sku,
        grupo: "",
        nome: nomeAvulso,
        unidade_base: unidadeAvulso || "UN",
        quantidade,
        preco_unitario: null,
        total: null,
        alerta: "Sem cadastro, falta criar produto",
        avulso: true,
      };
    }
    const produto = porSku.get(sku);
    const precoUnitario = produto?.precoUnitario ?? null;
    return {
      contagem_id: contagemId,
      sku,
      grupo: produto?.grupo ?? "",
      nome: produto?.nome ?? "",
      unidade_base: produto?.unidadeBase ?? "",
      quantidade,
      preco_unitario: precoUnitario,
      total: precoUnitario === null ? null : Number((quantidade * precoUnitario).toFixed(2)),
      alerta: calcularAlerta(quantidade, precoUnitario, produto),
      avulso: false,
    };
  });
}

export async function atualizarQuantidadeInventarioBanco(
  data: string,
  sku: string,
  quantidade: number,
  unidadeId: string,
): Promise<void> {
  const supabase = await createClient();
  const { data: contagem, error: erroContagem } = await supabase
    .from("contagens")
    .select("id, modalidade")
    .eq("unidade_id", unidadeId)
    .eq("data", dataBrParaIso(data))
    .maybeSingle();
  if (erroContagem) throw new Error(`Não foi possível localizar a contagem: ${erroContagem.message}`);
  if (!contagem) throw new Error("Não achei essa contagem para corrigir.");
  // Por SKU só vale no legado: com setor o mesmo SKU tem uma linha por setor,
  // e "o primeiro que achar" corrigiria o setor errado.
  if (contagem.modalidade === "setor") {
    throw new ErroPublico("Esta data é contada por setor: corrija a linha do setor pela Conferência.");
  }

  const { data: itens, error: erroItem } = await supabase
    .from("contagem_itens")
    .select("id, preco_unitario")
    .eq("contagem_id", contagem.id)
    .eq("sku", sku)
    .order("ordem")
    .limit(1);
  if (erroItem) throw new Error(`Não foi possível localizar o item: ${erroItem.message}`);
  const item = itens?.[0];
  if (!item) {
    throw new Error("Não achei essa contagem para corrigir - ela pode ter sido alterada por outra pessoa.");
  }

  const produto = (await listarProdutosBanco(unidadeId)).find((atual) => atual.sku === sku);
  const precoUnitario = numeroOuNull(item.preco_unitario);
  const total = precoUnitario === null ? null : Number((quantidade * precoUnitario).toFixed(2));
  const alerta = calcularAlerta(quantidade, precoUnitario, produto);
  const { data: alterados, error } = await supabase
    .from("contagem_itens")
    .update({ quantidade, total, alerta })
    .eq("id", item.id)
    .select("id");
  if (error) throw new Error(`Não foi possível corrigir a quantidade: ${error.message}`);
  if (!alterados || alterados.length !== 1) {
    throw new ErroPublico("A correção não foi gravada. Recarregue e tente de novo.");
  }
}

// --- Contagem por setor -----------------------------------------------------

export type LinhaContagemSetor = {
  sku: string;
  quantidade: number | null;
  nomeAvulso?: string;
  unidadeAvulso?: string;
};

export const MENSAGEM_DATA_POR_SETOR =
  "Esta data já é contada por setor. Escolha o setor na Contagem para enviar.";

/** Mensagem de regra de negócio levantada pelas funções do banco
 * (`raise ... using errcode = 'P0001'`) vai pra tela como está; o resto vira
 * erro interno. */
function erroDaFuncao(
  error: { code?: string; message: string },
  prefixo: string,
): Error {
  if (error.code === "P0001") return new ErroPublico(error.message);
  return new Error(`${prefixo}: ${error.message}`);
}

/** Abre (ou reaproveita) a contagem da data e congela o snapshot de escopo.
 * Chamada no "Iniciar contagem". A idempotência, a trava compartilhada com a
 * designação e a recusa de data legada estão na função do Postgres. */
export async function abrirContagemBanco(
  unidadeId: string,
  dataBr: string,
  mes: string,
): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("abrir_contagem_setor", {
    p_unidade_id: unidadeId,
    p_data: dataBrParaIso(dataBr),
    p_mes: mes,
  });
  if (error) throw erroDaFuncao(error, "Não foi possível abrir a contagem");
  if (!data) throw new Error("Não foi possível abrir a contagem.");
  return data as string;
}

/** Grava a contagem de um setor substituindo o que aquele setor já tinha
 * gravado na data. Tudo numa transação só, dentro do Postgres: completude do
 * snapshot, preço/total/alerta, versão esperada e histórico em
 * `contagem_envios`. O navegador manda só SKU e quantidade. */
export async function substituirContagemSetorBanco(
  contagemId: string,
  setorId: string,
  linhas: LinhaContagemSetor[],
  versaoEsperada: number,
  motivo?: string,
): Promise<{ gravados: number; versao: number }> {
  const supabase = await createClient();
  const itens = linhas.map((linha) =>
    linha.nomeAvulso
      ? {
          sku: linha.sku,
          quantidade: linha.quantidade,
          avulso: true,
          nome: linha.nomeAvulso,
          unidade_base: linha.unidadeAvulso || "UN",
        }
      : { sku: linha.sku, quantidade: linha.quantidade, avulso: false },
  );

  const { data, error } = await supabase.rpc("substituir_contagem_setor", {
    p_contagem_id: contagemId,
    p_setor_id: setorId,
    p_itens: itens,
    p_versao_esperada: versaoEsperada,
    p_motivo: motivo?.trim() || null,
  });
  if (error) throw erroDaFuncao(error, "Não foi possível gravar a contagem do setor");
  const resultado = (data ?? {}) as { gravados?: number; versao?: number };
  return { gravados: Number(resultado.gravados ?? 0), versao: Number(resultado.versao ?? 0) };
}

/** Corrige a quantidade de UM item, identificado pelo id. Nunca pelo primeiro
 * SKU encontrado: com setor, o mesmo SKU existe em várias linhas da mesma
 * contagem. A função do banco trava o setor, confere a versão, exige
 * exatamente 1 linha alterada, recalcula o total e grava o histórico.
 * Devolve a nova versão do setor (nula em contagem legada). */
export async function corrigirItemContagemBanco(
  itemId: string,
  quantidade: number,
  unidadeId: string,
  versaoEsperada: number | null,
  motivo?: string,
): Promise<number | null> {
  const supabase = await createClient();
  const { data: item, error: erroItem } = await supabase
    .from("contagem_itens")
    .select("id, contagens!inner(unidade_id)")
    .eq("id", itemId)
    .maybeSingle();
  if (erroItem) throw new Error(`Não foi possível localizar o item: ${erroItem.message}`);
  if (!item) {
    throw new ErroPublico(
      "Não achei esse item para corrigir. Ele pode ter sido substituído por um envio mais novo. Recarregue.",
    );
  }

  const contagem = item.contagens as unknown as { unidade_id: string } | null;
  if (!contagem || contagem.unidade_id !== unidadeId) {
    throw new ErroPublico("Esse item não pertence à unidade atual.");
  }

  const { data, error } = await supabase.rpc("corrigir_item_contagem", {
    p_item_id: itemId,
    p_quantidade: quantidade,
    p_versao_esperada: versaoEsperada,
    p_motivo: motivo?.trim() || null,
  });
  if (error) throw erroDaFuncao(error, "Não foi possível corrigir a quantidade");
  const versao = (data as { versao?: number | null } | null)?.versao;
  return versao === null || versao === undefined ? null : Number(versao);
}
