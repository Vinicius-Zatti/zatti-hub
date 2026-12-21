/** Documentos de um item do painel do dia (21/12/2026). Vão no próprio contexto, uma linha por documento, no
 * formato `Documento: [rótulo](link)`, para não mudar o banco. Quem escreve é o agenda-painel.mjs (campo
 * `documentos`); a tela tira a linha do texto e mostra um botão. Mudou o formato aqui, mude lá. */

export type DocumentoPainel = { rotulo: string; link: string };

const LINHA = /^Documento: \[([^\]\n]{1,80})\]\((https:\/\/[^\s)]+|\/[A-Za-z0-9][^\s)]*)\)$/;
const LINK_DOCUMENTO = /^\/abrir\/documento\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export function separarDocumentos(contexto: string): { texto: string; documentos: DocumentoPainel[] } {
  const documentos: DocumentoPainel[] = [];
  const linhas = contexto.split(/\r?\n/).filter((linha) => {
    const m = LINHA.exec(linha.trim());
    if (!m) return true;
    if (!documentos.some((d) => d.link === m[2])) documentos.push({ rotulo: m[1], link: m[2] });
    return false;
  });
  return { texto: documentos.length ? linhas.join("\n").trim() : contexto, documentos };
}

/** Id do arquivo da Caixa de Entrada quando o link é `/abrir/documento/<id>`; null para qualquer outro. */
export function idDoDocumento(link: string): string | null {
  return LINK_DOCUMENTO.exec(link)?.[1] ?? null;
}
