/** Ditado por voz do painel diário (11/12/2026): regras puras, sem navegador,
 * para o botão Falar juntar o que foi dito ao que já estava no campo. */

/** Junta o texto falado ao que já estava escrito, com um espaço entre os dois. */
export function juntarTextoDitado(base: string, falado: string): string {
  const fala = falado.replace(/\s+/g, " ").trim();
  if (!fala) return base;
  const antes = base.replace(/\s+$/, "");
  if (!antes) return primeiraMaiuscula(fala);
  const terminaFrase = /[.!?]$/.test(antes);
  return `${antes} ${terminaFrase ? primeiraMaiuscula(fala) : fala}`;
}

function primeiraMaiuscula(texto: string): string {
  return texto.charAt(0).toLocaleUpperCase("pt-BR") + texto.slice(1);
}

/** Mensagem em português para cada erro do reconhecimento de voz do navegador. */
export function mensagemErroDitado(codigo: string): string | null {
  switch (codigo) {
    case "aborted":
      return null;
    case "no-speech":
      return "Não ouvi nada. Toque em Falar e fale de novo.";
    case "not-allowed":
    case "service-not-allowed":
      return "O microfone está bloqueado para o Hub. Libere no cadeado ao lado do endereço do site e toque em Falar de novo.";
    case "audio-capture":
      return "Não achei microfone neste aparelho.";
    case "network":
      return "O ditado precisa de internet. Confira a conexão e tente de novo.";
    case "language-not-supported":
      return "Este navegador não faz ditado em português.";
    default:
      return "O ditado falhou. Toque em Falar de novo ou digite.";
  }
}

export const AVISO_SEM_DITADO =
  "Este navegador não faz ditado aqui. No iPhone, toque no campo e use o microfone do teclado.";
