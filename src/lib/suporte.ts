// Contato do suporte da Zatti pelo WhatsApp. Função pura (sem `Date.now`,
// sem `window`): serve ao cartão de erro e aos testes.

import { ErroPublico } from "@/lib/erros";

/** Número do suporte do Zatti Hub: o número da Zatti (chip do Zatti Hub, 11 95679-4769), nunca o
 * pessoal de Vinícius. Regra do cérebro central (politicas.md, "Cliente do app", 29/11/2026); troca em
 * 10/12/2026 depois do cartão de erro da Dom Quixote ter ido para o privado dele. Todo link de suporte
 * do app sai daqui. */
export const WHATSAPP_SUPORTE = "5511956794769";

/** WhatsApp pessoal de Vinícius. Só para recado do cliente de consultoria ao consultor (aviso de
 * inventário enviado), nunca para suporte do app. */
export const WHATSAPP_VINICIUS = "5511963898411";

const LIMITE_CAMPO = 120;

/** Texto curto, numa linha só: do identificador de erro vale só a primeira
 * linha, cortada - nunca carrega stack nem trecho comprido. */
function limpar(valor: string | null | undefined): string {
  const primeiraLinha = (valor ?? "").trim().split(/\r?\n/)[0];
  return primeiraLinha.replace(/\s+/g, " ").trim().slice(0, LIMITE_CAMPO);
}

/** O que identifica o erro para o suporte: o `digest` do Next (o servidor
 * guarda o detalhe no log) ou a mensagem de um `ErroPublico`, já pensada para
 * a tela. Mensagem crua de erro (SQL, caminho interno) nunca entra. */
export function identificadorDoErro(erro: Error & { digest?: string }): string | null {
  if (erro.digest) return erro.digest;
  return erro instanceof ErroPublico ? erro.message : null;
}

const ALFABETO_CODIGO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Código curto para erro que nasceu no navegador (sem digest do servidor):
 * `NAV-` + 6 caracteres sem letras ambíguas (0/O, 1/I). O mesmo código vai na
 * mensagem de suporte e no log do servidor, para achar o registro depois.
 * `aleatorio` é injetável só para teste. */
export function gerarCodigoErroNavegador(aleatorio: () => number = Math.random): string {
  let codigo = "";
  for (let i = 0; i < 6; i++) {
    const indice = Math.min(ALFABETO_CODIGO.length - 1, Math.floor(aleatorio() * ALFABETO_CODIGO.length));
    codigo += ALFABETO_CODIGO[indice];
  }
  return `NAV-${codigo}`;
}

export const FORMATO_CODIGO_ERRO_NAVEGADOR = /^NAV-[A-HJ-NP-Z2-9]{6}$/;

/** Texto de erro do navegador pronto para o log do servidor: uma linha,
 * curto, e sem o que pode ser dado pessoal ou segredo (e-mail, sequência
 * longa de números como CPF/telefone/cartão, token ou id longo, URL com
 * parâmetros). O log serve para achar o tipo do erro, não o dado. */
export function sanitizarTextoErroParaLog(valor: unknown, limite = 200): string {
  return String(valor ?? "")
    .replace(/\s+/g, " ")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]")
    .replace(/https?:\/\/\S+/g, "[url]")
    .replace(/[A-Za-z0-9_-]{24,}/g, "[token]")
    .replace(/\d[\d.\-/ ]{4,}\d/g, "[numero]")
    .trim()
    .slice(0, limite);
}

/** DD/MM/AAAA HH:MM no horário de Brasília, independente do fuso do aparelho. */
export function formatarDataHoraSuporte(momento: Date): string {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(momento)
      .map((p) => [p.type, p.value]),
  );
  return `${partes.day}/${partes.month}/${partes.year} ${partes.hour}:${partes.minute}`;
}

export type DadosSuporte = {
  /** Nome da unidade (e da organização) vindos da sessão. */
  unidade: string | null;
  /** Caminho da tela. Parâmetros de busca (`?x=`) e âncora são descartados. */
  tela: string;
  momento: Date;
  /** `error.digest` do Next ou a mensagem pública (`ErroPublico`) do erro. */
  identificador: string | null;
};

/** Mensagem pronta para o usuário só clicar e enviar. Só leva unidade, tela,
 * data/hora e identificador: nunca stack, SQL, valores ou segredo. */
export function montarMensagemSuporte(dados: DadosSuporte): string {
  const tela = limpar(dados.tela.split(/[?#]/)[0]) || "/";
  return [
    "Olá, suporte do Zatti Hub. Deu erro no app.",
    `Unidade: ${limpar(dados.unidade) || "não identificada"}`,
    `Tela: ${tela}`,
    `Data e hora: ${formatarDataHoraSuporte(dados.momento)}`,
    `Identificador do erro: ${limpar(dados.identificador) || "não informado"}`,
  ].join("\n");
}

function linkWhatsAppSuporte(texto: string): string {
  return `https://wa.me/${WHATSAPP_SUPORTE}?text=${encodeURIComponent(texto)}`;
}

export function montarLinkSuporteWhatsApp(dados: DadosSuporte): string {
  return linkWhatsAppSuporte(montarMensagemSuporte(dados));
}

/** Item "Falar com o suporte (WhatsApp)" do Menu (26/10/2026): mensagem curta
 * só com a unidade da sessão, para o usuário completar com a dúvida. */
export function montarMensagemDuvidaSuporte(unidade: string | null): string {
  return ["Olá, suporte do Zatti Hub. Preciso de ajuda no app.", `Unidade: ${limpar(unidade) || "não identificada"}`].join("\n");
}

export function montarLinkDuvidaWhatsApp(unidade: string | null): string {
  return linkWhatsAppSuporte(montarMensagemDuvidaSuporte(unidade));
}

/** Ajuda de dentro de uma janela (15/12/2026, Conciliação): diz em que tela a
 * pessoa está. Sem valor, nome ou descrição do movimento: ela completa. */
export function montarLinkAjudaNaTelaWhatsApp(unidade: string | null, tela: string): string {
  return linkWhatsAppSuporte([montarMensagemDuvidaSuporte(unidade), `Tela: ${limpar(tela)}`, "Minha dúvida: "].join("\n"));
}
