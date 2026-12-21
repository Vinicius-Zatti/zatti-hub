import { NextResponse, type NextRequest } from "next/server";
import { linkDoDocumento } from "@/lib/banco/caixa-entrada";

// Link que abre um arquivo da Caixa de Entrada direto (Vinícius, 21/12/2026): /abrir/documento/<id da entrada>.
// Sem sessão, o middleware manda ao /login e o login volta para cá. A permissão é a da pessoa (RLS): quem não vê
// o Financeiro da unidade cai no aviso. O arquivo sai por link temporário do Storage; nada fica público e a
// empresa aberta no Hub não muda.

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let destino = new URL("/abrir/documento", request.nextUrl.origin);
  if (UUID.test(id)) {
    try {
      destino = new URL(await linkDoDocumento(id));
    } catch {
      // Cai no aviso da página: não diz se o documento não existe ou se é de outra empresa.
    }
  }
  const resposta = NextResponse.redirect(destino);
  resposta.headers.set("Cache-Control", "no-store");
  return resposta;
}
