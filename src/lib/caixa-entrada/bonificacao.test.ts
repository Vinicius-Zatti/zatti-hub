import { describe, expect, it } from "vitest";
import { totalLido, valoresIniciaisDaExtracao, type ExtracaoComSugestao } from "@/lib/financeiro-gerencial/caixa-entrada-tela";
import { analisarBonificacao, avisoDaNatureza, semPagamento } from "./bonificacao";
import { aplicarRegrasDeCompra, embutirDespesasAcessorias } from "./classificacao";
import { extracaoDaIa, sugerirDocumento, sugerirPorItem, type ExtracaoDocumento } from "./extracao";
import { lerNfeXml } from "./nfe-xml";

const HOJE = "2026-12-15";
type Det = { nome: string; cfop: string; valor: string; desconto?: string; st?: string };

function xml({ natOp = "VENDA DE MERCADORIA", itens, total, dups = [], totais = "" }: { natOp?: string; itens: Det[]; total: string; dups?: [string, string][]; totais?: string }) {
  const det = itens
    .map(
      (i, n) =>
        `<det nItem="${n + 1}"><prod><xProd>${i.nome}</xProd><CFOP>${i.cfop}</CFOP><vProd>${i.valor}</vProd>${i.desconto ? `<vDesc>${i.desconto}</vDesc>` : ""}</prod>${
          i.st ? `<imposto><ICMS><ICMS10><vICMSST>${i.st}</vICMSST></ICMS10></ICMS></imposto>` : ""
        }</det>`,
    )
    .join("");
  const cobr = dups.length ? `<cobr>${dups.map(([d, v]) => `<dup><dVenc>${d}</dVenc><vDup>${v}</vDup></dup>`).join("")}</cobr>` : "";
  return `<nfeProc><NFe><infNFe Id="NFe1"><ide><natOp>${natOp}</natOp><nNF>6962</nNF><dhEmi>2026-12-14T10:00:00-03:00</dhEmi></ide>
<emit><CNPJ>43640703000197</CNPJ><xNome>CERVEJARIA</xNome></emit>${det}<total><ICMSTot>${totais}<vNF>${total}</vNF></ICMSTot></total>${cobr}
<pag><detPag><tPag>01</tPag><vPag>${total}</vPag></detPag></pag></infNFe></NFe></nfeProc>`;
}
const ler = (p: Parameters<typeof xml>[0]) => lerNfeXml(xml(p)) as ExtracaoDocumento;
const comTela = (e: ExtracaoDocumento): ExtracaoComSugestao => ({ ...e, bonificacao: analisarBonificacao(e), sugestao: sugerirDocumento(e, HOJE), contraparteId: null });

describe("nota toda bonificada (Breedom NF 6962)", () => {
  const e = ler({ natOp: "REMESSA EM BONIFICACAO, DOACAO OU BRINDE", itens: [{ nome: "CHOPE BREEDOM LAGER", cfop: "5910", valor: "129.79" }], total: "129.79" });

  it("não sugere linha nem vencimento, mesmo com tPag 01", () => {
    expect(e.itens).toEqual([{ descricao: "CHOPE BREEDOM LAGER", valorCentavos: 12979, planoContasCodigo: null, cfop: "5910", bonificado: true }]);
    expect(analisarBonificacao(e)).toEqual({ tipo: "total", valorCentavos: 12979, aPagarCentavos: 0, conferir: null });
    expect(sugerirDocumento(e, HOJE)).toEqual({ linhas: [], vencimentos: [], diferencaCentavos: 0 });
    expect(sugerirPorItem(e, HOJE)).toEqual({ linhas: [], vencimentos: [], diferencaCentavos: 0 });
  });
  it("a tela mostra que não há nada a pagar", () => {
    const t = comTela(e);
    expect(semPagamento(t)).toBe(true);
    expect(totalLido(t)).toBe(0);
    expect(valoresIniciaisDaExtracao(t, HOJE, new Set()).vencimentos).toBeUndefined();
  });
  it("com cobrança na nota pede conferência e não some com a parcela", () => {
    const c = ler({ itens: [{ nome: "CHOPE", cfop: "6910", valor: "100.00" }], total: "100.00", dups: [["2026-12-20", "18.00"]] });
    expect(semPagamento({ bonificacao: analisarBonificacao(c) })).toBe(false);
    expect(analisarBonificacao(c)?.conferir).toContain("R$ 18,00");
    expect(sugerirPorItem(c, HOJE)).toMatchObject({ linhas: [{ planoContasCodigo: null, valorCentavos: 1800 }], vencimentos: [{ data: "2026-12-20", valorCentavos: 1800 }] });
  });
});

