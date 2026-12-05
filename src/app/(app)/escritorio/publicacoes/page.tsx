import { PainelPublicacoes } from "@/components/publicacoes/painel-publicacoes";
import { requireEscritorio } from "@/lib/acesso";
import { hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";
import { lerAnalytics, lerFila } from "@/lib/publicacoes/vini";

// Fila e números lidos ao vivo do Vini a cada visita, como o Instagram e a Operação.
export const dynamic = "force-dynamic";
// "Gerar legenda" chama a IA no Vini e leva alguns segundos.
export const maxDuration = 60;

export default async function PublicacoesPage() {
  await requireEscritorio();
  const [fila, analytics] = await Promise.all([lerFila(), lerAnalytics()]);
  return (
    <PainelPublicacoes
      fila={fila.ok ? fila.itens : null}
      avisoFila={fila.ok ? null : fila.mensagem}
      ignorados={fila.ok ? fila.ignorados : 0}
      analytics={analytics.ok ? analytics.dados : null}
      avisoAnalytics={analytics.ok ? null : analytics.mensagem}
      hoje={hojeIsoBrasil()}
    />
  );
}
