/** Ditado por voz do painel diário (11/12/2026): regras puras, sem navegador,
 * para o botão Falar juntar o que foi dito ao que já estava no campo.
 *
 * O que o sistema permite (conferido em 20/12/2026): no iPhone, a permissão de microfone
 * de um app na tela de início vale só enquanto ele está aberto, e nenhum site muda isso
 * (WebKit 327237, aberto). O microfone do teclado é do próprio aparelho e não depende dela. */

import type { Plataforma } from "@/lib/instalar-app/regras";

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

/** Onde o Hub está aberto: muda como o microfone é liberado e o que fazer quando ele falha. */
export type AmbienteDitado = { plataforma: Plataforma; instalado: boolean };

/** Tempo ouvindo sem nenhum sinal de fala até oferecer a saída. No iOS 27 o ditado
 * do navegador fica "surdo" depois do primeiro uso, sem dar erro (WebKit 321436). */
export const ESPERA_SEM_FALA_MS = 7000;

export type FalhaDitado = {
  texto: string;
  /** Passo a passo do aparelho para liberar o microfone. */
  passos: string[];
  /** Oferece "Pedir o microfone de novo". */
  podePedirDeNovo: boolean;
  /** Celular: o microfone do teclado resolve sem depender da permissão do site. */
  usarTeclado: boolean;
};

/** Como liberar o microfone, no caminho exato de cada aparelho. */
export function passosLiberarMicrofone({ plataforma, instalado }: AmbienteDitado): string[] {
  if (plataforma === "ios") {
    const ajustes = "Se não perguntar: Ajustes do iPhone > Apps > Safari > Microfone. Não pode estar em Negar.";
    return instalado
      ? ["Feche o Zatti Hub por completo (deslize o app para cima) e abra de novo pelo ícone.", "Toque em Falar e escolha Permitir.", ajustes]
      : ["No Safari, toque no botão ao lado do endereço e abra os ajustes do site.", "Em Microfone, escolha Permitir.", ajustes];
  }
  if (plataforma === "android") {
    return [
      "Abra o Chrome e toque nos três pontinhos > Configurações > Configurações do site > Microfone.",
      "Toque no endereço do Zatti Hub e escolha Permitir.",
      "Volte ao Hub e toque em Falar.",
    ];
  }
  return ["Clique no ícone ao lado do endereço do site.", "Libere o microfone e clique em Falar de novo."];
}

/** O que mostrar em cada erro do reconhecimento de voz. null = parada normal, sem aviso.
 * "surdo" é nosso: o navegador diz que está ouvindo, mas não chega fala nenhuma. */
export function falhaDoDitado(codigo: string, ambiente: AmbienteDitado): FalhaDitado | null {
  const celular = ambiente.plataforma !== "computador";
  const simples = (texto: string, usarTeclado = false): FalhaDitado => ({ texto, passos: [], podePedirDeNovo: false, usarTeclado });
  switch (codigo) {
    case "aborted":
      return null;
    case "no-speech":
      return simples("Não ouvi nada. Toque em Falar e fale de novo.", celular);
    case "surdo":
      return simples("O microfone abriu, mas nenhuma fala chegou ao Hub.", celular);
    case "not-allowed":
      return {
        texto: "O microfone está bloqueado para o Hub.",
        passos: passosLiberarMicrofone(ambiente),
        podePedirDeNovo: true,
        usarTeclado: celular,
      };
    case "service-not-allowed":
      return ambiente.plataforma === "ios"
        ? {
            texto: "O iPhone não liberou o ditado para o Hub.",
            passos: ["Abra Ajustes > Geral > Teclado e ligue Ativar Ditado.", ...passosLiberarMicrofone(ambiente)],
            podePedirDeNovo: true,
            usarTeclado: true,
          }
        : falhaDoDitado("not-allowed", ambiente);
    case "audio-capture":
      return simples("Não achei microfone livre neste aparelho.", celular);
    case "network":
      return simples("O ditado precisa de internet. Confira a conexão e tente de novo.");
    case "language-not-supported":
      return simples("Este navegador não faz ditado em português.", celular);
    case "sem-suporte":
      return simples(celular ? "Este navegador não faz ditado aqui." : "Este navegador não faz ditado aqui. Abra o Hub no Chrome ou digite.", celular);
    default:
      return simples("O ditado falhou. Toque em Falar de novo ou digite.", celular);
  }
}

export const AVISO_TECLADO = "Toque no microfone do teclado e fale. O texto cai aqui; confira antes de enviar.";
