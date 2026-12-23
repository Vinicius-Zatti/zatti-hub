import Link from "next/link";
import { notFound } from "next/navigation";
import { ConteudoAta } from "@/components/atas/conteudo-ata";
import { Vazio } from "@/components/clientes/ui";
import { requireEscritorio } from "@/lib/acesso";
import { lerAta } from "@/lib/operacao/ler-ata";

export const dynamic = "force-dynamic";

export default async function AtaPage({ params }: { params: Promise<{ codigo: string }> }) {
  await requireEscritorio();
  const { codigo } = await params;
  const leitura = await lerAta(decodeURIComponent(codigo));
  if (!leitura.ok && leitura.motivo === "codigo") notFound();

  return (
    <div className="flex flex-col gap-5 pb-10">
      <Link href="/escritorio/atas" className="text-sm font-semibold text-azul-petroleo hover:text-azul-noite">
        Voltar para as atas
      </Link>
      {leitura.ok ? (
        <ConteudoAta ata={leitura.ata} />
      ) : leitura.motivo === "vini" ? (
        <p role="alert" className="rounded-lg border border-ambar bg-ambar/10 px-3 py-2 text-sm text-azul-noite">{leitura.mensagem}</p>
      ) : (
        <Vazio>{leitura.mensagem}</Vazio>
      )}
    </div>
  );
}
