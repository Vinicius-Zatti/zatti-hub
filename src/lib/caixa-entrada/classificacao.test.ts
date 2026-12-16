import { describe, expect, it } from "vitest";
import {
  aplicarRegrasDeCompra,
  chaveDeNotaDeMercadoria,
  contaDoTipo,
  contasDeCompra,
  embutirDespesasAcessorias,
  linhaDoPlano,
  tipoDoItemDeCompra,
  type ContaClassificavel,
} from "./classificacao";
import { lerNfeXml } from "./nfe-xml";
import type { ExtracaoDocumento } from "./extracao";

// Plano padrão (como o do X-Tudo Burger em 03/12/2026).
const conta = (id: string, nome: string, papelDre: string, codigoSistema: string | null): ContaClassificavel => ({
  id,
  nome,
  caminho: nome,
  papelDre,
  codigoSistema,
});
const PLANO = [
  conta("emb", "Compras de embalagens", "cmc_embalagens", "cmc_compras_embalagens"),
  conta("beb", "Custo com bebidas", "cmc_mercadorias", "cmc_bebidas"),
  conta("merc", "Custo com mercadorias", "cmc_mercadorias", "cmc_compras_mercadorias"),
  conta("prot", "Custo com proteínas", "cmc_mercadorias", "cmc_proteinas"),
  conta("limp", "Limpeza", "custo_ocupacao", "co_limpeza"),
  conta("cons", "Material de consumo", "custo_ocupacao", "co_material_consumo"),
  conta("uten", "Utensílios e equipamentos", "custo_ocupacao", "co_utensilios_equipamentos"),
  conta("unif", "Uniformes e EPIs", "cmo", "cmo_uniformes_epis"),
  conta("frete-cli", "Descontos em entregas e frete grátis", "custo_venda_variavel", "cvv_entregas_fretes"),
  conta("desc", "Descontos concedidos", "deducao_receita", "deducao_descontos"),
  conta("mkt", "Agência e assessoria de marketing", "custo_comercial", "cc_agencia_marketing"),
];
const item = (descricao: string, valorCentavos: number, planoContasCodigo: string | null = null) => ({ descricao, valorCentavos, planoContasCodigo });

