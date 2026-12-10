"use server";

import {
  definirFornecedor1NoProduto,
  excluirProduto,
  inserirProduto,
  listProdutos,
  salvarProdutosEditados,
} from "@/lib/sheets/produtos";
import { sugerirSku } from "@/lib/skus/sugerir";
import { skuParaGrupo } from "@/lib/skus/montar";
import { listInventario } from "@/lib/sheets/inventario";
import { salvarDesignacoesBanco } from "@/lib/banco/setores";
import { resolverPendenciaContagemBanco } from "@/lib/banco/estoque";
import { setoresDaPendencia } from "@/lib/contagem/pendencia";
import { contagemPorSetorVale } from "@/lib/contagem/ativacao";
import { sincronizarFichasRevenda } from "@/lib/banco/fichas-tecnicas";
import {
  lerVinculosPrePreparo,
  prePreparoVinculadoHabilitado,
  sincronizarCustosPrePreparoMelhorEsforco,
  sincronizarPrePreparos,
} from "@/lib/banco/pre-preparo";
import type { Produto } from "@/lib/types";
import {
  exigirEdicao,
  getAcessoAtual,
  registrarAuditoria,
  registrarAuditoriaBatch,
  requireGestao,
  temPermissao,
  type AcessoAtual,
} from "@/lib/acesso";
import {
  grupoEntraEmFicha,
  insumoPelaFichaRestrito,
  MENSAGEM_GRUPO_FORA_DA_FICHA,
  podeCadastrarProdutoPelaFicha,
} from "@/lib/cadastro-rapido";
import { revalidatePath } from "next/cache";
import {
  fornecedor1Schema,
  nomeProdutoSchema,
  produtoOriginalSchema,
  produtoSchema,
  produtosSchema,
  skuSchema,
  validarEntrada,
} from "@/lib/validacao";
import { exigirLimiteRequisicao } from "@/lib/rate-limit";
import { ErroPublico, mensagemErroPublica } from "@/lib/erros";

function revalidarTudo() {
  revalidatePath("/estoque/produtos");
  revalidatePath("/estoque/produtos/edicao");
  revalidatePath("/estoque/pedidos");
  revalidatePath("/estoque/contagem");
}

/** Melhor esforço, depois que os produtos já foram salvos - unidade ainda na
 * planilha (sem Fichas Técnicas) nunca cai aqui. Erro de sincronização não
 * desfaz nem esconde que os produtos foram salvos - a grade já mostrou
 * "Salvo" pro campo que importa de verdade pro usuário. */
async function sincronizarRevendaMelhorEsforco(acesso: AcessoAtual, produtos: Produto[]) {
  if (!acesso.fichasTecnicasHabilitado) return;
  try {
    await sincronizarFichasRevenda(
      acesso.unidadeId,
      produtos.map((p) => ({ sku: p.sku, nome: p.nome, unidadeUso: p.unidadeBase, revenda: p.revenda })),
    );
  } catch (err) {
    console.error("Falha ao sincronizar ficha técnica de revenda:", err);
  }
}

/** Pré-preparo com ficha técnica (piloto): a chave só chega preenchida em
 * unidade habilitada. Depois recalcula o preço dos pré-preparos, que muda
 * quando o preço de um insumo deles foi salvo agora. Os produtos já estão
 * salvos quando isto roda - a mensagem devolvida (aviso, não erro) diz só o
 * que faltou. */
async function sincronizarPrePreparoDaGrade(acesso: AcessoAtual, produtos: Produto[]): Promise<string | null> {
  if (!acesso.fichasTecnicasHabilitado) return null;
  let erros: string[] = [];
  try {
    const comChave = produtos.filter((p) => p.prePreparo !== undefined);
    if (comChave.length > 0 && (await prePreparoVinculadoHabilitado(acesso.unidadeId))) {
      erros = await sincronizarPrePreparos(
        acesso.unidadeId,
        comChave.map((p) => ({ sku: p.sku, nome: p.nome, prePreparo: p.prePreparo === true })),
      );
    }
  } catch (err) {
    console.error("Falha ao sincronizar pré-preparos:", err);
    erros = ["não foi possível ajustar a ficha técnica agora, salve de novo"];
  }
  await sincronizarCustosPrePreparoMelhorEsforco(acesso.unidadeId);
  return erros.length > 0 ? `Produto salvo, mas o pré-preparo não foi ajustado. ${erros.join("; ")}` : null;
}

