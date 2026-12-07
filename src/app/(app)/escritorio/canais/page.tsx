import { QuadroCanais } from "@/components/canais/quadro-canais";
import { lerCanais } from "@/lib/canais/vini";
import { requireEscritorio } from "@/lib/acesso";

// Leitura ao vivo do Vini a cada visita: a chave que aparece é a que o Vini está seguindo.
export const dynamic = "force-dynamic";

export default async function CanaisPage() {
  await requireEscritorio();
  const leitura = await lerCanais();
  return (
    <QuadroCanais
      canais={leitura.ok ? leitura.dados.canais : null}
      ignorados={leitura.ok ? leitura.dados.ignorados : 0}
      aviso={leitura.ok ? null : leitura.mensagem}
    />
  );
}
