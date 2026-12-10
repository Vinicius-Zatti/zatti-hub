import type { ItemNavegacao } from "./tipos";

// Menu da área do Vinícius (organização "Zatti HUB"), 08/12/2026: passa a usar a
// mesma Navegação V2 dos clientes (busca Ctrl+K, cabeçalho com abas do módulo,
// rodapé compacto). Pedido dele: "não tem busca, tive que ficar caçando o
// escritório, é uma bagunça esse menu". Regras desta versão:
// - nome único: o item e a página se chamam "Escritório" (antes "Time de IA");
// - três grupos por lógica (dia a dia, clientes, time e configuração);
// - todo módulo é link direto: as telas irmãs ficam nas abas do cabeçalho e na
//   busca, então o menu nunca abre sanfona e cabe sem rolagem em 1366x600;
// - as abas de cima mostram só as telas do módulo atual (fim da faixa que
//   repetia o menu lateral em outra ordem).
// Esconder é só UX: a barreira continua em `requireMaster()`/`requireEscritorio()`.

export const GRUPO_DIA_A_DIA = "Dia a dia";
export const GRUPO_CLIENTES = "Clientes e vendas";
export const GRUPO_TIME = "Time e configuração";

export function montarMenuAreaInterna(): ItemNavegacao[] {
  return [
    { grupo: GRUPO_DIA_A_DIA, label: "Início", href: "/inicio", icone: "painel", activePrefix: "/inicio", disabled: false },
    {
      grupo: GRUPO_DIA_A_DIA,
      label: "Agenda",
      href: "/agenda/painel",
      icone: "agenda",
      activePrefix: "/agenda",
      disabled: false,
      linkDireto: true,
      sections: [
        {
          label: "Agenda",
          items: [
            { label: "Painel do dia", href: "/agenda/painel" },
            { label: "Dia", href: "/agenda/dia" },
            { label: "Rotina da semana", href: "/agenda/semana" },
          ],
        },
      ],
    },
    { grupo: GRUPO_DIA_A_DIA, label: "Operação", href: "/escritorio/operacao", icone: "tarefas", activePrefix: "/escritorio/operacao", disabled: false },
    { grupo: GRUPO_DIA_A_DIA, label: "Atas", href: "/escritorio/atas", icone: "tarefas", activePrefix: "/escritorio/atas", disabled: false },
    {
      grupo: GRUPO_DIA_A_DIA,
      label: "Meu Tempo",
      href: "/meu-tempo/hoje",
      icone: "meuTempo",
      activePrefix: "/meu-tempo",
      disabled: false,
      linkDireto: true,
      sections: [
        {
          label: "Meu Tempo",
          items: [
            { label: "Hoje", href: "/meu-tempo/hoje" },
            { label: "Painel mensal", href: "/meu-tempo/painel" },
            { label: "Histórico", href: "/meu-tempo/historico" },
            { label: "Configurações", href: "/meu-tempo/configuracoes" },
          ],
        },
      ],
    },
    {
      grupo: GRUPO_CLIENTES,
      label: "Clientes",
      href: "/escritorio/clientes",
      icone: "organizacao",
      activePrefix: ["/escritorio/clientes", "/escritorio/canais"],
      disabled: false,
      linkDireto: true,
      sections: [
        {
          label: "Clientes",
          items: [
            { label: "Clientes", href: "/escritorio/clientes" },
            { label: "Canais", href: "/escritorio/canais" },
          ],
        },
      ],
    },
    {
      grupo: GRUPO_CLIENTES,
      label: "Comercial",
      href: "/escritorio/comercial",
      icone: "financeiro",
      activePrefix: "/escritorio/comercial",
      disabled: false,
      linkDireto: true,
      sections: [
        {
          label: "Comercial",
          items: [
            { label: "Funil", href: "/escritorio/comercial" },
            { label: "Prospecção fria", href: "/escritorio/comercial/prospeccao-fria" },
          ],
        },
      ],
    },
    {
      grupo: GRUPO_CLIENTES,
      label: "Conteúdo",
      href: "/escritorio/conteudo",
      icone: "marketing",
      activePrefix: ["/escritorio/conteudo", "/escritorio/instagram", "/escritorio/publicacoes", "/social"],
      disabled: false,
      linkDireto: true,
      // Área única (Vinícius, 08/12/2026): Conteúdo, Instagram e Social viram abas de
      // um módulo só; as telas do Social são a segunda linha de abas.
      sections: [
        { label: "Conteúdo", items: [{ label: "Conteúdo", href: "/escritorio/conteudo" }] },
        { label: "Instagram", items: [{ label: "Instagram", href: "/escritorio/instagram" }] },
        {
          label: "Social",
          items: [
            { label: "Dashboard", href: "/social/dashboard" },
            { label: "Calendário", href: "/social/calendario" },
            { label: "Publicações", href: "/social/publicacoes" },
            { label: "Perfis", href: "/social/perfis" },
            { label: "Analytics", href: "/social/analytics" },
            { label: "Configurações", href: "/social/configuracoes" },
          ],
        },
      ],
    },
    // "/escritorio" é prefixo dos outros módulos; o menu marca o prefixo mais longo.
    { grupo: GRUPO_TIME, label: "Escritório", href: "/escritorio", icone: "escritorio", activePrefix: "/escritorio", disabled: false },
    {
      grupo: GRUPO_TIME,
      label: "Acessos",
      href: "/acessos",
      icone: "acessos",
      activePrefix: "/acessos",
      disabled: false,
      linkDireto: true,
      sections: [
        {
          label: "Acessos",
          items: [
            { label: "Visão geral", href: "/acessos" },
            { label: "Novo cliente", href: "/acessos/novo-cliente" },
            { label: "Usuários", href: "/acessos/usuarios" },
          ],
        },
      ],
    },
  ];
}