/** Marcar ou desmarcar pré-preparo cria, reativa ou inativa ficha técnica (Cardápio). Quem não
 * edita o Cardápio (permissão por módulo, fase 6) recebe uma mensagem única ANTES de salvar
 * qualquer coisa, para não gravar o produto e deixar a ficha pela metade. Sem mudança na chave,
 * o resto do produto salva normalmente. */
const MENSAGEM_PRE_PREPARO_SEM_CARDAPIO =
  "Marcar ou desmarcar pré-preparo mexe na ficha técnica, e seu acesso ao Cardápio não permite editar. Nada foi salvo: desfaça a mudança de pré-preparo ou peça a quem administra a equipe.";

async function prePreparoBloqueadoPeloCardapio(acesso: AcessoAtual, produtos: Produto[]): Promise<boolean> {
  if (temPermissao(acesso, "cardapio", "editar")) return false;
  const comChave = produtos.filter((p) => p.prePreparo !== undefined);
  if (comChave.length === 0 || !(await prePreparoVinculadoHabilitado(acesso.unidadeId))) return false;
  const atuais = await lerVinculosPrePreparo(acesso.unidadeId);
  return comChave.some((p) => (p.prePreparo === true) !== (atuais.get(p.sku)?.prePreparo === true));
}

export async function sugerirSkuAction(
  nome: string
): Promise<{ sku: string; grupo: string; motivo: string } | { erro: string }> {
  const acesso = await requireGestao();
  return sugerirSkuPara(acesso, nome);
}

async function sugerirSkuPara(
  acesso: AcessoAtual,
  nome: string,
): Promise<{ sku: string; grupo: string; motivo: string } | { erro: string }> {
  try {
    await exigirLimiteRequisicao("sugerir_sku");
    const nomeValidado = validarEntrada(nomeProdutoSchema, nome);
    return await sugerirSku(nomeValidado, acesso.spreadsheetId);
  } catch (err) {
    return { erro: mensagemErroPublica(err, "Nao foi possivel sugerir o SKU.") };
  }
}

/** Troca de grupo no "Novo produto" (10/12/2026): o SKU é refeito pelo
 * grupo novo com o próximo número livre do cadastro - quem cadastra não mexe
 * no código. Mesma regra da pendência da contagem (`skuParaGrupo`). */
export async function skuParaGrupoAction(
  nome: string,
  grupo: string,
  skuAtual: string,
): Promise<{ sku: string; aviso: string | null } | { erro: string }> {
  const acesso = await getAcessoAtual();
  try {
    if (!temPermissao(acesso, "cadastros", "editar") && !podeCadastrarProdutoPelaFicha(acesso)) {
      throw new ErroPublico("Sem permissão para cadastrar produto.");
    }
    const produtos = await listProdutos(acesso.spreadsheetId);
    const r = skuParaGrupo({
      nome: String(nome ?? ""),
      grupo: String(grupo ?? ""),
      skuAtual: String(skuAtual ?? ""),
      skusExistentes: new Set(produtos.map((p) => p.sku)),
    });
    return { sku: r.sku, aviso: r.avisoColisao };
  } catch (err) {
    return { erro: mensagemErroPublica(err, "Não foi possível refazer o SKU.") };
  }
}

export async function criarProdutoAction(
  formData: FormData,
): Promise<{ ok: true; produto: Produto } | { ok: false; mensagem: string }> {
  const acesso = await requireGestao();
  try {
    exigirEdicao(acesso, "cadastros");
    return await criarProdutoDoFormulario(acesso, formData, "criar", false);
  } catch (err) {
    return { ok: false, mensagem: mensagemErroPublica(err, "Não foi possível criar o produto.") };
  }
}

const MENSAGEM_SEM_INSUMO_PELA_FICHA =
  "Cadastrar insumo pela ficha técnica é de quem edita a ficha. Peça a quem administra a equipe.";

/** "+ Novo insumo" dentro da ficha técnica (decisão de Vinícius, 29/10/2026): quem edita ficha
 * (Cardápio "chef" ou mais) cria o produto mesmo sem "editar" em Cadastros. Só cria, com os
 * campos do cadastro rápido (fornecedor, embalagem, revenda e pré-preparo ficam de fora). Editar
 * e excluir produto seguem de Cadastros. Com estoque no banco, o banco repete a regra
 * (`usuario_pode_criar_produto_pela_ficha` e o gatilho `exigir_permissao_criar_produto`); na
 * planilha legada a barreira é só esta action, como já era para a gestão. */
