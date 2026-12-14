// Destino depois do login (14/12/2026): o link do alerta diário leva direto às contas do dia, e quem
// ainda não estava logado volta para ele depois de entrar. Só caminho interno: nada de "//outro-site",
// barra invertida ou quebra de linha, que o navegador poderia tratar como outro endereço.

export function destinoSeguro(valor: string | null | undefined): string | null {
  if (!valor || valor.length > 500) return null;
  if (!valor.startsWith("/") || valor.startsWith("//") || valor.startsWith("/\\")) return null;
  if (/[\\\u0000-\u001f\u007f]/.test(valor)) return null;
  if (valor === "/login" || valor.startsWith("/login?") || valor.startsWith("/login/")) return null;
  return valor;
}

// Id de unidade é texto (ex.: "betones-bbq"), não UUID: só letras, números, hífen e sublinhado.
export const ID_UNIDADE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Data YYYY-MM-DD válida no calendário, ou null. */
export function dataIsoValida(valor: string | null | undefined): string | null {
  if (!valor || !DATA_ISO.test(valor)) return null;
  const [a, m, d] = valor.split("-").map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d));
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? valor : null;
}
