import Link from "next/link";
import { fraseDoAviso, quandoVence, type NotaVencendo } from "@/lib/financeiro-gerencial/notas-vencendo";

function moeda(centavos: number): string {
  return (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Aviso no topo de Contas a pagar e receber: nota da Sefaz na Caixa de Entrada, ainda não lançada,
 * com duplicata vencida ou vencendo (14/12/2026). Cada linha abre a nota pronta para lançar. */
export function AvisoNotasVencendo({ avisos, hoje }: { avisos: NotaVencendo[]; hoje: string }) {
  if (avisos.length === 0) return null;
  return (
    <section role="alert" className="rounded-lg border-2 border-vermelho bg-branco p-4 text-sm text-cinza">
      <p className="font-semibold text-vermelho">{fraseDoAviso(avisos, hoje)}</p>
      <ul className="mt-3 flex flex-col gap-2">
        {avisos.map((a) => (
          <li key={a.entradaId} className="flex flex-wrap items-center justify-between gap-2 border-t border-cinza-claro pt-2">
            <span>
              <b className="text-azul-noite">{a.fornecedor}</b>
              {a.numero ? <> · nota {a.numero}</> : null} · {moeda(a.valorCentavos)} ·{" "}
              <span className={a.vencimento <= hoje ? "font-semibold text-vermelho" : "font-semibold text-azul-noite"}>{quandoVence(a.vencimento, hoje)}</span>
              {a.outrasParcelas > 0 ? <> (e mais {a.outrasParcelas} parcela{a.outrasParcelas > 1 ? "s" : ""} no período)</> : null}
            </span>
            <Link
              href={`/financeiro-gerencial/caixa-entrada?entrada=${encodeURIComponent(a.entradaId)}`}
              className="rounded-md bg-azul-noite px-3 py-1.5 text-xs font-bold text-branco hover:brightness-110"
            >
              Abrir na Caixa de Entrada
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
