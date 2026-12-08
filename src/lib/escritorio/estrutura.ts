import type { Posicao, Sala } from "./tipos";

/** Representação do organograma do Time de IA. A fonte oficial é
 * `_conhecimento/zatti/time-ia.md` no vault: mude lá primeiro e reflita aqui.
 * Posição nova também pede `responsabilidades.ts` e `estado.ts` - o teste
 * acusa o que faltar. */
export const SALAS: Sala[] = [
  { id: "ceo", nome: "Sala do CEO", empresa: "zatti", tipo: "ceo", grupo: "topo", resumo: "Metas, limites, decisões estratégicas e autoridade em restaurantes." },
  { id: "recepcao", nome: "Recepção do Vini", empresa: "zatti", tipo: "recepcao", grupo: "topo", resumo: "Porta de entrada. Todo pedido começa aqui e é encaminhado." },
  { id: "vendas", nome: "Diretoria de Vendas", empresa: "zatti", tipo: "diretoria", grupo: "empresa", resumo: "Atrair, gerar demanda e fechar novos clientes para a Zatti." },
  { id: "produto", nome: "Diretoria de Produto e Tecnologia", empresa: "zatti", tipo: "diretoria", grupo: "empresa", resumo: "Zatti Hub, produtos digitais, automações e dados da Zatti." },
  { id: "corporativa", nome: "Diretoria Corporativa", empresa: "zatti", tipo: "diretoria", grupo: "empresa", resumo: "Financeiro da Zatti, jurídico, processos e melhoria contínua." },
  { id: "clientes", nome: "Clientes Zatti", empresa: "zatti", tipo: "diretoria", grupo: "clientes", resumo: "Conhecimento de Vinícius e do Método M.E.G.A. aplicado aos restaurantes." },
  { id: "horizzon", nome: "Núcleo Estratégico Horizzon", empresa: "horizzon", tipo: "nucleo", grupo: "horizzon", resumo: "Operação da Horizzon Work, separada dos clientes da Zatti." },
  { id: "verato", nome: "Núcleo Verato", empresa: "verato", tipo: "nucleo", grupo: "verato", resumo: "Relatório semanal e efetivo das obras da Verato Construtora, separado da Zatti." },
  { id: "karol", nome: "Núcleo Projetos da Karol", empresa: "karol", tipo: "nucleo", grupo: "karol", resumo: "Revivê e Laços em Vida, empresa de Vinícius com a Karol, separada da Zatti." },
];

const vaga = (id: string, cargo: string, salaId: string, reportaA: string): Posicao => ({
  id, cargo, salaId, ocupanteId: null, arquetipoId: null, reportaA,
});

/** Área de restaurante: a autoridade técnica é sempre de Vinícius. */
const area = (id: string, cargo: string): Posicao => ({
  id, cargo, salaId: "clientes", ocupanteId: "vinicius", arquetipoId: null, reportaA: "autoridade-tecnica",
});

