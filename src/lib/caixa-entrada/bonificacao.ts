import type { ExtracaoDocumento, ItemExtraido } from "./extracao";

// Nota de bonificação (Vinícius, 15/12/2026: "tinha que estar falando pra mim no sistema que é bonificação e
// não tem pagamento"). Quem decide é o CFOP de cada item: 5910 e 6910 (remessa em bonificação, doação ou
// brinde) não geram pagamento nem CMV (regra de 23/11/2026). A natureza da operação sozinha só avisa, e a forma
// de pagamento do XML (tPag) não conta. Amostra, comodato e outras remessas seguem como nota comum.

const CFOP_BONIFICACAO = new Set(["5910", "6910"]);

export function cfopDeBonificacao(cfop: string | null | undefined): boolean {
  return CFOP_BONIFICACAO.has((cfop ?? "").replace(/\D/g, ""));
}

export type Bonificacao = {
  /** "total": todos os itens são bonificados. "parcial": há itens vendidos na mesma nota. */
  tipo: "total" | "parcial";
  /** Soma dos itens bonificados. */
  valorCentavos: number;
  /** O que sobra a pagar (itens vendidos). Zero na nota toda bonificada. */
  aPagarCentavos: number;
  /** Motivo para a pessoa conferir antes de lançar; null quando a conta fecha. */
  conferir: string | null;
};

type Lida = Pick<ExtracaoDocumento, "itens" | "valorTotalCentavos" | "vencimentos">;

const reais = (c: number) => `R$ ${(c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const somar = (itens: { valorCentavos: number }[]) => itens.reduce((a, i) => a + i.valorCentavos, 0);

export function itensVendidos(itens: ItemExtraido[]): ItemExtraido[] {
  return itens.filter((i) => !i.bonificado);
}

/** null = nenhum item bonificado: a nota segue exatamente como sempre. */
export function analisarBonificacao(e: Lida): Bonificacao | null {
  const bonificados = e.itens.filter((i) => i.bonificado);
  if (bonificados.length === 0) return null;
  const vendidos = itensVendidos(e.itens);
  const valorCentavos = somar(bonificados);
  const cobrado = somar(e.vencimentos);
  if (vendidos.length === 0) {
    return {
      tipo: "total",
      valorCentavos,
      aPagarCentavos: 0,
      conferir: cobrado > 0 ? `Os itens são de bonificação, mas a nota traz cobrança de ${reais(cobrado)}. Confira com o fornecedor antes de lançar.` : null,
    };
  }
  const somaVendidos = somar(vendidos);
  // O total da nota costuma incluir a bonificação; quando já é igual aos itens vendidos, ela não estava somada.
  const descontado = e.valorTotalCentavos === somaVendidos ? somaVendidos : e.valorTotalCentavos - valorCentavos;
  const aPagarCentavos = descontado > 0 ? descontado : Math.max(0, somaVendidos);
  let conferir: string | null = null;
  if (cobrado > 0 && cobrado !== aPagarCentavos) {
    conferir = `Os itens vendidos somam ${reais(aPagarCentavos)}, mas as parcelas da nota somam ${reais(cobrado)}. Confira com o fornecedor antes de lançar.`;
  } else if (aPagarCentavos !== somaVendidos) {
    conferir = `O total da nota sem a bonificação é ${reais(aPagarCentavos)}, mas os itens vendidos somam ${reais(somaVendidos)}. Confira antes de lançar.`;
  }
  return { tipo: "parcial", valorCentavos, aPagarCentavos, conferir };
}

/** Natureza da operação fala em bonificação e nenhum item tem o CFOP: só avisa, o pagamento não muda. */
export function avisoDaNatureza(natureza: string | null | undefined, itens: ItemExtraido[]): string | null {
  if (!natureza || itens.some((i) => i.bonificado)) return null;
  const texto = natureza.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
  return /BONIFICA|DOACAO|BRINDE/.test(texto)
    ? "A natureza da nota fala em bonificação, mas o CFOP dos itens não. Confira se há algo a pagar."
    : null;
}

/** Nada a pagar: nota toda bonificada e sem cobrança. */
export function semPagamento(e: { bonificacao?: Bonificacao | null } | null | undefined): boolean {
  return e?.bonificacao?.tipo === "total" && e.bonificacao.conferir === null;
}
