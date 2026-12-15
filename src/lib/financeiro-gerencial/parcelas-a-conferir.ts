/**
 * Parcelas a conferir (Vinícius, 15/12/2026, Visconde): cada duplicata da nota da Sefaz que ainda não foi lançada
 * aparece em Contas a pagar como "a conferir". Nada é gravado em fin_parcelas: a lista sai da leitura da nota na
 * Caixa de Entrada, por isso não entra na DRE, no saldo nem nos cartões da tela, e some quando a nota é lançada,
 * anexada ou descartada. Quem confirma é a pessoa, em "Conferir e lançar".
 */
import type { GrupoTitulo } from "@/lib/financeiro-gerencial/contas-pagar-receber";
import type { EntradaComVencimentos } from "@/lib/financeiro-gerencial/notas-vencendo";
import { normalizarBusca } from "@/lib/busca";

export type ParcelaAConferir = {
  chave: string;
  entradaId: string;
  fornecedor: string;
  numero: string | null;
  parcela: number;
  totalParcelas: number;
  vencimento: string;
  valorCentavos: number;
  /** Já existe conta lançada que parece ser esta: avisa antes de a pessoa lançar em dobro. */
  pareceLancada: boolean;
};

const PENDENTES = new Set(["recebido", "lendo", "lido", "falhou"]);
/** Texto que a captura da Sefaz grava na nota cancelada pelo fornecedor (fin_sefaz_progresso). */
const CANCELADA = /cancelada pelo fornecedor/i;
const soNumero = (n: string | null | undefined) => (n ?? "").replace(/\D/g, "").replace(/^0+/, "");

type ContaLancada = Pick<GrupoTitulo, "documentoNumero" | "contraparteId" | "dataPrevista" | "valor">;

export function parcelasAConferir(entradas: EntradaComVencimentos[], lancadas: ContaLancada[]): ParcelaAConferir[] {
  const saida: ParcelaAConferir[] = [];
  for (const e of entradas) {
    if (e.canal !== "sefaz" || !PENDENTES.has(e.situacao) || CANCELADA.test(e.extracao?.observacao ?? "")) continue;
    const duplicatas = (e.extracao?.vencimentos ?? [])
      .filter((v) => /^\d{4}-\d{2}-\d{2}$/.test(v?.data ?? "") && Number.isInteger(v.valorCentavos) && v.valorCentavos > 0)
      .sort((a, b) => a.data.localeCompare(b.data));
    const numero = soNumero(e.extracao?.numero);
    const contraparteId = e.extracao?.contraparteId ?? null;
    duplicatas.forEach((v, i) => {
      const pareceLancada = lancadas.some((c) => {
        if (Math.round(c.valor * 100) !== v.valorCentavos) return false;
        const mesmaNota = numero !== "" && soNumero(c.documentoNumero) === numero;
        const mesmaConta = contraparteId !== null && c.contraparteId === contraparteId && c.dataPrevista === v.data;
        return mesmaNota || mesmaConta;
      });
      saida.push({
        chave: `${e.id}:${i + 1}`,
        entradaId: e.id,
        fornecedor: e.extracao?.contraparteNome?.trim() || "Fornecedor não identificado",
        numero: e.extracao?.numero ?? null,
        parcela: i + 1,
        totalParcelas: duplicatas.length,
        vencimento: v.data,
        valorCentavos: v.valorCentavos,
        pareceLancada,
      });
    });
  }
  return saida.sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.fornecedor.localeCompare(b.fornecedor, "pt-BR"));
}

/** Busca e período de vencimento da tela valem também para esta lista. */
export function filtrarAConferir(
  parcelas: ParcelaAConferir[],
  filtro: { vencimentoDe?: string; vencimentoAte?: string; busca?: string },
): ParcelaAConferir[] {
  const termo = normalizarBusca(filtro.busca ?? "");
  return parcelas.filter(
    (p) =>
      (!filtro.vencimentoDe || p.vencimento >= filtro.vencimentoDe) &&
      (!filtro.vencimentoAte || p.vencimento <= filtro.vencimentoAte) &&
      (!termo || normalizarBusca(`${p.fornecedor} ${p.numero ?? ""}`).includes(termo)),
  );
}
