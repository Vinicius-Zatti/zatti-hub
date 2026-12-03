import { ratear } from "./classificacao";
import type { ExtracaoDocumento } from "./extracao";

// Leitura determinística do XML da NF-e (modelo 55) ou NFC-e (65): sem IA, sem custo. Pega emitente,
// número, emissão, itens (xProd e vProd líquido de desconto) e as duplicatas (vencimentos). O XML é dado não confiável: nada aqui executa, só lê texto de tags.
// IPI e ICMS ST (com FCP ST) cobrados na nota são CMV, não imposto à parte (Vinícius, 03/12/2026):
// entram embutidos no valor de cada item. Sem valor por item, o total da nota é rateado pelo valor
// líquido dos itens e a sobra de centavos vai para o maior item.
// Frete, seguro e outras despesas da nota também são custo do produto (Vinícius, 03/12/2026: o frete caía em
// "Descontos em entregas e frete grátis"): rateados pelo valor líquido dos itens, sem linha separada. Nota sem
// item com valor mantém a linha "Frete e outras despesas da nota", que vai para a conta de mercadorias.

function tag(xml: string, nome: string): string | null {
  const m = new RegExp(`<(?:[a-zA-Z0-9]+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[a-zA-Z0-9]+:)?${nome}>`).exec(xml);
  return m ? decodificar(m[1].trim()) : null;
}

function todas(xml: string, nome: string): string[] {
  const re = new RegExp(`<(?:[a-zA-Z0-9]+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[a-zA-Z0-9]+:)?${nome}>`, "g");
  return Array.from(xml.matchAll(re), (m) => m[1]);
}

function decodificar(texto: string): string {
  return texto
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function centavos(texto: string | null): number {
  if (!texto || !/^\d+(\.\d{1,10})?$/.test(texto)) return 0;
  return Math.round(Number(texto) * 100);
}

function dataIso(texto: string | null): string | null {
  const m = texto ? /^(\d{4}-\d{2}-\d{2})/.exec(texto) : null;
  return m ? m[1] : null;
}

export function pareceNfeXml(texto: string): boolean {
  return /<(?:[a-zA-Z0-9]+:)?infNFe[\s>]/.test(texto);
}

/** Chave de acesso (44 dígitos): do Id do infNFe ou, na falta, do protocolo. Trava contra nota em dobro. */
export function chaveDaNfe(xml: string): string | null {
  const doId = /<(?:[a-zA-Z0-9]+:)?infNFe\s[^>]*Id="NFe(\d{44})"/.exec(xml);
  if (doId) return doId[1];
  const doProt = tag(xml, "chNFe");
  return doProt && /^\d{44}$/.test(doProt) ? doProt : null;
}

/**
 * Soma a cada item o IPI e o ICMS ST do próprio item. O que o total da nota tiver a mais do que a soma
 * por item (nota que só traz os totais) é rateado pelo valor líquido; a sobra de centavos vai ao maior item.
 */
function embutirImpostos(itens: { valorCentavos: number; impostos: number }[], impostosNota: number): number[] {
  const valores = itens.map((i) => i.valorCentavos + i.impostos);
  const restante = impostosNota - itens.reduce((a, i) => a + i.impostos, 0);
  const base = itens.reduce((a, i) => a + Math.max(0, i.valorCentavos), 0);
  if (restante <= 0 || base <= 0) return valores;
  let distribuido = 0;
  itens.forEach((i, n) => {
    const parte = Math.floor((restante * Math.max(0, i.valorCentavos)) / base);
    valores[n] += parte;
    distribuido += parte;
  });
  const maior = itens.reduce((m, i, n) => (i.valorCentavos > itens[m].valorCentavos ? n : m), 0);
  valores[maior] += restante - distribuido;
  return valores;
}

export function lerNfeXml(xml: string): ExtracaoDocumento | null {
  if (!pareceNfeXml(xml)) return null;
  const emit = tag(xml, "emit") ?? "";
  const ide = tag(xml, "ide") ?? "";
  const total = tag(xml, "ICMSTot") ?? "";
  const itens = todas(xml, "det").map((det) => {
    const prod = tag(det, "prod") ?? "";
    const imposto = tag(det, "imposto") ?? "";
    const icms = tag(imposto, "ICMS") ?? "";
    const bruto = centavos(tag(prod, "vProd"));
    const desconto = centavos(tag(prod, "vDesc"));
    const ipi = centavos(tag(tag(tag(imposto, "IPI") ?? "", "IPITrib") ?? "", "vIPI"));
    const st = centavos(tag(icms, "vICMSST")) + centavos(tag(icms, "vFCPST"));
    return { descricao: (tag(prod, "xProd") ?? "Item").slice(0, 200), valorCentavos: bruto - desconto, impostos: ipi + st };
  });
  const impostosNota = centavos(tag(total, "vIPI")) + centavos(tag(total, "vST")) + centavos(tag(total, "vFCPST"));
  const comImpostos = embutirImpostos(itens, impostosNota);
  const frete = centavos(tag(total, "vFrete")) + centavos(tag(total, "vOutro")) + centavos(tag(total, "vSeg"));
  const temBase = itens.some((i) => i.valorCentavos > 0);
  const acrescimos = ratear(itens.map((i) => i.valorCentavos), temBase ? frete : 0).map((v, n) => v - itens[n].valorCentavos);
  const linhas = itens.map((i, n) => ({ descricao: i.descricao, valorCentavos: comImpostos[n] + acrescimos[n], planoContasCodigo: null as string | null }));
  if (frete > 0 && !temBase) linhas.push({ descricao: "Frete e outras despesas da nota", valorCentavos: frete, planoContasCodigo: null });
  const valorTotal = centavos(tag(total, "vNF"));
  const vencimentos = todas(xml, "dup")
    .map((dup) => ({ data: dataIso(tag(dup, "dVenc")), valorCentavos: centavos(tag(dup, "vDup")) }))
    .filter((v): v is { data: string; valorCentavos: number } => v.data !== null && v.valorCentavos > 0);
  const documento = tag(emit, "CNPJ") ?? tag(emit, "CPF");
  return {
    tipoDocumento: "nota_fiscal",
    contraparteNome: (tag(emit, "xNome") ?? "").slice(0, 160) || null,
    contraparteDocumento: documento && /^\d{11}(\d{3})?$/.test(documento) ? documento : null,
    numero: tag(ide, "nNF"),
    dataEmissao: dataIso(tag(ide, "dhEmi") ?? tag(ide, "dEmi")),
    valorTotalCentavos: valorTotal,
    vencimentos,
    itens: linhas.filter((i) => i.valorCentavos > 0),
    fonte: "xml_nfe",
    observacao: null,
  };
}