export async function criarProdutoPelaFichaAction(
  formData: FormData,
): Promise<{ ok: true; produto: Produto } | { ok: false; mensagem: string }> {
  const acesso = await getAcessoAtual();
  try {
    if (!podeCadastrarProdutoPelaFicha(acesso)) throw new ErroPublico(MENSAGEM_SEM_INSUMO_PELA_FICHA);
    return await criarProdutoDoFormulario(acesso, formData, "criar_pela_ficha", insumoPelaFichaRestrito(acesso));
  } catch (err) {
    return { ok: false, mensagem: mensagemErroPublica(err, "Não foi possível criar o produto.") };
  }
}

/** "Sugerir grupo + SKU" do cadastro rápido dentro da ficha: mesma regra de
 * `criarProdutoPelaFichaAction`. */
export async function sugerirSkuPelaFichaAction(
  nome: string,
): Promise<{ sku: string; grupo: string; motivo: string } | { erro: string }> {
  const acesso = await getAcessoAtual();
  if (!podeCadastrarProdutoPelaFicha(acesso)) return { erro: MENSAGEM_SEM_INSUMO_PELA_FICHA };
  const r = await sugerirSkuPara(acesso, nome);
  // Sem "editar" em Cadastros o form só lista grupos de ficha: sugestão fora deles vira aviso.
  if (!("erro" in r) && insumoPelaFichaRestrito(acesso) && !grupoEntraEmFicha(r.grupo)) {
    return { erro: MENSAGEM_GRUPO_FORA_DA_FICHA };
  }
  return r;
}

async function criarProdutoDoFormulario(
  acesso: AcessoAtual,
  formData: FormData,
  acao: "criar" | "criar_pela_ficha",
  /** `insumoPelaFichaRestrito` (30/10/2026): só grupo de ficha e sem estoque mínimo nem
   * estoque necessário da semana (o banco recusa o que vier preenchido). */
  restrito: boolean,
): Promise<{ ok: true; produto: Produto }> {
  await exigirLimiteRequisicao("salvar_produtos");

  const produto = validarEntrada(produtoSchema, {
    sku: String(formData.get("sku") ?? "").toUpperCase().trim(),
    posicao: formData.get("posicao") ? Number(formData.get("posicao")) : null,
    grupo: String(formData.get("grupo") ?? ""),
    nome: String(formData.get("nome") ?? ""),
    unidadeBase: String(formData.get("unidadeBase") ?? "UN"),
    precoUnitario: formData.get("precoUnitario") ? Number(formData.get("precoUnitario")) : null,
    estoqueNecessarioSemana:
      !restrito && formData.get("estoqueNecessarioSemana")
        ? Number(formData.get("estoqueNecessarioSemana"))
        : null,
    estoqueMinimo: !restrito && formData.get("estoqueMinimo") ? Number(formData.get("estoqueMinimo")) : null,
    nomeCompra: String(formData.get("nomeCompra") ?? ""),
    unidadeEmbalagemFornecedor: "",
    qtdUnidadeBasePorEmbalagem: null,
    precoFornecedor: null,
    fornecedor1: "",
    fornecedor2: "",
    fornecedor3: "",
    fornecedor4: "",
    observacoes: String(formData.get("observacoes") ?? ""),
    ativo: true,
    revenda: false,
  });

  if (restrito && !grupoEntraEmFicha(produto.grupo)) throw new ErroPublico(MENSAGEM_GRUPO_FORA_DA_FICHA);

  // Criação nunca sobrescreve SKU existente (o upsert apagaria o cadastro).
  await inserirProduto(produto, acesso.spreadsheetId);
  await registrarAuditoria({
    acesso,
    acao,
    entidade: "produto",
    entidadeId: produto.sku,
    dadosNovos: produto,
  });
  revalidarTudo();
  return { ok: true, produto };
}

/** Produto criado de uma pendência entra nos setores que contaram o item -
 * sem isso ficava sem setor e sumia da contagem seguinte e da Criar Cotação.
 * O produto já foi gravado: falha aqui volta como aviso pra pessoa fazer a
 * designação à mão em Setores. Planilha não tem setor. Com a chave
 * "Contagem por setor" desligada a designação ainda é tentada (fica guardada
 * para quando ligar), mas a falha não vira aviso: a unidade conta sem setor
 * (28/10/2026). */
