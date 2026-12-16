import { describe, expect, it } from "vitest";
import type { Titulo } from "@/lib/banco/financeiro-documentos";
import { ESQUEMA_CAIXA, extracaoDaIa } from "@/lib/caixa-entrada/extracao";
import { lerNfeXml } from "@/lib/caixa-entrada/nfe-xml";
import { documentoFinanceiroEntradaSchema } from "@/lib/validacao";
import { agruparTitulos, filtrarGrupos, gerarCsvTitulos, SEM_EMPRESA } from "./contas-pagar-receber";
import { comEmpresa, empresaDoDocumento, rotuloEmpresa, usaEmpresaQuePaga, type Empresa } from "./empresa-que-paga";

const ALFA: Empresa = { id: "e-alfa", nome: "Alfa", cnpj: "11222333000181" };
const BETA: Empresa = { id: "e-beta", nome: "Beta", cnpj: "44555666000109" };
const EMPRESAS = [ALFA, BETA];

function titulo(parcelaId: string, p: Partial<Titulo> = {}): Titulo {
  return {
    parcelaId,
    lancamentoId: `l-${parcelaId}`,
    tipo: "despesa",
    descricao: "Compra",
    categoriaId: "cat",
    categoriaNome: "Mercadorias",
    contraparteId: null,
    contraparteNome: null,
    documentoId: null,
    documentoNumero: null,
    documentoDescricao: null,
    vencimentoDocumento: null,
    numero: 1,
    totalParcelas: 1,
    dataPrevista: "2026-12-22",
    dataCompetencia: "2026-12-01",
    contaFinanceiraId: null,
    valor: 10,
    valorBaixado: 0,
    saldo: 10,
    status: "aberto",
    pagamentos: [],
    ...p,
  };
}

describe("empresa que paga", () => {
  it("só liga com duas ou mais empresas", () => {
    expect([[], [ALFA], EMPRESAS].map(usaEmpresaQuePaga)).toEqual([false, false, true]);
  });

  it("casa só com o CNPJ inteiro e igual, nunca por aproximação", () => {
    expect(empresaDoDocumento(EMPRESAS, "11.222.333/0001-81")).toBe(ALFA);
    for (const d of ["11222333000182", "11222333", "", null, undefined]) expect(empresaDoDocumento(EMPRESAS, d)).toBeNull();
    expect(rotuloEmpresa(ALFA)).toBe("Alfa (11.222.333/0001-81)");
  });

  it("conta de nota usa a empresa da nota; avulsa, a do lançamento", () => {
    const lista = [titulo("1", { documentoId: "d1", vencimentoDocumento: 1 }), titulo("2"), titulo("3")];
    const r = comEmpresa(lista, new Map([["d1", ALFA.id]]), new Map([["l-1", BETA.id], ["l-2", BETA.id]]));
    expect(r.map((t) => t.empresaId)).toEqual([ALFA.id, BETA.id, null]);
    const grupos = agruparTitulos(r);
    expect(filtrarGrupos(grupos, { empresaId: BETA.id }).map((g) => g.parcelaId)).toEqual(["2"]);
    expect(filtrarGrupos(grupos, { empresaId: SEM_EMPRESA }).map((g) => g.parcelaId)).toEqual(["3"]);
    expect(filtrarGrupos(grupos, {})).toHaveLength(3);
  });

  it("CSV ganha empresa e CNPJ só com mais de um CNPJ", () => {
    const grupos = agruparTitulos([titulo("1", { empresaId: ALFA.id }), titulo("2")]);
    const linhas = gerarCsvTitulos(grupos, "despesa", "2026-12-16", EMPRESAS).split("\r\n");
    expect(linhas[0]).toContain("Empresa que paga");
    expect(linhas[1]).toContain("11.222.333/0001-81");
    expect(linhas[2]).not.toContain("Alfa");
    expect(gerarCsvTitulos(grupos, "despesa", "2026-12-16")).not.toContain("Empresa que paga");
  });

  it("XML: o pagador é o destinatário, nunca o emitente", () => {
    const xml = (dest: string) =>
      `<infNFe Id="x"><ide><nNF>1</nNF></ide><emit><CNPJ>${BETA.cnpj}</CNPJ><xNome>Fornecedor</xNome></emit>${dest}<total><ICMSTot><vNF>10.00</vNF></ICMSTot></total></infNFe>`;
    expect(lerNfeXml(xml(`<dest><CNPJ>${ALFA.cnpj}</CNPJ></dest>`))?.pagadorDocumento).toBe(ALFA.cnpj);
    expect(lerNfeXml(xml("<dest><CPF>12345678901</CPF></dest>"))?.pagadorDocumento).toBeNull();
    expect(lerNfeXml(xml(""))?.pagadorDocumento).toBeNull();
  });

  it("leitura por IA: aceita CNPJ com pontuação, recusa CPF e número incompleto", () => {
    const saida = (pagador: string | null) =>
      JSON.stringify({
        tipo_documento: "boleto",
        contraparte_nome: "Imobiliária",
        contraparte_documento: null,
        pagador_documento: pagador,
        numero: "1",
        data_emissao: null,
        valor_total: "10,00",
        vencimentos: [],
        itens: [],
      });
    const ler = (p: string | null) => extracaoDaIa(saida(p), new Set())?.pagadorDocumento;
    expect(ler("11.222.333/0001-81")).toBe(ALFA.cnpj);
    expect([ler("123.456.789-01"), ler("1122233300"), ler(null)]).toEqual([null, null, null]);
    expect(ESQUEMA_CAIXA.required).toContain("pagador_documento");
  });

  it("o formulário sem o campo continua valendo", () => {
    const id = "3f2b8c1e-5d4a-4b6f-9c7d-1a2b3c4d5e6f";
    const base = {
      chave: "doc-12345678",
      tipo: "despesa",
      contraparteId: null,
      numero: "",
      descricao: "Aluguel",
      dataEmissao: null,
      dataCompetencia: "2026-12-01",
      contaFinanceiraId: null,
      observacao: "",
      linhas: [{ categoriaId: id, descricao: "", valorCentavos: 100 }],
      vencimentos: [{ dataPrevista: "2026-12-22", valorCentavos: 100 }],
    };
    expect(documentoFinanceiroEntradaSchema.parse(base).empresaId).toBeUndefined();
    expect(documentoFinanceiroEntradaSchema.parse({ ...base, empresaId: null }).empresaId).toBeNull();
    expect(documentoFinanceiroEntradaSchema.safeParse({ ...base, empresaId: "x" }).success).toBe(false);
  });
});
