import { describe, expect, it } from "vitest";
import { custoPorDia, custoPorDiaDaSemana, frequenciaPorPessoa, dobrosEmAberto, faltaDaDiaria, faltaPorExtenso, naoPagosDeVariosDias, pagoDaDiaria, pagoSemDizerOsDias, repartirDireto, saiuSemLancar, situacaoPagamento, totaisDoDia, totaisPorDiaEFuncao, validarFotoGrupo, valorDaDiaria, type PagamentoGrupo } from "./grupo";
import { formatarWhatsapp, situacaoTitulo } from "./regras";

const pagamento = (x: Partial<PagamentoGrupo> = {}): PagamentoGrupo => ({
  id: "1", chave: "g1", aDescontar: 0, alertaCom: null, favorecido: null, freelancerId: "a", nome: "Nelson", funcao: "cozinha", dia: "2027-01-08", data: "2027-01-09", tipo: "freela", pix: 0, dinheiro: 60, pagador: "luciane", comprovante: false,
  diarias: [{ dia: "2027-01-08", meio: "dinheiro", valor: 60 }], estado: "pendente", lancado: 0, tituloGerado: false, aviso: null, mudou: false, ...x,
});
const diaria = (freelancerId: string, dia: string, valorInformado: number | null, estado: "pendente" | "conferido" | "recusado" = "pendente") => ({ freelancerId, nome: freelancerId, funcao: null, dia, estado, valor: null, valorInformado, marcadaPaga: false, semProva: 0, talvezPaga: false });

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
  const par = [pagamento({ id: "1", chave: "g1", alertaCom: "g2", data: "2027-01-15", pagador: "forcepay" }), pagamento({ id: "2", chave: "g2", alertaCom: "g1", data: "2027-01-16" })];

  it("aparece uma vez por par, com as duas datas", () => {
    expect(dobrosEmAberto(par)).toEqual([{ id: "1", nome: "Nelson", valor: 60, datas: ["2027-01-15", "2027-01-16"] }]);
    expect(dobrosEmAberto([pagamento()])).toEqual([]);
  });

  it("o cliente não percebe o alerta", () => {
    expect(situacaoPagamento(par[1])).toContain("dobro");
    expect(situacaoPagamento(par[1], false)).toBe("Aguardando conferência");
  });
});

it("pago a mais para descontar depois não trava a conferência", () => {
  expect(situacaoPagamento(pagamento({ dinheiro: 80, aDescontar: 20 }))).toBe("Aguardando conferência");
});

it("pagamento direto reparte pelos dias mais antigos, sem passar do que falta", () => {
  const dias = [{ dia: "2027-01-09", falta: 150 }, { dia: "2027-01-07", falta: 150 }, { dia: "2027-01-08", falta: 150 }];
  expect(repartirDireto(350, dias)).toEqual([{ dia: "2027-01-07", valor: 150 }, { dia: "2027-01-08", valor: 150 }, { dia: "2027-01-09", valor: 50 }]);
  expect(repartirDireto(450, [])).toEqual([]);
});

it("histórico para o cliente: total por dia e função, sem nome", () => {
  const c = (funcao: string | null, valorInformado: number, estado: "pendente" | "recusado" = "pendente") => ({ dia: "2027-01-08", funcao, estado, valor: null, valorInformado });
  expect(totaisPorDiaEFuncao([c("bar", 120), c("bar", 120), c(null, 150), c("bar", 999, "recusado")])).toEqual([
    { dia: "2027-01-08", funcao: "A confirmar", freelas: 1, custo: 150, faltam: 0 },
    { dia: "2027-01-08", funcao: "bar", freelas: 2, custo: 240, faltam: 0 },
  ]);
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

  it("diária sem valor e quem recebeu sem dizer o dia deixam o custo parcial", () => {
    const wendel = pagamento({ chave: "g9", freelancerId: "w", dinheiro: 220, diarias: [] });
    const agendado = pagamento({ chave: "g10", freelancerId: "r", pagador: "forcepay", pix: 240, dinheiro: 0, diarias: [] });
    const [dia] = custoPorDia([diaria("a", "2027-01-08", 200), diaria("b", "2027-01-08", null)], new Map([["2027-01-08", 2000]]), [wendel, agendado]);
    expect(dia).toMatchObject({ freelas: 2, custo: 200, faltam: 2, percentual: 10 });
    expect(custoPorDiaDaSemana([dia])[0]).toMatchObject({ dias: 0, deFora: 1, custo: null, percentual: null });
    expect(custoPorDia([], new Map([["2027-01-08", 2000]]), [wendel])[0]).toMatchObject({ faltam: 1, percentual: null });
    expect(custoPorDia([diaria("b", "2027-01-08", null)], new Map([["2027-01-08", 2000]]))[0].percentual).toBeNull();
    expect(totaisPorDiaEFuncao([diaria("b", "2027-01-08", null)])[0]).toMatchObject({ custo: 0, faltam: 1 });
    expect(frequenciaPorPessoa([diaria("b", "2027-01-08", null)])[0]).toMatchObject({ dias: 1, total: 0, faltam: 1 });
  });

  it("dia incompleto fica fora da média da semana, não entra como zero", () => {
    const vendas = new Map([["2027-01-05", 8300], ["2027-01-12", 5000]]);
    const [terca] = custoPorDiaDaSemana(custoPorDia([diaria("a", "2027-01-05", 830), diaria("a", "2027-01-12", null), diaria("b", "2027-01-12", 300)], vendas));
    expect(terca).toMatchObject({ chave: "Terça", dias: 1, deFora: 1, freelas: 1, custo: 830, venda: 8300, percentual: 10 });
  });

  it("vale o conferido; antes dele, o da lista; recusada não conta", () => {
    expect(valorDaDiaria({ estado: "conferido", valor: 150, valorInformado: 120 })).toBe(150);
    expect(valorDaDiaria({ estado: "pendente", valor: null, valorInformado: 120 })).toBe(120);
    expect(valorDaDiaria({ estado: "recusado", valor: null, valorInformado: 120 })).toBeNull();
  });
});

