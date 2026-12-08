import type { EstadoPosicao } from "./tipos";

/** Estado operacional registrado à mão. Não é tempo real: nada aqui vem de
 * integração. Quem atualiza (Vini ou sessão autorizada) muda este arquivo e a
 * data abaixo. Regra: nível só sobe com evidência escrita (skill, serviço ou
 * arquivo que existe), e situação "aguardando"/"com problema" exige motivo. */
export const ESTADO_ATUALIZADO_EM = "2026-12-08";

const definido = (): EstadoPosicao => ({ nivel: "definido", situacao: "disponivel", entregas: [], alertas: [] });
const pessoa = (): EstadoPosicao => ({ nivel: null, situacao: "disponivel", entregas: [], alertas: [] });
/** Agente com comando próprio no Cérebro do Gestor: processo disponível, com o comando como evidência. */
const comando = (cmd: string): EstadoPosicao => ({
  nivel: "processo", situacao: "disponivel", evidencia: `Comando ${cmd} no Cérebro do Gestor.`, entregas: [], alertas: [],
});
const vaga = (): EstadoPosicao => ({ nivel: null, situacao: "vaga", entregas: [], alertas: [] });

export const ESTADO: Record<string, EstadoPosicao> = {
  ceo: pessoa(),
  "chefe-operacoes": {
    nivel: "operacional", situacao: "disponivel",
    evidencia: "Serviço vini no Railway (lembretes, WhatsApp e módulos cs-* por cliente) e Agenda diária.",
    entregas: [], alertas: [],
  },

  "dir-vendas": definido(),
  marketing: definido(),
  conteudo: {
    nivel: "processo", situacao: "disponivel",
    evidencia: "Comando /afonso: vini-estrategista, vini-diretor-criativo, vini-redator e vini-editor, com o Método Afonso.",
    entregas: [], alertas: [],
  },
  comercial: {
    nivel: "processo", situacao: "disponivel",
    evidencia: "Comandos pesquisar-prospecto e gerar-proposta.",
    entregas: [], alertas: [],
  },

  "autoridade-tecnica": pessoa(),
  "dir-clientes": {
    nivel: "processo", situacao: "disponivel",
    evidencia: "Módulos cs-* por cliente no Vini; Gestão de Clientes (Escritório > Clientes) implementada localmente em 24/09, ainda não publicada.",
    entregas: [], alertas: ["Padrão de time de agentes por cliente com prazo vencido em 31/07, sem nova data."],
  },
  implantacao: {
    nivel: "processo", situacao: "disponivel",
    evidencia: "Onboarding e carga de dados no Zatti Hub feitos em sessão, sem agente próprio.",
    entregas: [{ data: "2026-09-23", descricao: "Ajustes de dados da The House no Zatti Hub (produtos, contagem, mínimo e fornecedores)." }],
    alertas: [],
  },
  "sucesso-cliente": definido(),
  "comunicacao-operacional": {
    nivel: "processo", situacao: "disponivel",
    evidencia: "Serviço vini: links 30 min antes, confirmação 24h antes e repasse de respostas (cs-the-house).",
    entregas: [], alertas: [],
  },
  "diagnostico-mega": pessoa(),
  "bpo-financeiro": pessoa(),
  "bpo-execucao": {
    nivel: "processo", situacao: "disponivel",
    evidencia: "Comando /eliandro (desde 03/12/2026) com as skills dre-* e consulta-extrato; importa e concilia no Financeiro do Hub pela própria conta de agente.",
    entregas: [], alertas: [],
  },
  "cmv-estoque": pessoa(),
  precificacao: pessoa(),
  "engenharia-cardapio": pessoa(),
  "vendas-restaurante": pessoa(),
  "processos-operacao": pessoa(),

  "dir-produto": definido(),
  "zatti-hub": {
    nivel: "processo", situacao: "disponivel",
    evidencia: "Agente ajustes-app-zatti-hub e regras do repositório (AGENTS.md); PR, CI, merge e deploy pelo Anderson.",
    entregas: [{ data: "2026-09-23", descricao: "Três correções do Financeiro Gerencial no ar (commit b3970fb)." }],
    alertas: [],
  },
  "produtos-digitais": definido(),
  automacoes: vaga(),
  dados: vaga(),

  "dir-corporativa": definido(),
  "financeiro-zatti": definido(),
  juridico: definido(),
  processos: vaga(),
  "melhoria-continua": vaga(),

  "hzz-cmo": pessoa(),
  "hzz-coordenacao": {
    nivel: "processo", situacao: "aguardando-vinicius",
    evidencia: "Skills hzz-*, processar-atas e Horizzon HUB.",
    motivo: "Autorização para gravar o grupo do Malokero no serviço vini (Railway).",
    entregas: [{ data: "2026-09-23", descricao: "Onboarding do Malokero feito e lembrete enviado ao grupo." }],
    alertas: [],
  },
  "hzz-estrategia": vaga(),
  "hzz-reunioes": vaga(),
  "hzz-relatorios": vaga(),
  "hzz-comercial": vaga(),
  "hzz-entregas": vaga(),

  "vrt-socio": pessoa(),
  "vrt-relatorios": {
    nivel: "processo", situacao: "disponivel",
    evidencia: "Coleta automática no serviço vini (relatorios-verato.js e efetivo-verato.js); montagem do HTML ainda em sessão com a skill relatorio-verato (proc-relatorio-semanal-obra); envio ao grupo Fotos só com aprovação de Vinícius.",
    entregas: [{ data: "2026-09-30", descricao: "Núcleo criado." }],
    alertas: [],
  },
  "trafego-lancamento": comando("/leandro"),
  blog: comando("/fernanda"),
  video: comando("/olie"),
  design: comando("/helena"),
  "vigia-apps": comando("/otavio"),
  "cs-dq": comando("/dario"),
  "cs-dn": comando("/iara"),
  "cs-mj": comando("/teodoro"),
  "cs-xt": comando("/celso"),
  "cs-th": comando("/nara"),
  delivery: comando("/joao-barcelos"),
  "hzz-trafego": comando("/bruno"),
  "vrt-agente": comando("/lauro"),
  "lv-socio": pessoa(),
  "lv-projetos": comando("/bianca"),
};
