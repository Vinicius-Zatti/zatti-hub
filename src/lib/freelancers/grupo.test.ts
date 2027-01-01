import { describe, expect, it } from "vitest";
import { custoPorDia, custoPorDiaDaSemana, frequenciaPorPessoa, pagoDaDiaria, possiveisRepetidos, saiuSemLancar, situacaoPagamento, validarFotoGrupo, valorDaDiaria, type PagamentoGrupo } from "./grupo";
import { formatarWhatsapp, situacaoTitulo } from "./regras";

const pagamento = (x: Partial<PagamentoGrupo> = {}): PagamentoGrupo => ({
  id: "1", freelancerId: "a", nome: "Nelson", funcao: "cozinha", dia: "2027-01-08", data: "2027-01-09", tipo: "freela", pix: 0, dinheiro: 60, pagador: "luciane", comprovante: false,
  diarias: [{ dia: "2027-01-08", meio: "dinheiro", valor: 60 }], estado: "pendente", lancado: 0, tituloGerado: false, aviso: null, mudou: false, ...x,
});
const diaria = (freelancerId: string, dia: string, valorInformado: number | null, estado: "pendente" | "conferido" | "recusado" = "pendente") => ({ freelancerId, nome: freelancerId, funcao: null, dia, estado, valor: null, valorInformado });

describe("pagamentos do grupo", () => {
  it("diz por que não virou despesa", () => {
    expect(situacaoPagamento(pagamento())).toBe("Aguardando conferência");
    expect(situacaoPagamento(pagamento({ pagador: "scheila" }))).toContain("direto pelo Pix da Scheila");
    expect(situacaoPagamento(pagamento({ pagador: "forcepay" }))).toContain("direto pela ForcePay");
    expect(situacaoPagamento(pagamento({ tipo: "reembolso" }))).toContain("A classificar");
    expect(situacaoPagamento(pagamento({ dinheiro: 100 }))).toContain("de quais dias");
    expect(situacaoPagamento(pagamento({ estado: "conferido", tituloGerado: true, lancado: 60 }))).toBe("Despesa lançada e paga");
    expect(situacaoPagamento(pagamento({ estado: "conferido", tituloGerado: true, lancado: 0 }))).toContain("só registro");
  });

  it("soma o que já foi pago da diária, pela gerente e direto pela dona", () => {
    const lista = [pagamento(), pagamento({ id: "2", pix: 140, dinheiro: 0, pagador: "scheila", diarias: [{ dia: "2027-01-08", meio: "pix", valor: 140 }] })];
    expect(pagoDaDiaria({ freelancerId: "a", dia: "2027-01-08" }, lista)).toBe(200);
    expect(pagoDaDiaria({ freelancerId: "a", dia: "2027-01-07" }, lista)).toBe(0);
  });

  it("saiu e ainda não foi lançado: só o que a gerente pagou, menos o que virou despesa", () => {
    expect(saiuSemLancar([
      pagamento({ estado: "conferido", tituloGerado: true, lancado: 60 }),
      pagamento({ id: "2", pix: 140, dinheiro: 0, pagador: "scheila" }),
      pagamento({ id: "3", tipo: "reembolso", pix: 58.3, dinheiro: 0, diarias: [] }),
      pagamento({ id: "4", pix: 300, dinheiro: 150, estado: "conferido", tituloGerado: true, lancado: 300 }),
    ])).toBe(208.3);
  });
});

describe("possível pagamento em dobro", () => {
  const p600 = (id: string, data: string, x: Partial<PagamentoGrupo> = {}) => pagamento({ id, data, freelancerId: "r", nome: "Rodrigo", funcao: "bar", pix: 600, dinheiro: 0, diarias: [], ...x });

  it("600 pela ForcePay num dia e 600 pela gerente no outro", () => {
    const pares = possiveisRepetidos([p600("2", "2027-01-16"), p600("1", "2027-01-15", { pagador: "forcepay", freelancerId: "sem-setor", funcao: null })]);
    expect(pares.map(([a, b]) => [a.id, b.id])).toEqual([["1", "2"]]);
  });

  it("não avisa com mais de 3 dias, outro valor, homônimo de outro setor ou diárias certas de dias diferentes", () => {
    expect(possiveisRepetidos([p600("1", "2027-01-15"), p600("2", "2027-01-19")])).toEqual([]);
    expect(possiveisRepetidos([p600("1", "2027-01-15"), p600("2", "2027-01-16", { pix: 500 })])).toEqual([]);
    expect(possiveisRepetidos([p600("1", "2027-01-15"), p600("2", "2027-01-16", { freelancerId: "s", funcao: "salão" })])).toEqual([]);
    expect(possiveisRepetidos([pagamento(), pagamento({ id: "2", data: "2027-01-10", diarias: [{ dia: "2027-01-09", meio: "dinheiro", valor: 60 }] })])).toEqual([]);
  });
});

