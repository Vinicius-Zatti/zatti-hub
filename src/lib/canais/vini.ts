import "server-only";
import { lerRespostaCanais, type EntradaChaveCanal, type LeituraCanais } from "@/lib/canais/canais";
import { AVISO_VINI_FORA, ErroConfiguracao, chamarVini, escreverNoVini, type EscritaVini } from "@/lib/operacao/vini";

/** Cliente do quadro Canais dos clientes no Vini: mesmo token, HTTPS, sem
 * cache e sem seguir redirecionamento do painel de operação. */

export type LeituraCanaisVini = { ok: true; dados: LeituraCanais } | { ok: false; mensagem: string };

export async function lerCanais(): Promise<LeituraCanaisVini> {
  try {
    const resposta = await chamarVini("/zatti-hub/canais", { method: "GET" });
    if (!resposta.ok) {
      console.error(`[canais] Vini respondeu ${resposta.status} à leitura`);
      return { ok: false, mensagem: AVISO_VINI_FORA };
    }
    const lido = lerRespostaCanais(await resposta.json());
    if (!lido) {
      console.error("[canais] resposta do Vini fora do contrato");
      return { ok: false, mensagem: AVISO_VINI_FORA };
    }
    if (lido.ignorados > 0) console.error(`[canais] ${lido.ignorados} canal(is) fora do contrato ficaram de fora`);
    return { ok: true, dados: lido };
  } catch (erro) {
    if (!(erro instanceof ErroConfiguracao)) console.error(`[canais] leitura sem resposta: ${(erro as Error).name}`);
    return { ok: false, mensagem: AVISO_VINI_FORA };
  }
}

export function mudarChaveCanal(entrada: EntradaChaveCanal): Promise<EscritaVini> {
  return escreverNoVini("/zatti-hub/canais/chave", entrada);
}
