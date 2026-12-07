import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  chaveConciliacao,
  mesesFechadosEntre,
  observacaoComValidar,
  validarPedidoAgente,
  validarPedidoImportacao,
} from "./porta";

const ID = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";

describe("pedido da porta do agente", () => {
  it("aceita listar unidades sem unidade", () => {
    expect(validarPedidoAgente({ acao: "unidades" }).ok).toBe(true);
  });

  it("exige unidade nas outras ações", () => {
    expect(validarPedidoAgente({ acao: "contas" })).toEqual({ ok: false, erro: "pedido_invalido:unidade_id" });
  });

  it("recusa ação desconhecida e campo a mais", () => {
    expect(validarPedidoAgente({ acao: "apagar", unidade_id: "u" }).ok).toBe(false);
    expect(validarPedidoAgente({ acao: "contas", unidade_id: "u", extra: 1 }).ok).toBe(false);
  });

  it("conciliar exige movimento e ao menos uma parcela, e simular vale falso por padrão", () => {
    expect(validarPedidoAgente({ acao: "conciliar", unidade_id: "u", movimento_id: ID, parcelas: [] }).ok).toBe(false);
    const r = validarPedidoAgente({ acao: "conciliar", unidade_id: "u", movimento_id: ID, parcelas: [{ parcela_id: ID2 }] });
    expect(r.ok && r.pedido.acao === "conciliar" && r.pedido.simular).toBe(false);
  });

  it("valor de parcela é centavo inteiro", () => {
    const r = validarPedidoAgente({ acao: "conciliar", unidade_id: "u", movimento_id: ID, parcelas: [{ parcela_id: ID2, valor_centavos: 10.5 }] });
    expect(r.ok).toBe(false);
  });

  it("marcar VALIDAR pede motivo", () => {
    expect(validarPedidoAgente({ acao: "marcar_validar", unidade_id: "u", lancamento_id: ID, motivo: "" }).ok).toBe(false);
    expect(validarPedidoAgente({ acao: "marcar_validar", unidade_id: "u", lancamento_id: ID, motivo: "quem é Luah?" }).ok).toBe(true);
  });
});

describe("importação", () => {
  it("lê os campos do multipart", () => {
    expect(validarPedidoImportacao({ unidade_id: "u", conta_financeira_id: ID, tipo_documento: "extrato", simular: "true" }))
      .toEqual({ ok: true, pedido: { unidadeId: "u", contaFinanceiraId: ID, tipoDocumento: "extrato", simular: true } });
  });

  it("recusa tipo de documento fora da tela", () => {
    expect(validarPedidoImportacao({ unidade_id: "u", conta_financeira_id: ID, tipo_documento: "fatura" }).ok).toBe(false);
  });
});

describe("regras auxiliares", () => {
  const hash = (t: string) => createHash("sha256").update(t, "utf8").digest("hex");

  it("chave da conciliação é a mesma para o mesmo pedido, em qualquer ordem", () => {
    const p1 = { parcelaId: ID2, valorCentavos: 100, quitarRestante: false };
    const p2 = { parcelaId: ID, valorCentavos: 50, quitarRestante: false };
    const a = chaveConciliacao(ID, [p1, p2], hash);
    expect(chaveConciliacao(ID, [p2, p1], hash)).toBe(a);
    expect(chaveConciliacao(ID, [{ ...p1, quitarRestante: true }, p2], hash)).not.toBe(a);
    expect(a).toMatch(/^[A-Za-z0-9_-]{8,80}$/);
  });

  it("VALIDAR vai na frente e não duplica", () => {
    const uma = observacaoComValidar("nota antiga", "confirmar plano");
    expect(uma).toBe("VALIDAR: confirmar plano\nnota antiga");
    expect(observacaoComValidar(uma, "confirmar plano")).toBe(uma);
    expect(observacaoComValidar("", "x y z")).toBe("VALIDAR: x y z");
  });

  it("acha o mês fechado entre as datas", () => {
    expect(mesesFechadosEntre(["2026-11-30", "2026-12-01"], new Set(["2026-11"]))).toEqual(["2026-11"]);
    expect(mesesFechadosEntre(["2026-12-01"], new Set(["2026-11"]))).toEqual([]);
  });
});