describe("tipoDoItemDeCompra", () => {
  it.each([
    // Os três itens reais que vieram errados em 03/12/2026.
    ["03748 BATATA BEM BATATA CRINKLE PCT 2KG CX 12KG ()", "mercadoria"],
    ["ENT - BARRIGA FATIADO REV", "proteina"],
    // Proteína.
    ["BACON FATIADO 1KG", "proteina"],
    ["FILE DE FRANGO CONG 1KG", "proteina"],
    ["LINGUICA TOSCANA", "proteina"],
    ["HAMBURGUER BOVINO 180G", "proteina"],
    ["TILAPIA FILE CONG", "proteina"],
    // Embalagem de verdade.
    ["CAIXA PIZZA 35CM", "embalagem"],
    ["SACOLA KRAFT G", "embalagem"],
    ["COPO DESCARTAVEL 300ML C/100", "embalagem"],
    ["TALHER DESCARTAVEL KIT", "embalagem"],
    ["CANUDO BIODEGRADAVEL", "embalagem"],
    ["POTE PLASTICO 250ML C/TAMPA", "embalagem"],
    ["FILME PVC 28CM", "embalagem"],
    ["EMB HAMBURGUER KRAFT", "embalagem"],
    // Bebida.
    ["COCA COLA LATA 350ML", "bebida"],
    ["REFRIG GUARANA 2L", "bebida"],
    ["AGUA MINERAL S/GAS 500ML", "bebida"],
    ["CERVEJA HEINEKEN LN 330", "bebida"],
    // Alimento que vem em caixa/pote/pacote continua alimento.
    ["MAIONESE HELLMANNS POTE 3KG", "mercadoria"],
    ["LEITE INTEGRAL CX 1L", "mercadoria"],
    ["QUEIJO MUSSARELA FATIADO", "mercadoria"],
    ["PAO BRIOCHE 12UN", "mercadoria"],
    // Limpeza, inclusive quando começa com palavra de bebida.
    ["AGUA SANITARIA 2L", "limpeza"],
    ["DETERGENTE NEUTRO 500ML", "limpeza"],
    ["SACO DE LIXO 100L", "limpeza"],
    // Itens reais da The House (out/nov 2026) que caíam em embalagem pela palavra SACO.
    ["SACO P LIXO PRETO 110 LT 4KG", "limpeza"],
    ["ROLO PERFEX GRANDE MULTI PLUS 300MT", "limpeza"],
    // Material de consumo, nunca embalagem (Vinícius, 07/12/2026).
    ["GUARDANAPO 22X20 C/50", "consumo"],
    ["PAPEL GUARDANAPO FOLHA DUPLA", "consumo"],
    ["PAPEL TOALHA INTERFOLHA 1000FLS", "consumo"],
    ["PAPEL HIGIENICO ROLAO 300M", "consumo"],
    ["TOUCA DESCARTAVEL C/100", "consumo"],
    ["LUVA VINIL DESCARTAVEL M", "consumo"],
    ["PALITO DE DENTE SACHE", "consumo"],
    ["PAPEL TO 100%CELULOSE LIMP MAX 19X20 VERDE", "consumo"],
    ["SACHES DE GUARDANAPOS DE PAPEL 30X15 C/250 X 2", "consumo"],
    // Copo: o material decide (Vinícius, 16/12/2026).
    ["COPO DE VIDRO AMERICANO 190ML", "utensilio"],
    ["COPO ACRÍLICO 500ML", "utensilio"],
    ["COPOS ACRILICOS LONG DRINK", "utensilio"],
    ["COPO PLASTICO PP 200ML", "embalagem"],
    ["COPO PAPEL 180ML", "embalagem"],
    ["COPO ACRILICO DESCARTAVEL", "embalagem"],
    ["EMB COPO 300ML", "embalagem"],
    ["TAMPA P/ COPO 300ML", "embalagem"],
    ["AGUA MINERAL COPO 200ML", "bebida"],
    ["COPO 300ML", null],
    // Uniformes e EPIs (Vinícius, 16/12/2026). O primeiro é real: Visconde, Flaire NF 438112.
    ["AVENTAL NAPA FORRADO PREVEMAX BRANCO 60X120MM", "uniforme"],
    ["CAMISETA POLO PRETA BORDADA M", "uniforme"],
    ["DÓLMÃ CHEF BRANCO G", "uniforme"],
    ["BOTA PVC BRANCA 40", "uniforme"],
    ["SAPATO DE SEGURANCA 41", "uniforme"],
    ["LUVA MALHA DE ACO M", "uniforme"],
    ["LUVA TERMICA FORNO", "uniforme"],
    ["PROTETOR AURICULAR PLUG", "uniforme"],
    ["AVENTAL DESCARTAVEL TNT C/10", "consumo"],
    ["LUVA DE SEGURANCA DESCARTAVEL", "consumo"],
    ["MASCARA DESCARTAVEL C/50", "consumo"],
    ["SACOLA CAMISETA 40X50", "embalagem"],
    ["SAC CAMISETA 40X50", "embalagem"],
    ["LUVA LATEX M", null],
    ["AVENTAL BRANCO", null],
    // Nome que não diz o que é: a IA decide.
    ["PRODUTO 123", null],
  ])("%s -> %s", (descricao, tipo) => {
    expect(tipoDoItemDeCompra(descricao)).toBe(tipo);
  });
});