describe("falta pagar", () => {
  const c = (id: string, valor: number | null, x = {}) => ({ ...diaria(id, "2027-01-08", valor), ...x });
  const nelson = c("n", 200, { marcadaPaga: true, semProva: 200 });
  const josimar = c("j", 160, { talvezPaga: true });
  const recebeu = pagamento({ chave: "g5", freelancerId: "j", tipo: "duvida", pix: 780, dinheiro: 0, diarias: [] });

  it("PG sem comprovante e pagamento sem os dias não são dívida", () => {
    expect(faltaDaDiaria(nelson, [])).toEqual({ falta: 0, aviso: "Marcado como pago, falta dizer o meio" });
    expect(faltaDaDiaria(c("x", 600, { marcadaPaga: true }), []).aviso).toContain("em conferência");
    expect(faltaDaDiaria(josimar, [recebeu])).toMatchObject({ falta: null });
    expect(faltaDaDiaria(c("v", null), []).falta).toBeNull();
    expect(faltaDaDiaria(c("a", 100), [pagamento()])).toEqual({ falta: 40, aviso: null });
  });

  it("os totais do dia batem com o resumo do grupo", () => {
    expect(totaisDoDia("2027-01-08", [nelson, josimar, c("a", 100), c("v", null)], [pagamento(), recebeu])).toEqual({ pago: 260, semProva: 200, falta: 40, aConfirmar: 2 });
  });

  it("sem valor conhecido não diz zero", () => {
    expect(faltaPorExtenso(0, 6)).toBe("6 diárias a confirmar");
    expect(faltaPorExtenso(390, 1)).toMatch(/390,00, mais 1 diária a confirmar$/);
    expect(faltaPorExtenso(0, 0)).toMatch(/0,00$/);
  });

  it("PG de 3 dias que não foi pago avisa o total, sem entrar como pago", () => {
    const c3 = c("x", 120, { semProva: 360 });
    expect(naoPagosDeVariosDias([c3, nelson])).toEqual([{ nome: "x, setor a confirmar", dia: "2027-01-08", valor: 360 }]);
    expect(totaisDoDia("2027-01-08", [c3], [])).toMatchObject({ pago: 0, falta: 120 });
    expect(pagoSemDizerOsDias([c3], []).size).toBe(0);
  });

  it("avisa quem já recebeu sem dizer os dias", () => {
    expect([...pagoSemDizerOsDias([nelson, josimar], [pagamento(), recebeu])]).toEqual([["j", 780], ["n", 200]]);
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

  it("tira a parte zerada, que travaria o lançamento, e leva desconto e alerta", () => {
    const r = validarFotoGrupo(trocar("pagamentos", { a_descontar: 2000, alerta_com: "g2", diarias: [{ dia: "2027-01-08", meio: "dinheiro", valor: 6000 }, { dia: "2027-01-08", meio: "pix", valor: 0 }] }));
    expect(r?.dados.pagamentos).toMatchObject([{ a_descontar: 2000, alerta_com: "g2", diarias: [{ meio: "dinheiro", valor: 6000 }] }]);
    expect(validarFotoGrupo(trocar("pagamentos", { alerta_com: "x" }))).toBeNull();
    expect(validarFotoGrupo(trocar("pagamentos", { favorecido: "11 91234-5678" }))).toBeNull();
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
