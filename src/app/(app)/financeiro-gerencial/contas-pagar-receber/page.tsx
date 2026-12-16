import { requireFinanceiroGerencial } from "@/lib/acesso";
import { listarCategorias, listarContasFinanceiras } from "@/lib/banco/financeiro-gerencial";
import { listarTitulos } from "@/lib/banco/financeiro-documentos";
import { listarEmpresasQuePagam, titulosComEmpresa } from "@/lib/banco/empresa-que-paga";
import { hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";
import { ContasPagarReceber } from "@/components/financeiro-gerencial/contas-pagar-receber";
import { listarNotasSefazPendentes, parcelasAConferirLigada } from "@/lib/banco/caixa-entrada";
import { notasSefazVencendo } from "@/lib/financeiro-gerencial/notas-vencendo";
import { parcelasAConferir } from "@/lib/financeiro-gerencial/parcelas-a-conferir";
import { agruparTitulos } from "@/lib/financeiro-gerencial/contas-pagar-receber";
import { dataIsoValida } from "@/lib/destino-seguro";

export const dynamic = "force-dynamic";

// Financeiro V2 (11/10/2026): lançar e dar baixa é liberado pro Operacional também,
// por isso só `requireFinanceiroGerencial` (sem exigir Gestão).
// Link do alerta diário (14/12/2026): ?vencimento=AAAA-MM-DD abre filtrado no dia; ?unidade= confere
// se a sessão caiu na unidade do link (a troca de organização é feita em /abrir/contas);
// ?tipo=receber abre em A receber (recebimentos do dia).
type Parametros = { vencimento?: string | string[]; unidade?: string | string[]; tipo?: string | string[] };

export default async function ContasPagarReceberPage({ searchParams }: { searchParams: Promise<Parametros> }) {
  const acesso = await requireFinanceiroGerencial();
  const params = await searchParams;
  const vencimento = dataIsoValida(typeof params.vencimento === "string" ? params.vencimento : null);
  const unidadeLink = typeof params.unidade === "string" ? params.unidade : null;
  const avisoUnidade =
    unidadeLink && unidadeLink !== acesso.unidadeId
      ? "Este link é de outra unidade, que o seu acesso não mostra. Abaixo estão as contas da unidade em que você está."
      : null;
  const hoje = hojeIsoBrasil();
  const [titulosAPagar, aReceber, categorias, contas, notasSefaz, aConferirLigada, empresas] = await Promise.all([
    listarTitulos(acesso.unidadeId, "despesa"),
    listarTitulos(acesso.unidadeId, "receita"),
    listarCategorias(acesso.unidadeId),
    listarContasFinanceiras(acesso.unidadeId, true),
    // Aviso de nota da Sefaz vencendo sem lançamento: falha na leitura não derruba a tela.
    listarNotasSefazPendentes(acesso.unidadeId).catch(() => []),
    parcelasAConferirLigada(acesso.unidadeId).catch(() => false),
    listarEmpresasQuePagam(acesso.unidadeId),
  ]);
  // Empresa que paga (16/12/2026): só em unidade com mais de um CNPJ.
  const aPagar = empresas.length > 0 ? await titulosComEmpresa(acesso.unidadeId, titulosAPagar) : titulosAPagar;

  return (
    <ContasPagarReceber
      aPagar={aPagar}
      aReceber={aReceber}
      categorias={categorias}
      contas={contas}
      empresas={empresas}
      hoje={hoje}
      notasVencendo={notasSefazVencendo(notasSefaz, hoje)}
      aConferir={aConferirLigada ? parcelasAConferir(notasSefaz, agruparTitulos(aPagar)) : []}
      podeTrocarContraparte={acesso.role !== "operacional"}
      vencimentoInicial={vencimento}
      tipoInicial={params.tipo === "receber" ? "receita" : "despesa"}
      avisoUnidade={avisoUnidade}
    />
  );
}
