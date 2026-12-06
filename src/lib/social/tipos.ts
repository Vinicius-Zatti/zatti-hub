/** Social do Hub (05/12/2026, PED-035): clone do LK Social com a marca Zatti, troca de perfil e as redes
 * Instagram, Facebook, YouTube e TikTok. Configuração guardada no Vini (src/zatti/social-config.js). */

export const REDES = ["instagram", "facebook", "youtube", "tiktok"] as const;
export type Rede = (typeof REDES)[number];
export const ROTULO_REDE: Record<Rede, string> = { instagram: "Instagram", facebook: "Facebook", youtube: "YouTube", tiktok: "TikTok" };
export const COR_REDE: Record<Rede, string> = { instagram: "var(--s-insta)", facebook: "var(--s-face)", youtube: "var(--s-yt)", tiktok: "var(--s-tiktok)" };

export type Perfil = { id: string; nome: string; descricao: string; cor: string; tipo: "pessoal" | "marca" };
export type Conta = { id: string; rede: Rede; perfil: string | null; nome: string; conectada: boolean };
export type ConfigIA = {
  tom: string;
  regras: string;
  emoji: "nenhum" | "poucos" | "alguns" | "muitos";
  tamanho: "curta" | "media" | "longa";
  chamada: string;
  nHashtags: number;
  hashtagsFixas: string;
  opcoes: number;
  modelo: "economico" | "caprichado";
  limiteDia: number;
  usarGuia: boolean;
};
export type ConfigSocial = {
  perfis: Perfil[];
  contas: Conta[];
  hashtags: string[];
  ia: ConfigIA;
  guia: { texto: string; feitoEm: string | null; posts: number } | null;
  uso: { hoje: number; mes: number; custoMes: number };
};

export type Periodo = "7" | "30" | "90";
/** Filtros do topo (na URL): perfil ("todos" = todas as contas), rede ("todas") e período. */
export type Filtros = { perfil: string; rede: Rede | "todas"; dias: Periodo };

export function lerFiltros(sp: Record<string, string | string[] | undefined>): Filtros {
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const rede = um(sp.rede);
  const dias = um(sp.dias);
  return {
    perfil: /^[a-z0-9-]{1,40}$/.test(um(sp.perfil)) ? um(sp.perfil) : "todos",
    rede: (REDES as readonly string[]).includes(rede) ? (rede as Rede) : "todas",
    dias: dias === "7" || dias === "90" ? dias : "30",
  };
}

/** Contas que entram no filtro (perfil + rede). */
export function contasDoFiltro(config: ConfigSocial, f: Filtros): Conta[] {
  return config.contas.filter((c) => (f.perfil === "todos" || c.perfil === f.perfil) && (f.rede === "todas" || c.rede === f.rede));
}

/** Conta padrão do publicador (@viniciusczanetti). */
export const CONTA_COM_DADOS = "ig-vinicius";
/** Contas do filtro com números: os Instagrams conectados que o Vini lê (05/12/2026, @vinicius.zatti entrou). */
export function contasComDados(config: ConfigSocial, f: Filtros): string[] {
  return contasDoFiltro(config, f).filter((c) => podePublicar(c)).map((c) => c.id);
}
export function filtroTemDados(config: ConfigSocial, f: Filtros): boolean {
  return contasComDados(config, f).length > 0;
}

/** Contas em que o publicador do Vini já publica (cada uma com o próprio token, 05/12/2026). */
// fb-zatti (06/12/2026): Página Zatti do Facebook, publicada e lida pelo Vini como as contas do Instagram.
export const CONTAS_PUBLICAVEIS = ["ig-vinicius", "ig-zatti", "fb-zatti"];
export const podePublicar = (c: Conta) => c.conectada && (c.rede === "instagram" || c.rede === "facebook") && CONTAS_PUBLICAVEIS.includes(c.id);
/** Nome de cada conta pelo id, para o Histórico e o Calendário mostrarem de onde é cada item. */
export const nomesDasContas = (config: ConfigSocial): Record<string, string> => Object.fromEntries(config.contas.map((c) => [c.id, c.nome]));

/** Perfis de reserva, só para a moldura quando o Vini não responde. */
export const PADRAO_PERFIS: Perfil[] = [
  { id: "vinicius", nome: "Vinícius Zanetti", descricao: "Perfil pessoal", cor: "#c9882a", tipo: "pessoal" },
  { id: "zatti", nome: "Zatti Consultoria", descricao: "Marca", cor: "#315a73", tipo: "marca" },
];
