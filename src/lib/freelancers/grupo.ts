// Freelancers que vêm do grupo (01/01/2027): contas puras, sem Next nem Supabase.
import { formatarReais, type Checkin } from "./regras";

export type TipoPagamento = "freela" | "passagem" | "combustivel" | "reembolso" | "adiantamento" | "outro" | "duvida";
export type AvisoPagamento = "financeiro_desligado" | "sem_conta_plano" | "mes_fechado" | "sem_conta_caixa" | "titulo_editado" | "conciliado";

export type PagamentoGrupo = {
  id: string;
  chave: string;
  freelancerId: string | null;
  nome: string | null;
  funcao: string | null;
  dia: string;
  data: string;
  tipo: TipoPagamento;
  pix: number;
  dinheiro: number;
  pagador: "luciane" | "scheila" | "sergio" | "forcepay" | "outro";
  comprovante: boolean;
  /** Pago a mais, para descontar depois: fora da despesa destas diárias. */
  aDescontar: number;
  /** Chave do outro pagamento do possível dobro, enquanto a Zatti não resolve. */
  alertaCom: string | null;
  /** Nome lido de quem não está no cadastro (folga vendida). */
  favorecido: string | null;
  diarias: { dia: string; meio: "pix" | "dinheiro"; valor: number }[];
  estado: "pendente" | "conferido" | "desfazendo";
  /** Soma do que virou despesa. Diária de antes do início fica de fora. */
  lancado: number;
  tituloGerado: boolean;
  aviso: AvisoPagamento | null;
  mudou: boolean;
};

export const ROTULO_TIPO: Record<TipoPagamento, string> = {
  freela: "Diária",
  passagem: "Passagem",
  combustivel: "Combustível",
  reembolso: "Reembolso",
  adiantamento: "Adiantamento",
  outro: "Outro",
  duvida: "A confirmar no grupo",
};

const centavos = (v: number | null | undefined) => Math.round((v ?? 0) * 100);
const somar = <T>(lista: readonly T[], f: (x: T) => number | null) => lista.reduce((s, x) => s + centavos(f(x)), 0) / 100;
export const totalPagamento = (p: Pick<PagamentoGrupo, "pix" | "dinheiro">) => (centavos(p.pix) + centavos(p.dinheiro)) / 100;

/** Valor que vale para o custo: o conferido ou, antes disso, o da lista. Recusada não conta. */
export function valorDaDiaria(c: Pick<Checkin, "estado" | "valor" | "valorInformado">): number | null {
  return c.estado === "recusado" ? null : (c.valor ?? c.valorInformado);
}

/** Quanto da diária já foi pago, de qualquer jeito (pela gerente ou direto pela dona). */
export function pagoDaDiaria(c: Pick<Checkin, "freelancerId" | "dia">, pagamentos: readonly PagamentoGrupo[]): number {
  return somar(
    pagamentos.filter((p) => p.tipo === "freela" && p.freelancerId === c.freelancerId).flatMap((p) => p.diarias).filter((d) => d.dia === c.dia),
    (d) => d.valor,
  );
}

type DiariaPaga = Pick<Checkin, "freelancerId" | "dia" | "estado" | "valor" | "valorInformado" | "marcadaPaga" | "semProva" | "talvezPaga">;

/** Quanto falta pagar da diária e, quando não é dívida, o porquê. "PG" sem comprovante não é dívida: falta só dizer o meio. */
export function faltaDaDiaria(c: DiariaPaga, pagamentos: readonly PagamentoGrupo[]): { falta: number | null; aviso: string | null } {
  const valor = valorDaDiaria(c);
  if (c.estado === "recusado") return { falta: 0, aviso: null };
  if (valor === null) return c.marcadaPaga ? { falta: 0, aviso: "Marcado como pago, valor a confirmar" } : { falta: null, aviso: "Valor a confirmar" };
  const resta = (centavos(valor) - centavos(pagoDaDiaria(c, pagamentos))) / 100;
  if (resta <= 0) return { falta: 0, aviso: null };
  if (c.marcadaPaga) return { falta: 0, aviso: c.semProva > 0 ? "Marcado como pago, falta dizer o meio" : "Marcado como pago, pagamento em conferência" };
  if (c.talvezPaga) return { falta: null, aviso: "Pode já estar pago: falta dizer os dias do pagamento" };
  return { falta: resta, aviso: null };
}

