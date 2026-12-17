import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ehTitularFinanceiro } from "@/lib/acesso-financeiro";
import { ordenarVinculos, podeUsarEquipe } from "@/lib/equipe/regras";
import { CABECALHO_CAMINHO, ehCaminhoAreaInterna, escolherOrganizacaoMaster } from "@/lib/area-interna/caminhos";
import { ErroPublico } from "@/lib/erros";
import { destinoSemEdicao } from "@/lib/permissoes/menu";
import { ehDonoDaOrganizacao } from "@/lib/permissoes/dono";
import {
  excecoesDasLinhas,
  niveisEfetivos,
  nomeChave,
  restringirPorVinculos,
  rank,
  type ChavePermissao,
  type NiveisCompletos,
  type NivelModulo,
} from "@/lib/permissoes/modulos";

export type Role = "gestao" | "operacional" | "master";
export type FonteDadosEstoque = "planilha" | "banco";

/** Nome do cookie que guarda qual organização a pessoa escolheu ver, pra
 * quem tem acesso a mais de uma (master, ou alguém com vínculo em dois
 * clientes). Só um hint de preferência - nunca é a fonte da autorização,
 * `getAcessoAtual` sempre confere contra o banco (vínculo real, ou RLS no
 * caso de master). */
const COOKIE_ORGANIZACAO = "zh_org";

export type AcessoAtual = {
  userId: string;
  usuarioEmail: string;
  /** Nome cadastrado em `perfis.nome` (convite ou editado depois no Painel
   * de Acessos) - `null` quem nunca teve nome definido, a UI cai pro email. */
  usuarioNome: string | null;
  organizacaoId: string;
  organizacaoNome: string;
  unidadeId: string;
  unidadeNome: string;
  spreadsheetId: string | null;
  fonteDadosEstoque: FonteDadosEstoque;
  /** Liga o menu Financeiro > Consolidado de Vendas pra essa unidade -
   * configurável por cliente, editado direto no Supabase (sem tela de
   * admin), mesma convenção de `spreadsheet_id`/`ativo`. */
  consolidadoVendasHabilitado: boolean;
  /** Liga o menu Fichas Técnicas pra essa unidade - piloto exclusivo,
  * mesma convenção de `consolidado_vendas_habilitado` (editado direto no
  * Supabase, sem tela de admin). */
  fichasTecnicasHabilitado: boolean;
  /** Liga o módulo Financeiro gerencial (DRE/DFC/Caixa/Provisões, em
   * /financeiro-gerencial) pra essa unidade - não confundir com o módulo
   * "Financeiro" antigo (Consolidado de Vendas, `consolidadoVendasHabilitado`,
   * renomeado pra "Desempenho" no menu). Mesma convenção de flag por
   * unidade, editada direto no Supabase. Desde 29/09/2026 também exige
   * `titularFinanceiro` (Financeiro só para Vinícius, até segunda ordem), exceto na
   * unidade com `financeiro_liberado_equipe` (Financeiro V2, 11/10/2026). */
  financeiroGerencialHabilitado: boolean;
  /** Vinícius (master com segundo fator, e-mail em `TITULARES_FINANCEIRO`).
   * Única pessoa com Financeiro Gerencial, Conciliação e Uso de IA. */
  titularFinanceiro: boolean;
  role: Role;
  /** Liga o Checklist Garante (rotinas com foto e nota, etapa Garante do
   * M.E.G.A.) nessa unidade - `unidades.garante_habilitado`. */
  garanteHabilitado: boolean;
  /** Chave "Usar extrato do estoque" da unidade (`unidades.extrato_estoque_habilitado`,
   * decisão 7 de 13/10/2026). Desligada: Movimentações e Perdas mostram só o
   * aviso, sem número; o recebimento continua gravando as compras em segundo
   * plano. Só master liga (Acessos > Unidades ou SQL). */
  extratoEstoqueHabilitado: boolean;
  /** Chave "Contagem por setor" da unidade (`unidades.contagem_por_setor_habilitada`,
   * 28/10/2026). Quem decide o modo da contagem é `contagemPorSetorVale`
   * (`src/lib/contagem/ativacao.ts`), nunca esta flag sozinha. */
  contagemPorSetorHabilitada: boolean;
  /** Unidade a que o vínculo efetivo está preso (`null` = organização
   * inteira, ou master). Limita o que o gestor administra em Equipe. */
  unidadeFixa: string | null;
  /** Liga a tela Equipe (cadastro da equipe pelo próprio cliente) nessa
   * organização - `organizacoes.equipe_habilitado`, editado no Supabase. */
  equipeHabilitado: boolean;
  /** Todas as organizações que essa pessoa pode ver - mais de uma linha
   * aqui é o sinal pra mostrar o seletor no cabeçalho. Pra role "master"
   * são todas as organizações ativas da plataforma; pra role normal, só as
   * que têm vínculo. */
  organizacoesDisponiveis: { id: string; nome: string }[];
  /** Organização escolhida é a área de trabalho do Vinícius ("Zatti HUB",
   * `organizacoes.area_interna`): menu próprio, sem módulos de restaurante.
   * Só master chega nela (não há vínculo de cliente com essa organização). */
  areaInterna: boolean;
  /** Nível efetivo por módulo e ação sensível (Navegação V2, fase 6): exceções gravadas em
   * `permissoes_modulo` por cima do padrão do papel. Sem exceção = o de hoje. "Sem acesso"
   * já chega dobrado nas flags acima (financeiro, vendas, cardápio, equipe). */
  permissoes: NiveisCompletos;
  /** Dono da organização: o titular marcado pelo master (26/10/2026) ou, sem titular marcado,
   * a gestão ativa da organização inteira (reserva, como antes). Administra as permissões da
   * própria equipe e vê Configurações. Igual a `vinculo_e_dono` no banco. */
  ehDono: boolean;
  /** É o titular marcado (não vale a reserva). A conta dele só o master mexe. */
  ehTitular: boolean;
  /** A organização tem titular marcado e válido. */
  temTitular: boolean;
};

