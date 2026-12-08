import type { Arquetipo, Ocupante, OcupanteId } from "./tipos";

/** Quem ocupa as posições. A mesma inteligência pode ocupar várias. */
export const OCUPANTES: Record<OcupanteId, Ocupante> = {
  vinicius: {
    nome: "Vinícius Zanetti",
    tipo: "pessoa",
    descricao: "CEO e autoridade técnica em restaurantes. Define metas e decisões e guarda o Método M.E.G.A.: todo assunto de restaurante parte do conhecimento dele.",
  },
  vini: {
    nome: "Vini",
    tipo: "ia",
    descricao: "Segundinho. Recepção e chefe de operações: recebe os pedidos e encaminha para a sala certa.",
  },
  bia: {
    nome: "BIA",
    tipo: "ia",
    descricao: "Inteligência responsável pelo Jurídico.",
  },
  antonio: {
    nome: "Antonio",
    tipo: "ia",
    descricao: "Agente /antonio. Dono da Operação Zatti com o Grupo Silva e, como o Grupo Silva estrutura o comercial da Zatti, também do Comercial.",
  },
  afonso: {
    nome: "Afonso",
    tipo: "ia",
    descricao: "Agente /afonso. Responsável pela criação de conteúdo do Instagram @viniciusczanetti, pelo Método Afonso.",
  },
  flavio: { nome: "Flávio", tipo: "ia", descricao: "Direção de Vendas da Zatti. Apenas definido: funil e metas de aquisição, sem executor ainda." },
  alfredo: { nome: "Alfredo", tipo: "ia", descricao: "Marketing da Zatti, acima do Afonso e do Leandro. Apenas definido." },
  leandro: { nome: "Leandro", tipo: "ia", descricao: "Agente /leandro. Tráfego pago de lançamento dos produtos da Zatti (Expert iFood, Zatti Hub, consultoria). Não mexe nas contas da Horizzon." },
  fernanda: { nome: "Fernanda", tipo: "ia", descricao: "Agente /fernanda. Jornalista: matérias do blog do site para busca orgânica (SEO e respostas de IA)." },
  olie: { nome: "Olie", tipo: "ia", descricao: "Agente /olie. Editor de vídeo do conteúdo pessoal do @viniciusczanetti, abaixo do Afonso." },
  "marcos-eduardo": { nome: "Marcos Eduardo", tipo: "ia", descricao: "Direção de Produto e Tecnologia. Apenas definido: fila de construção, prioridade decidida por Vinícius." },
  anderson: { nome: "Anderson", tipo: "ia", descricao: "Programador do Zatti Hub, do Vini e dos apps de Vinícius: implementa, testa e publica." },
  erico: { nome: "Érico", tipo: "ia", descricao: "Produtos Digitais (livro, planilhas, Kiwify). Apenas definido." },
  helena: { nome: "Helena", tipo: "ia", descricao: "Agente /helena. Designer interna de páginas, sites e telas de app de todas as frentes; o Anderson implementa." },
  otavio: { nome: "Otávio", tipo: "ia", descricao: "Agente /otavio. Vigia dos apps (Hub, Vini, captura de NF-e, backup): acha o problema e abre o pedido para o Anderson." },
  "karol-diretoria": { nome: "Karol", tipo: "ia", descricao: "Direção Corporativa da Zatti. Apenas definido. Não confundir com a Karol dos Projetos da Karol (pessoa)." },
  "bruno-financeiro": { nome: "Bruno", tipo: "ia", descricao: "Financeiro da própria Zatti (caixa e resultado). Apenas definido. Não confundir com o Bruno do tráfego da Horizzon." },
  eliandro: { nome: "Eliandro", tipo: "ia", descricao: "Agente /eliandro. Financeiro interno: extratos, conciliação, consolidado bancário e DRE de todos os clientes com BPO financeiro." },
  dario: { nome: "Dario", tipo: "ia", descricao: "Agente /dario. Responsável pelo projeto da Dom Quixote (CS da DQ): sabe de tudo do cliente e prepara reunião e apresentação." },
  iara: { nome: "Iara", tipo: "ia", descricao: "Agente /iara. Responsável pelo projeto da Dona Ninguém (CS da DN)." },
  teodoro: { nome: "Teodoro", tipo: "ia", descricao: "Agente /teodoro. Responsável pelo projeto do Majestoso (CS do MJ)." },
  celso: { nome: "Celso", tipo: "ia", descricao: "Agente /celso. Responsável pelo projeto do X-Tudo Burger (CS do XT)." },
  nara: { nome: "Nara", tipo: "ia", descricao: "Agente /nara. Responsável pelo projeto da The House Food & Fun (CS da TH)." },
  "joao-barcelos": { nome: "João Barcelos", tipo: "ia", descricao: "Agente /joao-barcelos. Especialista em delivery (iFood e 99Food): leitura das plataformas com dono e rotina." },
  "bruno-trafego": { nome: "Bruno", tipo: "ia", descricao: "Agente /bruno. Gestor de tráfego sênior em food service da Horizzon: lê campanhas, acompanha clientes e monta o relatório mensal. Só leitura." },
  lauro: { nome: "Lauro", tipo: "ia", descricao: "Agente /lauro. Sabe de tudo da Verato Construtora (obras, financeiro, app, relatório, sócios) e toca o que Vinícius pedir." },
  bianca: { nome: "Bianca", tipo: "ia", descricao: "Agente /bianca. Projetos da Karol (Revivê e Laços em Vida): lê o grupo Projetos Karol, executa, publica e entrega à Karol." },
};

/** Arquétipos são só referência de estilo de atuação. Nenhuma dessas pessoas
 * tem vínculo, participação ou endosso da Zatti. A tela nunca usa foto, voz,
 * logotipo ou imagem delas e mostra o nome apenas como "inspirado em". */
export const ARQUETIPOS: Record<string, Arquetipo> = {
  "flavio-augusto": { nome: "Flávio Augusto" },
  "alfredo-soares": { nome: "Alfredo Soares" },
  "eliandro-prado": { nome: "Eliandro Prado" },
  "marcos-eduardo": { nome: "Marcos Eduardo" },
  "erico-rocha": { nome: "Érico Rocha" },
  "bruno-perini": { nome: "Bruno Perini" },
};

export const AVISO_ARQUETIPO =
  "Referência de estilo de atuação. Sem vínculo, participação ou endosso dessa pessoa com a Zatti.";