describe("aplicarRegrasDeCompra", () => {
  it("corrige os três itens reais da Caixa de Entrada (X-Tudo, 03/12/2026)", () => {
    const itens = [
      item("03748 BATATA BEM BATATA CRINKLE PCT 2KG CX 12KG ()", 48564, "emb"),
      item("ENT - BARRIGA FATIADO REV", 65850, "merc"),
      item("Frete e outras despesas da nota", 2000, "frete-cli"),
    ];
    expect(aplicarRegrasDeCompra(itens, PLANO, true).map((i) => i.planoContasCodigo)).toEqual(["merc", "prot", "merc"]);
  });
  it("em nota de compra, conta de Deduções ou de custo de venda nunca fica; nome desconhecido sem regra vira null", () => {
    const itens = [item("PRODUTO X", 1000, "desc"), item("PRODUTO Y", 1000, "frete-cli"), item("PRODUTO Z", 1000, "merc")];
    expect(aplicarRegrasDeCompra(itens, PLANO, true).map((i) => i.planoContasCodigo)).toEqual([null, null, "merc"]);
  });
  it("fora de nota de compra (ex.: NFS-e) mantém a conta escolhida para nome desconhecido", () => {
    const itens = [item("COMISSAO PLATAFORMA", 1000, "frete-cli")];
    expect(aplicarRegrasDeCompra(itens, PLANO, false)[0].planoContasCodigo).toBe("frete-cli");
  });
  it("guardanapo vai para Material de consumo mesmo quando a IA escolheu embalagem (Vinícius, 07/12/2026)", () => {
    const itens = [item("GUARDANAPO 22X20 C/50", 1290, "emb"), item("CAIXA PIZZA 35CM", 5000, "emb")];
    expect(aplicarRegrasDeCompra(itens, PLANO, true).map((i) => i.planoContasCodigo)).toEqual(["cons", "emb"]);
  });
  it("plano personalizado acha Material de consumo pelo nome; sem a conta, a IA decide", () => {
    expect(contaDoTipo([conta("mc", "Material de consumo", "custo_ocupacao", null)], "consumo")?.id).toBe("mc");
    const semConta = PLANO.filter((c) => c.id !== "cons");
    expect(aplicarRegrasDeCompra([item("GUARDANAPO 22X20", 100, "emb")], semConta, true)[0].planoContasCodigo).toBe("emb");
  });
  it("copo de vidro vai para Utensílios, descartável para embalagem e sem material fica para conferir (16/12/2026)", () => {
    const itens = [item("COPO DE VIDRO 300ML", 5000, "emb"), item("COPO DESCARTAVEL 300ML", 900, "uten"), item("COPO 300ML", 900, "emb"), item("AGUA COPO 200ML", 900)];
    expect(aplicarRegrasDeCompra(itens, PLANO, true).map((i) => i.planoContasCodigo)).toEqual(["uten", "emb", null, "beb"]);
  });
  it("luva e avental sem indicação ficam para conferir; uniforme sem a conta na unidade também (16/12/2026)", () => {
    const itens = [item("AVENTAL NAPA FORRADO", 5000, "cons"), item("LUVA VINIL M", 900, "unif"), item("LUVA LATEX M", 900, "cons"), item("AVENTAL BRANCO", 900, "unif")];
    expect(aplicarRegrasDeCompra(itens, PLANO, true).map((i) => i.planoContasCodigo)).toEqual(["unif", "cons", null, null]);
    const sem = PLANO.filter((c) => c.id !== "unif");
    expect(aplicarRegrasDeCompra(itens, sem, true)[0].planoContasCodigo).toBeNull();
    expect(aplicarRegrasDeCompra(itens, [...sem, conta("u3", "Uniformes", "cmo", null)], true)[0].planoContasCodigo).toBe("u3");
  });
  it("sem a conta padrão, acha Utensílios pelo nome; sem nenhuma, fica para conferir", () => {
    const sem = PLANO.filter((c) => c.id !== "uten");
    const copo = [item("COPO DE VIDRO 300ML", 5000, "emb")];
    expect(aplicarRegrasDeCompra(copo, [...sem, conta("u2", "Utensílios e equipamentos", "custo_ocupacao", null)], true)[0].planoContasCodigo).toBe("u2");
    expect(aplicarRegrasDeCompra(copo, sem, true)[0].planoContasCodigo).toBeNull();
  });
  it("unidade sem conta de proteínas manda carne para mercadorias", () => {
    const semProteina = PLANO.filter((c) => c.id !== "prot");
    expect(aplicarRegrasDeCompra([item("CARNE MOIDA 1KG", 100)], semProteina, true)[0].planoContasCodigo).toBe("merc");
  });
  it("plano personalizado sem código de sistema acha a conta pelo papel e pelo nome", () => {
    const proprio = [
      conta("b2", "Bebidas", "cmc_mercadorias", null),
      conta("p2", "Carnes e proteínas", "cmc_mercadorias", null),
      conta("m2", "Insumos de cozinha", "cmc_mercadorias", null),
      conta("e2", "Descartáveis", "cmc_embalagens", null),
    ];
    expect(contaDoTipo(proprio, "proteina")?.id).toBe("p2");
    expect(contaDoTipo(proprio, "bebida")?.id).toBe("b2");
    expect(contaDoTipo(proprio, "mercadoria")?.id).toBe("m2");
    expect(contaDoTipo(proprio, "embalagem")?.id).toBe("e2");
  });
});

