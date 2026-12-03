import { describe, expect, it } from "vitest";
import {
  corrigirDataInvertida,
  agruparLinhasPorPlano,
  centavosDeReais,
  codigosDosItens,
  extracaoDaIa,
  sugerirDocumento,
  sugerirPorItem,
  type ExtracaoDocumento,
} from "./extracao";
import { lerNfeXml } from "./nfe-xml";

const XML = `<?xml version="1.0"?><nfeProc><NFe><infNFe Id="NFe1"><ide><nNF>4521</nNF><dhEmi>2026-10-05T10:00:00-03:00</dhEmi></ide>
<emit><CNPJ>75315333000109</CNPJ><xNome>ATACADAO S.A. &amp; CIA</xNome></emit>
<det nItem="1"><prod><xProd>CARNE MOIDA 1KG</xProd><vProd>300.00</vProd></prod></det>
<det nItem="2"><prod><xProd>CAIXA PIZZA 35CM</xProd><vProd>100.00</vProd><vDesc>10.00</vDesc></prod></det>
<total><ICMSTot><vFrete>15.50</vFrete><vNF>405.50</vNF></ICMSTot></total>
<cobr><dup><nDup>001</nDup><dVenc>2026-10-20</dVenc><vDup>202.75</vDup></dup><dup><nDup>002</nDup><dVenc>2026-11-20</dVenc><vDup>202.75</vDup></dup></cobr>
</infNFe></NFe></nfeProc>`;

describe("lerNfeXml", () => {
  it("lê emitente, itens com desconto, frete rateado nos itens e duplicatas", () => {
    const e = lerNfeXml(XML) as ExtracaoDocumento;
    expect(e.contraparteNome).toBe("ATACADAO S.A. & CIA");
    expect(e.contraparteDocumento).toBe("75315333000109");
    expect(e.numero).toBe("4521");
    expect(e.dataEmissao).toBe("2026-10-05");
    // Frete de R$ 15,50 rateado pelo valor líquido (300,00 e 90,00), sem linha separada (03/12/2026).
    expect(e.itens.map((i) => i.valorCentavos)).toEqual([31193, 9357]);
    expect(e.itens.some((i) => /Frete/.test(i.descricao))).toBe(false);
    expect(e.valorTotalCentavos).toBe(40550);
    expect(e.vencimentos).toEqual([
      { data: "2026-10-20", valorCentavos: 20275 },
      { data: "2026-11-20", valorCentavos: 20275 },
    ]);
  });
  it("IPI e ICMS ST do item entram no custo do próprio item, sem linha separada", () => {
    const xml = `<nfeProc><NFe><infNFe Id="NFe1"><ide><nNF>77</nNF><dhEmi>2026-12-01T10:00:00-03:00</dhEmi></ide>
<emit><CNPJ>75315333000109</CNPJ><xNome>DISTRIBUIDORA</xNome></emit>
<det nItem="1"><prod><xProd>REFRIGERANTE 2L</xProd><vProd>100.00</vProd></prod><imposto><ICMS><ICMS10><CST>10</CST><vICMS>12.00</vICMS><vICMSST>18.40</vICMSST><vFCPST>2.00</vFCPST></ICMS10></ICMS><IPI><cEnq>999</cEnq><IPITrib><CST>50</CST><vIPI>5.00</vIPI></IPITrib></IPI></imposto></det>
<det nItem="2"><prod><xProd>CERVEJA LATA</xProd><vProd>50.00</vProd><vDesc>5.00</vDesc></prod><imposto><ICMS><ICMS60><CST>60</CST><vICMSSTRet>3.00</vICMSSTRet></ICMS60></ICMS><IPI><cEnq>999</cEnq><IPINT><CST>53</CST></IPINT></IPI></imposto></det>
<total><ICMSTot><vST>18.40</vST><vFCPST>2.00</vFCPST><vFrete>10.00</vFrete><vIPI>5.00</vIPI><vNF>180.40</vNF></ICMSTot></total>
</infNFe></NFe></nfeProc>`;
    const e = lerNfeXml(xml) as ExtracaoDocumento;
    expect(e.itens.map((i) => [i.descricao, i.valorCentavos])).toEqual([
      ["REFRIGERANTE 2L", 13230],
      ["CERVEJA LATA", 4810],
    ]);
    expect(e.itens.reduce((a, i) => a + i.valorCentavos, 0)).toBe(e.valorTotalCentavos);
  });
  it("nota só com IPI e ST no total rateia pelo valor líquido e a sobra vai ao maior item", () => {
    const xml = `<nfeProc><NFe><infNFe Id="NFe1"><ide><nNF>78</nNF><dhEmi>2026-12-01T10:00:00-03:00</dhEmi></ide>
<emit><CNPJ>75315333000109</CNPJ><xNome>DISTRIBUIDORA</xNome></emit>
<det nItem="1"><prod><xProd>A</xProd><vProd>100.00</vProd></prod></det>
<det nItem="2"><prod><xProd>B</xProd><vProd>100.00</vProd></prod></det>
<det nItem="3"><prod><xProd>C</xProd><vProd>110.00</vProd><vDesc>10.00</vDesc></prod></det>
<total><ICMSTot><vST>7.00</vST><vIPI>3.01</vIPI><vOutro>2.00</vOutro><vNF>312.01</vNF></ICMSTot></total>
</infNFe></NFe></nfeProc>`;
    const e = lerNfeXml(xml) as ExtracaoDocumento;
    expect(e.itens.map((i) => i.valorCentavos)).toEqual([10403, 10399, 10399]);
    expect(e.itens.some((i) => /IPI|ICMS ST/.test(i.descricao))).toBe(false);
    expect(e.itens.reduce((a, i) => a + i.valorCentavos, 0)).toBe(e.valorTotalCentavos);
  });
  it("não reconhece XML que não é NF-e", () => {
    expect(lerNfeXml("<foo>bar</foo>")).toBeNull();
  });
});

