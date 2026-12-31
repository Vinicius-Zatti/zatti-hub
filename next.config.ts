import type { NextConfig } from "next";

// Supabase local (`supabase start`, http://127.0.0.1) só entra na política em
// desenvolvimento local; em produção a origem é sempre https://*.supabase.co.
const supabaseLocal = /^http:\/\/(127\.0\.0\.1|localhost):\d+/.exec(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "")?.[0] ?? "";
const extraLocal = supabaseLocal ? ` ${supabaseLocal}` : "";
// Só o nosso projeto (revisão de segurança 09/11): https://<ref>.supabase.co. Sem a variável no build,
// cai no curinga antigo para não quebrar a tela.
const refSupabase = /^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/.exec(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "")?.[1];
const hostSupabase = refSupabase ? `${refSupabase}.supabase.co` : "*.supabase.co";
// Publicações (05/12/2026): o navegador sobe a mídia direto ao Vini (bilhete de uso único), só para esse host.
const hostVini = /^https:\/\/([a-z0-9.-]+)\/?$/i.exec(process.env.VINI_URL?.trim() ?? "")?.[1];
const extraVini = hostVini ? ` https://${hostVini}` : "";

const contentSecurityPolicy = [
  "default-src 'self'",
  // Next.js precisa dos scripts/estilos inline do bootstrap quando a CSP e
  // estatica. As demais diretivas ainda bloqueiam origens inesperadas.
  "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  // Fotos privadas (ficha técnica e Checklist Garante) chegam por URL assinada do Storage.
  // Prévia da Fila de Publicações: a mídia guardada no Vini (/conteudo/midia), só esse host.
  // Capas dos posts no Social (miniaturas da CDN da Meta, 05/12/2026).
  `img-src 'self' blob: data: https://${hostSupabase}${extraLocal}${extraVini} https://*.cdninstagram.com https://*.fbcdn.net`,
  "font-src 'self'",
  `connect-src 'self' https://${hostSupabase} wss://${hostSupabase} https://challenges.cloudflare.com${extraLocal}${extraVini}`,
  // Prévia do vídeo escolhido na tela Publicações (arquivo local, blob:).
  `media-src 'self' blob:${extraVini}`,
  // 'self': a moldura do "Visualizar como celular" abre o próprio app (11/12/2026).
  "frame-src 'self' https://challenges.cloudflare.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  // Só o próprio app pode se abrir num quadro: a moldura do "Visualizar como
  // celular" (11/12/2026). Site de fora continua barrado (clickjacking).
  "frame-ancestors 'self'",
  // No teste local o Supabase é http; em produção, sempre https.
  ...(supabaseLocal ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const nextConfig: NextConfig = {
  productionBrowserSourceMaps: false,
  // Leitura de PDF da Conciliação roda só no servidor, pelo pacote Node.
  serverExternalPackages: ["pdfjs-dist", "sharp", "heic-decode"],
  experimental: {
    // Upload de extrato pela Server Action: arquivo de até 4 MB + multipart,
    // abaixo do limite de 4,5 MB de corpo da Vercel.
    serverActions: { bodySizeLimit: "4.4mb" },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()", // câmera (Checklist Garante) e microfone (ditado do Painel do dia, 11/12) só do próprio app
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
