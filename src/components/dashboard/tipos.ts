import type { PontoSerieMes } from "@/lib/consolidado-resumo";

/** Dados já calculados do Dashboard do Início (visual A da Helena, aprovado por
 * Vinícius em 18/12/2026). A página monta, os componentes só desenham. Todo
 * número tem a explicação do "i" (`dica`) e, pela regra de 18/12, um
 * complemento pequeno embaixo do principal. */

export type Tom = "neutro" | "alerta" | "positivo" | "negativo";

export type Indicador = {
  rotulo: string;
  valor: string;
  complemento?: string;
  dica: string;
  tom?: Tom;
};

/** Pílula verde (subiu) ou vermelha (caiu). */
export type Variacao = { texto: string; sobe: boolean; dica: string };

export type Alerta = { texto: string; area: string; href: string; serio?: boolean };

export type Area<T> = { estado: "dados"; dados: T } | { estado: "erro" };

export type CanalSemana = { nome: string; chave: "salao" | "deliveryProprio" | "ifood" | "food99"; valor: string; numero: number; pct: string; dica: string };

export type DadosVendas = {
  contexto: string;
  faturamento: Indicador;
  variacaoMes: Variacao | null;
  /** "Novembro nos mesmos dias: R$ ..." */
  notaAnterior: string | null;
  nomeMes: string;
  nomeMesAnterior: string;
  mesAbrev: string;
  serie: PontoSerieMes[];
  semana: { rotulo: string; valor: string; dica: string; variacao: Variacao | null; canais: CanalSemana[] };
  diasSemLancamento: { titulo: string; datas: string; dica: string } | null;
};

export type DadosFinanceiro = {
  contexto: string;
  href: string;
  rotuloLink: string;
  faturamento: Indicador;
  variacao: Variacao | null;
  /** Fração do faturamento que é CMV (barra fina), quando dá para calcular. */
  fracaoCmv: number | null;
  rotuloCmv: string;
  cmv: Indicador;
  resultado: Indicador;
  caixa: Indicador;
  aviso: string | null;
};

export type AltaInsumo = { nome: string; antes: string; depois: string; variacao: string };

export type MedidorFichas = Indicador & { fracao: number };

export type DadosCardapio = {
  altas: { indicador: Indicador; lista: AltaInsumo[]; restantes: number } | null;
  fichas: MedidorFichas[];
};

export type DadosAvaliacoes = {
  contexto: string;
  nps: Indicador;
  variacaoNps: Variacao | null;
  distribuicao: { promotores: number; neutros: number; detratores: number };
  notas: { nome: string; media: number; texto: string }[];
  dicaNotas: string;
  lado: Indicador[];
};

export type DadosEstoque = { contexto: string; principal: Indicador; outros: Indicador[] };

export type DadosGarante = { nota: Indicador; notaNumero: number | null; outros: Indicador[] };

export type DadosDashboard = {
  hoje: string;
  alertas: Alerta[];
  textoSemAlerta: string;
  vendas?: Area<DadosVendas>;
  financeiro?: Area<DadosFinanceiro>;
  cardapio?: Area<DadosCardapio>;
  avaliacoes?: Area<DadosAvaliacoes>;
  estoque?: Area<DadosEstoque>;
  garante?: Area<DadosGarante>;
};
