import Link from "next/link";
import { Selo, Vazio } from "@/components/clientes/ui";
import { requireEscritorio } from "@/lib/acesso";
import { ataAberta, ordenarAtas, situacaoAta } from "@/lib/operacao/atas";
import { dataHoraBr, diaBr } from "@/lib/operacao/quadro";
import { lerOperacao } from "@/lib/operacao/vini";

// Leitura ao vivo do Vini a cada visita: o que ele aprovar no grupo ou no painel aparece aqui na hora.
export const dynamic = "force-dynamic";

export default async function AtasPage() {
  await requireEscritorio();
  const leitura = await lerOperacao();
  const atas = leitura.ok ? ordenarAtas(leitura.dados.itens) : [];
  const abertas = atas.filter(ataAberta);
  const decididas = atas.filter((a) => !ataAberta(a));

  return (
    <div className="flex flex-col gap-5 pb-10">
      <div>
        <h1 className="font-display text-2xl font-bold text-azul-noite">Atas</h1>
        <p className="text-sm text-cinza">
          Cada ata de reunião fica aqui para você ler e decidir: aprovar, aprovar e enviar as tarefas ao cliente, ou ajustar. Aprovar aqui, no painel do dia ou no WhatsApp vale igual.
        </p>
        {leitura.ok && leitura.dados.geradoEm && <p className="text-xs text-cinza-medio">Lido do Vini em {dataHoraBr(leitura.dados.geradoEm)}.</p>}
      </div>

      {!leitura.ok && (
        <p role="alert" className="rounded-lg border border-ambar bg-ambar/10 px-3 py-2 text-sm text-azul-noite">
          {leitura.mensagem}
        </p>
      )}

      {leitura.ok && (
        <>
          <section className="flex flex-col gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wide text-cinza-medio">Esperando você ({abertas.length})</h2>
            {abertas.length === 0 ? <Vazio>Nenhuma ata esperando decisão.</Vazio> : <ListaAtas atas={abertas} />}
          </section>
          <section className="flex flex-col gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wide text-cinza-medio">Decididas (últimos 14 dias)</h2>
            {decididas.length === 0 ? <Vazio>Nenhuma ata decidida no período.</Vazio> : <ListaAtas atas={decididas} />}
          </section>
        </>
      )}
    </div>
  );
}

function ListaAtas({ atas }: { atas: ReturnType<typeof ordenarAtas> }) {
  return (
    <ul className="flex flex-col gap-2">
      {atas.map((a) => {
        const s = situacaoAta(a);
        return (
          <li key={a.chave}>
            <Link
              href={`/escritorio/atas/${a.codigo}`}
              className="flex flex-col gap-1 rounded-lg border border-cinza-claro bg-branco px-4 py-3 hover:border-ambar sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="flex flex-col">
                <span className="font-semibold text-azul-noite">{a.cliente ?? "Cliente não identificado"}</span>
                <span className="text-sm text-cinza">
                  {[a.detalhe.reuniaoEm && `Reunião de ${diaBr(a.detalhe.reuniaoEm)}`, a.titulo].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <span className="text-xs font-semibold text-cinza-medio">{a.codigo}</span>
                <Selo tom={s.tom}>{s.rotulo}</Selo>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
