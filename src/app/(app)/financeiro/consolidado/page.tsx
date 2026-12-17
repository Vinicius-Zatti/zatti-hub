import { getAcessoAtual, temPermissao } from "@/lib/acesso";
import { lerEntregasHabilitado, listConsolidados } from "@/lib/consolidado-vendas";
import { ConsolidadoTabela } from "@/components/consolidado-tabela";

export const dynamic = "force-dynamic";

export default async function HistoricoConsolidadoPage() {
  const acesso = await getAcessoAtual();
  const [lancamentos, comEntregas] = await Promise.all([
    listConsolidados(acesso.unidadeId),
    lerEntregasHabilitado(acesso.unidadeId),
  ]);

  return (
    <ConsolidadoTabela
      lancamentos={lancamentos}
      podeEditar={acesso.role !== "operacional" && temPermissao(acesso, "vendas.editar_dia_lancado", "editar")}
      comEntregas={comEntregas}
    />
  );
}