describe("sugerirDocumento", () => {
  it("agrupa itens por Plano de Contas e usa as duplicatas", () => {
    const e = lerNfeXml(XML) as ExtracaoDocumento;
    e.itens[0].planoContasCodigo = "c1";
    e.itens[1].planoContasCodigo = "c2";
    // Separa R$ 10,00 do primeiro item num terceiro do mesmo Plano de Contas (total da nota igual).
    e.itens[0].valorCentavos -= 1000;
    e.itens.push({ descricao: "Queijo", valorCentavos: 1000, planoContasCodigo: "c1" });
    const s = sugerirDocumento(e, "2026-10-11");
    expect(s.linhas.map((l) => [l.planoContasCodigo, l.valorCentavos])).toEqual([["c1", 31193], ["c2", 9357]]);
    expect(s.vencimentos).toHaveLength(2);
    expect(s.diferencaCentavos).toBe(0);
  });
  it("diferença sem item vira linha para a pessoa decidir e vencimento único na emissão", () => {
    const s = sugerirDocumento({ ...base, itens: [{ descricao: "Pão", valorCentavos: 900, planoContasCodigo: "c1" }] }, "2026-10-11");
    expect(s.linhas).toEqual([
      { planoContasCodigo: "c1", descricao: "Pão", valorCentavos: 900 },
      { planoContasCodigo: null, descricao: "Diferença para fechar com o total da nota", valorCentavos: 100 },
    ]);
    expect(s.vencimentos).toEqual([{ data: "2026-10-01", valorCentavos: 1000 }]);
  });
  it("desconto não detalhado abate da maior linha", () => {
    const s = sugerirDocumento({ ...base, itens: [{ descricao: "Queijo", valorCentavos: 1200, planoContasCodigo: "c1" }] }, "2026-10-11");
    expect(s.linhas).toEqual([{ planoContasCodigo: "c1", descricao: "Queijo", valorCentavos: 1000 }]);
  });
  it("abatimento maior que a maior linha devolve o total numa linha sem Plano de Contas", () => {
    const itens = [
      { descricao: "Carne", valorCentavos: 6000, planoContasCodigo: "c1" },
      { descricao: "Caixa", valorCentavos: 4000, planoContasCodigo: "c2" },
    ];
    const s = sugerirDocumento({ ...base, valorTotalCentavos: 3000, itens }, "2026-10-11");
    expect(s.linhas).toEqual([{ planoContasCodigo: null, descricao: "Itens não fecham com o total: revisar o rateio", valorCentavos: 3000 }]);
    expect(s.vencimentos).toEqual([{ data: "2026-10-01", valorCentavos: 3000 }]);
  });
});

