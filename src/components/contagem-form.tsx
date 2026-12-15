"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { linhaCsv } from "@/lib/csv";
import type { Produto } from "@/lib/types";
import {
  abrirContagemAction,
  registrarContagemAction,
  registrarContagemSetorAction,
  type ItemDoSnapshot,
} from "@/app/(app)/estoque/contagem/actions";
import { GRUPO_ORDEM, GRUPO_OPCOES, nomeGrupo } from "@/lib/grupos";
import { gruposDosSemPosicao, montarSecoesFolha } from "@/lib/contagem/folha-impressao";
import { aplicarLeitura, type ItemLido } from "@/lib/contagem/leitura-folha";
import { LerFolha } from "@/components/contagem/ler-folha";
import { BotaoImprimirLista, FolhaContagem } from "@/components/contagem/folha-contagem";
import type { Setor } from "@/lib/types";
import type { AndamentoSetor, ModalidadeContagem } from "@/lib/contagem/setor";
import { useGuardaContagem, EVENTO_CONTINUAR_CONTAGEM, EVENTO_BAIXAR_CSV_CONTAGEM } from "@/components/guarda-contagem";
import { WHATSAPP_VINICIUS } from "@/lib/suporte";
import { baixarArquivo } from "@/lib/baixar-arquivo";
import { mensagemFalhaChamada } from "@/lib/erro-chamada";
import {
  chaveRascunho,
  lerRascunho,
  limparRascunho,
  quandoFoiSalvo,
  salvarRascunho,
} from "@/lib/rascunho-local";
import { filtrarPorNomeOuSku } from "@/lib/busca-lista";
import { confirmarPreenchidos, quantidadeDigitada } from "@/lib/contagem/confirmar-preenchidos";
import { IconeNavegacao } from "@/components/icones-navegacao";
import { LinkVideoContagem } from "@/components/videos-ajuda";
import {
  descartarRascunhoContagemAction,
  lerRascunhoContagemAction,
} from "@/app/(app)/estoque/contagem/rascunho-actions";
import {
  assinaturaRascunho,
  useRascunhoServidor,
  type BaseRascunhoServidor,
  type SituacaoRascunhoServidor,
} from "@/components/contagem/use-rascunho-servidor";
import {
  escolherRascunho,
  montarDadosServidor,
  SETOR_SEM_SETOR,
  textoRascunhoPendente,
  type RascunhoContagemDados,
  type RascunhoPendente,
} from "@/lib/contagem/rascunho";

const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

const PENDENTE_PREFIX = "PENDENTE-";

type ItemCustom = {
  sku: string;
  nome: string;
  grupo: string;
  unidadeBase: string;
  precoUnitario: null;
};

/** Item da lista de contagem. Com setor, nome/grupo/unidade vêm do snapshot
 * da data (não do cadastro atual); posição e preço do cadastro só servem pra
 * ordenar e mostrar o valor estimado - o valor gravado é calculado no banco. */
type ItemLista = {
  sku: string;
  nome: string;
  grupo: string;
  unidadeBase: string;
  posicao: number | null;
  precoUnitario: number | null;
};

/** O que fica guardado no navegador enquanto a contagem não é enviada. */
type RascunhoContagem = {
  valores: Record<string, string>;
  confirmados: Record<string, number>;
  customItens: ItemCustom[];
  motivoReenvio?: string;
  grupos?: string[];
  /** Versão do servidor em que este rascunho se apoia (04/12/2026). */
  versaoServidor?: number | null;
};

/** Leitura do rascunho no servidor ao abrir a data (04/12/2026). */
type LeituraServidor =
  | { ok: false }
  | { ok: true; rascunho: { dados: RascunhoContagemDados; atualizadoEm: string; versao: number } | null };

/** "12:50" a partir do ISO do servidor, no relógio do aparelho. */
function horaCurta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Linha fixa no cabeçalho da contagem: deixa claro que nada foi enviado e
 * onde o digitado está guardado. */
function textoSituacaoRascunho(situacao: SituacaoRascunhoServidor): { texto: string; falhou: boolean } {
  if (situacao.tipo === "conflito") {
    return {
      texto:
        "Outro aparelho gravou um rascunho desta data. O que está nesta tela continua guardado neste aparelho: pode terminar e enviar. Se quiser, baixe o CSV de backup.",
      falhou: true,
    };
  }
  if (situacao.tipo === "falhou") {
    return {
      texto: "NÃO enviada. Sem conexão com o servidor: o digitado está só neste aparelho. Tentando de novo sozinho.",
      falhou: true,
    };
  }
  if (situacao.tipo === "salvo") {
    const hora = horaCurta(situacao.em);
    return {
      texto: `NÃO enviada. Rascunho salvo no servidor${hora ? ` às ${hora}` : ""}: dá para continuar em qualquer aparelho. Só vale depois de Enviar Inventário.`,
      falhou: false,
    };
  }
  return { texto: "NÃO enviada. Só vale depois de Enviar Inventário.", falhou: false };
}

/** "The House Food & Fun" -> "the-house-food-fun", para nome de arquivo. */
function slugArquivo(nome: string): string {
  return (
    nome
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") || "unidade"
  );
}

/** Quantos nomes de itens faltando aparecem antes do "e mais N". */
const MAX_FALTANDO_VISIVEIS = 5;

function skuAvulso(nome: string): string {
  const slug = nome
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    // O código vai no limite de 80 caracteres da validação do envio: nome
    // longo fazia o setor inteiro ser recusado.
    .slice(0, 40);
  return `${PENDENTE_PREFIX}${slug}-${Date.now()}`;
}