describe("contas e lista para a IA", () => {
  it("nota de compra não oferece Deduções nem Custos de Venda", () => {
    expect(contasDeCompra(PLANO).map((c) => c.id)).toEqual(["emb", "beb", "merc", "prot", "limp", "cons", "uten", "unif", "mkt"]);
  });
  it("cada conta vai com a descrição do que recebe", () => {
    expect(linhaDoPlano("c3", PLANO[2])).toMatch(/^c3: Custo com mercadorias \(alimento/);
    expect(linhaDoPlano("c1", PLANO[0])).toMatch(/NÃO é embalagem/);
    expect(linhaDoPlano("c8", PLANO[8])).toMatch(/nunca item de nota de compra/);
    expect(linhaDoPlano("c1", PLANO[0])).toMatch(/Guardanapo NÃO é embalagem/);
    expect(linhaDoPlano("c5", PLANO[5])).toMatch(/guardanapo, papel toalha/);
  });
  it("reconhece NF-e e NFC-e pela chave de acesso", () => {
    const real = "35261260795978000208550010012511041215943193";
    const chave = (modelo: string) => real.slice(0, 20) + modelo + real.slice(22);
    expect(chaveDeNotaDeMercadoria("35261260795978000208550010012511041215943193")).toBe(true);
    expect(chaveDeNotaDeMercadoria(chave("65"))).toBe(true);
    expect(chaveDeNotaDeMercadoria(chave("57"))).toBe(false);
    expect(chaveDeNotaDeMercadoria(null)).toBe(false);
  });
});

describe("frete, seguro e outras despesas da nota de compra", () => {
  it("XML: nota real da barriga (R$ 658,50 + R$ 20,00 de frete) vira um item só de R$ 678,50", () => {
    const xml = `<nfeProc><NFe><infNFe Id="NFe35261267439638000285550010000244081223181135"><ide><nNF>24408</nNF><dhEmi>2026-12-03T08:00:00-03:00</dhEmi></ide>
<emit><CNPJ>67439638000285</CNPJ><xNome>ENTREPOSTO E CASA DE CARNE SAO JUDAS TADEU LTDA</xNome></emit>
<det nItem="1"><prod><xProd>ENT - BARRIGA FATIADO REV</xProd><vProd>658.50</vProd></prod></det>
<total><ICMSTot><vFrete>20.00</vFrete><vNF>678.50</vNF></ICMSTot></total>
</infNFe></NFe></nfeProc>`;
    const e = lerNfeXml(xml) as ExtracaoDocumento;
    expect(e.itens).toEqual([{ descricao: "ENT - BARRIGA FATIADO REV", valorCentavos: 67850, planoContasCodigo: null }]);
    expect(aplicarRegrasDeCompra(e.itens, PLANO, true)[0].planoContasCodigo).toBe("prot");
  });
  it("XML com frete, seguro e outras despesas rateia pelo valor líquido e fecha com o vNF", () => {
    const xml = `<nfeProc><NFe><infNFe Id="NFe1"><ide><nNF>9</nNF></ide><emit><xNome>F</xNome></emit>
<det nItem="1"><prod><xProd>BACON</xProd><vProd>200.00</vProd></prod></det>
<det nItem="2"><prod><xProd>COCA COLA LATA</xProd><vProd>100.00</vProd></prod></det>
<total><ICMSTot><vFrete>10.00</vFrete><vSeg>1.00</vSeg><vOutro>0.01</vOutro><vNF>311.01</vNF></ICMSTot></total>
</infNFe></NFe></nfeProc>`;
    const e = lerNfeXml(xml) as ExtracaoDocumento;
    expect(e.itens.map((i) => i.valorCentavos)).toEqual([20734, 10367]);
    expect(e.itens.reduce((a, i) => a + i.valorCentavos, 0)).toBe(e.valorTotalCentavos);
  });
  it("XML sem item com valor mantém a linha de frete, que vai para mercadorias", () => {
    const xml = `<nfeProc><NFe><infNFe Id="NFe1"><ide><nNF>9</nNF></ide><emit><xNome>F</xNome></emit>
<det nItem="1"><prod><xProd>BRINDE</xProd><vProd>0.00</vProd></prod></det>
<total><ICMSTot><vFrete>15.00</vFrete><vNF>15.00</vNF></ICMSTot></total>
</infNFe></NFe></nfeProc>`;
    const e = lerNfeXml(xml) as ExtracaoDocumento;
    expect(e.itens.map((i) => [i.descricao, i.valorCentavos])).toEqual([["Frete e outras despesas da nota", 1500]]);
    expect(aplicarRegrasDeCompra(e.itens, PLANO, true)[0].planoContasCodigo).toBe("merc");
  });
  it("PDF lido pela IA: frete como item entra no custo dos outros itens", () => {
    const itens = [item("BATATA PALITO 2KG", 30000), item("Frete", 1000), item("CAIXA PIZZA", 10000), item("Desconto", -500)];
    expect(embutirDespesasAcessorias(itens).map((i) => [i.descricao, i.valorCentavos])).toEqual([
      ["BATATA PALITO 2KG", 30750],
      ["CAIXA PIZZA", 10250],
      ["Desconto", -500],
    ]);
  });
  it("PDF só com frete fica como veio", () => {
    const itens = [item("Frete", 1000)];
    expect(embutirDespesasAcessorias(itens)).toEqual(itens);
  });
});
