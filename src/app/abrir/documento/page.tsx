import Link from "next/link";
import { redirect } from "next/navigation";
import { arquivosDaContaPorLink } from "@/lib/banco/financeiro-documentos";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** /abrir/documento?conta=<id do lançamento> (21/12/2026): conta com um arquivo abre direto; com nota e boleto,
 * a pessoa escolhe. Também é o aviso de /abrir/documento/<id> quando o arquivo não abre. */
export default async function AbrirDocumentoPage({ searchParams }: { searchParams: Promise<{ conta?: string | string[] }> }) {
  const { conta } = await searchParams;
  const arquivos = typeof conta === "string" && UUID.test(conta) ? await arquivosDaContaPorLink(conta) : null;
  if (arquivos?.length === 1) redirect(`/abrir/documento/${arquivos[0].entradaId}`);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-4 p-4">
      <h1 className="font-display text-2xl font-bold text-azul-noite">Abrir documento</h1>
      {arquivos && arquivos.length > 1 ? (
        <ul className="flex flex-col gap-2">
          {arquivos.map((a) => (
            <li key={a.entradaId}>
              <a href={`/abrir/documento/${a.entradaId}`} className="block break-words rounded-lg bg-azul-petroleo px-4 py-3 text-sm font-semibold text-branco">
                {a.nome}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-cinza-claro bg-branco p-4 text-sm text-azul-noite">
          {arquivos
            ? "Esta conta ainda não tem nota nem boleto anexado."
            : "Não encontrei este documento no seu acesso. Confira se você entrou com o e-mail certo ou se o Financeiro desta empresa está liberado para você."}
        </p>
      )}
      <Link href="/financeiro-gerencial/contas-pagar-receber" className="text-sm font-semibold text-azul-petroleo underline">
        Ir para Contas a pagar e receber
      </Link>
    </main>
  );
}