/** Os totais do dia, com a mesma conta do resumo que vai ao grupo. O registro direto feito aqui não está no resumo. */
export function totaisDoDia(dia: string, checkins: readonly DiariaPaga[], pagamentos: readonly PagamentoGrupo[]): { pago: number; semProva: number; falta: number; aConfirmar: number } {
  const doDia = checkins.filter((c) => c.dia === dia && c.estado !== "recusado");
  const faltas = doDia.map((c) => faltaDaDiaria(c, pagamentos).falta);
  const semProva = somar(doDia, (c) => (c.marcadaPaga ? c.semProva : 0));
  return {
    pago: (centavos(somar(pagamentos.filter((p) => p.dia === dia && p.tipo === "freela" && p.chave.startsWith("g")), totalPagamento)) + centavos(semProva)) / 100,
    semProva,
    falta: somar(faltas, (f) => f),
    aConfirmar: faltas.filter((f) => f === null).length,
  };
}

/** Quanto cada pessoa já recebeu sem dizer de quais dias: aviso para não registrar pagamento por cima. */
export function pagoSemDizerOsDias(checkins: readonly DiariaPaga[], pagamentos: readonly PagamentoGrupo[]): Map<string, number> {
  const mapa = new Map<string, number>();
  const por = (id: string | null, v: number) => {
    if (id && v > 0) mapa.set(id, (centavos(mapa.get(id)) + centavos(v)) / 100);
  };
  for (const p of pagamentos) if (p.tipo === "freela" || p.tipo === "duvida") por(p.freelancerId, semDia(p));
  for (const c of checkins) if (c.marcadaPaga) por(c.freelancerId, c.semProva);
  return mapa;
}
const semDia = (p: PagamentoGrupo) => (centavos(totalPagamento(p)) - centavos(p.aDescontar) - centavos(somar(p.diarias, (d) => d.valor))) / 100;

/** PG de vários dias que o grupo disse não ter pagado: os outros dias podem não estar em lista nenhuma. Só para a Zatti. */
export function naoPagosDeVariosDias(checkins: readonly (DiariaPaga & { nome: string; funcao: string | null })[]): { nome: string; dia: string; valor: number }[] {
  return checkins.filter((c) => !c.marcadaPaga && c.semProva > 0 && c.estado !== "recusado").map((c) => ({ nome: nomeComSetor(c), dia: c.dia, valor: c.semProva }));
}

/** "R$ 390,00, mais 2 diárias a confirmar". Sem nenhum valor conhecido, não diz zero. */
export function faltaPorExtenso(valor: number, aConfirmar: number): string {
  const quantos = `${aConfirmar} ${aConfirmar === 1 ? "diária" : "diárias"} a confirmar`;
  if (aConfirmar === 0) return formatarReais(valor);
  return valor > 0 ? `${formatarReais(valor)}, mais ${quantos}` : quantos;
}

/** Nome para escolher numa lista: com o setor, porque há mais de um com o mesmo nome. */
export const nomeComSetor = (c: { nome: string; funcao: string | null }) => `${c.nome}, ${c.funcao ?? "setor a confirmar"}`;

/** Por que o pagamento não virou despesa, ou que virou. O possível dobro só é dito à Zatti. */
export function situacaoPagamento(p: PagamentoGrupo, ehZatti = true): string {
  if (p.alertaCom && p.estado === "pendente") return ehZatti ? "Possível pagamento em dobro: confira e resolva" : "Aguardando conferência";
  if (p.estado === "desfazendo") return "Tirando a despesa do Financeiro";
  const direto = p.pagador === "scheila" ? "pelo Pix da Scheila" : p.pagador === "sergio" ? "pelo Pix do Sérgio" : p.pagador === "forcepay" ? "pela ForcePay" : null;
  if (direto) return `Pago direto ${direto}: a despesa entra pelo extrato`;
  if (p.tipo === "duvida" || p.pagador === "outro") return "Esperando resposta no grupo";
  if (p.tipo === "reembolso" || p.tipo === "adiantamento" || p.tipo === "outro") return "A classificar: não é lançado sozinho";
  if (p.tipo === "freela" && (centavos(somar(p.diarias, (d) => d.valor)) + centavos(p.aDescontar)) !== centavos(totalPagamento(p))) return "Esperando resposta no grupo: de quais dias é";
  if (p.estado === "pendente") return p.mudou ? "Esperando a próxima leitura do grupo" : "Aguardando conferência";
  if (p.aviso === "mes_fechado") return p.tituloGerado ? "Despesa lançada, em mês fechado: não desfaz" : "O mês está fechado no Financeiro";
  if (p.aviso === "conciliado") return "Despesa ligada à Conciliação: não desfaz por aqui";
  if (p.aviso === "titulo_editado") return "Despesa alterada no Financeiro: não desfaz por aqui";
  if (p.aviso === "sem_conta_plano") return "Falta a conta no Plano de Contas";
  if (p.aviso === "sem_conta_caixa") return "Falta a conta de onde sai o dinheiro";
  if (p.aviso === "financeiro_desligado") return "O Financeiro desta unidade está desligado";
  if (!p.tituloGerado) return "Lançando no Financeiro";
  return p.lancado === 0 ? "De antes do início: só registro" : "Despesa lançada e paga";
}

