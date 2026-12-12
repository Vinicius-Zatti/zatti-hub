// Visualizar como celular ou como PC (pedido de Vinícius, 11/12/2026).
// O app instalado no computador abria no layout de celular porque o Chrome
// guarda a janela do app pequena (516 px de largura no PC dele, não
// maximizada) e o layout de PC só entra a partir de 1024 px. Regras puras:
// a escolha fica neste aparelho (localStorage), o padrão no PC é "pc", e o
// modo "celular" mostra o app numa moldura com largura de aparelho real.
// Componentes em `components/visualizacao-aparelho.tsx`.

export type ModoVisualizacao = "pc" | "celular";

export const CHAVE_VISUALIZACAO = "zatti-hub:visualizacao";
export const EVENTO_VISUALIZACAO = "zatti-hub:visualizacao-mudou";
export const MODO_PADRAO: ModoVisualizacao = "pc";

/** Largura a partir da qual o Hub mostra o layout de PC (breakpoint `lg` do Tailwind). */
export const LARGURA_LAYOUT_PC = 1024;

/** Aparelho de referência da moldura: iPhone 12 a 15 (390 x 844 pontos). */
export const APARELHO_MOLDURA = { largura: 390, altura: 844 };

/** Tamanho com que a janela do app instalado abre no modo PC, limitado à tela. */
export const JANELA_PC_IDEAL = { largura: 1366, altura: 900 };

export function lerModo(valor: string | null | undefined): ModoVisualizacao {
  return valor === "celular" ? "celular" : MODO_PADRAO;
}

/** O seletor só existe no computador: no celular o app já é o celular. */
export function ehComputador(userAgent: string, toquesMaximos: number, ponteiroFino: boolean): boolean {
  if (/iPhone|iPad|iPod|Android|Mobile/i.test(userAgent)) return false;
  if (/Macintosh/i.test(userAgent) && toquesMaximos > 1) return false;
  return ponteiroFino;
}

/** App instalado no PC, modo PC e janela estreita: a janela é ampliada uma vez. */
export function deveAmpliarJanela(estado: {
  computador: boolean;
  instalado: boolean;
  modo: ModoVisualizacao;
  larguraJanela: number;
}): boolean {
  return estado.computador && estado.instalado && estado.modo === "pc" && estado.larguraJanela < LARGURA_LAYOUT_PC;
}

/** Novo tamanho e posição da janela: o ideal cabendo na área útil da tela, centralizado nela. */
export function tamanhoJanelaPc(tela: { largura: number; altura: number; esquerda: number; topo: number }) {
  const largura = Math.min(JANELA_PC_IDEAL.largura, tela.largura);
  const altura = Math.min(JANELA_PC_IDEAL.altura, tela.altura);
  return {
    largura,
    altura,
    esquerda: tela.esquerda + Math.round((tela.largura - largura) / 2),
    topo: tela.topo + Math.round((tela.altura - altura) / 2),
  };
}

/** Caminho a abrir na moldura. Só caminho do próprio app (começa com uma barra). */
export function caminhoSeguro(caminho: string | null | undefined): string {
  if (!caminho || !caminho.startsWith("/") || caminho.startsWith("//")) return "/";
  return caminho;
}
