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
  it("sem pagar nem receber no dia não manda nada", () => {
    expect(montarAlertaDiario({ ...base, recebendoHoje: [] })).toBeNull();
  });
});