describe("nota mista", () => {
  const itens: Det[] = [
    { nome: "CHOPE PILSEN", cfop: "5102", valor: "500.00" },
    { nome: "CHOPE LAGER", cfop: "5910", valor: "100.00" },
  ];
  it("só os itens vendidos viram pagamento e o frete do total fica com eles", () => {
    const e = ler({ itens, total: "610.00", totais: "<vFrete>10.00</vFrete>", dups: [["2026-12-28", "510.00"]] });
    expect(e.itens.map((i) => [i.valorCentavos, i.bonificado ?? false])).toEqual([[51000, false], [10000, true]]);
    expect(analisarBonificacao(e)).toEqual({ tipo: "parcial", valorCentavos: 10000, aPagarCentavos: 51000, conferir: null });
    const s = sugerirPorItem(e, HOJE);
    expect(s.linhas.map((l) => [l.descricao, l.valorCentavos])).toEqual([["CHOPE PILSEN", 51000]]);
    expect(s.vencimentos).toEqual([{ data: "2026-12-28", valorCentavos: 51000 }]);
    expect(totalLido(comTela(e))).toBe(510);
  });
  it("sem duplicata, um vencimento só com o valor dos itens vendidos", () => {
    expect(sugerirDocumento(ler({ itens, total: "600.00" }), HOJE).vencimentos).toEqual([{ data: "2026-12-14", valorCentavos: 50000 }]);
  });
  it("duplicatas que não fecham ficam como vieram e pedem conferência", () => {
    const e = ler({ itens: [itens[0], { ...itens[1], st: "12.00" }], total: "612.00", totais: "<vST>12.00</vST>", dups: [["2026-12-28", "512.00"]] });
    expect(analisarBonificacao(e)?.conferir).toContain("R$ 512,00");
    const s = sugerirPorItem(e, HOJE);
    expect(s.linhas.reduce((a, l) => a + l.valorCentavos, 0)).toBe(50000);
    expect(s.vencimentos).toEqual([{ data: "2026-12-28", valorCentavos: 51200 }]);
  });
  it("bonificação que não soma no total da nota não é descontada de novo", () => {
    const e = ler({ itens, total: "500.00" });
    expect(analisarBonificacao(e)).toMatchObject({ aPagarCentavos: 50000, conferir: null });
  });
  it("item bonificado com 100% de desconto continua marcado", () => {
    const e = ler({ itens: [itens[0], { ...itens[1], desconto: "100.00" }], total: "500.00", dups: [["2026-12-28", "500.00"]] });
    expect(e.itens[1]).toMatchObject({ bonificado: true, valorCentavos: 0 });
    expect(analisarBonificacao(e)?.conferir).toBeNull();
    expect(sugerirPorItem(e, HOJE).linhas).toHaveLength(1);
  });
  it("item bonificado nunca recebe Plano de Contas", () => {
    const contas = [{ id: "beb", nome: "Bebidas", caminho: "CMV > Bebidas", papelDre: "cmc_mercadorias", codigoSistema: "cmc_bebidas" }];
    expect(aplicarRegrasDeCompra(ler({ itens: itens.map((i) => ({ ...i, nome: i.nome.replace("CHOPE", "CERVEJA") })), total: "600.00" }).itens, contas, true).map((i) => i.planoContasCodigo)).toEqual(["beb", null]);
  });
  it("frete lido pela IA não vai para o item bonificado", () => {
    const r = embutirDespesasAcessorias([
      { descricao: "Chope", valorCentavos: 1000, planoContasCodigo: null },
      { descricao: "Brinde", valorCentavos: 1000, planoContasCodigo: null, bonificado: true },
      { descricao: "Frete", valorCentavos: 100, planoContasCodigo: null },
    ]);
    expect(r.map((i) => i.valorCentavos)).toEqual([1100, 1000]);
  });
});