/** O que saiu da mão da gerente e ainda não virou despesa: explica a diferença entre o saldo da conta e o dinheiro real. */
export function saiuSemLancar(pagamentos: readonly PagamentoGrupo[]): number {
  return somar(pagamentos.filter((p) => p.pagador === "luciane"), (p) => totalPagamento(p) - p.lancado);
}

/** Possíveis dobros em aberto, um por par. Quem acha é o Vini, que também não pergunta deles no grupo. Só para a Zatti. */
export function dobrosEmAberto(pagamentos: readonly PagamentoGrupo[]): { id: string; nome: string; valor: number; datas: string[] }[] {
  const vistos = new Set<string>();
  return pagamentos.flatMap((p) => {
    if (!p.alertaCom || vistos.has(p.chave)) return [];
    vistos.add(p.chave).add(p.alertaCom);
    const outro = pagamentos.find((x) => x.chave === p.alertaCom);
    return [{ id: p.id, nome: p.nome ?? "A confirmar", valor: totalPagamento(p), datas: [p.data, ...(outro ? [outro.data] : [])].sort() }];
  });
}

/** Reparte o valor pago direto pelos dias escolhidos, do mais antigo para o mais novo, sem passar do que falta em cada um. */
export function repartirDireto(valor: number, dias: readonly { dia: string; falta: number }[]): { dia: string; valor: number }[] {
  let resta = centavos(valor);
  return [...dias].sort((a, b) => a.dia.localeCompare(b.dia)).flatMap((d) => {
    const v = Math.min(resta, centavos(d.falta));
    resta -= v;
    return v > 0 ? [{ dia: d.dia, valor: v / 100 }] : [];
  });
}

/** Total por dia e função, sem nome de ninguém: é o Histórico do grupo para quem não é Vinícius. */
export function totaisPorDiaEFuncao(checkins: readonly Pick<Checkin, "dia" | "funcao" | "estado" | "valor" | "valorInformado">[]): { dia: string; funcao: string; freelas: number; custo: number; faltam: number }[] {
  const mapa = new Map<string, { dia: string; funcao: string; freelas: number; custo: number; faltam: number }>();
  for (const c of checkins) {
    if (c.estado === "recusado") continue;
    const funcao = c.funcao ?? "A confirmar";
    const chave = `${c.dia}|${funcao}`;
    const t = mapa.get(chave) ?? { dia: c.dia, funcao, freelas: 0, custo: 0, faltam: 0 };
    t.freelas += 1;
    if (valorDaDiaria(c) === null) t.faltam += 1;
    t.custo = (centavos(t.custo) + centavos(valorDaDiaria(c))) / 100;
    mapa.set(chave, t);
  }
  return [...mapa.values()].sort((a, b) => b.dia.localeCompare(a.dia) || a.funcao.localeCompare(b.funcao, "pt-BR"));
}

/** `faltam`: diárias do dia sem valor e quem recebeu por dias que ainda não disse quais. O custo fica parcial, nunca inventado. */
export type LinhaCusto = { chave: string; freelas: number; custo: number; faltam: number; venda: number | null; percentual: number | null };
const linha = (chave: string, freelas: number, custo: number, faltam: number, venda: number | null): LinhaCusto => ({
  chave,
  freelas,
  custo,
  faltam,
  venda,
  percentual: venda && venda > 0 && !(custo === 0 && faltam > 0) ? (custo / venda) * 100 : null,
});

type DiariaCusto = Pick<Checkin, "freelancerId" | "dia" | "estado" | "valor" | "valorInformado">;

