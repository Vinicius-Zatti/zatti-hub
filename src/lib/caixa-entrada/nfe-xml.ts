import { cfopDeBonificacao } from "./bonificacao";
import { ratear } from "./classificacao";
import type { ExtracaoDocumento, ItemExtraido } from "./extracao";

// Leitura determinística do XML da NF-e (modelo 55) ou NFC-e (65): sem IA, sem custo. Pega emitente,
// número, emissão, itens (xProd e vProd líquido de desconto) e as duplicatas (vencimentos). O XML é dado não confiável: nada aqui executa, só lê texto de tags.
// IPI e ICMS ST (com FCP ST) cobrados na nota são CMV, não imposto à parte (Vinícius, 03/12/2026):
// entram embutidos no valor de cada item. Sem valor por item, o total da nota é rateado pelo valor
// líquido dos itens e a sobra de centavos vai para o maior item.
// Frete, seguro e outras despesas da nota também são custo do produto (Vinícius, 03/12/2026: o frete caía em
// "Descontos em entregas e frete grátis"): rateados pelo valor líquido dos itens, sem linha separada. Nota sem
// item com valor mantém a linha "Frete e outras despesas da nota", que vai para a conta de mercadorias.
// Item com CFOP de bonificação (15/12/2026) sai marcado. Em nota mista, frete e impostos que só vêm no total
// são rateados entre os itens vendidos.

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

/** Parte de `extra` que cabe a cada item, proporcional ao peso; a sobra de centavos vai ao maior. */
function partes(pesos: number[], extra: number): number[] {
  return ratear(pesos, extra).map((v, n) => v - pesos[n]);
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
    const cfop = (tag(prod, "CFOP") ?? "").replace(/\D/g, "").slice(0, 4) || null;
    return { descricao: (tag(prod, "xProd") ?? "Item").slice(0, 200), valorCentavos: bruto - desconto, impostos: ipi + st, cfop, bonificado: cfopDeBonificacao(cfop) };
  });
  const impostosNota = centavos(tag(total, "vIPI")) + centavos(tag(total, "vST")) + centavos(tag(total, "vFCPST"));
  // Cada item soma o IPI e o ICMS ST dele; o que o total da nota tiver a mais (nota que só traz os totais) é rateado.
  const mista = itens.some((i) => !i.bonificado && i.valorCentavos > 0);
  const pesos = itens.map((i) => (mista && i.bonificado ? 0 : i.valorCentavos));
  const impostosRateados = partes(pesos, impostosNota - itens.reduce((a, i) => a + i.impostos, 0));
  const frete = centavos(tag(total, "vFrete")) + centavos(tag(total, "vOutro")) + centavos(tag(total, "vSeg"));
  const temBase = itens.some((i) => i.valorCentavos > 0);
  const acrescimos = partes(pesos, temBase ? frete : 0);
  const linhas: ItemExtraido[] = itens.map((i, n) => ({
    descricao: i.descricao,
    valorCentavos: i.valorCentavos + i.impostos + impostosRateados[n] + acrescimos[n],
    planoContasCodigo: null,
    ...(i.cfop ? { cfop: i.cfop } : {}),
    ...(i.bonificado ? { bonificado: true } : {}),
  }));
  if (frete > 0 && !temBase) linhas.push({ descricao: "Frete e outras despesas da nota", valorCentavos: frete, planoContasCodigo: null });
  const valorTotal = centavos(tag(total, "vNF"));
  const vencimentos = todas(xml, "dup")
    .map((dup) => ({ data: dataIso(tag(dup, "dVenc")), valorCentavos: centavos(tag(dup, "vDup")) }))
    .filter((v): v is { data: string; valorCentavos: number } => v.data !== null && v.valorCentavos > 0);
  const documento = tag(emit, "CNPJ") ?? tag(emit, "CPF");
  const destinatario = tag(tag(xml, "dest") ?? "", "CNPJ");
  return {
    tipoDocumento: "nota_fiscal",
    contraparteNome: (tag(emit, "xNome") ?? "").slice(0, 160) || null,
    contraparteDocumento: documento && /^\d{11}(\d{3})?$/.test(documento) ? documento : null,
    pagadorDocumento: destinatario && /^\d{14}$/.test(destinatario) ? destinatario : null,
    numero: tag(ide, "nNF"),
    dataEmissao: dataIso(tag(ide, "dhEmi") ?? tag(ide, "dEmi")),
    valorTotalCentavos: valorTotal,
    vencimentos,
    itens: linhas.filter((i) => i.valorCentavos > 0 || i.bonificado),
    fonte: "xml_nfe",
    observacao: null,
    naturezaOperacao: tag(ide, "natOp")?.slice(0, 120) || null,
  };
}