type VinculoRow = {
  id: string;
  organizacao_id: string;
  unidade_id: string | null;
  role: Role;
  status: "ativo" | "convidado";
  created_at: string;
  organizacoes: { nome: string; equipe_habilitado: boolean } | null;
};

type OrganizacaoRow = { id: string; nome: string; equipe_habilitado?: boolean; area_interna?: boolean };

type UnidadeRow = {
  id: string;
  nome: string;
  spreadsheet_id: string | null;
  fonte_dados_estoque: FonteDadosEstoque;
  consolidado_vendas_habilitado: boolean;
  fichas_tecnicas_habilitado: boolean;
  financeiro_gerencial_habilitado: boolean;
  financeiro_liberado_equipe: boolean;
  garante_habilitado: boolean;
  extrato_estoque_habilitado: boolean;
  contagem_por_setor_habilitada: boolean;
};

const COLUNAS_UNIDADE =
  "id, nome, spreadsheet_id, fonte_dados_estoque, consolidado_vendas_habilitado, fichas_tecnicas_habilitado, " +
  "financeiro_gerencial_habilitado, financeiro_liberado_equipe, garante_habilitado, extrato_estoque_habilitado, " +
  "contagem_por_setor_habilitada";

/** Organizações com alguma unidade pronta (estoque no banco ou planilha
 * configurada). Sem preferência salva, o master não pode cair num cliente
 * novo sem dado: ficaria preso na tela de "planilha pendente", sem seletor. */
async function organizacoesComDados(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ids: string[],
): Promise<Set<string>> {
  const { data } = await supabase
    .from("unidades")
    .select("organizacao_id, spreadsheet_id, fonte_dados_estoque")
    .in("organizacao_id", ids)
    .eq("ativo", true);
  return new Set(
    ((data as { organizacao_id: string; spreadsheet_id: string | null; fonte_dados_estoque: FonteDadosEstoque }[] | null) ?? [])
      .filter((u) => u.fonte_dados_estoque === "banco" || Boolean(u.spreadsheet_id))
      .map((u) => u.organizacao_id),
  );
}

/** Motivo do banco no log da Vercel: a mensagem da tela não diz a causa. */
function registrarFalhaAcesso(leitura: string, erro: { code?: string; message: string; details?: string | null }): void {
  console.error(`Falha ao validar o acesso (${leitura}):`, { codigo: erro.code, mensagem: erro.message, detalhes: erro.details });
}