/** Custo de freela e venda de cada dia. Dia sem venda lançada aparece sem percentual, nunca com zero. */
export function custoPorDia(checkins: readonly DiariaCusto[], vendas: ReadonlyMap<string, number>, pagamentos: readonly PagamentoGrupo[] = []): LinhaCusto[] {
  const dias = [...new Set([...checkins.map((c) => c.dia), ...vendas.keys()])].sort().reverse();
  return dias.map((dia) => {
    const doDia = checkins.filter((c) => c.dia === dia && c.estado !== "recusado");
    const semValor = doDia.filter((c) => valorDaDiaria(c) === null).length;
    // Pagamento agendado é acumulado de outros dias: não diz nada sobre este.
    const foraDaLista = new Set(pagamentos.filter((p) => p.dia === dia && p.tipo === "freela" && p.pagador !== "forcepay" && p.chave.startsWith("g") && semDia(p) > 0 && !doDia.some((c) => c.freelancerId === p.freelancerId)).map((p) => p.freelancerId));
    return linha(dia, doDia.length, somar(doDia, valorDaDiaria), doDia.length || vendas.has(dia) ? semValor + foraDaLista.size : 0, vendas.get(dia) ?? null);
  });
}

export const DIAS_SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"] as const;
export const diaDaSemana = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

export type LinhaSemana = Omit<LinhaCusto, "custo"> & { custo: number | null; dias: number; deFora: number };

/** Média por dia da semana (segunda a domingo), só com os dias completos: dia com valor a confirmar puxaria a média para
 * baixo. Diz quantos ficaram de fora. O percentual só usa os dias que têm venda. */
export function custoPorDiaDaSemana(linhas: readonly LinhaCusto[]): LinhaSemana[] {
  return [1, 2, 3, 4, 5, 6, 0].flatMap((n) => {
    const todos = linhas.filter((l) => diaDaSemana(l.chave) === n);
    if (todos.length === 0) return [];
    const doDia = todos.filter((l) => l.faltam === 0);
    const comVenda = doDia.filter((l) => l.venda !== null);
    const venda = somar(comVenda, (l) => l.venda);
    const media = (v: number, q: number) => Math.round((v / q) * 100) / 100;
    return [{
      chave: DIAS_SEMANA[n],
      dias: doDia.length,
      deFora: todos.length - doDia.length,
      freelas: doDia.length ? Math.round((doDia.reduce((s, l) => s + l.freelas, 0) / doDia.length) * 10) / 10 : 0,
      custo: doDia.length ? media(somar(doDia, (l) => l.custo), doDia.length) : null,
      faltam: 0,
      venda: comVenda.length ? media(venda, comVenda.length) : null,
      percentual: venda > 0 ? (somar(comVenda, (l) => l.custo) / venda) * 100 : null,
    }];
  });
}

export type FrequenciaPessoa = { freelancerId: string; nome: string; funcao: string | null; dias: number; porSemana: number[]; ultimo: string; total: number; faltam: number };

/** Dias trabalhados por pessoa. Só para Vinícius: nunca vai ao grupo nem à visão do cliente. */
export function frequenciaPorPessoa(checkins: readonly Pick<Checkin, "freelancerId" | "nome" | "funcao" | "dia" | "estado" | "valor" | "valorInformado">[]): FrequenciaPessoa[] {
  const mapa = new Map<string, FrequenciaPessoa>();
  for (const c of checkins) {
    if (c.estado === "recusado") continue;
    const p = mapa.get(c.freelancerId) ?? { freelancerId: c.freelancerId, nome: c.nome, funcao: c.funcao, dias: 0, porSemana: [0, 0, 0, 0, 0, 0, 0], ultimo: c.dia, total: 0, faltam: 0 };
    p.dias += 1;
    if (valorDaDiaria(c) === null) p.faltam += 1;
    p.porSemana[diaDaSemana(c.dia)] += 1;
    if (c.dia > p.ultimo) p.ultimo = c.dia;
    p.total = (centavos(p.total) + centavos(valorDaDiaria(c))) / 100;
    mapa.set(c.freelancerId, p);
  }
  return [...mapa.values()].sort((a, b) => b.dias - a.dias || a.nome.localeCompare(b.nome, "pt-BR"));
}

// ── Porta do Vini ────────────────────────────────────────────────────────
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const PRIVADO = /[\w.+-]+@[\w-]+\.\w+|[0-9a-f]{8}-[0-9a-f]{4}-|\d(?:[\d.\-\s/()]{6,}\d)/i;
const objeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const inteiro = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 10_000_000;
const SETORES = ["cozinha", "salão", "lavação", "bar"];
const PAGADORES = ["luciane", "scheila", "sergio", "forcepay", "outro"];

