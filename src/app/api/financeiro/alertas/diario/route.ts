import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buscarTudo, buscarTudoEmLotes } from "@/lib/banco/paginacao";
import { recusaDoToken } from "@/lib/integracao/token";
import { formatarDataBr, hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";
import { CATEGORIAS_DE_EVENTO, inicioDaJanela, linkContasDoDia, montarAlertaDiario, type ContaDoDia } from "@/lib/financeiro-gerencial/alerta-diario";
import {
  faturasDoDia,
  VALOR_SIMBOLICO_CENTAVOS,
  type CartaoAlerta,
  type FaturaLidaPendente,
  type FaturaRegistrada,
} from "@/lib/financeiro-gerencial/alerta-fatura-cartao";

// Alerta diário de contas a pagar (Financeiro V2, 11/10/2026). O Vini chama às 8h, manda cada
// `mensagem` para o `telefone` e confirma em /api/financeiro/alertas/enviados. Só leitura; quem já
// recebeu hoje não volta na lista. Saldo aberto líquido (sem canceladas nem quitadas), dia de São Paulo.
// Desde 14/12/2026 (Vinícius): só as contas do dia, o total e o link para elas no Hub; vencidas,
// conciliação parada e mês aberto não entram mais (o cliente dá baixa no ritmo dele).
// Recebimentos do dia (Vinícius, 14/12/2026 11h47, Betones): as contas a receber que vencem hoje
// entram na mesma mensagem, com link para Contas a receber filtradas no dia.
// Dia útil certo para pagar (Vinícius, 18/12/2026 11h53, PED-062): o Vini não manda alerta em fim de semana
// nem feriado, então manda `?desde=` com o dia seguinte ao último dia útil. O que venceu nesse intervalo
// (sábado, domingo, feriado) entra no alerta do dia útil, com a data ao lado. Sem `desde`, só hoje.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Parcela = {
  id: string;
  unidade_id: string;
  valor: number | string;
  data_prevista: string;
  vencimento_documento: number | null;
  fatura_id: string | null;
  fin_lancamentos: { tipo: string; categoria_id: string | null; descricao: string; recorrencia_id: string | null; documento_id: string | null; fin_contrapartes: { nome: string } | null; fin_documentos: { numero: string | null; descricao: string } | null };
};