/** Resolve quem está logado e a que organização/unidade ele tem acesso,
 * direto da sessão - nunca a partir de um id vindo de formulário ou da URL.
 * Redireciona pra fora de qualquer página protegida se não achar sessão ou
 * vínculo ativo. Cacheado por request (React `cache`) pra não bater no
 * banco mais de uma vez quando layout e página chamam isso na mesma
 * renderização. */
export const getAcessoAtual = cache(async (): Promise<AcessoAtual> => {
  const supabase = await createClient();
  const { data: claims, error: erroClaims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (erroClaims || !userId) redirect("/login");

  // Vínculos, perfil e sessão vigente saem juntos (uma ida ao banco em vez de
  // duas em sequência); as checagens abaixo continuam na mesma ordem.
  const [
    { data: vinculosData, error: erroVinculos },
    { data: perfil },
    { data: sessaoVigente, error: erroSessao },
    { data: permissoesData, error: erroPermissoes },
    { data: titularesData, error: erroTitulares },
  ] = await Promise.all([
    supabase
      .from("vinculos")
      .select("id, organizacao_id, unidade_id, role, status, created_at, organizacoes(nome, equipe_habilitado)")
      .eq("user_id", userId)
      .in("status", ["ativo", "convidado"]),
    supabase.from("perfis").select("nome").eq("id", userId).maybeSingle(),
    // `get: true` (17/12/2026): funções só de leitura. O cliente do Supabase repete sozinho a
    // chamada GET que cai por instabilidade passageira; POST (padrão do rpc) falha de primeira e
    // derrubava a tela inteira (/painel, 16/12 às 22h34).
    supabase.rpc("sessao_vigente", {}, { get: true }),
    // RLS devolve só as exceções dos vínculos da própria pessoa.
    supabase.from("permissoes_modulo").select("vinculo_id, modulo, nivel").limit(500),
    // Titular válido das organizações da própria pessoa (20261026120000_titular_e_chef.sql).
    supabase.rpc("titulares_das_minhas_organizacoes", {}, { get: true }),
  ]);

  if (erroVinculos) {
    registrarFalhaAcesso("vínculos", erroVinculos);
    throw new Error("Não foi possível validar o acesso do usuário.");
  }

  // Sessão aberta antes da troca de senha do primeiro acesso: o banco já não
  // devolve dado nenhum para ela; aqui a recusa é explícita e manda entrar de novo.
  if (erroSessao) {
    registrarFalhaAcesso("sessão", erroSessao);
    throw new Error("Não foi possível validar a sessão do usuário.");
  }
  if (sessaoVigente === false) redirect("/login");
  // Tabela ainda não criada (SQL da fase 6 não rodou): sem exceção, igual ao banco.
  if (erroPermissoes && erroPermissoes.code !== "42P01" && erroPermissoes.code !== "PGRST205") {
    registrarFalhaAcesso("permissões", erroPermissoes);
    throw new Error("Não foi possível validar as permissões do usuário.");
  }
  // Função ainda não criada (SQL do titular não rodou): sem titular, vale a reserva.
  if (erroTitulares && erroTitulares.code !== "PGRST202" && erroTitulares.code !== "42883") {
    registrarFalhaAcesso("titular", erroTitulares);
    throw new Error("Não foi possível validar o titular da organização.");
  }

  const todosVinculos = (vinculosData as unknown as VinculoRow[] | null) ?? [];
  // Ordem fixa (gestão antes de operacional, organização inteira antes de
  // unidade, mais antigo, id) - antes dependia da ordem que o banco devolvia.
  const vinculos = ordenarVinculos(todosVinculos.filter((v) => v.status === "ativo"));
  if (vinculos.length === 0) {
    // Conta criada pela Equipe que ainda não trocou a senha temporária: o
    // vínculo fica 'convidado' (RLS não libera nada) até /primeiro-acesso.
    if (todosVinculos.some((v) => v.status === "convidado")) redirect("/primeiro-acesso");
    redirect("/sem-acesso");
  }

  const ehMaster = vinculos.some((v) => v.role === "master");
  // Sessao administrativa precisa de segundo fator. A mesma exigencia esta
  // nos helpers de RLS, portanto vale tambem para chamadas diretas a Data API.
  if (ehMaster && claims.claims.aal !== "aal2") redirect("/mfa");
  const cookieStore = await cookies();
  const orgEscolhida = cookieStore.get(COOKIE_ORGANIZACAO)?.value;
  let areaInterna = false;

  let organizacoesDisponiveis: { id: string; nome: string }[];
  let organizacaoId: string;
  let role: Role;
  let equipeHabilitado = false;

  if (ehMaster) {
    // Master enxerga toda organização ativa da plataforma, sem precisar de
    // um vínculo por cliente - RLS em `organizacoes`/`unidades` já dá esse
    // acesso pra quem tem qualquer vínculo com role "master".
    const { data: todasOrgs } = await supabase
      .from("organizacoes")
      .select("id, nome, equipe_habilitado, area_interna")
      .eq("ativo", true)
      .order("nome");
    const orgsMaster = (todasOrgs as unknown as OrganizacaoRow[] | null) ?? [];
    // Zatti HUB (área do Vinícius) no topo do seletor; os clientes seguem em ordem alfabética.
    organizacoesDisponiveis = [...orgsMaster]
      .sort((a, b) => Number(Boolean(b.area_interna)) - Number(Boolean(a.area_interna)))
      .map((o) => ({ id: o.id, nome: o.nome }));
    if (organizacoesDisponiveis.length === 0) redirect("/sem-acesso");
    const caminho = (await headers()).get(CABECALHO_CAMINHO) ?? "";
    const organizacoesEscolha = orgsMaster.map((o) => ({ id: o.id, areaInterna: Boolean(o.area_interna) }));

    // A consulta das unidades prontas só roda quando ainda é preciso achar o
    // primeiro cliente com dado (sem preferência válida e fora da área interna).
    const preferidaValida = organizacoesDisponiveis.some((o) => o.id === orgEscolhida);
    const vaiParaAreaInterna = organizacoesEscolha.some((o) => o.areaInterna) && ehCaminhoAreaInterna(caminho);
    organizacaoId = escolherOrganizacaoMaster({
      organizacoes: organizacoesEscolha,
      caminho,
      preferida: orgEscolhida,
      prontas:
        preferidaValida || vaiParaAreaInterna
          ? new Set()
          : await organizacoesComDados(supabase, organizacoesDisponiveis.map((o) => o.id)),
    });
    role = "master";
    const orgAtual = orgsMaster.find((o) => o.id === organizacaoId);
    equipeHabilitado = Boolean(orgAtual?.equipe_habilitado);
    areaInterna = Boolean(orgAtual?.area_interna);
  } else {
    // Uma linha por organização (pode haver mais de um vínculo na mesma).
    organizacoesDisponiveis = [
      ...new Map(vinculos.map((v) => [v.organizacao_id, { id: v.organizacao_id, nome: v.organizacoes?.nome ?? "" }])).values(),
    ];
    const vinculo =
      vinculos.find((v) => v.organizacao_id === orgEscolhida) ?? vinculos[0];
    organizacaoId = vinculo.organizacao_id;
    role = vinculo.role;
    equipeHabilitado = Boolean(vinculo.organizacoes?.equipe_habilitado);
  }

  // unidade_id do vínculo específico só existe fora do caso master (que já
  // resolveu a organização acima, não uma unidade específica) - busca a
  // primeira unidade ativa dessa organização por padrão nos dois casos,
  // exceto quando o vínculo trava numa unidade única.
  const vinculoDaOrg = vinculos.find((v) => v.organizacao_id === organizacaoId);
  const unidadeFixa = !ehMaster ? vinculoDaOrg?.unidade_id ?? null : null;

  const unidadeQuery = unidadeFixa
    ? supabase
        .from("unidades")
        .select(COLUNAS_UNIDADE)
        .eq("id", unidadeFixa)
        .eq("ativo", true)
        .limit(1)
    : supabase
        .from("unidades")
        .select(COLUNAS_UNIDADE)
        .eq("organizacao_id", organizacaoId)
        .eq("ativo", true)
        .order("id")
        .limit(1);

  const { data: unidades } = await unidadeQuery;
  const unidade = (unidades as unknown as UnidadeRow[] | null)?.[0];
  if (!unidade) redirect("/sem-acesso");
  if (unidade.fonte_dados_estoque === "planilha" && !unidade.spreadsheet_id) {
    redirect("/planilha-pendente");
  }

  const titularDaOrg =
    ((titularesData as { organizacao_id: string; vinculo_id: string }[] | null) ?? []).find(
      (t) => t.organizacao_id === organizacaoId,
    )?.vinculo_id ?? null;
  const dono = ehDonoDaOrganizacao({
    ehMaster,
    titularVinculoId: titularDaOrg,
    vinculosDaOrg: vinculos.filter((v) => v.organizacao_id === organizacaoId),
    vinculoBase: vinculoDaOrg ?? null,
  });
  // Mesma regra do banco (unidades_modulo_negadas): a exceção de QUALQUER vínculo ativo que cobre a
  // unidade da sessão restringe; o vínculo que define o papel dá a base (padrão + exceções dele).
  const todasLinhas = (permissoesData as { vinculo_id: string; modulo: string; nivel: string }[] | null) ?? [];
  const linhasDoVinculo = (id: string) => todasLinhas.filter((l) => l.vinculo_id === id);
  const permissoesBase = niveisEfetivos(
    ehMaster ? "master" : role === "gestao" ? "gestao" : "operacional",
    ehMaster || dono.ehDono,
    ehMaster || !vinculoDaOrg ? {} : excecoesDasLinhas(linhasDoVinculo(vinculoDaOrg.id)),
  );
  const permissoes = ehMaster
    ? permissoesBase
    : restringirPorVinculos(
        permissoesBase,
        vinculos
          .filter((v) => v.organizacao_id === organizacaoId && (v.unidade_id === null || v.unidade_id === unidade.id))
          .map((v) => excecoesDasLinhas(linhasDoVinculo(v.id))),
      );

  const usuarioEmail = typeof claims.claims.email === "string" ? claims.claims.email : "";
  const titularFinanceiro = ehTitularFinanceiro({ ehMaster, aal: claims.claims.aal, email: usuarioEmail });

  return {
    userId,
    usuarioEmail,
    usuarioNome: (perfil as { nome: string | null } | null)?.nome ?? null,
    organizacaoId,
    organizacaoNome:
      organizacoesDisponiveis.find((o) => o.id === organizacaoId)?.nome ?? "",
    unidadeId: unidade.id,
    unidadeNome: unidade.nome,
    spreadsheetId: unidade.spreadsheet_id,
    fonteDadosEstoque: unidade.fonte_dados_estoque,
    consolidadoVendasHabilitado: unidade.consolidado_vendas_habilitado && permissoes.vendas !== "sem_acesso",
    fichasTecnicasHabilitado: unidade.fichas_tecnicas_habilitado && permissoes.cardapio !== "sem_acesso",
    financeiroGerencialHabilitado:
      unidade.financeiro_gerencial_habilitado &&
      (unidade.financeiro_liberado_equipe || titularFinanceiro) &&
      permissoes.financeiro !== "sem_acesso",
    titularFinanceiro,
    garanteHabilitado: unidade.garante_habilitado && permissoes.garante !== "sem_acesso",
    extratoEstoqueHabilitado: unidade.extrato_estoque_habilitado,
    contagemPorSetorHabilitada: unidade.contagem_por_setor_habilitada === true,
    role,
    unidadeFixa,
    equipeHabilitado: equipeHabilitado && permissoes.equipe !== "sem_acesso",
    organizacoesDisponiveis,
    areaInterna,
    permissoes,
    ehDono: dono.ehDono,
    ehTitular: dono.ehTitular,
    temTitular: titularDaOrg !== null,
  };
});


/** Pode `nivel` em `chave`? (master sempre; sem exceção = padrão do papel). */
export function temPermissao(acesso: Pick<AcessoAtual, "permissoes">, chave: ChavePermissao, nivel: NivelModulo): boolean {
  return rank(acesso.permissoes[chave]) >= rank(nivel);
}

/** Falha antes do banco, com mensagem clara, quando a pessoa só pode ver o módulo ou a ação
 * sensível foi tirada dela. Chamar dentro do `try` das Server Actions que gravam (o `catch`
 * devolve a mensagem). O banco recusa de novo (gatilho `exigir_permissao_modulo`). */
export function exigirEdicao(acesso: Pick<AcessoAtual, "permissoes">, chave: ChavePermissao): void {
  const bloqueio = mensagemSemEdicao(acesso, chave);
  if (bloqueio) throw new ErroPublico(bloqueio);
}

/** Mesma conferência de `exigirEdicao`, para Server Action que devolve `{ erro }` em vez de
 * lançar: `null` = pode gravar. */
export function mensagemSemEdicao(acesso: Pick<AcessoAtual, "permissoes">, chave: ChavePermissao): string | null {
  if (temPermissao(acesso, chave, "editar")) return null;
  if (chave.includes(".")) {
    return `${nomeChave(chave)} não está liberado para você. Peça a quem administra a equipe.`;
  }
  return `Seu acesso a ${nomeChave(chave)} é só para ver. Peça a quem administra a equipe para liberar a edição.`;
}

/** Barreira real pras telas/ações só de Gestão (master conta como gestão em
 * qualquer organização) - chamar tanto no layout (esconde navegação)
 * quanto dentro de cada Server Action que grava dado (impede a escrita
 * mesmo que alguém chame a action direto, sem passar pela tela). */
export async function requireGestao(): Promise<AcessoAtual> {
  const acesso = await getAcessoAtual();
  if (acesso.role !== "gestao" && acesso.role !== "master") redirect("/estoque/contagem");
  return acesso;
}

/** Barreira de autorizacao do modulo Financeiro. A flag no layout controla a
 * navegacao; esta funcao protege tambem Server Actions chamadas diretamente.
 * A mesma regra e repetida nas policies do banco como ultima barreira. */
export async function requireConsolidadoVendas(): Promise<AcessoAtual> {
  const acesso = await getAcessoAtual();
  if (!acesso.consolidadoVendasHabilitado) redirect("/estoque/contagem");
  return acesso;
}

/** Edicao do consolidado exige simultaneamente modulo habilitado e papel de
 * Gestao (master continua com os mesmos privilegios administrativos). */
export async function requireGestaoConsolidado(): Promise<AcessoAtual> {
  const acesso = await requireGestao();
  if (!acesso.consolidadoVendasHabilitado) redirect("/estoque/contagem");
  // Permissão por módulo (fase 6): quem só vê Vendas não edita dia lançado.
  if (!temPermissao(acesso, "vendas", "editar")) redirect("/financeiro/consolidado");
  if (!temPermissao(acesso, "vendas.editar_dia_lancado", "editar")) redirect("/financeiro/consolidado");
  return acesso;
}

/** Barreira de autorizacao do modulo Fichas Tecnicas (piloto exclusivo). A
 * flag no layout controla a navegacao; esta funcao protege tambem Server
 * Actions chamadas diretamente. A mesma regra e repetida em
 * `usuario_pode_usar_fichas` no banco como ultima barreira. */
export async function requireFichasTecnicas(): Promise<AcessoAtual> {
  const acesso = await getAcessoAtual();
  if (!acesso.fichasTecnicasHabilitado) redirect("/estoque/contagem");
  return acesso;
}

/** Ficha e modo de preparo: gestão com "editar" no Cardápio ou quem é chef (26/10/2026). O chef
 * não grava preço oficial nem a Margem Ideal (a Server Action guarda o que já estava e o banco
 * recusa de novo, gatilho `proteger_preco_oficial_ficha`). */
export async function requireChefFichasTecnicas(): Promise<AcessoAtual> {
  const acesso = await getAcessoAtual();
  if (!acesso.fichasTecnicasHabilitado) redirect("/estoque/contagem");
  if (!temPermissao(acesso, "cardapio", "chef")) redirect("/fichas-tecnicas");
  return acesso;
}

/** Escrita em Fichas Tecnicas exige simultaneamente modulo habilitado e
 * papel de Gestao (master continua com os mesmos privilegios
 * administrativos) - consulta e liberada pra todos os papeis. */
export async function requireGestaoFichasTecnicas(): Promise<AcessoAtual> {
  const acesso = await requireGestao();
  if (!acesso.fichasTecnicasHabilitado) redirect("/estoque/contagem");
  // Permissão por módulo (fase 6): gestão que só vê o Cardápio fica como o operacional.
  if (!temPermissao(acesso, "cardapio", "editar")) redirect("/fichas-tecnicas");
  return acesso;
}

/** Barreira de autorizacao do modulo Financeiro gerencial (DRE/DFC/Caixa,
 * piloto exclusivo). A flag no layout controla a navegacao; esta funcao
 * protege tambem Server Actions chamadas diretamente. A mesma regra e
 * repetida em `usuario_pode_usar_financeiro_gerencial` no banco como ultima
 * barreira. */
export async function requireFinanceiroGerencial(): Promise<AcessoAtual> {
  const acesso = await getAcessoAtual();
  if (!acesso.financeiroGerencialHabilitado) redirect("/estoque/contagem");
  return acesso;
}

/** Relatórios do Financeiro (DRE, Fluxo de Caixa, DFC, Painel M.E.G.A.): Financeiro liberado e
 * o módulo Relatórios sem "sem acesso" (fase 6). Os dados por baixo seguem a barreira do
 * Financeiro no banco. */
export async function requireRelatorioFinanceiro(): Promise<AcessoAtual> {
  const acesso = await requireFinanceiroGerencial();
  if (!temPermissao(acesso, "relatorios", "ver")) redirect("/financeiro-gerencial/visao-geral");
  return acesso;
}

/** Escrita que exige simultaneamente modulo habilitado e papel de Gestao
 * (master continua com os mesmos privilegios administrativos) - usado pra
 * contas financeiras, categorias proprias, estoque mensal, provisoes e
 * fechamento; consulta e lancamento comum usam so `requireFinanceiroGerencial`. */
export async function requireGestaoFinanceiroGerencial(): Promise<AcessoAtual> {
  const acesso = await requireGestao();
  if (!acesso.financeiroGerencialHabilitado) redirect("/estoque/contagem");
  // Permissão por módulo (fase 6): configuração do Financeiro é só para quem edita.
  if (!temPermissao(acesso, "financeiro", "editar")) redirect("/financeiro-gerencial/visao-geral");
  return acesso;
}

/** Uso de IA da Conciliação (custo agregado de todas as unidades): só o
 * titular do Financeiro. Mesma regra de `usuario_e_titular_financeiro()`. */
export async function requireTitularFinanceiro(): Promise<AcessoAtual> {
  const acesso = await getAcessoAtual();
  if (!acesso.titularFinanceiro) redirect("/estoque/pedidos");
  return acesso;
}

/** Barreira da tela Equipe: papel de gestão (master incluso) e flag ligada
 * na organização da sessão. Chamada no layout e em cada Server Action. */
export async function requireEquipe(): Promise<AcessoAtual> {
  const acesso = await getAcessoAtual();
  if (!podeUsarEquipe(acesso)) redirect("/estoque/contagem");
  return acesso;
}

/** Ações da Equipe que gravam: além de `requireEquipe`, a Equipe em "editar" (fase 6). Quem só
 * vê a Equipe abre a lista sem nenhum botão. */
export async function requireEquipeEditar(): Promise<AcessoAtual> {
  const acesso = await requireEquipe();
  if (!temPermissao(acesso, "equipe", "editar")) redirect("/equipe");
  return acesso;
}

/** Redireciona quem só vê o módulo para fora de uma tela que só serve para gravar
 * (`TELAS_DE_EDICAO` em lib/permissoes/menu.ts). */
export function redirecionarSemEdicao(acesso: Pick<AcessoAtual, "permissoes">, caminho: string): void {
  const destino = destinoSemEdicao(caminho, acesso.permissoes);
  if (destino) redirect(destino);
}

/** Barreira do Checklist Garante: módulo ligado na unidade. Cumprir é de
 * todos os papéis; a regra de quem cumpre o quê está no banco
 * (`usuario_pode_cumprir_garante`). */
export async function requireGarante(): Promise<AcessoAtual> {
  const acesso = await getAcessoAtual();
  if (!acesso.garanteHabilitado) redirect("/estoque/contagem");
  return acesso;
}

/** Montar modelo, publicar e ver o quadro do dia: Garante ligado + gestão. */
export async function requireGestaoGarante(): Promise<AcessoAtual> {
  const acesso = await requireGestao();
  if (!acesso.garanteHabilitado) redirect("/estoque/contagem");
  return acesso;
}

/** Barreira pra telas ainda em construção, visíveis só pro Vinícius
 * (master) enquanto não são validadas pra virar acesso real de cliente. */
export async function requireMaster(): Promise<AcessoAtual> {
  const acesso = await getAcessoAtual();
  if (acesso.role !== "master") redirect("/estoque/pedidos");
  return acesso;
}

/** Barreira do módulo pessoal "Meu Tempo" (controle de horas de Vinícius por
 * frente/cliente) - visível e operável só por master, sem flag de habilitação
 * por unidade (não é módulo de cliente). Aplica direto sobre `requireMaster()`,
 * mesmo padrão de composição de `requireGestaoFinanceiroGerencial`. A mesma
 * regra é repetida em `usuario_e_master()` no banco como última barreira, e
 * toda tabela do módulo também filtra por `criado_por = auth.uid()` (dados
 * pessoais por usuário, pensando num possível segundo master no futuro). */
export async function requireMeuTempo(): Promise<AcessoAtual> {
  return requireMaster();
}

/** Barreira do módulo pessoal "Agenda" (rotina diária de Vinícius: compromisso,
 * prioridade, bloco e rotina). Mesmo recorte de `requireMeuTempo`: só master,
 * sem flag por unidade, com `usuario_e_master()` repetido no banco e filtro por
 * `criado_por` em toda tabela `zh_agenda_*`. */
export async function requireAgenda(): Promise<AcessoAtual> {
  return requireMaster();
}

/** Barreira do módulo "Escritório" (Time de IA da Zatti, com Agenda e Meu
 * Tempo como seções). Mesmo recorte das duas: só master, sem flag por unidade.
 * A V1 do Time de IA é só configuração local, sem tabela no banco. */
export async function requireEscritorio(): Promise<AcessoAtual> {
  return requireMaster();
}

/** Log mínimo de auditoria: quem mudou o quê, quando, em qual unidade. Uma
 * falha aqui nunca deve derrubar a ação de verdade do usuário, por isso
 * engole o erro (só loga no servidor). */
export async function registrarAuditoria(params: {
  acesso: AcessoAtual;
  acao: string;
  entidade: string;
  entidadeId: string;
  dadosAntigos?: unknown;
  dadosNovos?: unknown;
}): Promise<void> {
  await registrarAuditoriaBatch([params]);
}

/** Mesmo log, várias linhas num único insert - usado pelo "Salvar todos"
 * das grades de edição, que antes gravava auditoria uma chamada por linha
 * junto com o resto do save em paralelo. */
export async function registrarAuditoriaBatch(
  entradas: {
    acesso: AcessoAtual;
    acao: string;
    entidade: string;
    entidadeId: string;
    dadosAntigos?: unknown;
    dadosNovos?: unknown;
  }[]
): Promise<void> {
  if (entradas.length === 0) return;
  try {
    const supabase = await createClient();
    // O cliente do Supabase não lança: falha volta em `error`. Sem conferir,
    // um log recusado passava calado. Continua sem derrubar a action.
    const { error } = await supabase.from("logs_auditoria").insert(
      entradas.map((params) => ({
        unidade_id: params.acesso.unidadeId,
        user_id: params.acesso.userId,
        acao: params.acao,
        entidade: params.entidade,
        entidade_id: params.entidadeId,
        dados_antigos: sanitizarAuditoria(params.dadosAntigos),
        dados_novos: sanitizarAuditoria(params.dadosNovos),
      }))
    );
    if (error) console.error("Falha ao gravar log de auditoria", error.code ?? "", error.message);
  } catch {
    console.error("Falha ao gravar log de auditoria");
  }
}

const CAMPOS_SENSIVEIS_AUDITORIA = /^(senha|password|token|secret|authorization|cookie|cpf|cnpj|email|telefone|whatsapp)$/i;

function sanitizarAuditoria(valor: unknown, profundidade = 0): unknown {
  if (valor === undefined || valor === null) return null;
  if (profundidade >= 4) return "[limite]";
  if (typeof valor === "string") return valor.slice(0, 500);
  if (typeof valor === "number" || typeof valor === "boolean") return valor;
  if (Array.isArray(valor)) {
    return valor.slice(0, 50).map((item) => sanitizarAuditoria(item, profundidade + 1));
  }
  if (typeof valor === "object") {
    return Object.fromEntries(
      Object.entries(valor as Record<string, unknown>)
        .slice(0, 80)
        .map(([chave, conteudo]) => [
          chave,
          CAMPOS_SENSIVEIS_AUDITORIA.test(chave)
            ? "[redigido]"
            : sanitizarAuditoria(conteudo, profundidade + 1),
        ]),
    );
  }
  return String(valor).slice(0, 200);
}
