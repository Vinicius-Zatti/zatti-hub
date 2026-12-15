import { describe, expect, it } from "vitest";
import type { EntradaComVencimentos } from "./notas-vencendo";
import { filtrarAConferir, parcelasAConferir } from "./parcelas-a-conferir";

const nota = (id: string, extracao: Partial<NonNullable<EntradaComVencimentos["extracao"]>> = {}, extra: Partial<EntradaComVencimentos> = {}): EntradaComVencimentos => ({
  id,
  canal: "sefaz",
  situacao: "lido",
  extracao: { contraparteNome: "Massas Roma", contraparteId: "f1", numero: "000123", vencimentos: [{ data: "2026-12-20", valorCentavos: 15050 }], ...extracao },
  ...extra,
});
const conta = (extra = {}) => ({ documentoNumero: null, contraparteId: null, dataPrevista: "2026-12-20", valor: 150.5, ...extra });

describe("parcelasAConferir", () => {
  it("uma linha por duplicata, por vencimento, com fornecedor e valor", () => {
    const r = parcelasAConferir([nota("a", { vencimentos: [{ data: "2027-01-20", valorCentavos: 200 }, { data: "2026-12-20", valorCentavos: 100 }] })], []);
    expect(r.map((p) => [p.vencimento, p.valorCentavos, p.parcela, p.totalParcelas, p.fornecedor])).toEqual([
      ["2026-12-20", 100, 1, 2, "Massas Roma"],
      ["2027-01-20", 200, 2, 2, "Massas Roma"],
    ]);
  });

  it("nota lançada, anexada ou descartada some; outro canal não entra", () => {
    const fora = (["lancado", "anexado", "descartado"] as const).map((situacao) => nota(situacao, {}, { situacao }));
    expect(parcelasAConferir([...fora, nota("w", {}, { canal: "whatsapp" })], [])).toEqual([]);
  });

  it("nota cancelada pelo fornecedor, sem duplicata, sem leitura ou com valor inválido não vira parcela", () => {
    expect(
      parcelasAConferir(
        [
          nota("c", { observacao: "Nota cancelada pelo fornecedor na SEFAZ. Não lançar." }),
          nota("s", { vencimentos: [] }),
          nota("n", {}, { extracao: null }),
          nota("z", { vencimentos: [{ data: "2026-12-20", valorCentavos: 0 }, { data: "20/12", valorCentavos: 10 }] }),
        ],
        [],
      ),
    ).toEqual([]);
  });

  it("avisa quando a mesma nota ou a mesma conta já foi lançada por fora", () => {
    const marca = (c: ReturnType<typeof conta>) => parcelasAConferir([nota("a")], [c])[0].pareceLancada;
    expect(marca(conta({ documentoNumero: "123", dataPrevista: "2026-12-22" }))).toBe(true);
    expect(marca(conta({ contraparteId: "f1" }))).toBe(true);
    expect(marca(conta({ contraparteId: "f1", dataPrevista: "2026-12-21" }))).toBe(false);
    expect(marca(conta({ documentoNumero: "123", valor: 99 }))).toBe(false);
    expect(marca(conta())).toBe(false);
  });

  it("segue o período e a busca da tela", () => {
    const lista = parcelasAConferir([nota("a"), nota("b", { contraparteNome: "Açougue São José", numero: "9", vencimentos: [{ data: "2026-12-28", valorCentavos: 1 }] })], []);
    expect(filtrarAConferir(lista, { vencimentoAte: "2026-12-20" }).map((p) => p.entradaId)).toEqual(["a"]);
    expect(filtrarAConferir(lista, { vencimentoDe: "2026-12-21" }).map((p) => p.entradaId)).toEqual(["b"]);
    expect(filtrarAConferir(lista, { busca: "acougue sao" }).map((p) => p.entradaId)).toEqual(["b"]);
    expect(filtrarAConferir(lista, {})).toHaveLength(2);
  });
});
