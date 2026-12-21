/** Link de conversa do WhatsApp no painel do dia (20/12/2026). */

export function ehConversaWhatsapp(link: string): boolean {
  return /^https:\/\/(wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com)\//i.test(link);
}

/** No iPhone, dentro do app da tela de início, um link https de fora abre numa janela
 * do Safari por cima do Hub. O endereço whatsapp:// abre o WhatsApp direto. Só troca
 * wa.me/<numero>; qualquer outro link volta como veio. */
export function linkDiretoDoWhatsapp(link: string): string {
  const m = /^https:\/\/wa\.me\/(\d{8,15})\/?(?:\?(.*))?$/i.exec(link);
  if (!m) return link;
  const texto = new URLSearchParams(m[2] ?? "").get("text");
  return `whatsapp://send?phone=${m[1]}${texto ? `&text=${encodeURIComponent(texto)}` : ""}`;
}
