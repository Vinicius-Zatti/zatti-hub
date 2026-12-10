import { describe, expect, it } from "vitest";
import { cartaoVenceHoje, faturasDoDia, type CartaoAlerta, type FaturaRegistrada } from "./alerta-fatura-cartao";
import { montarAlertaDiario } from "./alerta-diario";

const deia: CartaoAlerta = { id: "deia", nome: "Cartão BB Deia (Venc. 10)", diaVencimento: 10 };
const beto: CartaoAlerta = { id: "beto", nome: "Cartão BB Beto (Vencimento 03)", diaVencimento: 3 };
const hoje = "2026-12-10";
const pdfDeia = { vencimento: hoje, finalCartao: "6563", totalCentavos: 152240 };

describe("fatura do cartão no lembrete diário", () => {
  it("cartão que vence hoje sem nada registrado entra com valor a confirmar", () => {
    expect(faturasDoDia(hoje, [deia, beto], [], [])).toEqual([
      { contraparte: null, descricao: "Fatura Cartão BB Deia (Venc. 10)", numero: null, saldoCentavos: null },
    ]);
  });
  it("PDF lido e não conciliado dá o valor, marcado; o único cartão do dia fica com o PDF sem final batendo", () => {
    const [l] = faturasDoDia(hoje, [deia, beto], [], [pdfDeia]);
    expect(l).toMatchObject({ saldoCentavos: 152240, observacao: "fatura ainda não conciliada" });
  });
  it("fatura registrada usa o saldo aberto; paga não entra", () => {
    const f: FaturaRegistrada = { id: "f", cartaoId: "deia", vencimento: hoje, saldoAbertoCentavos: 39168, pagoCentavos: 0 };
    expect(faturasDoDia(hoje, [deia], [f], [])[0].saldoCentavos).toBe(39168);
    expect(faturasDoDia(hoje, [deia], [{ ...f, saldoAbertoCentavos: 0, pagoCentavos: 39168 }], [])).toEqual([]);
    expect(faturasDoDia(hoje, [deia], [{ ...f, pagoCentavos: 152240 }], [pdfDeia])).toEqual([]);
  });
  it("vencimento real da fatura do mês manda mais que o dia do cadastro; dia 31 cai no último dia", () => {
    const movida: FaturaRegistrada = { id: "f", cartaoId: "deia", vencimento: "2026-12-11", saldoAbertoCentavos: 100, pagoCentavos: 0 };
    expect(cartaoVenceHoje(deia, hoje, [movida])).toBe(false);
    expect(cartaoVenceHoje(deia, "2026-12-11", [movida])).toBe(true);
    expect(cartaoVenceHoje({ ...deia, diaVencimento: 31 }, "2027-02-28", [])).toBe(true);
  });
  it("dois cartões no dia: PDF só vai para o do final impresso", () => {
    const outro: CartaoAlerta = { id: "x", nome: "Cartão Itaú 9316", diaVencimento: 10 };
    const linhas = faturasDoDia(hoje, [deia, outro], [], [{ ...pdfDeia, finalCartao: "9316" }]);
    expect(linhas.find((l) => l.descricao.includes("Itaú"))?.saldoCentavos).toBe(152240);
    expect(linhas.find((l) => l.descricao.includes("Deia"))?.saldoCentavos).toBeNull();
  });
  it("texto do lembrete mostra valor a confirmar e não soma no total", () => {
    const texto = montarAlertaDiario({
      nomeDestinatario: "Vinícius",
      unidadeNome: "Betones",
      data: hoje,
      vencendoHoje: [
        ...faturasDoDia(hoje, [deia], [], [pdfDeia]),
        { contraparte: null, descricao: "CPFL", numero: null, saldoCentavos: null },
      ],
      vencidas: { quantidade: 0, totalCentavos: 0, maisAntiga: null },
      movimentosParados: 0,
      mesAnteriorAberto: null,
    });
    expect(texto).toMatch(/1\) Fatura Cartão BB Deia \(Venc\. 10\) - R\$\s1\.522,40 \(fatura ainda não conciliada\)/);
    expect(texto).toContain("2) CPFL - valor a confirmar");
    expect(texto).toMatch(/Total de hoje: R\$\s1\.522,40 \(fora 1 conta com valor a confirmar\)\./);
  });
});
