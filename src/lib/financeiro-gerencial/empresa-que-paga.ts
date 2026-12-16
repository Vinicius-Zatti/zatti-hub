/** Empresa que paga (16/12/2026): unidade com mais de um CNPJ (The House: Bros e Starks) diz contra qual deles a
 * nota ou o boleto foi emitido. Funções puras. Unidade com um CNPJ só não vê campo, coluna nem filtro. */

import { formatarDocumento, soDigitos } from "@/lib/financeiro-gerencial/caixa-entrada-tela";

export type Empresa = { id: string; nome: string; cnpj: string };

/** O recurso só existe na unidade com duas ou mais empresas ativas. */
export function usaEmpresaQuePaga(empresas: Empresa[]): boolean {
  return empresas.length >= 2;
}

/** Empresa do CNPJ lido na nota ou no boleto. Só casa com os 14 dígitos iguais; senão null, nunca palpite. */
export function empresaDoDocumento(empresas: Empresa[], documento: string | null | undefined): Empresa | null {
  const d = soDigitos(documento);
  return d.length === 14 ? (empresas.find((e) => e.cnpj === d) ?? null) : null;
}

/** "Bros (22.985.699/0001-29)" */
export function rotuloEmpresa(e: Empresa): string {
  return `${e.nome} (${formatarDocumento(e.cnpj)})`;
}

/** Põe a empresa em cada título: a da nota; sem ela, a do lançamento (conta avulsa que virou rateio guarda a dela). */
export function comEmpresa<T extends { documentoId: string | null; lancamentoId: string }>(
  titulos: T[],
  porDocumento: Map<string, string>,
  porLancamento: Map<string, string>,
): (T & { empresaId: string | null })[] {
  return titulos.map((t) => ({
    ...t,
    empresaId: (t.documentoId ? porDocumento.get(t.documentoId) : undefined) ?? porLancamento.get(t.lancamentoId) ?? null,
  }));
}
