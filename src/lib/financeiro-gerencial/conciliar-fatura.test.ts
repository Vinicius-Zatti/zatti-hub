import { describe, expect, it } from "vitest";
import { extracaoDaIa, type FaturaLida } from "@/lib/caixa-entrada/extracao";
import { conciliarFatura, parcelasDoPlano, referenciaDoFechamento, resumoConciliacao, sugerirCartao, type ParcelaNoCartao } from "./conciliar-fatura";

// Fatura real da Betones (Banco do Brasil, cartão 6536), como a IA devolve.
const SAIDA_IA = {
  tipo_documento: "fatura_cartao",
  contraparte_nome: "Banco do Brasil S/A",
  contraparte_documento: "00000000045292",
  chave_acesso: null,
  numero: null,
  data_emissao: null,
  valor_total: "391,68",
  vencimentos: [{ data: "2026-12-03", valor: "391,68" }],
  itens: [],
  fatura: {
    final_cartao: "6536",
    vencimento: "2026-12-03",
    fechamento: "2026-11-23",
    fechamento_proxima: "2026-12-22",
    linhas: [
      { data: null, descricao: "SALDO FATURA ANTERIOR", parcela: null, valor: "2.197,83", natureza: "saldo_anterior", plano_contas: null },
      { data: "03/11", descricao: "PGTO DEBITO CONTA 3570 000000000 2002", parcela: null, valor: "-2.197,83", natureza: "pagamento", plano_contas: null },
      { data: "03/11", descricao: "IOF DIAR ROT PJ REF.10/26", parcela: null, valor: "1,42", natureza: "encargo", plano_contas: null },
      { data: "03/11", descricao: "IOF ADIC ROT PJ REF.10/26", parcela: null, valor: "8,57", natureza: "compra", plano_contas: null },
      { data: "03/03", descricao: "REFRIGERACAO PARC 09/10 JUNDIAI", parcela: "09/10", valor: "147,50", natureza: "compra", plano_contas: null },
      { data: "21/08", descricao: "MOVIDA RAC JU PARC 03/03 JUNDIAI", parcela: null, valor: "234,19", natureza: "compra", plano_contas: "c1" },
    ],
  },
};

function lerFatura(): FaturaLida {
  const e = extracaoDaIa(JSON.stringify(SAIDA_IA), new Set(["c1"]));
  if (!e?.fatura) throw new Error("fatura não lida");
  return e.fatura;
}

describe("leitura da fatura do cartão", () => {
  it("reconhece o tipo, as datas e o final do cartão", () => {
    const e = extracaoDaIa(JSON.stringify(SAIDA_IA), new Set());
    expect(e).toMatchObject({ tipoDocumento: "fatura_cartao", valorTotalCentavos: 39168, itens: [] });
    expect(e?.fatura).toMatchObject({ finalCartao: "6536", vencimento: "2026-12-03", fechamento: "2026-11-23", fechamentoProxima: "2026-12-22" });
  });

  it("deduz o ano pela data de fechamento e lê a parcela pela descrição quando o campo vem vazio", () => {
    const f = lerFatura();
    expect(f.linhas.map((l) => l.data)).toEqual([null, "2026-11-03", "2026-11-03", "2026-11-03", "2026-03-03", "2026-08-21"]);
    expect(f.linhas[4]).toMatchObject({ parcelaAtual: 9, parcelaTotal: 10, valorCentavos: 14750 });
    expect(f.linhas[5]).toMatchObject({ parcelaAtual: 3, parcelaTotal: 3, planoContasCodigo: "c1" });
  });

  it("confere a natureza pelo texto (IOF marcado como compra vira encargo)", () => {
    expect(lerFatura().linhas.map((l) => l.natureza)).toEqual(["saldo_anterior", "pagamento", "encargo", "encargo", "compra", "compra"]);
  });

  it("compra de dezembro numa fatura que fecha em janeiro é do ano anterior", () => {
    const outra = { ...SAIDA_IA, fatura: { ...SAIDA_IA.fatura, fechamento: "2027-01-20", linhas: [{ ...SAIDA_IA.fatura.linhas[4], data: "15/12" }] } };
    expect(extracaoDaIa(JSON.stringify(outra), new Set())?.fatura?.linhas[0].data).toBe("2026-12-15");
  });

  it("documento que não é fatura não ganha bloco de fatura", () => {
    const nota = { ...SAIDA_IA, tipo_documento: "boleto", fatura: { final_cartao: null, vencimento: null, fechamento: null, fechamento_proxima: null, linhas: [] } };
    expect(extracaoDaIa(JSON.stringify(nota), new Set())?.fatura).toBeNull();
  });
});