export async function GET(request: NextRequest) {
  const recusa = await recusaDoToken(request, "alertas");
  if (recusa) return recusa;
  const hoje = hojeIsoBrasil();
  const desde = inicioDaJanela(request.nextUrl.searchParams.get("desde"), hoje);
  const admin = createAdminClient();

  const [destinatarios, enviados] = await Promise.all([
    admin.from("fin_alerta_destinatarios").select("unidade_id, telefone, nome").eq("ativo", true),
    admin.from("fin_alertas_enviados").select("unidade_id, telefone").eq("data", hoje).eq("tipo", "pagamentos_dia"),
  ]);
  if (destinatarios.error || enviados.error) return NextResponse.json({ erro: "indisponivel" }, { status: 503 });
  const jaEnviado = new Set(((enviados.data as { unidade_id: string; telefone: string }[]) ?? []).map((e) => `${e.unidade_id}:${e.telefone}`));
  const pendentes = ((destinatarios.data as { unidade_id: string; telefone: string; nome: string }[]) ?? []).filter(
    (d) => !jaEnviado.has(`${d.unidade_id}:${d.telefone}`),
  );
  const unidades = Array.from(new Set(pendentes.map((d) => d.unidade_id)));
  if (unidades.length === 0) return NextResponse.json({ data: hoje, envios: [] }, { headers: { "Cache-Control": "no-store" } });

  const { data: un } = await admin.from("unidades").select("id, nome").in("id", unidades);
  const nomeUnidade = new Map(((un as { id: string; nome: string }[]) ?? []).map((u) => [u.id, u.nome]));

  const parcelas = await buscarTudo<Parcela>((de, ate) =>
    admin
      .from("fin_parcelas")
      .select(
        "id, unidade_id, valor, data_prevista, vencimento_documento, fatura_id, fin_lancamentos!inner(tipo, categoria_id, descricao, recorrencia_id, documento_id, fin_contrapartes(nome), fin_documentos(numero, descricao))",
      )
      .in("unidade_id", unidades)
      .in("fin_lancamentos.tipo", ["despesa", "receita"])
      .in("status", ["aberto", "parcial"])
      .lte("data_prevista", hoje)
      .order("id")
      .range(de, ate),
  );
  const baixas = await buscarTudoEmLotes<{ parcela_id: string; valor: number | string; tipo: string }>(
    parcelas.map((p) => p.id),
    (lote, de, ate) => admin.from("fin_baixas").select("id, parcela_id, valor, tipo").in("parcela_id", lote).order("id").range(de, ate),
  );
  const baixado = new Map<string, number>();
  for (const b of baixas) baixado.set(b.parcela_id, (baixado.get(b.parcela_id) ?? 0) + (b.tipo === "estorno" ? -1 : 1) * Math.round(Number(b.valor) * 100));

  const cartoes = await cartoesDoDia(admin, unidades, hoje, parcelas, baixado);

  const envios = pendentes.flatMap((d) => {
    const daUnidade = parcelas.filter((p) => p.unidade_id === d.unidade_id && p.fin_lancamentos.tipo === "despesa");
    // Documento rateado vira uma conta só por vencimento (nota dividida entre loja e evento: uma em cada bloco).
    const hojeAgrupado = new Map<string, ContaDoDia>();
    for (const p of daUnidade) {
      const saldo = Math.round(Number(p.valor) * 100) - (baixado.get(p.id) ?? 0);
      if (saldo <= 0) continue;
      const l = p.fin_lancamentos;
      // Compra no cartão entra pela linha da fatura (faturasDoDia).
      const evento = !!l.categoria_id && CATEGORIAS_DE_EVENTO.has(l.categoria_id);
      const chave = p.fatura_id ? `fatura:${p.fatura_id}` : l.documento_id ? `${l.documento_id}:${p.vencimento_documento}:${evento}` : p.id;
      const simbolico = !!l.recorrencia_id && Math.round(Number(p.valor) * 100) < VALOR_SIMBOLICO_CENTAVOS;
      if (p.data_prevista < desde || p.data_prevista > hoje || p.fatura_id) continue;
      const atual = hojeAgrupado.get(chave);
      const valorCentavos = Math.round(Number(p.valor) * 100);
      if (atual) {
        atual.saldoCentavos = simbolico || atual.saldoCentavos === null ? null : atual.saldoCentavos + saldo;
        atual.valorCentavos = (atual.valorCentavos ?? 0) + valorCentavos;
      } else
        hojeAgrupado.set(chave, {
          contraparte: l.fin_contrapartes?.nome ?? null,
          descricao: l.fin_documentos?.descricao ?? l.descricao,
          numero: l.fin_documentos?.numero ?? null,
          saldoCentavos: simbolico ? null : saldo,
          evento,
          valorCentavos,
          titulo: l.documento_id ? `${l.documento_id}:${p.vencimento_documento}` : null,
          observacao: p.data_prevista === hoje ? null : `venceu ${formatarDataBr(p.data_prevista).slice(0, 5)}`,
        });
    }
    const mensagem = montarAlertaDiario({
      // Grupo de WhatsApp (16/12/2026): o id tem algo além de dígitos; cumprimenta o grupo, não o nome dele.
      nomeDestinatario: /\D/.test(d.telefone) ? "pessoal" : d.nome,
      unidadeNome: nomeUnidade.get(d.unidade_id) ?? d.unidade_id,
      data: hoje,
      vencendoHoje: [...Array.from(hojeAgrupado.values()), ...(cartoes.get(d.unidade_id) ?? [])],
      link: linkContasDoDia(request.nextUrl.origin, d.unidade_id, hoje),
      recebendoHoje: recebimentosDoDia(parcelas, d.unidade_id, hoje, baixado),
      linkReceber: linkContasDoDia(request.nextUrl.origin, d.unidade_id, hoje, "receber"),
    });
    return mensagem ? [{ unidadeId: d.unidade_id, telefone: d.telefone, mensagem }] : [];
  });
  return NextResponse.json({ data: hoje, envios }, { headers: { "Cache-Control": "no-store" } });
}

type Admin = ReturnType<typeof createAdminClient>;

// Descrição automática ("Documento", "Documento - Cliente") não diz nada: vale a do lançamento.
const GENERICA = /^documento\b/i;