describe("custo sobre a venda", () => {
  const checkins = [diaria("a", "2027-01-08", 200), diaria("b", "2027-01-08", 120), diaria("c", "2027-01-08", 999, "recusado"), diaria("a", "2027-01-15", 180), diaria("a", "2027-01-09", 200)];
  const dias = custoPorDia(checkins, new Map([["2027-01-08", 6400]]));

  it("dia sem venda não vira zero por cento", () => {
    expect(dias.map((d) => [d.chave, d.freelas, d.custo, d.venda, d.percentual])).toEqual([
      ["2027-01-15", 1, 180, null, null],
      ["2027-01-09", 1, 200, null, null],
      ["2027-01-08", 2, 320, 6400, 5],
    ]);
  });

  it("por dia da semana, o percentual só usa dias com venda", () => {
    const semana = custoPorDiaDaSemana(dias);
    expect(semana.map((s) => s.chave)).toEqual(["Sexta", "Sábado"]);
    expect(semana[0]).toMatchObject({ dias: 2, freelas: 1.5, custo: 250, venda: 6400, percentual: 5 });
  });

  it("vale o conferido; antes dele, o da lista; recusada não conta", () => {
    expect(valorDaDiaria({ estado: "conferido", valor: 150, valorInformado: 120 })).toBe(150);
    expect(valorDaDiaria({ estado: "pendente", valor: null, valorInformado: 120 })).toBe(120);
    expect(valorDaDiaria({ estado: "recusado", valor: null, valorInformado: 120 })).toBeNull();
  });
});

it("frequência por pessoa conta dias e dias da semana", () => {
  const [a, b] = frequenciaPorPessoa([diaria("a", "2027-01-08", 200), diaria("a", "2027-01-09", 200), diaria("b", "2027-01-08", 120), diaria("b", "2027-01-09", 120, "recusado")]);
  expect(a).toMatchObject({ nome: "a", dias: 2, ultimo: "2027-01-09", total: 400, porSemana: [0, 0, 0, 0, 0, 1, 1] });
  expect(b.dias).toBe(1);
});

describe("foto que o Vini manda", () => {
  const foto = {
    unidade: "the-house", desde: "2027-01-01",
    pessoas: [{ chave: "p1", nome: " Nelson ", setor: "cozinha" }],
    diarias: [{ chave: "p1|2027-01-08", pessoa: "p1", dia: "2027-01-08", valor: 20000, marcada_paga: true, duvida: false }],
    pagamentos: [{ chave: "g1", pessoa: "p1", dia: "2027-01-08", data: "2027-01-09", tipo: "freela", pix: 0, dinheiro: 6000, pagador: "luciane", comprovante: false, diarias: [{ dia: "2027-01-08", meio: "dinheiro", valor: 6000 }] }],
  };
  const trocar = (campo: "pessoas" | "diarias" | "pagamentos", x: object) => ({ ...foto, [campo]: [{ ...foto[campo][0], ...x }] });

  it("aceita a foto certa e deixa passar só os campos conhecidos", () => {
    const r = validarFotoGrupo({ ...foto, pessoas: [{ ...foto.pessoas[0], cpf: "x" }] });
    expect(r?.unidade).toBe("the-house");
    expect(r?.dados.pessoas).toEqual([{ chave: "p1", nome: "Nelson", setor: "cozinha" }]);
  });

  it("recusa nome com telefone, CPF ou e-mail", () => {
    for (const nome of ["Nelson 31 99999-1234", "Nelson 123.456.789-00", "nelson@exemplo.com"]) expect(validarFotoGrupo(trocar("pessoas", { nome }))).toBeNull();
  });

  it("recusa campo fora do combinado", () => {
    expect(validarFotoGrupo(null)).toBeNull();
    expect(validarFotoGrupo(trocar("diarias", { pessoa: "p9" }))).toBeNull();
    expect(validarFotoGrupo(trocar("diarias", { valor: 120.5 }))).toBeNull();
    expect(validarFotoGrupo(trocar("pagamentos", { tipo: "salario" }))).toBeNull();
    expect(validarFotoGrupo(trocar("pagamentos", { dinheiro: 0 }))).toBeNull();
  });
});

it("quem vem do grupo não tem WhatsApp e a diária não promete título", () => {
  expect(formatarWhatsapp(null)).toBe("");
  const base = { lancamentoId: null, tituloGeradoEm: null, tituloAviso: null, pagoNoCaixa: false, tituloARemover: null } as const;
  expect(situacaoTitulo({ ...base, origem: "grupo", estado: "conferido" })).toBe("A despesa vem do pagamento");
});
