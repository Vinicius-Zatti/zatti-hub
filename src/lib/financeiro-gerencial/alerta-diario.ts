import { formatarDataBr } from "./datas";

// Alerta diário de contas a pagar pelo WhatsApp (Financeiro V2, 11/10/2026). Pedido de Vinícius:
// "oi Vinicius hoje temos essas contas vencendo 1) ... e por ai vai". Função pura: o Hub monta o
// texto, o Vini só envia. Sem emoji, sem travessão.
// Enxuto (Vinícius, 14/12/2026): o Hub não é ligado ao banco e o cliente dá baixa quando quiser
// (semana, quinzena, mês). Sai só o que vence no dia, o total e o link direto para essas contas no
// Hub. Nada de vencidas, conciliação, mês aberto ou "já pagou? dá baixa" (o Davide já reclamou).
// Recebimentos do dia (Vinícius, 14/12/2026 11h47, Betones): o mesmo alerta traz as contas a receber
// que vencem no dia, com cliente, pedido ou nota, valor, total e link para Contas a receber no dia.
// Loja e eventos (Vinícius, 16/12/2026 09h39, Betones): no dia com conta de evento, a lista sai em dois
// blocos com o total de cada um. Dia sem conta de evento continua igual.

/** Planos de contas de evento. Só a Betones tem: "Pagamentos de eventos (reembolsos)". */
export const CATEGORIAS_DE_EVENTO: ReadonlySet<string> = new Set(["bb2abed8-100a-4d27-8378-3196d046cf12"]);

/** saldoCentavos null = valor a confirmar (fatura sem valor ou conta fixa com valor simbólico). */
export type ContaDoDia = { contraparte: string | null; descricao: string; numero: string | null; saldoCentavos: number | null; observacao?: string | null; evento?: boolean };
export type ResumoAlerta = {
  nomeDestinatario: string;
  unidadeNome: string;
  data: string;
  vencendoHoje: ContaDoDia[];
  /** Link que abre as contas do dia no Zatti Hub (/abrir/contas). */
  link: string;
  /** Contas a receber que vencem no dia (cliente, pedido ou nota, valor). */
  recebendoHoje?: ContaDoDia[];
  /** Link que abre as contas a receber do dia (/abrir/contas com tipo=receber). */
  linkReceber?: string;
};

/** Primeiro dia da janela do alerta: `desde` válido entre 10 dias atrás e hoje; senão, hoje. */
export function inicioDaJanela(desde: string | null, hoje: string): string {
  if (!desde || !/^\d{4}-\d{2}-\d{2}$/.test(desde) || desde > hoje) return hoje;
  const limite = new Date(`${hoje}T12:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() - 10);
  return desde < limite.toISOString().slice(0, 10) ? hoje : desde;
}

export function reais(centavos: number): string {
  return (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome;
}

/** Link do alerta: entra no Hub, troca para a unidade certa e abre as contas a pagar (ou a receber) do dia. */
export function linkContasDoDia(origem: string, unidadeId: string, data: string, tipo: "pagar" | "receber" = "pagar"): string {
  const base = origem.replace(/\/+$/, "");
  const sufixo = tipo === "receber" ? "&tipo=receber" : "";
  return `${base}/abrir/contas?u=${encodeURIComponent(unidadeId)}&d=${encodeURIComponent(data)}${sufixo}`;
}

function totalDoDia(contas: ContaDoDia[], rotulo: string): string {
  const total = contas.reduce((a, c) => a + (c.saldoCentavos ?? 0), 0);
  const aConfirmar = contas.filter((c) => c.saldoCentavos === null).length;
  const extra = aConfirmar === 0 ? "" : ` (fora ${aConfirmar === 1 ? "1 conta" : `${aConfirmar} contas`} com valor a confirmar)`;
  return `${rotulo}: ${reais(total)}${extra}.`;
}

function linhaConta(c: ContaDoDia, i: number, prefixoNumero: string): string {
  const quem = c.contraparte?.trim() || c.descricao;
  // Descrição que só repete a nota ("Nota fiscal nº 123 - Fornecedor") sai da linha (14/12/2026).
  const repete = !!c.numero && c.descricao.includes(c.numero);
  const detalhe = [c.numero ? `${prefixoNumero} ${c.numero}` : null, c.contraparte && !repete && c.descricao ? c.descricao : null].filter(Boolean).join(" - ");
  const valor = c.saldoCentavos === null ? "valor a confirmar" : reais(c.saldoCentavos);
  return `${i + 1}) ${quem}${detalhe ? ` - ${detalhe}` : ""} - ${valor}${c.observacao ? ` (${c.observacao})` : ""}`;
}

/** Contas do dia em blocos de loja e de eventos, numeração corrida. Bloco vazio não sai. */
function linhasPorBloco(contas: ContaDoDia[]): string[] {
  const loja = contas.filter((c) => !c.evento);
  const eventos = contas.filter((c) => c.evento);
  const linhas: string[] = [""];
  let i = 0;
  if (loja.length) {
    linhas.push("*Loja*", ...loja.map((c) => linhaConta(c, i++, "NF")), totalDoDia(loja, "Total da loja").replace(/\.$/, ""), "");
  }
  linhas.push("*Eventos*", ...eventos.map((c) => linhaConta(c, i++, "NF")));
  // Só evento no dia: o total do bloco seria igual ao total de hoje.
  if (loja.length) linhas.push(totalDoDia(eventos, "Total de eventos").replace(/\.$/, ""));
  linhas.push("", `*${totalDoDia(contas, "Total de hoje").replace(/\.$/, "")}*`);
  return linhas;
}

/** Texto do alerta, ou null quando nada vence no dia (nem a pagar nem a receber). */
export function montarAlertaDiario(r: ResumoAlerta): string | null {
  const receber = r.recebendoHoje ?? [];
  if (r.vencendoHoje.length === 0 && receber.length === 0) return null;

  const linhas: string[] = [];
  const dia = formatarDataBr(r.data).slice(0, 5);
  const oi = `Oi ${primeiroNome(r.nomeDestinatario)}, hoje (${dia})`;
  if (r.vencendoHoje.length) {
    linhas.push(`${oi} temos estas contas vencendo na ${r.unidadeNome}:`);
    if (r.vencendoHoje.some((c) => c.evento)) linhas.push(...linhasPorBloco(r.vencendoHoje));
    else {
      r.vencendoHoje.forEach((c, i) => linhas.push(linhaConta(c, i, "NF")));
      linhas.push(totalDoDia(r.vencendoHoje, "Total de hoje"));
    }
    linhas.push("");
    linhas.push("Quer ver essas contas no Zatti Hub, com a nota e o boleto? Clique aqui:");
    linhas.push(r.link);
  }
  if (receber.length) {
    if (linhas.length) linhas.push("", "E estes recebimentos previstos para hoje:");
    else linhas.push(`${oi} temos estes recebimentos previstos na ${r.unidadeNome}:`);
    receber.forEach((c, i) => linhas.push(linhaConta(c, i, "nº")));
    linhas.push(totalDoDia(receber, "Total a receber hoje"));
    linhas.push("");
    linhas.push("Quer ver esses recebimentos no Zatti Hub? Clique aqui:");
    linhas.push(r.linkReceber ?? r.link);
  }
  return linhas.join("\n");
}
