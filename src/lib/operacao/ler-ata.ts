import "server-only";
import { RE_CODIGO_ATA, acharAta, type ItemAta } from "@/lib/operacao/atas";
import { lerOperacao } from "@/lib/operacao/vini";

export type LeituraAta = { ok: true; ata: ItemAta } | { ok: false; motivo: "codigo" | "vini" | "nao_achada"; mensagem: string };

/** Uma leitura só para a página da ata e para a ata aberta por cima do painel do dia. Quem chama confere o acesso. */
export async function lerAta(bruto: string): Promise<LeituraAta> {
  const codigo = bruto.trim().toUpperCase();
  if (!RE_CODIGO_ATA.test(codigo)) return { ok: false, motivo: "codigo", mensagem: "Este código de ata não é válido." };
  const leitura = await lerOperacao();
  if (!leitura.ok) return { ok: false, motivo: "vini", mensagem: leitura.mensagem };
  const ata = acharAta(leitura.dados.itens, codigo);
  if (!ata) {
    return {
      ok: false,
      motivo: "nao_achada",
      mensagem: `Não achei a ${codigo}. O Vini guarda as atas decididas por 14 dias nesta lista; as mais antigas ficam na pasta de reuniões.`,
    };
  }
  return { ok: true, ata };
}
