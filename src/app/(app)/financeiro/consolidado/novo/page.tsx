import { NovoLancamentoForm } from "@/components/novo-lancamento-form";
import { getAcessoAtual, redirecionarSemEdicao } from "@/lib/acesso";
import { carregarJanelaLancamento, listDiasLancados } from "@/lib/consolidado-vendas";

export default async function NovoLancamentoPage() {
  // Só para separar o rascunho do navegador por unidade; quem pode salvar
  // continua decidido na action (`requireConsolidadoVendas`).
  const acesso = await getAcessoAtual();
  redirecionarSemEdicao(acesso, "/financeiro/consolidado/novo");
  const janela = await carregarJanelaLancamento(acesso.unidadeId, acesso.role);
  const diasLancados = await listDiasLancados(acesso.unidadeId, janela.de);
  return (
    <NovoLancamentoForm
      userId={acesso.userId}
      unidadeId={acesso.unidadeId}
      janela={janela}
      diasLancados={diasLancados}
      podeEditarLancado={acesso.role !== "operacional"}
    />
  );
}
