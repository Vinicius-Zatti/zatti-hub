import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buscarTudo, buscarTudoEmLotes } from "@/lib/banco/paginacao";
import { tokenValido } from "@/lib/integracao/token";
import { contasDoPeriodo, periodoValido, type ParcelaPeriodo } from "@/lib/financeiro-gerencial/alerta-periodo";

// Contas a pagar de uma unidade num período curto, para o aviso de véspera da The House (Vinícius, 18/12/2026
// 11h52, PED-062: "tem que entrar todas as contas"). O Vini chama em dia útil com amanhã até o próximo dia útil
// e junta com a lista fixa. Só leitura, token de alertas. Inclui nota de fornecedor, fixa lançada e a empresa
// (CNPJ) que paga. Fatura de cartão fica de fora: a lista fixa do Vini já avisa as faturas.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  if (!(await tokenValido(request, "alertas"))) return NextResponse.json({ erro: "nao_autorizado" }, { status: 401 });
  const q = request.nextUrl.searchParams;
  const unidade = q.get("unidade") ?? "";
  const de = q.get("de") ?? "";
  const ate = q.get("ate") ?? "";
  if (!/^[a-z0-9-]{2,80}$/.test(unidade) || !periodoValido(de, ate)) return NextResponse.json({ erro: "parametros" }, { status: 400 });
  const admin = createAdminClient();
  try {
    const parcelas = await buscarTudo<ParcelaPeriodo>((ini, fim) =>
      admin
        .from("fin_parcelas")
        .select(
          "id, valor, data_prevista, vencimento_documento, fatura_id, fin_lancamentos!inner(tipo, descricao, recorrencia_id, documento_id, fin_contrapartes(nome), fin_empresas(nome), fin_documentos(numero, descricao, fin_empresas(nome)))",
        )
        .eq("unidade_id", unidade)
        .eq("fin_lancamentos.tipo", "despesa")
        .in("status", ["aberto", "parcial"])
        .gte("data_prevista", de)
        .lte("data_prevista", ate)
        .order("id")
        .range(ini, fim),
    );
    const baixas = await buscarTudoEmLotes<{ parcela_id: string; valor: number | string; tipo: string }>(
      parcelas.map((p) => p.id),
      (lote, ini, fim) => admin.from("fin_baixas").select("id, parcela_id, valor, tipo").in("parcela_id", lote).order("id").range(ini, fim),
    );
    return NextResponse.json({ unidade, de, ate, contas: contasDoPeriodo(parcelas, baixas) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ erro: "indisponivel" }, { status: 503 });
  }
}