describe("sugerirPorItem", () => {
  it("uma linha por item na ordem da nota, mesmo com o mesmo Plano de Contas", () => {
    const e = lerNfeXml(XML) as ExtracaoDocumento;
    e.itens[0].planoContasCodigo = "c1";
    e.itens[1].planoContasCodigo = "c2";
    const s = sugerirPorItem(e, "2026-10-11");
    expect(s.linhas.map((l) => [l.planoContasCodigo, l.descricao, l.valorCentavos])).toEqual([
      ["c1", "CARNE MOIDA 1KG", 31193],
      ["c2", "CAIXA PIZZA 35CM", 9357],
    ]);
    expect(s.vencimentos).toHaveLength(2);
    expect(s.diferencaCentavos).toBe(0);
  });
  it("diferença vira linha sem Plano de Contas e desconto que cabe abate do maior item", () => {
    const mais = sugerirPorItem({ ...base, itens: [{ descricao: "Pão", valorCentavos: 900, planoContasCodigo: "c1" }] }, "2026-10-11");
    expect(mais.linhas).toEqual([
      { planoContasCodigo: "c1", descricao: "Pão", valorCentavos: 900 },
      { planoContasCodigo: null, descricao: "Diferença para fechar com o total da nota", valorCentavos: 100 },
    ]);
    const itens = [
      { descricao: "Queijo", valorCentavos: 500, planoContasCodigo: "c1" },
      { descricao: "Presunto", valorCentavos: 800, planoContasCodigo: "c1" },
    ];
    const menos = sugerirPorItem({ ...base, itens }, "2026-10-11");
    expect(menos.linhas.map((l) => l.valorCentavos)).toEqual([500, 500]);
  });
  it("desconto maior que o maior item é rateado e a lista de itens continua", () => {
    const itens = Array.from({ length: 10 }, (_, i) => ({ descricao: `Item ${i + 1}`, valorCentavos: 1000, planoContasCodigo: "c1" }));
    const s = sugerirPorItem({ ...base, valorTotalCentavos: 8500, itens }, "2026-10-11");
    expect(s.linhas).toHaveLength(10);
    expect(s.linhas.reduce((a, l) => a + l.valorCentavos, 0)).toBe(8500);
    expect(s.vencimentos).toEqual([{ data: "2026-10-01", valorCentavos: 8500 }]);
  });
  it("sem itens cai na sugestão agrupada", () => {
    expect(sugerirPorItem(base, "2026-10-11")).toEqual(sugerirDocumento(base, "2026-10-11"));
  });
});

describe("agruparLinhasPorPlano", () => {
  it("soma itens do mesmo Plano de Contas na gravação", () => {
    const r = agruparLinhasPorPlano([
      { categoriaId: "a", descricao: "Picanha", valorCentavos: 6000 },
      { categoriaId: "b", descricao: "Sacola", valorCentavos: 500 },
      { categoriaId: "a", descricao: "Fraldinha", valorCentavos: 4000 },
    ]);
    expect(r).toEqual([
      { categoriaId: "a", descricao: "Picanha, Fraldinha", valorCentavos: 10000 },
      { categoriaId: "b", descricao: "Sacola", valorCentavos: 500 },
    ]);
  });
});

