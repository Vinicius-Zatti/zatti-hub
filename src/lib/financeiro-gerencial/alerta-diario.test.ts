import { describe, expect, it } from "vitest";
import { linkContasDoDia, montarAlertaDiario, type ResumoAlerta } from "./alerta-diario";

const LINK = "https://zatti-hub.vercel.app/abrir/contas?u=u1&d=2026-10-13";
const base: ResumoAlerta = {
  nomeDestinatario: "Vinícius Zanetti",
  unidadeNome: "Zatti Burger",
  data: "2026-10-13",
  vencendoHoje: [],
  link: LINK,
};

describe("alerta diário de contas a pagar", () => {
  it("lista as contas do dia numeradas, com total e o link", () => {
    const texto = montarAlertaDiario({
      ...base,
      vencendoHoje: [
        { contraparte: "Bemdita Carnes", descricao: "Carnes da semana", numero: "123", saldoCentavos: 200000 },
        { contraparte: null, descricao: "Aluguel", numero: null, saldoCentavos: 350000 },
      ],
    });
    expect(texto).toContain("Oi Vinícius, hoje (13/10) temos estas contas vencendo na Zatti Burger:");
    expect(texto).toContain("1) Bemdita Carnes - NF 123 - Carnes da semana - R$");
    expect(texto).toContain("2) Aluguel - R$");
    expect(texto).toMatch(/Total de hoje: R\$\s5\.500,00\./);
    expect(texto).toContain("Quer ver essas contas no Zatti Hub, com a nota e o boleto? Clique aqui:");
    expect(texto?.split("\n").at(-1)).toBe(LINK);
    expect(texto).not.toMatch(/—/);
  });
  it("no grupo cumprimenta o pessoal (16/12/2026)", () => {
    const texto = montarAlertaDiario({ ...base, nomeDestinatario: "pessoal", vencendoHoje: [{ contraparte: "Coca", descricao: "Bebidas", numero: null, saldoCentavos: 100 }] });
    expect(texto).toContain("Oi pessoal, hoje (13/10) temos estas contas vencendo na Zatti Burger:");
  });
  it("não repete a descrição que já traz o número da nota", () => {
    const texto = montarAlertaDiario({
      ...base,
      vencendoHoje: [{ contraparte: "DINIZ LTDA", descricao: "Nota fiscal nº 3333694 - DINIZ LTDA", numero: "3333694", saldoCentavos: 39319 }],
    });
    expect(texto).toMatch(/1\) DINIZ LTDA - NF 3333694 - R\$\s393,19\n/);
  });
  it("sem conta no dia não manda nada, nem na segunda", () => {
    expect(montarAlertaDiario(base)).toBeNull();
    expect(montarAlertaDiario({ ...base, data: "2026-10-12" })).toBeNull();
  });
  it("não cobra vencidas, conciliação, mês aberto nem baixa (Vinícius, 14/12/2026)", () => {
    const texto = montarAlertaDiario({ ...base, vencendoHoje: [{ contraparte: "Coca", descricao: "Bebidas", numero: null, saldoCentavos: 100 }] }) ?? "";
    expect(texto).not.toMatch(/vencida|sem pagamento|concilia|fechado|baixa|Já pagou/i);
  });
  it("monta o link da unidade e do dia", () => {
    expect(linkContasDoDia("https://zatti-hub.vercel.app/", "a b", "2026-12-15")).toBe("https://zatti-hub.vercel.app/abrir/contas?u=a%20b&d=2026-12-15");
  });
  it("link de recebimentos abre Contas a receber no dia", () => {
    expect(linkContasDoDia("https://zatti-hub.vercel.app", "betones-bbq", "2026-12-15", "receber")).toBe(
      "https://zatti-hub.vercel.app/abrir/contas?u=betones-bbq&d=2026-12-15&tipo=receber",
    );
  });
  it("traz os recebimentos do dia depois das contas a pagar (Vinícius, 14/12/2026)", () => {
    const LINK_R = `${LINK}&tipo=receber`;
    const texto =
      montarAlertaDiario({
        ...base,
        vencendoHoje: [{ contraparte: "Coca", descricao: "Bebidas", numero: null, saldoCentavos: 10000 }],
        recebendoHoje: [
          { contraparte: "Barn Lodge", descricao: "Brisket desfiado", numero: "77", saldoCentavos: 414680 },
          { contraparte: "Café Sul", descricao: "", numero: null, saldoCentavos: 5000 },
        ],
        linkReceber: LINK_R,
      }) ?? "";
    expect(texto).toContain("Total de hoje: R$");
    expect(texto).toContain("E estes recebimentos previstos para hoje:\n1) Barn Lodge - nº 77 - Brisket desfiado - R$");
    expect(texto).toMatch(/2\) Café Sul - R\$\s50,00/);
    expect(texto).toMatch(/Total a receber hoje: R\$\s4\.196,80\./);
    expect(texto).toContain("Quer ver esses recebimentos no Zatti Hub? Clique aqui:");
    expect(texto.split("\n").at(-1)).toBe(LINK_R);
    expect(texto).not.toMatch(/—|vencida|concilia|fechado|baixa|Já pagou/i);
  });
  it("só recebimento no dia: abre direto com os recebimentos", () => {
    const texto = montarAlertaDiario({
      ...base,
      recebendoHoje: [{ contraparte: "Barn Lodge", descricao: "Brisket", numero: null, saldoCentavos: 100 }],
      linkReceber: `${LINK}&tipo=receber`,
    });
    expect(texto).toMatch(/^Oi Vinícius, hoje \(13\/10\) temos estes recebimentos previstos na Zatti Burger:\n1\) Barn Lodge - Brisket - R\$/);
    expect(texto).not.toContain("contas vencendo");
  });
  it("separa loja e eventos no texto aprovado por Vinícius (Betones, 16/12/2026)", () => {
    const conta = (contraparte: string, numero: string, saldoCentavos: number, evento = false) => ({ contraparte, descricao: `Nota fiscal nº ${numero}`, numero, saldoCentavos, evento });
    const dia = { ...base, nomeDestinatario: "Beto", unidadeNome: "Betones BBQ", data: "2026-12-21" };
    const eventos = [conta("MINERVA S A", "6778667", 80735, true), conta("JBS S/A", "222706", 109441, true)];
    const limpo = (t: string | null) => (t ?? "").replace(/\u00a0/g, " ");
    // Evento antes da loja na entrada: a ordem dos blocos não muda.
    expect(limpo(montarAlertaDiario({ ...dia, vencendoHoje: [...eventos, conta("JBS S/A", "221.919", 68237)] }))).toBe(
      `Oi Beto, hoje (21/12) temos estas contas vencendo na Betones BBQ:

*Loja*
1) JBS S/A - NF 221.919 - R$ 682,37
Total da loja: R$ 682,37

*Eventos*
2) MINERVA S A - NF 6778667 - R$ 807,35
3) JBS S/A - NF 222706 - R$ 1.094,41
Total de eventos: R$ 1.901,76

*Total de hoje: R$ 2.584,13*

Quer ver essas contas no Zatti Hub, com a nota e o boleto? Clique aqui:
${LINK}`,
    );
    const soEvento = limpo(montarAlertaDiario({ ...dia, vencendoHoje: eventos }));
    expect(soEvento).not.toMatch(/Loja|Total de eventos/);
    expect(soEvento).toContain("*Eventos*\n1) MINERVA S A");
    expect(soEvento).toContain("*Total de hoje: R$ 1.901,76*");
    expect(limpo(montarAlertaDiario({ ...dia, vencendoHoje: [conta("JBS S/A", "1", 100)] }))).toContain("Betones BBQ:\n1) JBS S/A - NF 1 - R$ 1,00\nTotal de hoje: R$ 1,00.");
  });
  it("nota com parte da loja e de eventos diz que é um título só (Betones, 28/12/2026)", () => {
    const limpo = (t: string | null) => (t ?? "").replace(/\u00a0/g, " ");
    const parte = (saldoCentavos: number | null, evento: boolean, titulo: string | null = "doc1:1") => ({ contraparte: "JBS S/A", descricao: "Nota fiscal nº 226429", numero: "226429", saldoCentavos, evento, titulo });
    const dia = { ...base, nomeDestinatario: "Beto", unidadeNome: "Betones BBQ", data: "2026-12-28" };
    expect(limpo(montarAlertaDiario({ ...dia, vencendoHoje: [parte(34440, false), parte(35600, true)] }))).toBe(
      `Oi Beto, hoje (28/12) temos estas contas vencendo na Betones BBQ:

*Loja*
1) JBS S/A - NF 226429 - R$ 344,40 (parte da loja de um título só de R$ 700,40)
Total da loja: R$ 344,40

*Eventos*
2) JBS S/A - NF 226429 - R$ 356,00 (parte de eventos de um título só de R$ 700,40)
Total de eventos: R$ 356,00

*Total de hoje: R$ 700,40*

Atenção: JBS S/A - NF 226429 é um título só, de R$ 700,40. Aparece duas vezes na lista porque uma parte é da loja (R$ 344,40) e a outra é de eventos (R$ 356,00), em planos de contas diferentes. No banco e no DDA, procure por R$ 700,40.

Quer ver essas contas no Zatti Hub, com a nota e o boleto? Clique aqui:
${LINK}`,
    );
    // Baixa parcial: o título mantém o valor cheio e o texto diz quanto falta.
    const parcial = limpo(montarAlertaDiario({ ...dia, vencendoHoje: [{ ...parte(24440, false), valorCentavos: 34440 }, { ...parte(35600, true), valorCentavos: 35600 }] }));
    expect(parcial).toContain("R$ 244,40 (parte da loja de um título só de R$ 700,40)");
    expect(parcial).toContain("procure por R$ 700,40. Já descontando o que foi pago, faltam R$ 600,40.");
    // Parcelas ou documentos diferentes do mesmo fornecedor são títulos diferentes.
    expect(limpo(montarAlertaDiario({ ...dia, vencendoHoje: [parte(100, false, "doc1:1"), parte(200, true, "doc2:1")] }))).not.toContain("título só");
    expect(limpo(montarAlertaDiario({ ...dia, vencendoHoje: [parte(100, false, null), parte(200, true, null)] }))).not.toContain("título só");
    const semValor = limpo(montarAlertaDiario({ ...dia, vencendoHoje: [parte(null, false), parte(200, true)] }));
    expect(semValor).toContain("procure um título só.");
    expect(semValor).not.toMatch(/título só,? de R\$/);
  });
  it("sem pagar nem receber no dia não manda nada", () => {
    expect(montarAlertaDiario({ ...base, recebendoHoje: [] })).toBeNull();
  });
});