describe("o que não muda", () => {
  it("venda comum sem duplicata segue com vencimento na emissão", () => {
    const e = ler({ itens: [{ nome: "CHOPE", cfop: "5102", valor: "129.79" }], total: "129.79" });
    expect(analisarBonificacao(e)).toBeNull();
    expect(sugerirDocumento(e, HOJE)).toEqual({
      linhas: [{ planoContasCodigo: null, descricao: "CHOPE", valorCentavos: 12979 }],
      vencimentos: [{ data: "2026-12-14", valorCentavos: 12979 }],
      diferencaCentavos: 0,
    });
  });
  it("amostra, comodato e outras remessas seguem como nota comum", () => {
    for (const cfop of ["5911", "5908", "5949", "5920"]) {
      const e = ler({ natOp: "REMESSA", itens: [{ nome: "BARRIL", cfop, valor: "50.00" }], total: "50.00" });
      expect(analisarBonificacao(e)).toBeNull();
      expect(sugerirDocumento(e, HOJE).vencimentos).toHaveLength(1);
    }
  });
  it("natureza de bonificação com CFOP de venda só avisa", () => {
    const e = ler({ natOp: "Remessa em bonificação", itens: [{ nome: "CHOPE", cfop: "5102", valor: "50.00" }], total: "50.00" });
    expect(avisoDaNatureza(e.naturezaOperacao, e.itens)).toContain("Confira");
    expect(sugerirDocumento(e, HOJE).vencimentos).toEqual([{ data: "2026-12-14", valorCentavos: 5000 }]);
  });
  it("CFOP de bonificação decide mesmo com natureza de venda", () => {
    const e = ler({ natOp: "VENDA", itens: [{ nome: "CHOPE", cfop: "5.910", valor: "50.00" }], total: "50.00" });
    expect(avisoDaNatureza(e.naturezaOperacao, e.itens)).toBeNull();
    expect(semPagamento({ bonificacao: analisarBonificacao(e) })).toBe(true);
  });
  it("nota lida antes desta regra, sem CFOP, não muda", () => {
    const antiga = { ...ler({ itens: [{ nome: "CHOPE", cfop: "", valor: "50.00" }], total: "50.00" }) };
    expect(antiga.itens[0]).toEqual({ descricao: "CHOPE", valorCentavos: 5000, planoContasCodigo: null });
    expect(semPagamento(antiga)).toBe(false);
  });
});

describe("PDF ou foto lidos pela IA", () => {
  const saida = (cfop: string | null, tipo = "nota_fiscal") =>
    JSON.stringify({
      tipo_documento: tipo, contraparte_nome: "Cervejaria", contraparte_documento: null, numero: "1", natureza_operacao: "REMESSA EM BONIFICACAO", data_emissao: "2026-12-14",
      valor_total: "129,79", vencimentos: [], itens: [{ descricao: "Chope", valor: "129,79", cfop, plano_contas: null }],
    });
  it("usa o CFOP impresso", () => {
    expect(semPagamento({ bonificacao: analisarBonificacao(extracaoDaIa(saida("5910"), new Set()) as ExtracaoDocumento) })).toBe(true);
  });
  it("sem CFOP legível só avisa", () => {
    const e = extracaoDaIa(saida(null), new Set()) as ExtracaoDocumento;
    expect(analisarBonificacao(e)).toBeNull();
    expect(avisoDaNatureza(e.naturezaOperacao, e.itens)).not.toBeNull();
  });
});
