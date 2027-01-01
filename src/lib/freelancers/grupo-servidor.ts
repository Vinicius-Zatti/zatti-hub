import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buscarTudo } from "@/lib/banco/paginacao";
import type { AcessoAtual } from "@/lib/acesso";
import type { PagamentoGrupo } from "./grupo";

type LinhaPagamento = {
  id: string;
  freelancer_id: string | null;
  dia: string;
  data: string;
  tipo: PagamentoGrupo["tipo"];
  pix: number | string;
  dinheiro: number | string;
  pagador: PagamentoGrupo["pagador"];
  comprovante: boolean;
  diarias: { dia: string; meio: "pix" | "dinheiro"; valor: number | string }[];
  estado: PagamentoGrupo["estado"];
  titulo_gerado_em: string | null;
  aviso: PagamentoGrupo["aviso"];
  mudou: boolean;
  freelancers: { nome: string; funcao: string | null } | null;
  freela_pagamento_titulos: { valor: number | string; lancamento_id: string | null }[];
};

/** Pagamentos lidos do grupo, pela sessão (RLS do módulo). Sem datas = todos. */
export async function listarPagamentosGrupo(acesso: AcessoAtual, desde: string): Promise<PagamentoGrupo[]> {
  const supabase = await createClient();
  const linhas = await buscarTudo<LinhaPagamento>((de, ate) =>
    supabase
      .from("freela_pagamentos")
      .select(
        "id, freelancer_id, dia, data, tipo, pix, dinheiro, pagador, comprovante, diarias, estado, titulo_gerado_em, aviso, mudou, freelancers(nome, funcao), freela_pagamento_titulos(valor, lancamento_id)",
      )
      .eq("unidade_id", acesso.unidadeId)
      .gte("dia", desde)
      .order("id")
      .range(de, ate) as unknown as PromiseLike<{ data: LinhaPagamento[] | null; error: { message: string } | null }>,
  );
  return linhas.map((l) => ({
    id: l.id,
    freelancerId: l.freelancer_id,
    nome: l.freelancers?.nome ?? null,
    funcao: l.freelancers?.funcao ?? null,
    dia: l.dia,
    data: l.data,
    tipo: l.tipo,
    pix: Number(l.pix),
    dinheiro: Number(l.dinheiro),
    pagador: l.pagador,
    comprovante: l.comprovante,
    diarias: l.diarias.map((d) => ({ dia: d.dia, meio: d.meio, valor: Number(d.valor) })),
    estado: l.estado,
    // Título apagado no Financeiro deixa de contar como lançado.
    lancado: l.freela_pagamento_titulos.filter((t) => t.lancamento_id).reduce((s, t) => s + Math.round(Number(t.valor) * 100), 0) / 100,
    tituloGerado: l.titulo_gerado_em !== null,
    aviso: l.aviso,
    mudou: l.mudou,
  }));
}

/** Lança ou tira as despesas dos pagamentos conferidos (service role). Falha não derruba a tela: a próxima chamada refaz. */
export async function sincronizarGrupo(unidadeId: string): Promise<void> {
  try {
    const { error } = await createAdminClient().rpc("freela_grupo_sincronizar", { p_unidade_id: unidadeId });
    if (error) console.error("freela_grupo_sincronizar_falhou", { codigo: error.code ?? null });
  } catch (e) {
    console.error("freela_grupo_sincronizar_falhou", e instanceof Error ? e.message : "erro");
  }
}

/** Venda total de cada dia lançado no Consolidado. O client admin lê só data e total, recortado pela unidade da sessão. */
export async function vendasPorDia(acesso: AcessoAtual, desde: string, ate: string): Promise<Map<string, number>> {
  const admin = createAdminClient();
  const linhas = await buscarTudo<{ data: string; faturamento_total: number | string }>((ini, fim) =>
    admin.from("consolidados_vendas").select("data, faturamento_total").eq("unidade_id", acesso.unidadeId).gte("data", desde).lte("data", ate).order("data").range(ini, fim),
  );
  return new Map(linhas.map((l) => [l.data, Number(l.faturamento_total)]));
}
