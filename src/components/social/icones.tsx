/** Ícones de traço (24x24, stroke 1.8), desenhados para o Social. Sem biblioteca externa. */
const P: Record<string, string> = {
  dashboard: "M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z",
  calendario: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5",
  publicacoes: "M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5",
  biblioteca: "M4 5h12v12H4zM8 21h12V9M7 13l3-3 3 3 3-4",
  campanhas: "M4 10v4h3l6 4V6L7 10zM17 9a4 4 0 0 1 0 6",
  perfis: "M4 10l2-5h12l2 5M4 10v10h16V10M4 10h16M9 20v-5h6v5",
  caixa: "M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5",
  aprovacoes: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12l3 3 5-6",
  agente: "M12 3l1.8 4.7L18 9l-4.2 1.3L12 15l-1.8-4.7L6 9l4.2-1.3zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z",
  analytics: "M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3",
  configuracoes: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 2.7-1.1V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1.3z",
  sol: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  lua: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
  sino: "M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0",
  mais: "M12 5v14M5 12h14",
  loja: "M4 10l2-5h12l2 5M4 10v10h16V10M4 10h16",
  olho: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  coracao: "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z",
  pessoas: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  pessoaMais: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M16 11h6",
  enviar: "M22 2L11 13M22 2l-7 20-4-9-9-4z",
  curtir: "M7 10v11M7 10l4-7a2 2 0 0 1 3 2l-1 5h6a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 17.6 21H7",
  comentario: "M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z",
  compartilhar: "M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4",
  salvar: "M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z",
  visualizacoes: "M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  subir: "M3 17l6-6 4 4 8-8M15 7h6v6",
  descer: "M3 7l6 6 4-4 8 8M15 17h6v-6",
  atualizar: "M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5",
  esquerda: "M15 18l-6-6 6-6",
  direita: "M9 18l6-6-6-6",
  agendar: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M12 13v4M10 15h4",
  imagemMais: "M4 5h11M4 5v14h16v-7M8 15l3-3 3 3 2-2 4 4M19 3v6M16 6h6",
  ia: "M12 3l1.8 4.7L18 9l-4.2 1.3L12 15l-1.8-4.7L6 9l4.2-1.3z",
  ajustes: "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4",
  hashtag: "M4 9h16M4 15h16M10 3L8 21M16 3l-2 18",
  fechar: "M18 6L6 18M6 6l12 12",
  lapis: "M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z",
  lixo: "M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14",
  link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  paleta: "M12 22a10 10 0 1 1 10-10c0 2-1.5 3-3.5 3H17a2 2 0 0 0-1.5 3.3A2 2 0 0 1 14 22zM7.5 11.5h0M10.5 7.5h0M14.5 7.5h0",
  historico: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2",
  entrar: "M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3",
  check: "M20 6L9 17l-5-5",
  alerta: "M12 9v4M12 17h0M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  info: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h0",
  livro: "M2 4h7a3 3 0 0 1 3 3v14a2 2 0 0 0-2-2H2zM22 4h-7a3 3 0 0 0-3 3v14a2 2 0 0 1 2-2h8z",
  baixar: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3",
  externo: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3",
  quadrado: "M5 5h14v14H5z",
  carrossel: "M7 5h10v14H7zM3 7v10M21 7v10",
  reels: "M4 4h16v16H4zM4 9h16M9 4l3 5M15 4l3 5M10 13v5l4-2.5z",
  stories: "M12 3a9 9 0 1 0 9 9M12 3a9 9 0 0 1 6.4 2.6",
};

export type NomeIcone = keyof typeof P;

export function Icone({ nome, className = "h-4 w-4" }: { nome: NomeIcone; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[nome]} />
    </svg>
  );
}

/** Marcas das redes, preenchidas, no tamanho do texto. */
export function IconeRede({ rede, className = "h-3.5 w-3.5" }: { rede: string; className?: string }) {
  if (rede === "facebook")
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill="var(--s-face)" />
        <path d="M13.2 19v-6h2l.3-2.4h-2.3V9.2c0-.7.2-1.2 1.2-1.2h1.2V6c-.2 0-1-.1-1.8-.1-1.8 0-3 1.1-3 3.1v1.6H9V13h1.8v6z" fill="#fff" />
      </svg>
    );
  if (rede === "youtube")
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <rect x="1.5" y="5" width="21" height="14" rx="4" fill="var(--s-yt)" />
        <path d="M10 9v6l5-3z" fill="#fff" />
      </svg>
    );
  if (rede === "tiktok")
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <path d="M14 3h3c.2 1.9 1.4 3.3 3.5 3.5v3c-1.3 0-2.5-.4-3.5-1v6.3A5.2 5.2 0 1 1 11.8 9.6v3.1a2.2 2.2 0 1 0 2.2 2.1z" fill="var(--s-tiktok)" />
      </svg>
    );
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="var(--s-insta)" strokeWidth={2.2} aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="0.6" fill="var(--s-insta)" />
    </svg>
  );
}