/** Confere a foto antes do banco e devolve só os campos conhecidos. Nulo = recusada. Nome com cara de chave, CPF ou telefone não passa. */
export function validarFotoGrupo(corpo: unknown): { unidade: string; dados: Record<string, unknown> } | null {
  if (!objeto(corpo) || typeof corpo.unidade !== "string" || !/^[a-z0-9-]{2,80}$/.test(corpo.unidade) || typeof corpo.desde !== "string" || !DIA.test(corpo.desde)) return null;
  const { pessoas, diarias, pagamentos } = corpo;
  if (!Array.isArray(pessoas) || !Array.isArray(diarias) || !Array.isArray(pagamentos) || pessoas.length + diarias.length + pagamentos.length > 20_000) return null;
  const chaves = new Set<string>();
  for (const p of pessoas) {
    if (!objeto(p) || typeof p.chave !== "string" || !/^p\d{1,9}$/.test(p.chave)) return null;
    if (typeof p.nome !== "string" || p.nome.trim().length < 2 || p.nome.length > 80 || PRIVADO.test(p.nome)) return null;
    if (p.setor !== null && !SETORES.includes(p.setor as string)) return null;
    chaves.add(p.chave);
  }
  const dia = (v: unknown) => typeof v === "string" && DIA.test(v);
  for (const d of diarias) {
    if (!objeto(d) || !chaves.has(d.pessoa as string) || !dia(d.dia) || (d.valor !== null && !inteiro(d.valor))) return null;
    if (typeof d.marcada_paga !== "boolean" || typeof d.duvida !== "boolean" || !inteiro(d.sem_prova ?? 0) || !["boolean", "undefined"].includes(typeof d.talvez_paga)) return null;
  }
  for (const p of pagamentos) {
    if (!objeto(p) || typeof p.chave !== "string" || !/^g\d{1,9}$/.test(p.chave) || (p.pessoa !== null && !chaves.has(p.pessoa as string))) return null;
    if (!dia(p.dia) || !dia(p.data) || !((p.tipo as string) in ROTULO_TIPO) || !PAGADORES.includes(p.pagador as string) || typeof p.comprovante !== "boolean") return null;
    if (!inteiro(p.pix) || !inteiro(p.dinheiro) || (p.pix as number) + (p.dinheiro as number) === 0 || !Array.isArray(p.diarias)) return null;
    if (!inteiro(p.a_descontar ?? 0) || !(p.alerta_com == null || /^[gh]\d{1,9}$/.test(String(p.alerta_com)))) return null;
    if (p.favorecido != null && (typeof p.favorecido !== "string" || p.favorecido.trim().length < 2 || p.favorecido.length > 80 || PRIVADO.test(p.favorecido))) return null;
    if (!p.diarias.every((d) => objeto(d) && dia(d.dia) && (d.meio === "pix" || d.meio === "dinheiro") && inteiro(d.valor))) return null;
  }
  const juntadas = corpo.juntadas ?? [];
  const pessoa = (v: unknown) => typeof v === "string" && /^p\d{1,9}$/.test(v);
  if (!Array.isArray(juntadas) || juntadas.length > 5_000 || !juntadas.every((j) => objeto(j) && pessoa(j.de) && pessoa(j.para))) return null;
  const campos = (x: Record<string, unknown>, nomes: string[]) => Object.fromEntries(nomes.map((n) => [n, x[n]]));
  return {
    unidade: corpo.unidade,
    dados: {
      desde: corpo.desde,
      pessoas: pessoas.map((p) => ({ ...campos(p, ["chave", "setor"]), nome: (p.nome as string).trim() })),
      juntadas: juntadas.map((j) => campos(j, ["de", "para"])),
      diarias: diarias.map((d) => campos(d, ["pessoa", "dia", "valor", "marcada_paga", "sem_prova", "talvez_paga", "duvida"])),
      pagamentos: pagamentos.map((p) => ({ ...campos(p, ["chave", "pessoa", "dia", "data", "tipo", "pix", "dinheiro", "pagador", "comprovante", "a_descontar", "alerta_com", "favorecido"]), diarias: (p.diarias as Record<string, unknown>[]).filter((d) => (d.valor as number) > 0).map((d) => campos(d, ["dia", "meio", "valor"])) })),
    },
  };
}