describe("conciliar a fatura", () => {
  it("compra antes de outubro vira arraste no mês da fatura, só com as parcelas que faltam", () => {
    const linhas = conciliarFatura(lerFatura(), [], "2026-12-01");
    const refrigeracao = linhas[4].situacao;
    const movida = linhas[5].situacao;
    expect(refrigeracao).toMatchObject({ tipo: "novo", plano: { categoria: { tipo: "arraste" }, dataCompetencia: "2026-11-23", parcelas: 2, valorParcelaCentavos: 14750, arraste: true } });
    expect(movida).toMatchObject({ tipo: "novo", plano: { categoria: { tipo: "arraste" }, dataCompetencia: "2026-11-23", parcelas: 1, valorParcelaCentavos: 23419 } });
  });

  it("IOF vira encargo (Tarifas bancárias) na data dele; pagamento e saldo anterior são informativos", () => {
    const linhas = conciliarFatura(lerFatura(), [], "2026-12-01");
    expect(linhas[2].situacao).toMatchObject({ tipo: "novo", plano: { categoria: { tipo: "tarifas" }, dataCompetencia: "2026-11-03", parcelas: 1 } });
    expect(linhas[3].situacao).toMatchObject({ tipo: "novo", plano: { categoria: { tipo: "tarifas" }, valorParcelaCentavos: 857 } });
    expect(linhas[0].situacao.tipo).toBe("informativo");
    expect(linhas[1].situacao.tipo).toBe("informativo");
    expect(resumoConciliacao(linhas)).toEqual({ jaLancados: 0, novos: 4, informativos: 2 });
  });

  it("reconhece a compra já lançada no cartão e não casa a mesma parcela duas vezes", () => {
    const existentes: ParcelaNoCartao[] = [
      { lancamentoId: "l-refri", descricao: "REFRIGERACAO PARC 09/10 JUNDIAI", dataCompetencia: "2026-11-23", numero: 1, totalParcelas: 2, valorCentavos: 14750 },
      { lancamentoId: "l-iof", descricao: "IOF", dataCompetencia: "2026-11-03", numero: 1, totalParcelas: 1, valorCentavos: 142 },
    ];
    const linhas = conciliarFatura(lerFatura(), existentes, "2026-12-01");
    expect(linhas[4].situacao).toMatchObject({ tipo: "ja_lancado", lancamentoId: "l-refri" });
    expect(linhas[2].situacao).toMatchObject({ tipo: "ja_lancado", lancamentoId: "l-iof" });
    expect(linhas[3].situacao.tipo).toBe("novo");
    expect(resumoConciliacao(linhas)).toEqual({ jaLancados: 2, novos: 2, informativos: 2 });
  });

  it("valor diferente nunca casa, mesmo com a mesma descrição", () => {
    const existentes: ParcelaNoCartao[] = [
      { lancamentoId: "x", descricao: "MOVIDA RAC JU PARC 03/03 JUNDIAI", dataCompetencia: "2026-08-21", numero: 3, totalParcelas: 3, valorCentavos: 23400 },
    ];
    expect(conciliarFatura(lerFatura(), existentes, "2026-12-01")[5].situacao.tipo).toBe("novo");
  });

  it("compra de outubro em diante segue a data da compra e o total de parcelas", () => {
    const f = lerFatura();
    const nova = { ...f, linhas: [{ ...f.linhas[4], data: "2026-10-15", parcelaAtual: 2, parcelaTotal: 3, planoContasCodigo: "cat-x" }] };
    expect(conciliarFatura(nova, [], "2026-12-01")[0].situacao).toMatchObject({
      tipo: "novo",
      plano: { categoria: { tipo: "sugerida", id: "cat-x" }, dataCompetencia: "2026-10-15", parcelas: 3, arraste: false },
    });
  });

  it("parcelas do lançamento: valor da parcela e datas mês a mês a partir do vencimento", () => {
    const plano = { categoria: { tipo: "arraste" as const }, dataCompetencia: "2026-11-23", parcelas: 2, valorParcelaCentavos: 14750, arraste: true };
    expect(parcelasDoPlano(plano, "2026-12-03")).toEqual([
      { valor: 147.5, dataPrevista: "2026-12-03" },
      { valor: 147.5, dataPrevista: "2027-01-03" },
    ]);
  });
});

describe("cartão e referência", () => {
  const cartoes = [
    { id: "deia", nome: "Cartão BB Deia (Venc. 10)", diaVencimento: 10 },
    { id: "beto", nome: "Cartão BB Beto (Vencimento 03)", diaVencimento: 3 },
  ];
  it("sugere pelo final no nome e, sem ele, pelo dia do vencimento", () => {
    expect(sugerirCartao(cartoes, { finalCartao: "6536", vencimento: "2026-12-03" })?.id).toBe("beto");
    expect(sugerirCartao([{ id: "f", nome: "Ourocard 6536", diaVencimento: 9 }, ...cartoes], { finalCartao: "6536", vencimento: "2026-12-03" })?.id).toBe("f");
    expect(sugerirCartao(cartoes, { finalCartao: null, vencimento: "2026-12-20" })).toBeNull();
  });
  it("referência é o mês do fechamento", () => {
    expect(referenciaDoFechamento("2026-11-23")).toBe("2026-11-01");
  });
});

describe("leitura gravada com dia e mês trocados (Betones, 01/12/2026)", () => {
  it("IOF de 03/11 gravado como 2026-03-11 volta para 2026-11-03 na conciliação", () => {
    const linhas = conciliarFatura(
      {
        finalCartao: "6536", vencimento: "2026-12-03", fechamento: "2026-11-23", fechamentoProxima: "2026-12-22",
        linhas: [
          { data: "2026-03-11", descricao: "IOF DIAR ROT PJ REF.10/26", parcelaAtual: null, parcelaTotal: null, valorCentavos: 142, natureza: "encargo", planoContasCodigo: null },
          { data: "2026-03-03", descricao: "REFRIGERACAO PARC 09/10 JUNDIAI", parcelaAtual: 9, parcelaTotal: 10, valorCentavos: 14750, natureza: "compra", planoContasCodigo: null },
        ],
      },
      [],
      "2026-12-01",
    );
    expect(linhas[0].linha.data).toBe("2026-11-03");
    expect(linhas[1].linha.data).toBe("2026-03-03");
  });
});