/** Sinônimos da busca, por destino: o jeito como Vinícius fala de cada tela. */
export const SINONIMOS_AREA_INTERNA: Readonly<Record<string, string[]>> = {
  "/inicio": ["home", "painel", "resumo"],
  "/agenda/painel": ["hoje", "pendencias", "sql", "importacao sql", "o que fazer", "respostas"],
  "/agenda/dia": ["calendario", "reunioes do dia", "compromissos"],
  "/agenda/semana": ["rotina", "semana", "grade"],
  "/escritorio/operacao": ["whatsapp", "vini", "fila", "demandas", "alertas", "tarefas"],
  "/escritorio/atas": ["ata", "reuniao", "aprovar ata", "combinados"],
  "/meu-tempo/hoje": ["horas", "cronometro", "tempo", "foco"],
  "/escritorio/clientes": ["cliente", "carteira", "jornada", "mega", "reunioes", "documentos"],
  "/escritorio/canais": ["grupos", "whatsapp", "guarda arquivos", "le as mensagens", "conversas", "contatos"],
  "/escritorio/comercial": ["crm", "leads", "vendas", "funil", "pipeline"],
  "/escritorio/comercial/prospeccao-fria": ["prospeccao", "sdr", "lojas", "abordagem"],
  "/escritorio/conteudo": ["posts", "carrossel", "videos", "afonso", "pauta"],
  "/escritorio/instagram": ["seguidores", "perfil", "metricas"],
  "/social/dashboard": ["social", "redes sociais", "facebook", "tiktok", "youtube"],
  "/social/calendario": ["agendar post", "calendario editorial", "programar"],
  "/social/publicacoes": ["posts publicados", "fila de publicacao"],
  "/social/analytics": ["alcance", "engajamento", "relatorio de redes"],
  "/escritorio": [
    "time de ia",
    "agentes",
    "equipe",
    "organograma",
    "salas",
    "escritorio virtual",
    "financeiro",
    "bpo",
    "eliandro",
  ],
  "/acessos": ["usuarios", "login", "senha", "permissoes", "organizacoes"],
  "/acessos/novo-cliente": ["cadastrar cliente", "onboarding", "nova organizacao"],
  "/acessos/usuarios": ["convidar", "pessoas", "acesso"],
};

/** Barra inferior do celular na área do Vinícius: os quatro destinos do dia a dia. */
export const ATALHOS_AREA_INTERNA: readonly string[] = ["Início", "Agenda", "Operação", "Clientes"];

export function escolherAtalhosAreaInterna(menu: ItemNavegacao[]): ItemNavegacao[] {
  return ATALHOS_AREA_INTERNA.map((label) => menu.find((item) => item.label === label && !item.disabled))
    .filter((item): item is ItemNavegacao => Boolean(item))
    .map(({ label, href, icone, activePrefix }) => ({ label, href, icone, activePrefix, disabled: false }));
}
