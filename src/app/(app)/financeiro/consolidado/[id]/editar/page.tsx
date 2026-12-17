import { requireGestaoConsolidado } from "@/lib/acesso";
import { getConsolidadoPorId, lerEntregasHabilitado } from "@/lib/consolidado-vendas";
import { podeTrocarDataLancada } from "@/lib/consolidado-data";
import { hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";
import { NovoLancamentoForm } from "@/components/novo-lancamento-form";

export const dynamic = "force-dynamic";

export default async function EditarConsolidadoPage({ params }: { params: Promise<{ id: string }> }) {
  const acesso = await requireGestaoConsolidado();
  const { id } = await params;
  const [consolidado, comEntregas] = await Promise.all([
    getConsolidadoPorId(acesso.unidadeId, id),
    lerEntregasHabilitado(acesso.unidadeId),
  ]);

  if (!consolidado) {
    return (
      <div className="rounded-lg border border-cinza-claro bg-branco p-6 text-sm text-cinza-medio">
        Lançamento não encontrado - pode já ter sido removido, ou o link está errado.
      </div>
    );
  }

  return (
    <NovoLancamentoForm
      existente={consolidado}
      comEntregas={comEntregas}
      janela={podeTrocarDataLancada(acesso.role) ? { de: null, ate: hojeIsoBrasil() } : undefined}
    />
  );
}
