import { describe, expect, it } from "vitest";
import { fraseDoAviso, notasSefazVencendo, quandoVence, somarDias, type EntradaComVencimentos } from "./notas-vencendo";

const HOJE = "2026-12-14";

function nota(id: string, vencimentos: { data: string; valorCentavos: number }[], extra: Partial<EntradaComVencimentos> = {}): EntradaComVencimentos {
  return { id, canal: "sefaz", situacao: "lido", extracao: { contraparteNome: `Fornecedor ${id}`, numero: id, vencimentos }, ...extra };
}

describe("notasSefazVencendo", () => {
  it("pega vencida, de hoje e até 3 dias; deixa de fora a que vence depois", () => {
    const r = notasSefazVencendo([
      nota("a", [{ data: "2026-12-10", valorCentavos: 100 }]),
      nota("b", [{ data: "2026-12-14", valorCentavos: 200 }]),
      nota("c", [{ data: "2026-12-17", valorCentavos: 300 }]),
      nota("d", [{ data: "2026-12-18", valorCentavos: 400 }]),
    ], HOJE);
    expect(r.map((x) => x.entradaId)).toEqual(["a", "b", "c"]);
  });

  it("só nota da Sefaz que ainda não foi lançada, anexada nem descartada", () => {
    const v = [{ data: HOJE, valorCentavos: 100 }];
    const r = notasSefazVencendo([
      nota("upload", v, { canal: "upload" }),
      nota("lancada", v, { situacao: "lancado" }),
      nota("anexada", v, { situacao: "anexado" }),
      nota("descartada", v, { situacao: "descartado" }),
      nota("falhou", v, { situacao: "falhou" }),
    ], HOJE);
    expect(r.map((x) => x.entradaId)).toEqual(["falhou"]);
  });

  it("nota sem duplicata ou sem leitura não gera aviso", () => {
    expect(notasSefazVencendo([nota("x", []), { id: "y", canal: "sefaz", situacao: "lido", extracao: null }], HOJE)).toEqual([]);
  });

  it("várias parcelas: mostra a primeira e conta as outras dentro do corte", () => {
    const [r] = notasSefazVencendo([nota("p", [
      { data: "2026-12-16", valorCentavos: 300 },
      { data: "2026-12-12", valorCentavos: 100 },
      { data: "2027-01-12", valorCentavos: 500 },
    ])], HOJE);
    expect(r).toMatchObject({ vencimento: "2026-12-12", valorCentavos: 100, outrasParcelas: 1 });
  });
});

describe("textos", () => {
  it("quandoVence", () => {
    expect(quandoVence(HOJE, HOJE)).toBe("vence hoje");
    expect(quandoVence("2026-12-10", HOJE)).toBe("venceu em 10/12");
    expect(quandoVence("2026-12-15", HOJE)).toBe("vence amanhã");
    expect(quandoVence("2026-12-17", HOJE)).toBe("vence em 17/12");
  });

  it("frase no singular segue o texto de Vinícius", () => {
    const avisos = notasSefazVencendo([nota("a", [{ data: HOJE, valorCentavos: 1 }])], HOJE);
    expect(fraseDoAviso(avisos, HOJE)).toBe("Tem uma nota na Caixa de Entrada, ainda não lançada, que vence hoje. Ela foi buscada na Sefaz contra o CNPJ de vocês. Requer atenção.");
  });

  it("frase no plural", () => {
    const avisos = notasSefazVencendo([nota("a", [{ data: "2026-12-12", valorCentavos: 1 }]), nota("b", [{ data: "2026-12-16", valorCentavos: 1 }])], HOJE);
    expect(fraseDoAviso(avisos, HOJE)).toBe("Tem 2 notas na Caixa de Entrada, ainda não lançadas, que vencem até 16/12. Elas foram buscadas na Sefaz contra o CNPJ de vocês. Requer atenção.");
  });

  it("somarDias atravessa o mês", () => {
    expect(somarDias("2026-12-30", 3)).toBe("2027-01-02");
  });
});