function brl(n: number): string {
  return n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function isoParaBr(iso: string): string {
  const [a, m, d] = iso.split("-");
  return a && m && d ? `${d}/${m}/${a}` : "";
}

function hojeISO(): string {
  const h = new Date();
  return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, "0")}-${String(h.getDate()).padStart(2, "0")}`;
}

export function ContagemForm({
  userId,
  unidadeId,
  unidadeNome,
  produtos,
  setores = [],
  andamentoPorData = new Map(),
  modalidadePorData = new Map(),
  compacta = false,
  rascunhosPendentes = [],
  retomar = null,
  leituraFolha = false,
}: {
  /** Usuário e unidade da sessão: separam o rascunho guardado no navegador
   * (quem entra depois no mesmo aparelho não herda os números de outro). */
  userId: string;
  unidadeId: string;
  /** Nome da unidade (com a organização quando difere), usado no título e no arquivo do
   * "Baixar CSV". */
  unidadeNome: string;
  produtos: Produto[];
  /** Todos os setores da unidade, ativos e desativados. Sem nenhum ativo e
   * sem data por setor = fluxo antigo, com escopo por grupo de produto. */
  setores?: Setor[];
  /** Setores de cada data já aberta (dd/mm/aaaa): é essa lista, e não o
   * cadastro de hoje, que diz quem pode contar a data. */
  andamentoPorData?: Map<string, AndamentoSetor[]>;
  modalidadePorData?: Map<string, ModalidadeContagem>;
  /** Navegação V2 (piloto, 24/10/2026): cabeçalho e rodapé numa linha cada e item numa linha só,
   * para a lista ocupar a tela. Fora do piloto a tela segue como antes. */
  compacta?: boolean;
  /** Contagens começadas e NÃO enviadas (04/12/2026): as da pessoa, que ela
   * pode continuar ou descartar, e para Gestão/master as da equipe. */
  rascunhosPendentes?: RascunhoPendente[];
  /** Vindo do aviso do topo ("Continuar contagem"): já abre esta data. */
  retomar?: { dataISO: string; setorChave: string } | null;
  /** "Ler folha": foto da folha preenchida à mão (só unidade liberada). */
  leituraFolha?: boolean;
}) {
  const [tela, setTela] = useState<"data" | "aviso" | "inventario">("data");
  // Rodapé compacto: a lista do que falta, o motivo de reenvio e o CSV ficam num painel que abre.
  const [detalheAberto, setDetalheAberto] = useState(false);
  const [dataISO, setDataISO] = useState(hojeISO());
  const dataBr = isoParaBr(dataISO);
  const modalidadeDaData = modalidadePorData.get(dataBr);
  const andamentoDaData = andamentoPorData.get(dataBr) ?? [];
  // Data já aberta por setor: os setores do snapshot, mesmo os desativados
  // depois (ainda precisam fechar a data). Data nova: só os ativos.
  const setoresDaData: Setor[] =
    andamentoDaData.length > 0
      ? andamentoDaData.map(
          (s) =>
            setores.find((setor) => setor.id === s.setorId) ?? {
              id: s.setorId,
              nome: s.setorNome,
              ordem: 0,
              ativo: false,
              produtos: 0,
            },
        )
      : modalidadeDaData === "setor"
        ? []
        : setores.filter((setor) => setor.ativo);
  const usaSetor = modalidadeDaData === "setor" || setores.some((setor) => setor.ativo);
  const [grupos, setGrupos] = useState<string[]>([]);
  const [setorId, setSetorId] = useState("");
  // Lista congelada do setor na data, devolvida pelo "Iniciar contagem".
  const [escopoItens, setEscopoItens] = useState<ItemDoSnapshot[] | null>(null);
  const [jaConcluido, setJaConcluido] = useState(false);
  const [motivoReenvio, setMotivoReenvio] = useState("");
  // Versão do setor vista na abertura: o banco recusa o envio se outra pessoa
  // enviou o mesmo setor depois disso.
  const [versaoSetor, setVersaoSetor] = useState(0);
  const [abrindo, setAbrindo] = useState(false);
  const [customItens, setCustomItens] = useState<ItemCustom[]>([]);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [confirmados, setConfirmados] = useState<Record<string, number>>({});
  const [addNome, setAddNome] = useState("");
  const [addUnidade, setAddUnidade] = useState("UN");
  // Busca na lista (26/10/2026): só decide o que aparece. Valores e
  // confirmados ficam nos estados acima, pelo SKU, e não mudam com ela.
  const [busca, setBusca] = useState("");
  const addNomeRef = useRef<HTMLInputElement>(null);
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [avisoRascunho, setAvisoRascunho] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  const produtoPorSku = new Map(produtos.map((p) => [p.sku, p]));
  // Com setor, quem manda é o snapshot da data: nem a designação de agora,
  // nem o grupo, nem o `ativo` atual do cadastro. Produto desativado depois da
  // abertura continua na lista daquela data.
  const listaBase: ItemLista[] =
    escopoItens !== null
      ? escopoItens.map((item) => {
          const produto = produtoPorSku.get(item.sku);
          return {
            sku: item.sku,
            nome: item.nome,
            grupo: item.grupo,
            unidadeBase: item.unidadeBase,
            posicao: produto?.posicao ?? null,
            precoUnitario: produto?.precoUnitario ?? null,
          };
        })
      : produtos
          .filter((p) => p.ativo)
          .filter((p) => (usaSetor ? true : grupos.length === 0 || grupos.includes(p.grupo)))
          .map((p) => ({
            sku: p.sku,
            nome: p.nome,
            grupo: p.grupo,
            unidadeBase: p.unidadeBase,
            posicao: p.posicao,
            precoUnitario: p.precoUnitario,
          }));
  const ativos = [...listaBase]
    .sort((a, b) => {
      // Posição é a ordem física de caminhada da contagem - cruza grupo (um
      // item de Hortifrúti que fisicamente fica entre dois de Congelados
      // aparece entre eles, não puxado pra uma seção à parte). Só cai pro
      // agrupamento por grupo quando nenhum dos dois tem posição definida
      // ainda (produto novo, por exemplo).
      if (a.posicao !== null && b.posicao !== null) return a.posicao - b.posicao;
      if (a.posicao !== null) return -1;
      if (b.posicao !== null) return 1;
      const gA = GRUPO_ORDEM.indexOf(a.grupo);
      const gB = GRUPO_ORDEM.indexOf(b.grupo);
      if (gA !== gB) return (gA === -1 ? 999 : gA) - (gB === -1 ? 999 : gB);
      return a.nome.localeCompare(b.nome, "pt-BR");
    });
  const comPosicao = ativos.filter((p) => p.posicao !== null);
  const semPosicao = ativos.filter((p) => p.posicao === null);
  const gruposPresentes = gruposDosSemPosicao(semPosicao);
  const todos = [...ativos, ...customItens];
  const buscando = busca.trim() !== "";
  const comPosicaoVisiveis = filtrarPorNomeOuSku(comPosicao, busca);
  const semPosicaoVisiveis = filtrarPorNomeOuSku(semPosicao, busca);
  const customVisiveis = filtrarPorNomeOuSku(customItens, busca);
  const totalVisiveis = comPosicaoVisiveis.length + semPosicaoVisiveis.length + customVisiveis.length;
  const totalItens = todos.length;
  const confirmadosCount = todos.filter((i) => confirmados[i.sku] !== undefined).length;
  const pct = totalItens > 0 ? (confirmadosCount / totalItens) * 100 : 0;
  const tudoConfirmado = totalItens > 0 && confirmadosCount === totalItens;
  // O que ainda bloqueia o envio, pelo nome - "faltam 3" sozinho não ajuda a
  // achar o item numa lista longa.
  const faltando = todos.filter((i) => confirmados[i.sku] === undefined);
  const faltandoTexto =
    faltando.length === 0
      ? ""
      : faltando
          .slice(0, MAX_FALTANDO_VISIVEIS)
          .map((i) => i.nome)
          .join(", ") +
        (faltando.length > MAX_FALTANDO_VISIVEIS
          ? ` e mais ${faltando.length - MAX_FALTANDO_VISIVEIS}`
          : "");

  const totalMonetario = todos.reduce((soma, item) => {
    const qty = confirmados[item.sku];
    if (qty === undefined || item.precoUnitario === null) return soma;
    return soma + qty * item.precoUnitario;
  }, 0);

  const [ano, mesNum] = dataISO.split("-");
  const mesDisplay = dataISO ? `${MESES[Number(mesNum) - 1]} ${ano}` : "";
  const setorEscolhido = setoresDaData.find((setor) => setor.id === setorId);
  const escopoLabel = usaSetor
    ? `Setor ${setorEscolhido?.nome ?? ""}`
    : grupos.length === 0
      ? "Contagem completa"
      : grupos.map(nomeGrupo).join(", ");

  const { ativar, desativar } = useGuardaContagem();

  // Enquanto o inventário está em andamento, o progresso só existe aqui na
  // memória - sair sem avisar (clicando em outra aba, por exemplo) perde
  // tudo. A guarda intercepta qualquer navegação nesse período.
  useEffect(() => {
    if (tela === "inventario" && !enviado) ativar();
    else desativar();
    return () => desativar();
  }, [tela, enviado, ativar, desativar]);

  // Rascunho por usuário, unidade, data e setor: o que foi digitado
  // sobrevive a um recarregar da página (F5) ou a uma falha no envio. Some
  // depois do envio, e quando a lista fica toda vazia de novo.
  const chaveAtual = chaveRascunho("contagem", userId, unidadeId, dataISO, usaSetor ? setorId : "sem-setor");

  // ── Rascunho no servidor (04/12/2026) ───────────────────────────────
  // Retomada em qualquer aparelho e aviso de contagem NÃO enviada. Itens do
  // rascunho fora da lista que está na tela ficam guardados à parte e vão
  // junto, intactos (abrir com outro escopo nunca encolhe o rascunho).
  const [foraDaLista, setForaDaLista] = useState<{
    valores: Record<string, string>;
    confirmados: Record<string, number>;
  }>({ valores: {}, confirmados: {} });
  // Ponto de partida da gravação no servidor: só existe depois de ler o
  // servidor e restaurar. Sem ele nada sobe (um aparelho vazio, com a leitura
  // falhando, apagaria o rascunho bom de outro).
  const [baseServidor, setBaseServidor] = useState<BaseRascunhoServidor | null>(null);
  const [leituraFalhou, setLeituraFalhou] = useState(false);
  const [conflitoLeitura, setConflitoLeitura] = useState(false);
  const versaoLocalRestaurada = useRef<number | null>(null);
  const setorChaveAtual = usaSetor ? setorId : SETOR_SEM_SETOR;

  function montarDados(entrada: {
    valores: Record<string, string>;
    confirmados: Record<string, number>;
    customItens: ItemCustom[];
    motivoReenvio: string;
    foraDaLista: { valores: Record<string, string>; confirmados: Record<string, number> };
  }): RascunhoContagemDados {
    return montarDadosServidor({ ...entrada, grupos: usaSetor ? null : grupos });
  }

  const dadosServidor = useMemo<RascunhoContagemDados>(
    () =>
      montarDadosServidor({
        valores,
        confirmados,
        customItens,
        motivoReenvio,
        grupos: usaSetor ? null : grupos,
        foraDaLista,
      }),
    [valores, confirmados, customItens, motivoReenvio, usaSetor, grupos, foraDaLista],
  );
  const { situacao: situacaoServidor, versao: versaoServidor } = useRascunhoServidor({
    // Pausa durante o envio para não recriar o rascunho que o envio apaga.
    ativo: tela === "inventario" && !enviado && !isPending,
    base: baseServidor,
    dataISO,
    setorChave: setorChaveAtual,
    setorNome: usaSetor ? setorEscolhido?.nome : undefined,
    totalItens,
    dados: dadosServidor,
  });
  const linhaSituacao = textoSituacaoRascunho(
    conflitoLeitura
      ? { tipo: "conflito" }
      : tela === "inventario" && leituraFalhou && !baseServidor
        ? { tipo: "falhou" }
        : situacaoServidor,
  );

  function guardarRascunhoAgora(): boolean {
    const temAlgo =
      Object.values(valores).some((v) => v.trim() !== "") ||
      Object.keys(confirmados).length > 0 ||
      customItens.length > 0 ||
      Object.keys(foraDaLista.confirmados).length > 0 ||
      Object.keys(foraDaLista.valores).length > 0;
    if (!temAlgo) {
      limparRascunho(chaveAtual);
      return false;
    }
    // Guarda junto a versão do servidor em que este rascunho se apoia: é ela,
    // e não o relógio do aparelho, que decide qual rascunho vale ao reabrir.
    return salvarRascunho<RascunhoContagem>(chaveAtual, {
      valores: { ...foraDaLista.valores, ...valores },
      confirmados: { ...foraDaLista.confirmados, ...confirmados },
      customItens,
      motivoReenvio,
      grupos,
      versaoServidor: baseServidor ? versaoServidor : versaoLocalRestaurada.current,
    });
  }

  useEffect(() => {
    if (tela !== "inventario" || enviado) return;
    guardarRascunhoAgora();
    // guardarRascunhoAgora só lê os valores listados abaixo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tela, enviado, chaveAtual, valores, confirmados, customItens, motivoReenvio, versaoServidor, foraDaLista]);

  /** Recupera o rascunho desta unidade/data/setor (deste aparelho ou do
   * servidor, pela regra de `escolherRascunho`) e marca o ponto de partida da
   * gravação no servidor. Só os itens da lista aparecem; o resto fica guardado. */
  function restaurarRascunho(skusDaLista: string[], leitura: LeituraServidor) {
    const local = lerRascunho<RascunhoContagem>(chaveAtual);
    const escolha = escolherRascunho(local, leitura.ok ? { ok: true, servidor: leitura.rascunho } : { ok: false });
    const doServidor = leitura.ok ? leitura.rascunho : null;
    versaoLocalRestaurada.current = typeof local?.versaoServidor === "number" ? local.versaoServidor : null;
    if (escolha.descartarLocal) limparRascunho(chaveAtual);

    const rascunho: (RascunhoContagem & { salvoEm: string }) | null =
      escolha.usar === "local"
        ? local
        : escolha.usar === "servidor" && doServidor
          ? {
              ...doServidor.dados,
              customItens: (doServidor.dados.customItens ?? []).map((c) => ({
                ...c,
                grupo: "CUSTOM",
                precoUnitario: null,
              })),
              salvoEm: doServidor.atualizadoEm,
            }
          : null;

    // Ponto de partida no servidor: a versão que está lá. Se o que vai para a
    // tela é igual ao do servidor, nada é regravado até a pessoa mexer.
    const marcarBase = (dados: RascunhoContagemDados) => {
      if (!leitura.ok) {
        setBaseServidor(null);
        setLeituraFalhou(true);
        return;
      }
      setLeituraFalhou(false);
      setBaseServidor({
        versao: doServidor?.versao ?? null,
        // Só o que veio do servidor parte igual a ele. O do aparelho sobe já,
        // mesmo sem a pessoa mexer (o caso do X-Tudo: estava só no celular).
        assinatura: escolha.usar === "local" ? "" : assinaturaRascunho(dados),
      });
    };

    if (!rascunho) {
      marcarBase(montarDados({ valores, confirmados, customItens, motivoReenvio, foraDaLista }));
      return;
    }
    const avulsos = Array.isArray(rascunho.customItens)
      ? rascunho.customItens.filter(
          (c) =>
            c &&
            typeof c.sku === "string" &&
            c.sku.startsWith(PENDENTE_PREFIX) &&
            typeof c.nome === "string" &&
            typeof c.unidadeBase === "string",
        ).map((c) => ({ ...c, grupo: "CUSTOM", precoUnitario: null as null }))
      : [];
    const validos = new Set([...skusDaLista, ...avulsos.map((c) => c.sku)]);
    const novosValores: Record<string, string> = {};
    const novosConfirmados: Record<string, number> = {};
    const fora = { valores: {} as Record<string, string>, confirmados: {} as Record<string, number> };
    for (const [sku, v] of Object.entries(rascunho.valores ?? {})) {
      if (typeof v !== "string") continue;
      if (validos.has(sku)) novosValores[sku] = v;
      else if (v.trim() !== "") fora.valores[sku] = v.trim().slice(0, 30);
    }
    for (const [sku, q] of Object.entries(rascunho.confirmados ?? {})) {
      if (typeof q !== "number" || !Number.isFinite(q) || q < 0) continue;
      if (validos.has(sku)) novosConfirmados[sku] = q;
      else fora.confirmados[sku] = q;
    }
    const motivo = typeof rascunho.motivoReenvio === "string" ? rascunho.motivoReenvio : motivoReenvio;
    const recuperados = new Set([
      ...Object.keys(novosValores).filter((sku) => novosValores[sku].trim() !== ""),
      ...Object.keys(novosConfirmados),
    ]).size;

    setValores(novosValores);
    setConfirmados(novosConfirmados);
    setCustomItens(avulsos);
    setForaDaLista(fora);
    setMotivoReenvio(motivo);
    marcarBase(
      montarDados({
        valores: novosValores,
        confirmados: novosConfirmados,
        customItens: avulsos,
        motivoReenvio: motivo,
        foraDaLista: fora,
      }),
    );
    if (recuperados === 0 && avulsos.length === 0) return;
    const quando = quandoFoiSalvo(rascunho.salvoEm);
    setAvisoRascunho(
      `Recuperamos ${recuperados} ${recuperados === 1 ? "item digitado" : "itens digitados"}` +
        (escolha.usar === "servidor" ? " do rascunho salvo no servidor" : " neste aparelho") +
        (quando ? ` em ${quando}` : "") +
        ". Esta contagem ainda NÃO foi enviada: confira e continue de onde parou.",
    );
  }

  /** Leitura falhou ao abrir: tenta de novo quando a internet volta e a cada
   * 30 s. Servidor vazio, ou na mesma versão de onde este aparelho partiu,
   * libera a gravação; outra versão lá vira conflito (recarregar resolve). */
  useEffect(() => {
    if (tela !== "inventario" || enviado || baseServidor || !leituraFalhou || conflitoLeitura) return;
    let vivo = true;
    async function tentarDeNovo() {
      try {
        const lido = await lerRascunhoContagemAction(dataISO, setorChaveAtual);
        if (!vivo || "erro" in lido) return;
        const noServidor = lido.rascunho;
        // Servidor vazio e este aparelho já tinha subido: foi enviada ou descartada
        // em outro lugar, não pode voltar.
        const foiEmbora = !noServidor && versaoLocalRestaurada.current !== null;
        if (!foiEmbora && (!noServidor || noServidor.versao === versaoLocalRestaurada.current)) {
          setLeituraFalhou(false);
          setBaseServidor({ versao: noServidor?.versao ?? null, assinatura: "" });
        } else {
          setConflitoLeitura(true);
        }
      } catch {
        // Continua sem conexão: tenta na próxima.
      }
    }
    window.addEventListener("online", tentarDeNovo);
    const id = window.setInterval(tentarDeNovo, 30_000);
    return () => {
      vivo = false;
      window.removeEventListener("online", tentarDeNovo);
      window.clearInterval(id);
    };
  }, [tela, enviado, baseServidor, leituraFalhou, conflitoLeitura, dataISO, setorChaveAtual]);

  useEffect(() => {
    function focarPrimeiroPendente() {
      // Item escondido pela busca não tem campo na tela: vai pro primeiro visível.
      for (const item of todos) {
        if (confirmados[item.sku] === undefined) {
          const el = inputRefs.current.get(item.sku);
          if (!el) continue;
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          setTimeout(() => el.focus(), 250);
          break;
        }
      }
    }
    window.addEventListener(EVENTO_CONTINUAR_CONTAGEM, focarPrimeiroPendente);
    return () => window.removeEventListener(EVENTO_CONTINUAR_CONTAGEM, focarPrimeiroPendente);
  }, [todos, confirmados]);

  /** Rascunho do servidor desta data e setor. Sem conexão, segue só com o
   * do aparelho: a contagem nunca trava por causa do rascunho. */
  async function buscarRascunhoServidor(setorChave: string): Promise<LeituraServidor> {
    try {
      const lido = await lerRascunhoContagemAction(dataISO, setorChave);
      return "erro" in lido ? { ok: false } : { ok: true, rascunho: lido.rascunho };
    } catch {
      return { ok: false };
    }
  }

  function confirmarData() {
    if (!dataISO) return;
    if (!usaSetor) {
      setErro(null);
      setAbrindo(true);
      startTransition(async () => {
        try {
          const doServidor = await buscarRascunhoServidor(SETOR_SEM_SETOR);
          restaurarRascunho(ativos.map((p) => p.sku), doServidor);
          setTela("aviso");
        } finally {
          setAbrindo(false);
        }
      });
      return;
    }
    if (!setorId) return;

    // É este clique que cria a contagem e congela o escopo. A lista que a
    // pessoa vai contar já vem de lá.
    setErro(null);
    setAbrindo(true);
    startTransition(async () => {
      try {
        const aberta = await abrirContagemAction(dataISO, setorId);
        if ("erro" in aberta) {
          setErro(aberta.erro);
          return;
        }
        if (aberta.itens.length === 0) {
          setErro(
            "Esse setor não tem nenhum produto nesta data. Os produtos designados depois da " +
              "abertura da data entram na próxima contagem.",
          );
          return;
        }
        setEscopoItens(aberta.itens);
        setJaConcluido(aberta.jaConcluido);
        setVersaoSetor(aberta.versao);
        restaurarRascunho(aberta.itens.map((item) => item.sku), await buscarRascunhoServidor(setorId));
        setTela("aviso");
      } catch (falha) {
        setErro(mensagemFalhaChamada(falha, "Não deu pra abrir a contagem agora. Tenta de novo em instantes."));
      } finally {
        setAbrindo(false);
      }
    });
  }

  // ── Contagens NÃO enviadas (04/12/2026) ──────────────────────────────
  const [pendentes, setPendentes] = useState<RascunhoPendente[]>(rascunhosPendentes);
  // Lista nova do servidor (depois de enviar ou descartar): vale a nova.
  const [pendentesDaProp, setPendentesDaProp] = useState(rascunhosPendentes);
  if (pendentesDaProp !== rascunhosPendentes) {
    setPendentesDaProp(rascunhosPendentes);
    setPendentes(rascunhosPendentes);
  }
  const [abrirAoRetomar, setAbrirAoRetomar] = useState(false);

  /** "Continuar": escolhe a data (e o setor, ou os grupos do fluxo antigo)
   * do rascunho e abre a contagem, que recupera o digitado. */
  function continuarRascunho(alvo: { dataISO: string; setorChave: string }) {
    setErro(null);
    setDataISO(alvo.dataISO);
    if (alvo.setorChave !== SETOR_SEM_SETOR) {
      setSetorId(alvo.setorChave);
      setAbrirAoRetomar(true);
      return;
    }
    setAbrindo(true);
    startTransition(async () => {
      try {
        const lido = await lerRascunhoContagemAction(alvo.dataISO, alvo.setorChave);
        const gruposDoRascunho = "erro" in lido ? undefined : lido.rascunho?.dados.grupos;
        setGrupos(Array.isArray(gruposDoRascunho) ? gruposDoRascunho : []);
        setAbrirAoRetomar(true);
      } catch {
        setAbrirAoRetomar(true);
      } finally {
        setAbrindo(false);
      }
    });
  }

  // Abre depois de a data, o setor e os grupos já estarem na tela.
  useEffect(() => {
    if (!abrirAoRetomar) return;
    const id = window.setTimeout(() => {
      setAbrirAoRetomar(false);
      confirmarData();
    }, 0);
    return () => window.clearTimeout(id);
    // confirmarData lê o estado já atualizado desta renderização.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirAoRetomar]);

  // Vindo do aviso do topo do app: abre direto a contagem pendente.
  useEffect(() => {
    if (!retomar) return;
    // Tira o ?retomar= do endereço: recarregar depois do envio não reabre a data.
    window.history.replaceState(window.history.state, "", "/estoque/contagem");
    const id = window.setTimeout(() => continuarRascunho(retomar), 0);
    return () => window.clearTimeout(id);
    // Só na entrada da tela.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function descartarPendente(alvo: RascunhoPendente) {
    const segue = window.confirm(
      `Descartar a contagem de ${isoParaBr(alvo.dataISO)} que NÃO foi enviada? ` +
        "Os números digitados somem deste aparelho e do servidor. Isso não tem volta.",
    );
    if (!segue) return;
    setErro(null);
    startTransition(async () => {
      try {
        const resultado = await descartarRascunhoContagemAction(alvo.dataISO, alvo.setorChave);
        if ("erro" in resultado) {
          setErro(resultado.erro);
          return;
        }
        limparRascunho(chaveRascunho("contagem", userId, unidadeId, alvo.dataISO, alvo.setorChave));
        setPendentes((lista) =>
          lista.filter((r) => !(r.meu && r.dataISO === alvo.dataISO && r.setorChave === alvo.setorChave)),
        );
      } catch (falha) {
        setErro(mensagemFalhaChamada(falha, "Não deu pra descartar agora. Tenta de novo em instantes."));
      }
    });
  }

  function alternarGrupo(codigo: string) {
    setGrupos((g) => (g.includes(codigo) ? g.filter((c) => c !== codigo) : [...g, codigo]));
  }

  function focarProximo(skuAtual: string) {
    const idx = todos.findIndex((i) => i.sku === skuAtual);
    for (let j = idx + 1; j < todos.length; j++) {
      if (confirmados[todos[j].sku] === undefined) {
        const el = inputRefs.current.get(todos[j].sku);
        if (!el) continue;
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(() => el.focus(), 250);
        break;
      }
    }
  }

  function confirmarItem(sku: string) {
    const qty = quantidadeDigitada(valores[sku] ?? "");
    if (qty === null) {
      const el = inputRefs.current.get(sku);
      el?.focus();
      return;
    }
    setConfirmados((c) => ({ ...c, [sku]: qty }));
    setValores((v) => ({ ...v, [sku]: String(qty) }));
    focarProximo(sku);
  }

  function editarItem(sku: string) {
    setConfirmados((c) => {
      const novo = { ...c };
      delete novo[sku];
      return novo;
    });
    setTimeout(() => {
      const el = inputRefs.current.get(sku);
      if (!el) return;
      el.focus();
      // Cursor no final do valor, nada selecionado - reabrir um item já
      // confirmado é sempre continuar de onde parou (completar/apagar),
      // nunca substituir do zero. `.select()` deixava o cursor no início em
      // alguns celulares, exigindo um toque a mais só pra editar.
      const posicao = el.value.length;
      el.setSelectionRange(posicao, posicao);
    }, 0);
  }

  // Só confirma quem realmente tem valor digitado - item vazio (o "0" que
  // aparece é só placeholder, nunca um valor de verdade) fica de fora e
  // continua bloqueando o envio até a pessoa preencher, do jeito que já é
  // hoje pro Enviar Inventário.
  const pendentesComValor = todos.filter(
    (item) => confirmados[item.sku] === undefined && (valores[item.sku] ?? "").trim() !== ""
  );

  // Vale para a contagem inteira (`todos`), nunca só para o que a busca mostra.
  function confirmarTodosPreenchidos() {
    const { confirmados: novosConfirmados, valores: novosValores } = confirmarPreenchidos(
      todos,
      valores,
      confirmados,
    );
    if (Object.keys(novosConfirmados).length === 0) return;
    setConfirmados((c) => ({ ...c, ...novosConfirmados }));
    setValores((v) => ({ ...v, ...novosValores }));

    // Leva pro primeiro item que continua vazio - é exatamente o que falta
    // preencher pra liberar o envio.
    setTimeout(() => {
      for (const item of todos) {
        if (novosConfirmados[item.sku] !== undefined) continue;
        if (confirmados[item.sku] !== undefined) continue;
        const el = inputRefs.current.get(item.sku);
        if (!el) continue;
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(() => el.focus(), 250);
        break;
      }
    }, 50);
  }

  function adicionarItemAvulso() {
    const nome = addNome.trim();
    if (!nome) return;
    const sku = skuAvulso(nome);
    setCustomItens((c) => [
      ...c,
      { sku, nome, grupo: "CUSTOM", unidadeBase: addUnidade.trim() || "UN", precoUnitario: null },
    ]);
    setAddNome("");
    setAddUnidade("UN");
    setTimeout(() => {
      const el = inputRefs.current.get(sku);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus();
    }, 50);
  }

  function handleEnviar() {
    if (!tudoConfirmado) {
      setErro(`Faltam ${faltando.length} ${faltando.length === 1 ? "item" : "itens"}: ${faltandoTexto}.`);
      return;
    }
    setErro(null);

    const linhasCadastradas = ativos.map((p) => ({
      sku: p.sku,
      quantidade: confirmados[p.sku],
    }));
    const linhasAvulsas = customItens.map((c) => ({
      sku: c.sku,
      quantidade: confirmados[c.sku],
      nomeAvulso: c.nome,
      unidadeAvulso: c.unidadeBase,
    }));

    const linhas = [...linhasCadastradas, ...linhasAvulsas];

    if (usaSetor && jaConcluido && motivoReenvio.trim().length < 3) {
      setErro("Este setor já foi enviado nesta data. Informe o motivo do reenvio.");
      return;
    }

    if (usaSetor && jaConcluido) {
      const segue = window.confirm(
        `Já existe uma contagem do ${setorEscolhido?.nome ?? "setor"} nesta data. ` +
          "Este envio substituirá a contagem anterior do setor.",
      );
      if (!segue) return;
    }

    // Grava e confere o rascunho agora: a mensagem de falha só promete que
    // os números estão guardados se a gravação foi confirmada.
    const guardado = guardarRascunhoAgora();

    startTransition(async () => {
      try {
        if (usaSetor) {
          const resultado = await registrarContagemSetorAction(
            dataISO,
            setorId,
            linhas,
            versaoSetor,
            jaConcluido ? motivoReenvio.trim() : undefined,
          );
          if ("erro" in resultado) {
            setErro(resultado.erro);
            return;
          }
          setVersaoSetor(resultado.versao);
        } else {
          const resultado = await registrarContagemAction(linhas, dataISO);
          if ("erro" in resultado) {
            setErro(resultado.erro);
            return;
          }
        }
        limparRascunho(chaveAtual);
        setEnviado(true);
      } catch (falha) {
        setErro(
          mensagemFalhaChamada(
            falha,
            guardado
              ? "Não deu pra registrar agora. Seus números estão guardados neste aparelho: tenta de novo em instantes."
              : "Não deu pra registrar agora e este aparelho não conseguiu guardar os números. " +
                  "Toque em Baixar CSV (backup) antes de recarregar a página e tente de novo em instantes.",
            {
              guardado,
              semGuarda:
                "O app foi atualizado e este aparelho não conseguiu guardar os números. Toque em " +
                "Baixar CSV (backup) antes de recarregar a página (Cmd+R no Mac, F5 no Windows), depois envie de novo.",
            },
          ),
        );
      }
    });
  }

  function handleWhatsApp() {
    const texto = encodeURIComponent(
      `Oi Vinícius, já fiz o inventário de ${mesDisplay} e enviei para a planilha!`
    );
    window.open(`https://wa.me/${WHATSAPP_VINICIUS}?text=${texto}`, "_blank");
  }

  function handleCSV() {
    const [a, m, d] = dataISO.split("-");
    const dataFmt = `${d}/${m}/${a}`;
    const linhas = ["Data;Mês;SKU;Grupo;Nome;Unidade Base;Quantidade;Preço Unitário;Total"];
    todos.forEach((item) => {
      const qty = confirmados[item.sku];
      const preco = item.precoUnitario !== null ? item.precoUnitario.toFixed(2).replace(".", ",") : "a calcular";
      const total = qty !== undefined && item.precoUnitario !== null
        ? (qty * item.precoUnitario).toFixed(2).replace(".", ",")
        : "";
      linhas.push(
        linhaCsv([dataFmt, mesDisplay, item.sku, nomeGrupo(item.grupo), item.nome, item.unidadeBase, String(qty ?? "").replace(".", ","), preco, total])
      );
    });
    const csv = "﻿" + linhas.join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    baixarArquivo(blob, `inventario-${slugArquivo(unidadeNome)}-${dataISO}.csv`);
  }

  // Aviso de saída pede o backup: baixa o CSV do que está na tela agora.
  const baixarCsvRef = useRef<() => void>(() => {});
  useEffect(() => {
    baixarCsvRef.current = handleCSV;
  });
  useEffect(() => {
    const ouvir = () => baixarCsvRef.current();
    window.addEventListener(EVENTO_BAIXAR_CSV_CONTAGEM, ouvir);
    return () => window.removeEventListener(EVENTO_BAIXAR_CSV_CONTAGEM, ouvir);
  }, []);

  // ── TELA 1: DATA ──────────────────────────────────────────────────────
  // `data-sem-tour` (telas 1 e 2): o tour do primeiro acesso não abre no começo
  // da contagem, sem mudar o visual (o `data-modo-foco` esconderia a barra).
  if (tela === "data") {
    return (
      <div className="mx-auto max-w-md pb-10 text-center" data-sem-tour>
        <h1 className="font-display text-2xl font-bold text-azul-noite">Contagem de Estoque</h1>
        <p className="mt-1 text-sm text-cinza-medio">Informe a data da contagem para começar.</p>
        {/* Vídeo da contagem (26/10/2026): o (?) do cabeçalho só reabre o tour, então fica aqui. */}
        <LinkVideoContagem />
        {pendentes.length > 0 && (
          <div
            role="status"
            className="mt-6 rounded-xl border border-vermelho/40 bg-vermelho/5 p-4 text-left"
            data-contagens-nao-enviadas
          >
            <div className="text-[11px] font-bold uppercase tracking-wide text-vermelho">
              {pendentes.length === 1 ? "Contagem NÃO enviada" : "Contagens NÃO enviadas"}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-cinza">
              Começada e não enviada ainda não entra no estoque. Continue (em qualquer aparelho) e toque
              em Enviar Inventário no fim.
            </p>
            <ul className="mt-3 flex flex-col gap-2.5">
              {pendentes.map((r) => (
                <li
                  key={`${r.meu ? "meu" : r.autorNome}-${r.dataISO}-${r.setorChave}`}
                  className="rounded-lg border border-cinza-claro bg-branco px-3 py-2.5"
                >
                  <p className="text-sm font-semibold text-azul-noite">{textoRascunhoPendente(r)}</p>
                  {r.meu ? (
                    <div className="mt-2 flex gap-2">
                      {/* Começada num modo (com ou sem setor) que a unidade já não usa: só descartar. */}
                      {(r.setorChave === SETOR_SEM_SETOR) === !usaSetor ? (
                      <button
                        type="button"
                        onClick={() => continuarRascunho(r)}
                        disabled={abrindo || isPending}
                        className="min-h-11 flex-1 rounded-lg bg-ambar px-3 text-sm font-bold text-azul-noite disabled:opacity-50"
                      >
                        Continuar contagem
                      </button>
                      ) : (
                        <p className="flex-1 text-xs text-cinza-medio">
                          Começada antes da mudança no jeito de contar desta unidade: descarte e conte de novo.
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => descartarPendente(r)}
                        disabled={abrindo || isPending}
                        className="min-h-11 rounded-lg border border-cinza-claro px-3 text-xs font-semibold text-cinza-medio hover:bg-off-white disabled:opacity-50"
                      >
                        Descartar
                      </button>
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-cinza-medio">Só quem começou consegue continuar e enviar.</p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-6 rounded-xl border border-cinza-claro bg-branco p-5 text-left">
          <label className="mb-2 block text-[10px] font-bold uppercase tracking-wide text-cinza-medio">
            Data da contagem
          </label>
          <input
            type="date"
            value={dataISO}
            onChange={(e) => {
              setDataISO(e.target.value);
              // Outra data pode ter outra lista de setores.
              setSetorId("");
            }}
            className="w-full border-none bg-transparent text-xl font-bold text-cinza outline-none"
          />
        </div>
        {usaSetor && (
          <div className="mt-4 rounded-xl border border-cinza-claro bg-branco p-5 text-left">
            <label className="mb-2 block text-[10px] font-bold uppercase tracking-wide text-cinza-medio">
              Qual setor você vai contar?
            </label>
            <div className="flex flex-wrap gap-1.5">
              {setoresDaData.map((setor) => (
                <button
                  key={setor.id}
                  type="button"
                  onClick={() => setSetorId(setor.id)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                    setorId === setor.id
                      ? "border-azul-noite bg-azul-noite text-branco"
                      : "border-cinza-claro text-cinza-medio hover:border-azul-noite"
                  }`}
                >
                  {setor.nome}
                  {!setor.ativo && " (desativado)"}
                </button>
              ))}
            </div>
            {setoresDaData.length === 0 && (
              <p className="mt-2 text-xs text-vermelho">
                {modalidadeDaData === "setor"
                  ? "Esta data foi aberta sem nenhum setor na lista. Escolha outra data."
                  : "Nenhum setor ativo. Cadastre ou reative um setor para contar."}
              </p>
            )}
            <p className="mt-2 text-xs text-cinza-medio">
              Você conta só a lista do seu setor. Item que existe em mais de um setor é somado
              depois, na conferência.
            </p>
          </div>
        )}
        {!usaSetor && (
        <div className="mt-4 rounded-xl border border-cinza-claro bg-branco p-5 text-left">
          <label className="mb-2 block text-[10px] font-bold uppercase tracking-wide text-cinza-medio">
            O que vamos contar hoje?
          </label>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setGrupos([])}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                grupos.length === 0
                  ? "border-azul-noite bg-azul-noite text-branco"
                  : "border-cinza-claro text-cinza-medio hover:border-azul-noite"
              }`}
            >
              Contagem completa
            </button>
            {GRUPO_OPCOES.map((g) => (
              <button
                key={g.codigo}
                type="button"
                onClick={() => alternarGrupo(g.codigo)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                  grupos.includes(g.codigo)
                    ? "border-ambar bg-ambar/10 text-ambar"
                    : "border-cinza-claro text-cinza-medio hover:border-ambar"
                }`}
              >
                {g.descricao}
              </button>
            ))}
          </div>
          {grupos.length > 0 && (
            <p className="mt-2 text-xs text-cinza-medio">
              Só os grupos marcados entram nessa contagem - o resto do cadastro fica de fora.
            </p>
          )}
        </div>
        )}
        {erro && <p className="mt-3 text-sm text-vermelho">{erro}</p>}
        <button
          onClick={confirmarData}
          disabled={
            !dataISO || abrindo || (usaSetor ? !setorId : ativos.length === 0)
          }
          className="mt-6 w-full rounded-lg bg-ambar px-4 py-3.5 text-sm font-bold text-azul-noite disabled:opacity-40"
        >
          {abrindo ? "Abrindo..." : usaSetor ? "Iniciar contagem" : "Confirmar data"}
        </button>
        {!usaSetor && ativos.length === 0 && (
          <p className="mt-2 text-xs text-vermelho">Nenhum produto ativo nesse grupo.</p>
        )}
      </div>
    );
  }

  // Folha em branco para contar no papel (15/12/2026): fora da vista, só aparece
  // na impressão. Vai a lista inteira, mesmo com a busca filtrando a tela.
  const secoesFolha = montarSecoesFolha({ comPosicao, semPosicao, avulsos: customItens });
  const folha = (
    <FolhaContagem
      unidadeNome={unidadeNome}
      lista={escopoLabel}
      dataBr={dataBr}
      secoes={secoesFolha}
    />
  );

  /** Quantidades lidas da foto: entram como digitadas, sem confirmar. A janela da
   * leitura cobre a tela, então os campos não mudam enquanto ela trabalha. */
  function aplicarFolhaLida(lidos: ItemLido[]) {
    const { novos, diferentes } = aplicarLeitura(lidos, valores, confirmados);
    setValores((v) => ({ ...v, ...novos }));
    return { preenchidos: Object.keys(novos).length, diferentes };
  }

  // ── TELA 2: AVISO ─────────────────────────────────────────────────────
  if (tela === "aviso") {
    return (
      <div className="mx-auto max-w-md pb-10" data-sem-tour>
        {folha}
        <h1 data-titulo-proprio className="font-display text-2xl font-bold text-azul-noite">Inventário {unidadeNome}</h1>
        <p className="mt-1 text-sm text-cinza-medio capitalize">
          {mesDisplay} · {escopoLabel}
        </p>
        <div className="mt-6 rounded-xl border border-ambar/60 bg-ambar/10 p-5">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-ambar">
            Atenção antes de começar
          </div>
          <p className="mb-3 text-sm leading-relaxed text-cinza">
            Registre sempre a <strong>quantidade na unidade base</strong> do produto, independente de
            como ele veio embalado:
          </p>
          <ul className="flex flex-col gap-1.5">
            {[
              "1 fardo de Coca-Cola com 12 unidades → coloque 12",
              "1 pacote de pão com 8 unidades → coloque 8",
              "1 caixa com 75 hambúrgueres → coloque 75",
              "1 pacote de 2 kg de bacon → coloque 2",
              "Produto não tem em estoque → coloque 0",
            ].map((linha) => (
              <li key={linha} className="pl-4 text-sm leading-relaxed text-cinza relative before:absolute before:left-0 before:content-['→'] before:text-ambar">
                {linha}
              </li>
            ))}
          </ul>
        </div>
        {avisoRascunho && (
          <p className="mt-4 rounded-lg border border-azul-petroleo/30 bg-off-white px-3 py-2.5 text-sm text-cinza">
            {avisoRascunho}
          </p>
        )}
        <button
          onClick={() => setTela("inventario")}
          className="mt-6 w-full rounded-lg bg-ambar px-4 py-3.5 text-sm font-bold text-azul-noite"
        >
          Entendido, iniciar contagem
        </button>
        <BotaoImprimirLista className="mt-3 min-h-11 w-full rounded-lg border border-azul-petroleo px-4 text-sm font-semibold text-azul-petroleo hover:bg-azul-petroleo/10" />
      </div>
    );
  }

  // ── TELA 3: INVENTÁRIO ───────────────────────────────────────────────
  // `data-modo-foco`: a barra inferior da Navegação V2 some, o rodapé fixo é desta tela.
  // Lista de itens: a mesma nas duas versões da tela (padrão e compacta do piloto).
  /** Atalho do "sem resultado": leva o termo buscado para o "Item não
   * encontrado na lista?", que já existia, e põe o foco no nome. */
  function levarParaItemNaoEncontrado() {
    setAddNome(busca.trim());
    setTimeout(() => {
      const el = addNomeRef.current;
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus();
    }, 50);
  }

  // Campo de busca dentro do cabeçalho fixo da tela: continua à mão ao rolar.
  // Mesmo visual do "Filtrar menus" da Navegação V2 (fundo azul-noite).
  function renderBusca() {
    return (
      <div className="mt-2">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <IconeNavegacao
              nome="buscar"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50"
            />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && busca) {
                  e.stopPropagation();
                  setBusca("");
                }
              }}
              placeholder="Buscar item por nome ou SKU"
              aria-label="Buscar item da contagem por nome ou SKU"
              autoComplete="off"
              spellCheck={false}
              className="min-h-10 w-full rounded-lg border border-white/15 bg-white/5 py-1.5 pl-9 pr-10 text-base text-branco placeholder:text-white/45 focus:border-ambar focus:outline-none focus-visible:ring-1 focus-visible:ring-ambar"
            />
            {buscando && (
              <button
                type="button"
                onClick={() => setBusca("")}
                aria-label="Limpar busca e mostrar todos os itens"
                title="Limpar busca e mostrar todos os itens"
                className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-white/60 hover:bg-white/10 hover:text-branco focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ambar"
              >
                <IconeNavegacao nome="fechar" className="h-4 w-4" />
              </button>
            )}
          </div>
          <BotaoImprimirLista
            curto
            className="min-h-10 shrink-0 rounded-lg border border-white/25 px-3 text-sm font-semibold text-branco hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ambar"
          />
        </div>
        {leituraFolha && !enviado && (
          <LerFolha
            itens={secoesFolha.flatMap((secao) => secao.itens)}
            dataBr={dataBr}
            aplicar={aplicarFolhaLida}
            className="mt-2 min-h-10 w-full rounded-lg border border-white/25 px-3 text-sm font-semibold text-branco hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ambar"
          />
        )}
        {buscando && (
          <p className="mt-1 text-[11px] leading-snug text-cinza-claro">
            Mostrando {totalVisiveis} de {totalItens} {totalItens === 1 ? "item" : "itens"}. O que você
            digitou nos outros continua guardado, e Confirmar e Enviar valem para a contagem inteira.
          </p>
        )}
      </div>
    );
  }

  function renderLista() {
    return (
        <div className="mt-2 flex flex-col gap-4">
          {buscando && totalVisiveis === 0 && (
            <div className="rounded-lg border border-cinza-claro bg-branco px-4 py-4 text-sm text-cinza">
              <p>Nenhum item com &quot;{busca.trim()}&quot; nesta contagem.</p>
              <button
                type="button"
                onClick={levarParaItemNaoEncontrado}
                className="mt-3 min-h-11 w-full rounded-md bg-azul-noite px-4 py-2.5 text-sm font-bold text-off-white hover:bg-azul-petroleo"
              >
                Adicionar &quot;{busca.trim()}&quot; como item não encontrado
              </button>
            </div>
          )}

          {comPosicaoVisiveis.length > 0 && (
            <div className="overflow-hidden rounded-lg border border-cinza-claro bg-branco">
              <div className="flex items-center justify-between bg-azul-petroleo px-4 py-2 text-[10px] font-bold uppercase tracking-wide text-off-white">
                <span>Ordem de contagem</span>
                <span className="font-normal text-cinza-claro">
                  {comPosicaoVisiveis.length} {comPosicaoVisiveis.length === 1 ? "item" : "itens"}
                </span>
              </div>
              <div className="divide-y divide-cinza-claro">
                {comPosicaoVisiveis.map((p) => (
                  <ItemRow
                    key={p.sku}
                    sku={p.sku}
                    nome={p.nome}
                    unidadeBase={p.unidadeBase}
                    precoUnitario={p.precoUnitario}
                    valor={valores[p.sku] ?? ""}
                    confirmado={confirmados[p.sku]}
                    onChangeValor={(v) => setValores((s) => ({ ...s, [p.sku]: v }))}
                    onConfirmar={() => confirmarItem(p.sku)}
                    onEditar={() => editarItem(p.sku)}
                    compacta={compacta}
                    registerRef={(el) => {
                      if (el) inputRefs.current.set(p.sku, el);
                      else inputRefs.current.delete(p.sku);
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {gruposPresentes.map((g) => {
            const itens = semPosicaoVisiveis.filter((p) => p.grupo === g);
            if (itens.length === 0) return null;
            return (
              <div key={g} className="overflow-hidden rounded-lg border border-cinza-claro bg-branco">
                <div className="flex items-center justify-between bg-azul-petroleo px-4 py-2 text-[10px] font-bold uppercase tracking-wide text-off-white">
                  <span>
                    {nomeGrupo(g)} <span className="font-normal normal-case opacity-70">(sem posição)</span>
                  </span>
                  <span className="font-normal text-cinza-claro">
                    {itens.length} {itens.length === 1 ? "item" : "itens"}
                  </span>
                </div>
                <div className="divide-y divide-cinza-claro">
                  {itens.map((p) => (
                    <ItemRow
                      key={p.sku}
                      sku={p.sku}
                      nome={p.nome}
                      unidadeBase={p.unidadeBase}
                      precoUnitario={p.precoUnitario}
                      valor={valores[p.sku] ?? ""}
                      confirmado={confirmados[p.sku]}
                      onChangeValor={(v) => setValores((s) => ({ ...s, [p.sku]: v }))}
                      onConfirmar={() => confirmarItem(p.sku)}
                      onEditar={() => editarItem(p.sku)}
                      compacta={compacta}
                    registerRef={(el) => {
                        if (el) inputRefs.current.set(p.sku, el);
                        else inputRefs.current.delete(p.sku);
                      }}
                    />
                  ))}
                </div>
              </div>
            );
          })}

          {customVisiveis.length > 0 && (
            <div className="overflow-hidden rounded-lg border border-cinza-claro bg-branco">
              <div className="bg-azul-noite px-4 py-2 text-[10px] font-bold uppercase tracking-wide text-off-white">
                Itens Adicionados
              </div>
              <div className="divide-y divide-cinza-claro">
                {customVisiveis.map((c) => (
                  <ItemRow
                    key={c.sku}
                    sku={c.sku}
                    nome={c.nome}
                    unidadeBase={c.unidadeBase}
                    precoUnitario={c.precoUnitario}
                    valor={valores[c.sku] ?? ""}
                    confirmado={confirmados[c.sku]}
                    onChangeValor={(v) => setValores((s) => ({ ...s, [c.sku]: v }))}
                    onConfirmar={() => confirmarItem(c.sku)}
                    onEditar={() => editarItem(c.sku)}
                    compacta={compacta}
                    registerRef={(el) => {
                      if (el) inputRefs.current.set(c.sku, el);
                      else inputRefs.current.delete(c.sku);
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          <div className="rounded-lg border-2 border-cinza-claro bg-branco">
            <div className="border-b border-cinza-claro bg-off-white px-4 py-2 text-[10px] font-bold uppercase tracking-wide text-cinza-medio">
              Item não encontrado na lista? Adicione abaixo
            </div>
            <div className="flex flex-col gap-2 p-3.5">
              <div className="flex gap-2">
                <input
                  ref={addNomeRef}
                  type="text"
                  placeholder="Nome do produto"
                  value={addNome}
                  onChange={(e) => setAddNome(e.target.value)}
                  className="min-w-0 flex-1 rounded-md border border-cinza-claro px-3 py-2 text-sm focus:border-ambar focus:outline-none"
                />
                <select
                  value={addUnidade}
                  onChange={(e) => setAddUnidade(e.target.value)}
                  className="w-20 rounded-md border border-cinza-claro px-2 py-2 text-sm font-semibold focus:border-ambar focus:outline-none"
                >
                  <option>UN</option>
                  <option>KG</option>
                  <option>LT</option>
                </select>
              </div>
              <button
                onClick={adicionarItemAvulso}
                className="w-full rounded-md bg-azul-noite px-4 py-2.5 text-sm font-bold text-off-white hover:bg-azul-petroleo"
              >
                + Adicionar item
              </button>
            </div>
          </div>
        </div>
    );
  }

  // Versão compacta (piloto da Navegação V2): cabeçalho e rodapé de uma linha, para a lista
  // ocupar a tela. O que é secundário (o que falta, motivo de reenvio, CSV) abre sob demanda.
  function renderCompacta() {
    const faltam = totalItens - confirmadosCount;
    const temDetalhe = (!enviado && faltando.length > 0) || (usaSetor && jaConcluido && tudoConfirmado && !enviado);
    return (
      <div className="pb-24" data-modo-foco>
        {folha}
        <div className="sticky top-0 z-10 -mx-3 bg-azul-noite px-3 pb-1.5 pt-2 sm:-mx-6 sm:px-6">
          <div className="flex items-center gap-2">
            {/* O clique passa pela GuardaContagem, que avisa se houver contagem em andamento. */}
            <Link
              href="/painel"
              aria-label="Sair da contagem"
              title="Sair da contagem"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 text-lg text-branco hover:bg-white/20"
            >
              ‹
            </Link>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold text-off-white">Inventário {unidadeNome}</div>
              <div className="truncate text-[11px] capitalize text-cinza-claro">
                {mesDisplay} · {escopoLabel}
              </div>
            </div>
            <div className="shrink-0 text-right text-xs font-bold text-ambar">
              {confirmadosCount}/{totalItens}
            </div>
          </div>
          <div className="mt-1.5 h-[3px] overflow-hidden rounded bg-azul-petroleo">
            <div className="h-full rounded bg-ambar transition-all" style={{ width: `${pct}%` }} />
          </div>
          {!enviado && (
            <p
              role="status"
              data-situacao-rascunho
              className={`mt-1 text-[11px] font-semibold leading-snug ${linhaSituacao.falhou ? "text-red-300" : "text-ambar"}`}
            >
              {linhaSituacao.texto}
            </p>
          )}
          {renderBusca()}
        </div>

        {renderLista()}

        <div className="fixed bottom-0 left-0 right-0 z-20 bg-azul-noite px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2">
          <div className="mx-auto max-w-3xl">
            {detalheAberto && temDetalhe && (
              <div className="mb-2 max-h-[40vh] space-y-2 overflow-y-auto border-b border-white/10 pb-2 text-[12px] text-cinza-claro">
                {!enviado && faltando.length > 0 && <p>Falta: {faltandoTexto}</p>}
                {usaSetor && jaConcluido && tudoConfirmado && !enviado && (
                  <label className="block">
                    Motivo do reenvio (este setor já foi enviado nesta data)
                    <input
                      type="text"
                      value={motivoReenvio}
                      maxLength={300}
                      onChange={(e) => setMotivoReenvio(e.target.value)}
                      placeholder="Ex.: esqueci a câmara fria"
                      className="mt-1 w-full rounded-md border border-cinza-claro bg-branco px-3 py-2 text-base text-cinza"
                    />
                  </label>
                )}
              </div>
            )}
            {/* Backup sempre à mão (X-Tudo, 06/12: a contagem não subia e o CSV ficava escondido no detalhe). */}
            {!enviado && confirmadosCount > 0 && (
              <button
                onClick={handleCSV}
                className="mb-1.5 block w-full rounded-lg border border-azul-petroleo px-3 py-1.5 text-xs font-semibold text-cinza-claro hover:bg-azul-petroleo"
              >
                Baixar CSV (backup da contagem)
              </button>
            )}
            {erro && <div className="mb-1.5 text-center text-[11px] text-red-300">{erro}</div>}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDetalheAberto((a) => !a)}
                disabled={!temDetalhe}
                aria-expanded={detalheAberto}
                className="min-w-0 flex-1 text-left disabled:cursor-default"
              >
                <div className="font-display text-base font-bold leading-tight text-ambar">R$ {brl(totalMonetario)}</div>
                <div className="truncate text-[11px] text-cinza-claro">
                  {enviado
                    ? "Inventário enviado"
                    : tudoConfirmado
                      ? "Tudo confirmado"
                      : `${faltam} ${faltam === 1 ? "falta" : "faltam"}`}
                  {temDetalhe && <span className="ml-1">{detalheAberto ? "▾" : "▸"}</span>}
                </div>
              </button>
              {!tudoConfirmado && pendentesComValor.length > 0 && (
                <button
                  onClick={confirmarTodosPreenchidos}
                  title="Confirma todo item com quantidade digitada, inclusive os que a busca esconde"
                  className="min-h-11 shrink-0 rounded-lg border border-ambar bg-ambar/10 px-3 text-sm font-bold text-ambar hover:bg-ambar/20"
                >
                  Confirmar preenchidos ({pendentesComValor.length})
                </button>
              )}
              {tudoConfirmado && !enviado && (
                <button
                  onClick={handleEnviar}
                  disabled={isPending}
                  className="min-h-11 shrink-0 rounded-lg bg-ambar px-4 text-sm font-extrabold text-azul-noite disabled:opacity-60"
                >
                  {isPending ? "Enviando..." : "Enviar inventário"}
                </button>
              )}
              {enviado && (
                <button
                  onClick={handleWhatsApp}
                  className="min-h-11 shrink-0 rounded-lg bg-azul-petroleo px-3 text-sm font-bold text-off-white hover:bg-[#24506e]"
                >
                  Avisar Vinícius
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (compacta) return renderCompacta();

  return (
    <div className="pb-40" data-modo-foco>
      {folha}
      <div className="sticky top-0 z-10 -mx-3 rounded-t-lg bg-azul-noite px-3 py-3 sm:-mx-6 sm:px-6">
        <div className="text-[9px] font-bold uppercase tracking-widest text-ambar">
          Zatti Consultoria · M.E.G.A.
        </div>
        <div className="font-display text-base font-bold text-off-white">Inventário {unidadeNome}</div>
        <div className="text-[11px] text-cinza-claro capitalize">
          {mesDisplay} · {escopoLabel}
        </div>
        <div className="mt-2 h-[3px] overflow-hidden rounded bg-azul-petroleo">
          <div className="h-full rounded bg-ambar transition-all" style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-1 text-right text-[10px] text-cinza-claro">
          {confirmadosCount} de {totalItens} itens confirmados
        </div>
        {!enviado && (
          <p
            role="status"
            data-situacao-rascunho
            className={`mt-1 text-[11px] font-semibold leading-snug ${linhaSituacao.falhou ? "text-red-300" : "text-ambar"}`}
          >
            {linhaSituacao.texto}
          </p>
        )}
        {renderBusca()}
      </div>

      <div className="mt-3 rounded-lg border border-ambar/40 bg-ambar/10 px-3 py-2.5 text-xs leading-relaxed text-cinza sm:hidden">
        <span className="font-bold text-azul-noite">Tela estreita?</span>{" "}
        Recolha o menu pela seta lateral para ver melhor os nomes. Se preferir, gire o celular.
      </div>

      {renderLista()}

      <div className="fixed bottom-0 left-0 right-0 z-20 bg-azul-noite p-3">
        <div className="mx-auto max-w-3xl">
          <div className="mb-2 flex items-center justify-between">
            <div className="text-[10px] font-bold uppercase tracking-wide text-cinza-claro">
              Total do inventário
            </div>
            <div className="font-display text-xl font-bold text-ambar">R$ {brl(totalMonetario)}</div>
          </div>
          <div className="mb-2 text-center text-[11px] text-cinza-claro">
            {enviado
              ? "Inventário gravado na planilha."
              : tudoConfirmado
                ? "Todos os itens confirmados. Pronto para enviar."
                : `${totalItens - confirmadosCount} ${totalItens - confirmadosCount === 1 ? "item" : "itens"} ainda não confirmado${totalItens - confirmadosCount === 1 ? "" : "s"}`}
          </div>
          {!enviado && faltando.length > 0 && (
            <div className="mb-2 text-center text-[11px] text-cinza-claro">
              Falta: {faltandoTexto}
            </div>
          )}
          {erro && <div className="mb-2 text-center text-[11px] text-red-300">{erro}</div>}

          {!tudoConfirmado && pendentesComValor.length > 0 && (
            <button
              onClick={confirmarTodosPreenchidos}
              className="mb-2 block w-full rounded-lg border border-ambar bg-ambar/10 px-4 py-3 text-sm font-bold text-ambar hover:bg-ambar/20"
            >
              {buscando ? "Confirmar preenchidos de toda a contagem" : "Confirmar preenchidos"} ({pendentesComValor.length})
            </button>
          )}

          {usaSetor && jaConcluido && tudoConfirmado && !enviado && (
            <label className="mb-2 block text-left text-[11px] text-cinza-claro">
              Motivo do reenvio (este setor já foi enviado nesta data)
              <input
                type="text"
                value={motivoReenvio}
                maxLength={300}
                onChange={(e) => setMotivoReenvio(e.target.value)}
                placeholder="Ex.: esqueci a câmara fria"
                className="mt-1 w-full rounded-md border border-cinza-claro bg-branco px-3 py-2 text-sm text-cinza"
              />
            </label>
          )}

          {tudoConfirmado && !enviado && (
            <button
              onClick={handleEnviar}
              disabled={isPending}
              className="block w-full rounded-lg bg-ambar px-4 py-3.5 text-sm font-extrabold text-azul-noite disabled:opacity-60"
            >
              {isPending ? "Enviando..." : "Enviar Inventário"}
            </button>
          )}

          {enviado && (
            <button
              onClick={handleWhatsApp}
              className="mt-1 block w-full rounded-lg bg-azul-petroleo px-4 py-3 text-sm font-bold text-off-white hover:bg-[#24506e]"
            >
              Avisar Vinícius pelo WhatsApp
            </button>
          )}

          {confirmadosCount > 0 && (
            <button
              onClick={handleCSV}
              className="mt-2 block w-full rounded-lg border border-azul-petroleo px-3 py-2 text-xs font-semibold text-cinza-claro hover:bg-azul-petroleo"
            >
              Baixar CSV (backup)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ItemRow({
  sku,
  nome,
  unidadeBase,
  precoUnitario,
  valor,
  confirmado,
  onChangeValor,
  onConfirmar,
  onEditar,
  registerRef,
  compacta = false,
}: {
  sku: string;
  nome: string;
  unidadeBase: string;
  precoUnitario: number | null;
  valor: string;
  confirmado: number | undefined;
  onChangeValor: (v: string) => void;
  onConfirmar: () => void;
  onEditar: () => void;
  registerRef: (el: HTMLInputElement | null) => void;
  /** Piloto: nome, quantidade e botão na mesma linha também no celular. */
  compacta?: boolean;
}) {
  const ok = confirmado !== undefined;
  const precoTxt = precoUnitario !== null ? `R$ ${brl(precoUnitario)}/${unidadeBase}` : "a calcular";
  // Na versão compacta o botão não estica: fica do tamanho do texto, ao lado do campo.
  const larguraBotao = compacta ? "flex-none px-3.5" : "flex-1 px-3 sm:flex-none";

  return (
    <div
      data-sku={sku}
      className={`flex ${
        compacta ? "flex-row items-center gap-2 px-3 py-2" : "flex-col items-stretch gap-2.5 px-3.5 py-3 sm:flex-row sm:items-center sm:gap-3"
      } ${ok ? "bg-ambar/10" : "bg-branco"}`}
    >
      <div className={`min-w-0 flex-1 ${compacta ? "" : "w-full"}`}>
        <div className={`break-words text-[15px] leading-snug ${ok ? "font-semibold text-azul-noite" : "font-medium text-cinza"}`}>
          {nome}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
          <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${ok ? "bg-ambar text-branco" : "bg-cinza-claro text-cinza-medio"}`}>
            {unidadeBase}
          </span>
          {ok && precoUnitario !== null ? (
            <>
              <span className="text-[11px] font-bold text-ambar">R$ {brl(confirmado * precoUnitario)}</span>
              <span className="text-[11px] text-cinza-medio">· {precoTxt}</span>
            </>
          ) : (
            <span className="text-[11px] text-cinza-medio">{precoTxt}</span>
          )}
        </div>
      </div>
      <div className={`flex shrink-0 items-center justify-end gap-2 ${compacta ? "" : "w-full sm:w-auto"}`}>
        {ok ? (
          <>
            <input
              type="text"
              value={confirmado}
              disabled
              aria-label={`Quantidade confirmada de ${nome}`}
              className="w-20 border-none bg-transparent text-right text-base font-bold text-ambar outline-none sm:w-16"
            />
            <button
              onClick={onEditar}
              className={`min-h-11 ${larguraBotao} rounded-md border border-cinza-claro py-2.5 text-xs font-semibold text-cinza-medio hover:bg-off-white sm:min-h-0`}
            >
              Editar
            </button>
          </>
        ) : (
          <>
            <input
              ref={registerRef}
              type="text"
              inputMode="decimal"
              placeholder="0"
              aria-label={`Quantidade de ${nome}`}
              value={valor}
              onChange={(e) => onChangeValor(e.target.value)}
              onFocus={(e) => {
                // Mesmo ajuste do botão Editar: tocar de volta num campo que
                // já tem valor digitado (sem ter confirmado ainda) deve
                // deixar o cursor no final, não no início.
                const el = e.currentTarget;
                const posicao = el.value.length;
                el.setSelectionRange(posicao, posicao);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onConfirmar();
                }
              }}
              className={`${compacta ? "w-16" : "w-20 sm:w-16"} rounded-md border border-cinza-claro px-2 py-2 text-right text-base font-bold text-cinza focus:border-ambar focus:outline-none`}
            />
            <button
              onClick={onConfirmar}
              className={`min-h-11 ${larguraBotao} rounded-md bg-ambar py-2.5 text-xs font-bold text-azul-noite hover:bg-[#b07720] sm:min-h-0`}
            >
              Confirmar
            </button>
          </>
        )}
      </div>
    </div>
  );
}