export const POSICOES: Posicao[] = [
  { id: "ceo", cargo: "CEO e autoridade em restaurantes", salaId: "ceo", ocupanteId: "vinicius", arquetipoId: null, reportaA: null, lider: true },
  { id: "chefe-operacoes", cargo: "Chefe de Operações", salaId: "recepcao", ocupanteId: "vini", arquetipoId: null, reportaA: "ceo", lider: true },

  { id: "dir-vendas", cargo: "Direção de Vendas", salaId: "vendas", ocupanteId: "flavio", arquetipoId: "flavio-augusto", reportaA: "chefe-operacoes", lider: true },
  { id: "marketing", cargo: "Marketing", salaId: "vendas", ocupanteId: "alfredo", arquetipoId: "alfredo-soares", reportaA: "dir-vendas" },
  { id: "conteudo", cargo: "Conteúdo", salaId: "vendas", ocupanteId: "afonso", arquetipoId: null, reportaA: "marketing" },
  { id: "comercial", cargo: "Comercial", salaId: "vendas", ocupanteId: "antonio", arquetipoId: null, reportaA: "dir-vendas" },
  { id: "trafego-lancamento", cargo: "Tráfego pago de lançamento", salaId: "vendas", ocupanteId: "leandro", arquetipoId: null, reportaA: "marketing" },
  { id: "blog", cargo: "Blog e SEO", salaId: "vendas", ocupanteId: "fernanda", arquetipoId: null, reportaA: "conteudo" },
  { id: "video", cargo: "Edição de vídeo", salaId: "vendas", ocupanteId: "olie", arquetipoId: null, reportaA: "conteudo" },

  { id: "dir-produto", cargo: "Direção de Produto e Tecnologia", salaId: "produto", ocupanteId: "marcos-eduardo", arquetipoId: "marcos-eduardo", reportaA: "chefe-operacoes", lider: true },
  { id: "zatti-hub", cargo: "Zatti Hub", salaId: "produto", ocupanteId: "anderson", arquetipoId: null, reportaA: "dir-produto" },
  { id: "produtos-digitais", cargo: "Produtos Digitais", salaId: "produto", ocupanteId: "erico", arquetipoId: "erico-rocha", reportaA: "dir-produto" },
  { id: "design", cargo: "Design de páginas, sites e telas", salaId: "produto", ocupanteId: "helena", arquetipoId: null, reportaA: "dir-produto" },
  { id: "vigia-apps", cargo: "Vigia dos apps", salaId: "produto", ocupanteId: "otavio", arquetipoId: null, reportaA: "dir-produto" },
  vaga("automacoes", "Automações", "produto", "dir-produto"),
  vaga("dados", "Dados e Inteligência", "produto", "dir-produto"),

  { id: "dir-corporativa", cargo: "Direção Corporativa", salaId: "corporativa", ocupanteId: "karol-diretoria", arquetipoId: null, reportaA: "chefe-operacoes", lider: true },
  { id: "financeiro-zatti", cargo: "Financeiro da Zatti", salaId: "corporativa", ocupanteId: "bruno-financeiro", arquetipoId: "bruno-perini", reportaA: "dir-corporativa" },
  { id: "juridico", cargo: "Jurídico", salaId: "corporativa", ocupanteId: "bia", arquetipoId: null, reportaA: "dir-corporativa" },
  vaga("processos", "Processos e Qualidade", "corporativa", "dir-corporativa"),
  vaga("melhoria-continua", "Melhoria Contínua", "corporativa", "dir-corporativa"),

  { id: "autoridade-tecnica", cargo: "Responsável técnico e guardião do M.E.G.A.", salaId: "clientes", ocupanteId: "vinicius", arquetipoId: null, reportaA: "ceo", lider: true },
  { id: "dir-clientes", cargo: "Diretor de Clientes", salaId: "clientes", ocupanteId: "vini", arquetipoId: null, reportaA: "chefe-operacoes", lider: true },
  { id: "implantacao", cargo: "Implantação", salaId: "clientes", ocupanteId: "vini", arquetipoId: null, reportaA: "dir-clientes" },
  { id: "sucesso-cliente", cargo: "Sucesso do Cliente", salaId: "clientes", ocupanteId: "vini", arquetipoId: null, reportaA: "dir-clientes" },
  { id: "comunicacao-operacional", cargo: "Comunicação operacional", salaId: "clientes", ocupanteId: "vini", arquetipoId: null, reportaA: "dir-clientes" },
  { id: "cs-dq", cargo: "Responsável pelo projeto Dom Quixote", salaId: "clientes", ocupanteId: "dario", arquetipoId: null, reportaA: "dir-clientes" },
  { id: "cs-dn", cargo: "Responsável pelo projeto Dona Ninguém", salaId: "clientes", ocupanteId: "iara", arquetipoId: null, reportaA: "dir-clientes" },
  { id: "cs-mj", cargo: "Responsável pelo projeto Majestoso", salaId: "clientes", ocupanteId: "teodoro", arquetipoId: null, reportaA: "dir-clientes" },
  { id: "cs-xt", cargo: "Responsável pelo projeto X-Tudo Burger", salaId: "clientes", ocupanteId: "celso", arquetipoId: null, reportaA: "dir-clientes" },
  { id: "cs-th", cargo: "Responsável pelo projeto The House", salaId: "clientes", ocupanteId: "nara", arquetipoId: null, reportaA: "dir-clientes" },
  area("diagnostico-mega", "Diagnóstico M.E.G.A."),
  area("bpo-financeiro", "Gestão financeira e BPO"),
  { id: "bpo-execucao", cargo: "Execução do BPO", salaId: "clientes", ocupanteId: "eliandro", arquetipoId: "eliandro-prado", reportaA: "bpo-financeiro" },
  area("cmv-estoque", "CMV, estoque e compras"),
  area("precificacao", "Precificação"),
  area("engenharia-cardapio", "Engenharia de cardápio"),
  area("vendas-restaurante", "Vendas do restaurante"),
  { id: "delivery", cargo: "Delivery (iFood e 99Food)", salaId: "clientes", ocupanteId: "joao-barcelos", arquetipoId: null, reportaA: "vendas-restaurante" },
  area("processos-operacao", "Processos e gestão da operação"),

  { id: "hzz-cmo", cargo: "CMO e responsável final", salaId: "horizzon", ocupanteId: "vinicius", arquetipoId: null, reportaA: null, lider: true },
  { id: "hzz-coordenacao", cargo: "Coordenação operacional", salaId: "horizzon", ocupanteId: "vini", arquetipoId: null, reportaA: "hzz-cmo" },
  { id: "hzz-trafego", cargo: "Tráfego pago food service", salaId: "horizzon", ocupanteId: "bruno-trafego", arquetipoId: null, reportaA: "hzz-coordenacao" },
  vaga("hzz-estrategia", "Estratégia dos clientes", "horizzon", "hzz-coordenacao"),
  vaga("hzz-reunioes", "Reuniões, atas e acompanhamento", "horizzon", "hzz-coordenacao"),
  vaga("hzz-relatorios", "Relatórios e desempenho", "horizzon", "hzz-coordenacao"),
  vaga("hzz-comercial", "Comercial e crescimento da Horizzon", "horizzon", "hzz-coordenacao"),
  vaga("hzz-entregas", "Controle de entregas do time", "horizzon", "hzz-coordenacao"),

  { id: "vrt-socio", cargo: "Sócio e responsável final", salaId: "verato", ocupanteId: "vinicius", arquetipoId: null, reportaA: null, lider: true },
  { id: "vrt-relatorios", cargo: "Relatório semanal de obra", salaId: "verato", ocupanteId: "vini", arquetipoId: null, reportaA: "vrt-socio" },
  { id: "vrt-agente", cargo: "Agente da Verato", salaId: "verato", ocupanteId: "lauro", arquetipoId: null, reportaA: "vrt-socio" },

  { id: "lv-socio", cargo: "Sócio e responsável", salaId: "karol", ocupanteId: "vinicius", arquetipoId: null, reportaA: null, lider: true },
  { id: "lv-projetos", cargo: "Projetos da Karol (Revivê e Laços em Vida)", salaId: "karol", ocupanteId: "bianca", arquetipoId: null, reportaA: "lv-socio" },
];
