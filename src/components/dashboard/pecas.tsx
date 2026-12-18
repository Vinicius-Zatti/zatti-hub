import Link from "next/link";
import type { ReactNode } from "react";
import { DicaCalculo } from "@/components/dica-calculo";
import { IconeNavegacao, type NomeIconeNavegacao } from "@/components/icones-navegacao";
import type { Indicador, Tom, Variacao } from "./tipos";

/** Peças do Dashboard (visual A da Helena, 18/12/2026). Cores só dos tokens do
 * app: âmbar de atenção nunca vira texto sobre branco (contraste 2,98), só fundo
 * claro com texto azul-noite ou o tom escuro abaixo. */

export const COR_TOM: Record<Tom, string> = {
  neutro: "text-azul-noite",
  alerta: "text-[var(--dash-ambar-texto)]",
  positivo: "text-verde",
  negativo: "text-vermelho",
};

export function Cartao({ rotulo, className = "", children }: { rotulo: string; className?: string; children: ReactNode }) {
  return (
    <section aria-label={rotulo} className={`flex min-w-0 flex-col rounded-[18px] border border-cinza-claro bg-branco p-4 sm:px-5 sm:py-[18px] ${className}`}>
      {children}
    </section>
  );
}

export function Cabecalho(p: { icone: NomeIconeNavegacao; titulo: string; contexto?: string; href: string; rotuloLink: string }) {
  return (
    <div className="mb-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 @min-[620px]:flex-nowrap">
      <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-ambar/15 text-azul-noite">
        <IconeNavegacao nome={p.icone} className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] font-bold text-azul-noite">{p.titulo}</h2>
        {p.contexto && <p className="text-xs leading-snug text-cinza-medio">{p.contexto}</p>}
      </div>
      <Link
        href={p.href}
        className="order-3 w-full pl-11 text-[12.5px] font-semibold whitespace-nowrap text-azul-petroleo hover:text-ambar focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ambar @min-[620px]:order-none @min-[620px]:w-auto @min-[620px]:pl-0"
      >
        {p.rotuloLink} ›
      </Link>
    </div>
  );
}

export function Rotulo({ texto, dica, forte = false }: { texto: string; dica: string; forte?: boolean }) {
  return (
    <div className={`flex items-start gap-1.5 text-[12.5px] leading-snug ${forte ? "font-semibold text-azul-noite" : "text-cinza-medio"}`}>
      <span>{texto}</span>
      <span className="mt-px">
        <DicaCalculo rotulo={texto} texto={dica} />
      </span>
    </div>
  );
}

export function PilulaVariacao({ v, comDica = true }: { v: Variacao; comDica?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-[3px] text-[12.5px] font-bold tabular-nums ${
        v.sobe ? "bg-verde/12 text-verde" : "bg-vermelho/12 text-vermelho"
      }`}
    >
      <span aria-hidden="true">{v.sobe ? "↑" : "↓"}</span>
      {v.texto}
      {comDica && <DicaCalculo rotulo={v.texto} texto={v.dica} />}
    </span>
  );
}

/** Número com rótulo, principal (grande) ou médio, e o complemento pequeno embaixo. */
export function Numero({ i, tamanho = "medio" }: { i: Indicador; tamanho?: "heroi" | "medio" }) {
  return (
    <div className="min-w-0">
      <Rotulo texto={i.rotulo} dica={i.dica} />
      <div
        className={`break-words font-extrabold tabular-nums ${
          tamanho === "heroi" ? "text-[32px] leading-[1.05] tracking-tight @min-[620px]:text-[38px]" : "text-xl leading-tight"
        } ${COR_TOM[i.tom ?? "neutro"]}`}
      >
        {i.valor}
      </div>
      {i.complemento && <div className="mt-0.5 text-[12.5px] text-cinza-medio tabular-nums">{i.complemento}</div>}
    </div>
  );
}

export function Trilho({ fracao, cor, contorno = false, className = "" }: { fracao: number; cor: string; contorno?: boolean; className?: string }) {
  return (
    <div className={`h-2 overflow-hidden rounded bg-[var(--dash-trilho)] ${className}`} aria-hidden="true">
      <span
        className="block h-full rounded"
        style={{ width: `${Math.max(0, Math.min(1, fracao)) * 100}%`, background: cor, boxShadow: contorno ? "inset 0 0 0 1px rgb(13 31 45 / 0.35)" : undefined }}
      />
    </div>
  );
}

export function Divisoria({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mt-4 grid grid-cols-2 gap-x-3.5 gap-y-4 border-t border-[var(--dash-linha)] pt-3.5 ${className}`}>{children}</div>;
}
