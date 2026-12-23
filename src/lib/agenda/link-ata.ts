/** Link de ata num item do painel do dia (23/12/2026): a ata abre por cima da agenda, sem trocar de página.
 * Aceita o caminho do Hub e o endereço completo do próprio app; qualquer outro link devolve null. */
const LINK_ATA = /^(?:https:\/\/zatti-hub\.vercel\.app)?\/escritorio\/atas\/(ATA-\d{3,4})\/?(?:[?#].*)?$/i;

export function codigoDaAtaNoLink(link: string): string | null {
  return LINK_ATA.exec(link.trim())?.[1].toUpperCase() ?? null;
}
