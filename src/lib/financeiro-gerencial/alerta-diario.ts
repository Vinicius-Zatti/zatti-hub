import { formatarDataBr } from "./datas";

// Alerta diário de contas a pagar pelo WhatsApp (Financeiro V2, 11/10/2026). Pedido de Vinícius:
// "oi Vinicius hoje temos essas contas vencendo 1) ... e por ai vai". Função pura: o Hub monta o
// texto, o Vini só envia. Sem emoji, sem travessão.
// Enxuto (Vinícius, 14/12/2026): o Hub não é ligado ao banco e o cliente dá baixa quando quiser
// (semana, quinzena, mês). Sai só o que vence no dia, o total e o link direto para essas contas no
// Hub. Nada de vencidas, conciliação, mês aberto ou "já pagou? dá baixa" (o Davide já reclamou).

/** saldoCentavos null = valor a confirmar (fatura sem valor ou conta fixa com valor simbólico). */
export type ContaDoDia = { contraparte: string | null; descricao: string; numero: string | null; saldoCentavos: number | null; observacao?: string | null };
export type ResumoAlerta = {
  nomeDestinatario: string;
  unidadeNome: string;
  data: string;
  vencendoHoje: ContaDoDia[];
  /** Link que abre as contas do dia no Zatti Hub (/abrir/contas). */
  link: string;
};

export function reais(centavos: number): string {
  return (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome;
}

/** Link do alerta: entra no Hub, troca para a unidade certa e abre as contas a pagar do dia. */
export function linkContasDoDia(origem: string, unidadeId: string, data: string): string {
  const base = origem.replace(/\/+$/, "");
  return `${base}/abrir/contas?u=${encodeURIComponent(unidadeId)}&d=${encodeURIComponent(data)}`;
}

/** Texto do alerta, ou null quando nada vence no dia. */
export function montarAlertaDiario(r: ResumoAlerta): string | null {
  if (r.vencendoHoje.length === 0) return null;

  const linhas: string[] = [];
  const dia = formatarDataBr(r.data).slice(0, 5);
  linhas.push(`Oi ${primeiroNome(r.nomeDestinatario)}, hoje (${dia}) temos estas contas vencendo na ${r.unidadeNome}:`);
  r.vencendoHoje.forEach((c, i) => {
    const quem = c.contraparte?.trim() || c.descricao;
    // Descrição que só repete a nota ("Nota fiscal nº 123 - Fornecedor") sai da linha (14/12/2026).
    const repete = !!c.numero && c.descricao.includes(c.numero);
    const detalhe = [c.numero ? `NF ${c.numero}` : null, c.contraparte && !repete ? c.descricao : null].filter(Boolean).join(" - ");
    const valor = c.saldoCentavos === null ? "valor a confirmar" : reais(c.saldoCentavos);
    linhas.push(`${i + 1}) ${quem}${detalhe ? ` - ${detalhe}` : ""} - ${valor}${c.observacao ? ` (${c.observacao})` : ""}`);
  });
  const total = r.vencendoHoje.reduce((a, c) => a + (c.saldoCentavos ?? 0), 0);
  const aConfirmar = r.vencendoHoje.filter((c) => c.saldoCentavos === null).length;
  const extra = aConfirmar === 0 ? "" : ` (fora ${aConfirmar === 1 ? "1 conta" : `${aConfirmar} contas`} com valor a confirmar)`;
  linhas.push(`Total de hoje: ${reais(total)}${extra}.`);
  linhas.push("");
  linhas.push("Quer ver essas contas no Zatti Hub, com a nota e o boleto? Clique aqui:");
  linhas.push(r.link);
  return linhas.join("\n");
}