/** Contas a receber que vencem hoje, uma por documento e vencimento, com saldo aberto. */
function recebimentosDoDia(parcelas: Parcela[], unidadeId: string, hoje: string, baixado: Map<string, number>): ContaDoDia[] {
  const agrupado = new Map<string, ContaDoDia>();
  for (const p of parcelas) {
    if (p.unidade_id !== unidadeId || p.fin_lancamentos.tipo !== "receita" || p.data_prevista !== hoje) continue;
    const saldo = Math.round(Number(p.valor) * 100) - (baixado.get(p.id) ?? 0);
    if (saldo <= 0) continue;
    const l = p.fin_lancamentos;
    const chave = l.documento_id ? `${l.documento_id}:${p.vencimento_documento}` : p.id;
    const atual = agrupado.get(chave);
    if (atual) {
      atual.saldoCentavos = (atual.saldoCentavos ?? 0) + saldo;
      continue;
    }
    const descricao = [l.fin_documentos?.descricao, l.descricao].find((t) => t && !GENERICA.test(t.trim())) ?? "";
    agrupado.set(chave, { contraparte: l.fin_contrapartes?.nome ?? null, descricao, numero: l.fin_documentos?.numero ?? null, saldoCentavos: saldo });
  }
  return Array.from(agrupado.values());
}

/** Faturas de cartão que vencem hoje, por unidade, mesmo sem fatura conciliada (Vinícius, 10/12/2026). */
async function cartoesDoDia(admin: Admin, unidades: string[], hoje: string, parcelas: Parcela[], baixado: Map<string, number>) {
  const porUnidade = new Map<string, ContaDoDia[]>();
  const { data: contas } = await admin
    .from("fin_contas_financeiras")
    .select("id, unidade_id, nome, dia_vencimento")
    .in("unidade_id", unidades)
    .eq("tipo", "cartao_credito")
    .eq("ativo", true);
  const lista = (contas as { id: string; unidade_id: string; nome: string; dia_vencimento: number | null }[]) ?? [];
  if (lista.length === 0) return porUnidade;
  const mes = hoje.slice(0, 7);
  const [{ data: fat }, { data: pdfs }] = await Promise.all([
    admin
      .from("fin_faturas_cartao")
      .select("id, conta_cartao_id, vencimento")
      .in("conta_cartao_id", lista.map((c) => c.id))
      .gte("vencimento", `${mes}-01`)
      .lte("vencimento", `${mes}-31`),
    admin
      .from("fin_caixa_entrada")
      .select("unidade_id, fatura:extracao->fatura, vencimentos:extracao->vencimentos")
      .in("unidade_id", unidades)
      .eq("situacao", "lido")
      .eq("extracao->>tipoDocumento", "fatura_cartao"),
  ]);
  const faturas = (fat as { id: string; conta_cartao_id: string; vencimento: string }[]) ?? [];
  const { data: pags } = faturas.length
    ? await admin.from("fin_fatura_pagamentos").select("fatura_id, valor").in("fatura_id", faturas.map((f) => f.id))
    : { data: [] };
  const pago = new Map<string, number>();
  for (const g of (pags as { fatura_id: string; valor: number | string }[]) ?? []) pago.set(g.fatura_id, (pago.get(g.fatura_id) ?? 0) + Math.round(Number(g.valor) * 100));
  const aberto = new Map<string, number>();
  for (const p of parcelas) {
    if (!p.fatura_id) continue;
    const saldo = Math.round(Number(p.valor) * 100) - (baixado.get(p.id) ?? 0);
    if (saldo > 0) aberto.set(p.fatura_id, (aberto.get(p.fatura_id) ?? 0) + saldo);
  }
  const registradas: FaturaRegistrada[] = faturas.map((f) => ({
    id: f.id,
    cartaoId: f.conta_cartao_id,
    vencimento: f.vencimento,
    saldoAbertoCentavos: aberto.get(f.id) ?? 0,
    pagoCentavos: pago.get(f.id) ?? 0,
  }));
  type Pdf = { unidade_id: string; fatura: { vencimento?: string | null; finalCartao?: string | null } | null; vencimentos: { data?: string; valorCentavos?: number }[] | null };
  for (const u of unidades) {
    const cartoes: CartaoAlerta[] = lista
      .filter((c) => c.unidade_id === u && c.dia_vencimento)
      .map((c) => ({ id: c.id, nome: c.nome, diaVencimento: c.dia_vencimento as number }));
    if (cartoes.length === 0) continue;
    const lidos: FaturaLidaPendente[] = ((pdfs as Pdf[]) ?? [])
      .filter((p) => p.unidade_id === u)
      .map((p) => {
        const venc = Array.isArray(p.vencimentos) ? p.vencimentos : [];
        const total = venc.reduce((a, v) => a + (Number(v.valorCentavos) || 0), 0);
        return { vencimento: p.fatura?.vencimento ?? venc[0]?.data ?? null, finalCartao: p.fatura?.finalCartao ?? null, totalCentavos: total > 0 ? total : null };
      });
    const linhas = faturasDoDia(hoje, cartoes, registradas, lidos);
    if (linhas.length) porUnidade.set(u, linhas);
  }
  return porUnidade;
}