async function designarSetoresDaPendencia(
  acesso: AcessoAtual,
  produto: Produto,
  nomeNaContagem: string,
): Promise<string | undefined> {
  if (acesso.fonteDadosEstoque !== "banco") return undefined;
  try {
    const inventario = await listInventario(acesso.spreadsheetId);
    const setorIds = setoresDaPendencia(inventario, nomeNaContagem);
    if (setorIds.length === 0) return undefined;
    await salvarDesignacoesBanco(acesso.unidadeId, [{ sku: produto.sku, setorIds }]);
    await registrarAuditoria({
      acesso,
      acao: "designar_setor_via_pendencia",
      entidade: "produto",
      entidadeId: produto.sku,
      dadosNovos: { setorIds },
    });
    return undefined;
  } catch (err) {
    console.error("[produtos] designar setor da pendência:", err);
    if (!contagemPorSetorVale(acesso)) return undefined;
    return "Produto criado, mas sem setor. Defina o setor em Estoque > Setores para ele entrar na próxima contagem.";
  }
}

function mesmoNome(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

const MENSAGEM_PENDENCIA_PLANILHA =
  "Esta unidade ainda guarda a contagem na planilha: corrija o item direto na aba Inventário.";

/** Transforma uma pendência da contagem (item avulso) em produto. Só cria:
 * SKU já cadastrado é recusado, nunca sobrescrito. `nomeNaContagem` é o nome
 * como foi contado: se a pessoa corrigiu o nome ("ovvo" para "ovo", 10/12/2026),
 * as linhas da contagem ganham o nome novo para a pendência sair. */
export async function criarProdutoPendenciaAction(
  produto: Produto,
  nomeNaContagem: string = produto.nome,
): Promise<{ ok: true; aviso?: string } | { erro: string }> {
  const acesso = await requireGestao();
  try {
    exigirEdicao(acesso, "cadastros");
    await exigirLimiteRequisicao("salvar_produtos");
    const entrada = validarEntrada(produtoSchema, produto);
    const nomeContado = validarEntrada(nomeProdutoSchema, nomeNaContagem);
    const renomear = !mesmoNome(nomeContado, entrada.nome);
    if (renomear && acesso.fonteDadosEstoque !== "banco") throw new ErroPublico(MENSAGEM_PENDENCIA_PLANILHA);
    await inserirProduto(entrada, acesso.spreadsheetId);
    await registrarAuditoria({
      acesso,
      acao: "criar",
      entidade: "produto",
      entidadeId: entrada.sku,
      dadosNovos: entrada,
    });
    const avisos = [await designarSetoresDaPendencia(acesso, entrada, nomeContado)];
    if (renomear) avisos.push(await renomearPendencia(acesso, nomeContado, entrada.nome));
    revalidarTudo();
    await sincronizarRevendaMelhorEsforco(acesso, [entrada]);
    const aviso = avisos.filter(Boolean).join(" ");
    return aviso ? { ok: true, aviso } : { ok: true };
  } catch (err) {
    return { erro: mensagemErroPublica(err, "Nao foi possivel salvar o produto.") };
  }
}

/** O produto já foi gravado: falha aqui volta como aviso (a pendência com o
 * nome antigo continua na tela e pode ser juntada ao produto novo). */
async function renomearPendencia(acesso: AcessoAtual, nome: string, nomeNovo: string): Promise<string | undefined> {
  try {
    const linhas = await resolverPendenciaContagemBanco(acesso.unidadeId, { acao: "renomear", nome, nomeNovo });
    await registrarAuditoria({
      acesso,
      acao: "renomear_pendencia_contagem",
      entidade: "contagem",
      entidadeId: nome,
      dadosNovos: { nomeNovo, linhas },
    });
    return undefined;
  } catch (err) {
    console.error("[produtos] renomear pendência:", err);
    return `Produto criado, mas a contagem ainda mostra "${nome}". Use "Recusar" nela e escolha "${nomeNovo}".`;
  }
}

/** Recusa uma pendência da contagem (10/12/2026): "é o mesmo que o produto X"
 * manda o que foi contado para X, em todas as contagens; "excluir" apaga o
 * item lançado por engano. Só com a contagem no banco. */
export async function recusarPendenciaAction(
  entrada: { acao: "juntar"; nome: string; skuDestino: string } | { acao: "excluir"; nome: string },
): Promise<{ ok: true; linhas: number } | { erro: string }> {
  const acesso = await requireGestao();
  try {
    exigirEdicao(acesso, "cadastros");
    await exigirLimiteRequisicao("salvar_produtos");
    if (acesso.fonteDadosEstoque !== "banco") throw new ErroPublico(MENSAGEM_PENDENCIA_PLANILHA);
    const nome = validarEntrada(nomeProdutoSchema, entrada.nome);
    const pedido =
      entrada.acao === "juntar"
        ? { acao: "juntar" as const, nome, skuDestino: validarEntrada(skuSchema, entrada.skuDestino).toUpperCase().trim() }
        : { acao: "excluir" as const, nome };
    const linhas = await resolverPendenciaContagemBanco(acesso.unidadeId, pedido);
    await registrarAuditoria({
      acesso,
      acao: entrada.acao === "juntar" ? "juntar_pendencia_contagem" : "excluir_pendencia_contagem",
      entidade: "contagem",
      entidadeId: nome,
      dadosNovos: { ...pedido, linhas },
    });
    revalidarTudo();
    return { ok: true, linhas };
  } catch (err) {
    return { erro: mensagemErroPublica(err, "Não foi possível recusar o item.") };
  }
}

const MENSAGEM_ORIGINAL_INVALIDO =
  "Não foi possível salvar: os dados desta linha na tela estão desatualizados. Recarregue a página e salve de novo.";

/** O produto como a grade o carregou, só para comparar (nunca é gravado).
 * Validado com o schema tolerante (aceita o dado incompleto que existe no
 * banco). Original enviado que não passa nem nele, ou com SKU diferente do
 * editado, é erro: nunca libera a gravação da linha inteira (parecer do Codex
 * de 26/10/2026). Ausente segue ausente e `salvarProdutosEditados` recusa no
 * banco. */
function originalParaComparar(original: unknown, sku: string): Produto | undefined {
  if (original === undefined || original === null) return undefined;
  const r = produtoOriginalSchema.safeParse(original);
  if (!r.success || r.data.sku !== sku) throw new ErroPublico(MENSAGEM_ORIGINAL_INVALIDO);
  return r.data;
}

/** Cria ou atualiza um produto (por SKU) direto da grade de Edição de Dados.
 * Com `original` (o produto como a grade o carregou), grava só os campos
 * alterados - ver `salvarProdutosEditados`. */
export async function salvarProdutoAction(
  produto: Produto,
  original?: Produto
): Promise<{ ok: true; aviso?: string } | { erro: string }> {
  const acesso = await requireGestao();
  try {
    exigirEdicao(acesso, "cadastros");
    await exigirLimiteRequisicao("salvar_produtos");
    const entrada = validarEntrada(produtoSchema, produto);
    if (await prePreparoBloqueadoPeloCardapio(acesso, [entrada])) return { erro: MENSAGEM_PRE_PREPARO_SEM_CARDAPIO };
    await salvarProdutosEditados([{ produto: entrada, original: originalParaComparar(original, entrada.sku) }], acesso.spreadsheetId);
    await registrarAuditoria({
      acesso,
      acao: "salvar",
      entidade: "produto",
      entidadeId: entrada.sku,
      dadosNovos: entrada,
    });
    revalidarTudo();
    await sincronizarRevendaMelhorEsforco(acesso, [entrada]);
    const avisoPrePreparo = await sincronizarPrePreparoDaGrade(acesso, [entrada]);
    return avisoPrePreparo ? { ok: true, aviso: avisoPrePreparo } : { ok: true };
  } catch (err) {
    return { erro: mensagemErroPublica(err, "Nao foi possivel salvar o produto.") };
  }
}

/** Atribui o Fornecedor 1 de um produto que ainda não tinha nenhum
 * fornecedor cadastrado - usado no bloco "Sem fornecedor cadastrado" de
 * Criar Cotação, pra completar o cadastro sem precisar ir em Produtos >
 * Edição de Dados. Lê o produto só para conferir que existe e auditar o
 * valor anterior; no banco grava apenas a coluna Fornecedor 1, sem regravar
 * a linha inteira (parecer do Codex de 24/10/2026). */
export async function definirFornecedor1Action(
  sku: string,
  fornecedor1: string
): Promise<{ ok: true } | { erro: string }> {
  const acesso = await requireGestao();
  try {
    exigirEdicao(acesso, "estoque");
    await exigirLimiteRequisicao("salvar_produtos");
    const entrada = validarEntrada(fornecedor1Schema, { sku, fornecedor1 });
    const produtos = await listProdutos(acesso.spreadsheetId);
    const produto = produtos.find((p) => p.sku === entrada.sku);
    if (!produto) return { erro: "Produto não encontrado - a lista pode ter mudado, recarrega a página." };

    await definirFornecedor1NoProduto(produto, entrada.fornecedor1, acesso.spreadsheetId);
    await registrarAuditoria({
      acesso,
      acao: "definir_fornecedor_via_cotacao",
      entidade: "produto",
      entidadeId: entrada.sku,
      dadosAntigos: { fornecedor1: produto.fornecedor1 },
      dadosNovos: { fornecedor1: entrada.fornecedor1 },
    });
    revalidarTudo();
    return { ok: true };
  } catch (err) {
    return { erro: mensagemErroPublica(err, "Nao foi possivel definir o fornecedor.") };
  }
}

/** Exclui o produto do cadastro - também remove ele de qualquer Ficha
 * Técnica que o usa como componente (a Ficha Técnica bloqueia excluir uma
 * ficha em uso, mas aqui é o cliente excluindo o produto: o pedido foi pra
 * remover em cascata, não bloquear). A confirmação com esse aviso já
 * acontece na UI antes de chamar isso. */
export async function excluirProdutoAction(
  sku: string
): Promise<{ ok: true; fichasAfetadas: number } | { erro: string }> {
  const acesso = await requireGestao();
  try {
    exigirEdicao(acesso, "cadastros");
    await exigirLimiteRequisicao("excluir_produto");
    const skuValidado = validarEntrada(skuSchema, sku).toUpperCase().trim();
    const fichasAfetadas = await excluirProduto(skuValidado, acesso.spreadsheetId);
    await registrarAuditoria({
      acesso,
      acao: "excluir",
      entidade: "produto",
      entidadeId: skuValidado,
      dadosNovos: { fichasAfetadas },
    });
    revalidarTudo();
    return { ok: true, fichasAfetadas };
  } catch (err) {
    return { erro: mensagemErroPublica(err, "Nao foi possivel excluir o produto.") };
  }
}

/** Versão em lote de `salvarProdutoAction` - "Salvar todos" da grade de
 * Edição de Dados chamava a versão individual uma vez por linha alterada
 * em paralelo (2 idas ao Sheets cada + 1 auditoria cada); com mais de ~10
 * linhas isso esbarrava em limite de taxa da API e ficava visivelmente
 * lento. Aqui é 1 leitura + 1 escrita em lote + 1 auditoria em lote,
 * não importa quantas linhas mudaram. */
export async function salvarProdutosAction(
  produtos: Produto[],
  /** Mesmo índice de `produtos`: o produto como a grade o carregou. */
  originais?: (Produto | undefined)[]
): Promise<{ ok: true; aviso?: string } | { erro: string }> {
  const acesso = await requireGestao();
  try {
    exigirEdicao(acesso, "cadastros");
    await exigirLimiteRequisicao("salvar_produtos");
    const entradas = validarEntrada(produtosSchema, produtos);
    if (await prePreparoBloqueadoPeloCardapio(acesso, entradas)) return { erro: MENSAGEM_PRE_PREPARO_SEM_CARDAPIO };
    const lista = Array.isArray(originais) ? originais.slice(0, entradas.length) : [];
    await salvarProdutosEditados(
      entradas.map((produto, i) => ({ produto, original: originalParaComparar(lista[i], produto.sku) })),
      acesso.spreadsheetId
    );
    await registrarAuditoriaBatch(
      entradas.map((produto) => ({
        acesso,
        acao: "salvar",
        entidade: "produto",
        entidadeId: produto.sku,
        dadosNovos: produto,
      }))
    );
    revalidarTudo();
    await sincronizarRevendaMelhorEsforco(acesso, entradas);
    const avisoPrePreparo = await sincronizarPrePreparoDaGrade(acesso, entradas);
    return avisoPrePreparo ? { ok: true, aviso: avisoPrePreparo } : { ok: true };
  } catch (err) {
    return { erro: mensagemErroPublica(err, "Nao foi possivel salvar os produtos.") };
  }
}
