/** Regras puras do rascunho da contagem (04/12/2026): usadas no navegador e
 * no servidor, sem dependência de banco. */

export type RascunhoContagemDados = {
  valores: Record<string, string>;
  confirmados: Record<string, number>;
  customItens: { sku: string; nome: string; unidadeBase: string }[];
  motivoReenvio: string;
  /** Escopo por grupo do fluxo antigo, para retomar a mesma lista. */
  grupos?: string[];
};

export type RascunhoPendente = {
  dataISO: string;
  setorChave: string;
  setorNome: string | null;
  autorNome: string | null;
  /** Da própria pessoa (pode continuar); senão é de alguém da equipe. */
  meu: boolean;
  itensPreenchidos: number;
  itensConfirmados: number;
  totalItens: number;
  atualizadoEm: string;
};

export const SETOR_SEM_SETOR = "sem-setor";

/** Itens com algo digitado ou já confirmado (sem contar duas vezes). */
export function contarItensDoRascunho(dados: Pick<RascunhoContagemDados, "valores" | "confirmados">): {
  preenchidos: number;
  confirmados: number;
} {
  const skus = new Set<string>(Object.keys(dados.confirmados));
  for (const [sku, valor] of Object.entries(dados.valores)) {
    if (valor.trim() !== "") skus.add(sku);
  }
  return { preenchidos: skus.size, confirmados: Object.keys(dados.confirmados).length };
}

/** Qual rascunho vale ao abrir a data. Decide pela versão do servidor que o
 * aparelho guardou junto do rascunho local (`versaoServidor`), nunca pelo
 * relógio do aparelho:
 * - leitura do servidor falhou: fica o do aparelho (e nada sobe por ora);
 * - servidor sem rascunho e o local já tinha subido: foi enviado ou descartado
 *   em outro aparelho, o local é descartado;
 * - servidor sem rascunho e o local nunca subiu: vale o local;
 * - o local continua a mesma versão do servidor (com o que foi digitado sem
 *   conexão por cima): vale o local; senão, vale o do servidor. */
export function escolherRascunho(
  local: ({ versaoServidor?: number | null } & Partial<Pick<RascunhoContagemDados, "valores" | "confirmados">>) | null,
  leitura:
    | { ok: false }
    | { ok: true; servidor: ({ versao: number } & { dados?: Pick<RascunhoContagemDados, "valores" | "confirmados"> }) | null },
): { usar: "local" | "servidor" | null; descartarLocal: boolean } {
  if (!leitura.ok) return { usar: local ? "local" : null, descartarLocal: false };
  const versaoLocal = typeof local?.versaoServidor === "number" ? local.versaoServidor : null;
  if (!leitura.servidor) {
    if (local && versaoLocal !== null) return { usar: null, descartarLocal: true };
    return { usar: local ? "local" : null, descartarLocal: false };
  }
  if (local && versaoLocal === leitura.servidor.versao) return { usar: "local", descartarLocal: false };
  // Versões diferentes: nunca troca a contagem mais completa por uma menor (X-Tudo, 06/12:
  // o tablet tinha os 149 itens e o servidor parou em 34 depois de um conflito; recarregar
  // apagaria horas de contagem). O aparelho com mais itens vale e sobe por cima.
  if (local && leitura.servidor.dados && progresso(local) > progresso(leitura.servidor.dados)) {
    return { usar: "local", descartarLocal: false };
  }
  return { usar: "servidor", descartarLocal: false };
}

function progresso(dados: Partial<Pick<RascunhoContagemDados, "valores" | "confirmados">>): number {
  const valores: Record<string, string> = {};
  for (const [sku, v] of Object.entries(dados.valores && typeof dados.valores === "object" ? dados.valores : {})) {
    if (typeof v === "string") valores[sku] = v;
  }
  const { preenchidos, confirmados } = contarItensDoRascunho({
    valores,
    confirmados: dados.confirmados && typeof dados.confirmados === "object" ? dados.confirmados : {},
  });
  return confirmados * 100_000 + preenchidos;
}

/** O que vai ao servidor, montado igual na tela e na restauração (a
 * comparação "mudou desde a última gravação" depende disso). Itens fora da
 * lista que está na tela (outro escopo de grupos, por exemplo) vão junto,
 * intactos: abrir a data com outra lista nunca encolhe o rascunho. */
export function montarDadosServidor(entrada: {
  valores: Record<string, string>;
  confirmados: Record<string, number>;
  customItens: { sku: string; nome: string; unidadeBase: string }[];
  motivoReenvio: string;
  grupos: string[] | null;
  foraDaLista: { valores: Record<string, string>; confirmados: Record<string, number> };
}): RascunhoContagemDados {
  const valores: Record<string, string> = { ...entrada.foraDaLista.valores };
  for (const [sku, v] of Object.entries(entrada.valores)) {
    if (v.trim() !== "") valores[sku] = v.trim().slice(0, 30);
  }
  return {
    valores,
    confirmados: { ...entrada.foraDaLista.confirmados, ...entrada.confirmados },
    customItens: entrada.customItens.map((c) => ({
      sku: c.sku,
      nome: c.nome.slice(0, 160),
      unidadeBase: c.unidadeBase.slice(0, 30),
    })),
    motivoReenvio: entrada.motivoReenvio.slice(0, 500),
    ...(entrada.grupos ? { grupos: entrada.grupos } : {}),
  };
}

/** "02/12/2026" a partir de "2026-12-02", sem passar por Date (fuso). */
export function dataIsoParaBr(iso: string): string {
  const [a, m, d] = iso.split("-");
  return a && m && d ? `${d}/${m}/${a}` : iso;
}

/** Frase do aviso, a mesma no topo do app e na tela da Contagem. */
export function textoRascunhoPendente(r: RascunhoPendente): string {
  const quem = r.meu ? "" : `${r.autorNome?.trim() || "Alguém da equipe"}: `;
  const setor = r.setorNome ? ` (setor ${r.setorNome})` : "";
  // Digitado sem confirmar também conta (caso do X-Tudo): "0 de 149 confirmados" sozinho
  // parecia que nada tinha sido feito.
  const semConfirmar = Math.max(0, r.itensPreenchidos - r.itensConfirmados);
  const progresso =
    r.totalItens > 0
      ? `${r.itensConfirmados} de ${r.totalItens} itens confirmados` +
        (semConfirmar > 0 ? ` e ${semConfirmar} digitado${semConfirmar === 1 ? "" : "s"} sem confirmar` : "")
      : `${r.itensPreenchidos} ${r.itensPreenchidos === 1 ? "item digitado" : "itens digitados"}`;
  return `${quem}${quem ? "contagem" : "Contagem"} de ${dataIsoParaBr(r.dataISO)}${setor} NÃO enviada - ${progresso}.`;
}
