import { describe, expect, it } from "vitest";
import type { Titulo } from "@/lib/banco/financeiro-documentos";
import { agruparTitulos, alternarCartao, gruposDoCartao } from "./contas-pagar-receber";

// Contas a pagar e receber (03/12/2026): a tela abre com todas as contas; cartão é filtro.
function titulo(parcelaId: string, dataPrevista: string, saldo: number): Titulo {
  return {
    parcelaId,
    lancamentoId: `l-${parcelaId}`,
    tipo: "despesa",
    descricao: "Compra",
    categoriaId: "cat-1",
    categoriaNome: "Mercadorias",
    contraparteId: null,
    contraparteNome: null,
    documentoId: null,
    documentoNumero: null,
    documentoDescricao: null,
    vencimentoDocumento: null,
    numero: 1,
    totalParcelas: 1,
    dataPrevista,
    dataCompetencia: "2026-12-01",
    contaFinanceiraId: null,
    valor: 100,
    valorBaixado: 100 - saldo,
    saldo,
    status: saldo === 0 ? "quitado" : "aberto",
    pagamentos: [],
  };
}

const hoje = "2026-12-03";
const grupos = agruparTitulos([
  titulo("vencida", "2026-12-01", 100),
  titulo("hoje", "2026-12-03", 100),
  titulo("a-vencer", "2026-12-10", 1491.78),
  titulo("paga-1", "2026-11-20", 0),
  titulo("paga-2", "2026-11-25", 0),
]);

describe("cartões de Contas a pagar e receber", () => {
  it("sem cartão escolhido mostra todas as contas", () => {
    expect(gruposDoCartao(grupos, null, hoje).map((g) => g.parcelaId)).toEqual(["vencida", "hoje", "a-vencer", "paga-1", "paga-2"]);
  });

  it("com cartão mostra só as dele (a conta a vencer não some na abertura)", () => {
    expect(gruposDoCartao(grupos, "vencidos", hoje).map((g) => g.parcelaId)).toEqual(["vencida"]);
    expect(gruposDoCartao(grupos, "a_vencer", hoje).map((g) => g.parcelaId)).toEqual(["a-vencer"]);
    expect(gruposDoCartao(grupos, "quitados", hoje).map((g) => g.parcelaId)).toEqual(["paga-2", "paga-1"]);
  });

  it("clicar no cartão filtra e clicar de novo tira o filtro", () => {
    expect(alternarCartao(null, "vencidos")).toBe("vencidos");
    expect(alternarCartao("vencidos", "vencidos")).toBeNull();
    expect(alternarCartao("vencidos", "a_vencer")).toBe("a_vencer");
  });
});