const base: ExtracaoDocumento = {
  tipoDocumento: "recibo", contraparteNome: "Padaria", contraparteDocumento: null, numero: null, dataEmissao: "2026-10-01",
  valorTotalCentavos: 1000, vencimentos: [], itens: [], fonte: "ia", observacao: null,
};

describe("saída da IA", () => {
  it("valida e converte, descartando código inventado", () => {
    const texto = JSON.stringify({
      tipo_documento: "boleto", contraparte_nome: "Bemdita Carnes", contraparte_documento: "12.345.678/0001-90", numero: "77",
      data_emissao: "2026-10-01", valor_total: "1.234,56", vencimentos: [{ data: "2026-10-15", valor: "1.234,56" }],
      itens: [{ descricao: "Carnes", valor: "1.234,56", plano_contas: "c9" }],
    });
    const e = extracaoDaIa(texto, new Set(["c1"]));
    expect(e).toMatchObject({ contraparteDocumento: "12345678000190", valorTotalCentavos: 123456, vencimentos: [{ data: "2026-10-15", valorCentavos: 123456 }] });
    expect(e?.itens[0].planoContasCodigo).toBeNull();
  });
  it("extrato bancário é reconhecido mesmo sem total e sem itens", () => {
    const texto = JSON.stringify({
      tipo_documento: "extrato", contraparte_nome: "Banco do Brasil", contraparte_documento: null, numero: null,
      data_emissao: "2026-11-20", valor_total: "0,00", vencimentos: [], itens: [],
    });
    const e = extracaoDaIa(texto, new Set());
    expect(e).toMatchObject({ tipoDocumento: "extrato", valorTotalCentavos: 0, itens: [] });
  });
  it("recusa JSON fora do formato", () => {
    expect(extracaoDaIa('{"tipo_documento":"nota"}', new Set())).toBeNull();
    expect(extracaoDaIa("não é json", new Set())).toBeNull();
    expect(codigosDosItens('{"codigos":["c1"]}', 2, new Set(["c1"]))).toBeNull();
  });
  it("converte valores em reais", () => {
    expect(centavosDeReais("R$ 1.234,56")).toBe(123456);
    expect(centavosDeReais("-5,00")).toBe(-500);
    expect(centavosDeReais("12.90")).toBe(1290);
    expect(centavosDeReais("1.500")).toBe(150000);
    expect(centavosDeReais("1.234.567")).toBe(123456700);
    expect(centavosDeReais("abc")).toBeNull();
  });
});

describe("corrigirDataInvertida (fatura da Betones, 01/12/2026)", () => {
  it("desinverte 2026-03-11 de pagamento/IOF lançado em 03/11 numa fatura que fechou 23/11", () => {
    expect(corrigirDataInvertida("2026-03-11", "2026-11-23", true)).toBe("2026-11-03");
  });
  it("não mexe em parcela antiga de compra (03/03, parcela 09/10)", () => {
    expect(corrigirDataInvertida("2026-03-03", "2026-11-23", false)).toBe("2026-03-03");
    expect(corrigirDataInvertida("2026-08-21", "2026-11-23", false)).toBe("2026-08-21");
  });
  it("não mexe em data recente certa", () => {
    expect(corrigirDataInvertida("2026-11-03", "2026-11-23", true)).toBe("2026-11-03");
  });
  it("data depois do fechamento que vira válida ao trocar", () => {
    expect(corrigirDataInvertida("2026-12-11", "2026-11-23", false)).toBe("2026-11-12");
  });
  it("sem saída melhor, devolve a data como veio", () => {
    expect(corrigirDataInvertida("2026-03-25", "2026-11-23", true)).toBe("2026-03-25");
    expect(corrigirDataInvertida(null, "2026-11-23", true)).toBeNull();
  });
});
