import { Icone } from "@/components/social/icones";

/** Peças do Social, no desenho do LK: cartão de canto 16, borda fina, título 15 negrito com subtítulo pequeno. */

export function Cartao({ titulo, sub, acao, children, className = "" }: { titulo?: React.ReactNode; sub?: React.ReactNode; acao?: React.ReactNode; children?: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-[var(--s-borda)] bg-[var(--s-cartao)] p-4 ${className}`}>
      {(titulo || acao) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            {titulo && <h2 className="text-[15px] font-bold">{titulo}</h2>}
            {sub && <p className="mt-0.5 text-xs text-[var(--s-suave)]">{sub}</p>}
          </div>
          {acao}
        </div>
      )}
      {children}
    </section>
  );
}

/** "+57,5%" em verde, "-12%" em vermelho; sem anterior, nada. */
export function Variacao({ atual, anterior }: { atual: number | null; anterior: number | null }) {
  if (atual == null || anterior == null || anterior === 0) return null;
  const v = ((atual - anterior) / anterior) * 100;
  const sobe = v >= 0;
  return (
    <span
      title="Comparado ao período anterior"
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold ${sobe ? "bg-[var(--s-verde)]/15 text-[var(--s-verde)]" : "bg-[var(--s-vermelho)]/15 text-[var(--s-vermelho)]"}`}
    >
      <Icone nome={sobe ? "subir" : "descer"} className="h-3 w-3" />
      {sobe ? "+" : ""}
      {v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%
    </span>
  );
}

export function Segmentado<T extends string>({ opcoes, valor, aoMudar, rotulo }: { opcoes: { valor: T; texto: string }[]; valor: T; aoMudar: (v: T) => void; rotulo: string }) {
  return (
    <div role="group" aria-label={rotulo} className="inline-flex items-center gap-0.5 rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao-2)] p-1">
      {opcoes.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={valor === o.valor}
          onClick={() => aoMudar(o.valor)}
          className={`h-7 rounded-lg px-2.5 text-xs font-semibold ${valor === o.valor ? "bg-[var(--s-destaque)] text-[var(--s-destaque-texto)]" : "text-[var(--s-suave)] hover:text-[var(--s-texto)]"}`}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}

export function Vazio({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-dashed border-[var(--s-borda)] px-4 py-8 text-center text-[13px] text-[var(--s-suave)]">{children}</div>;
}

export function Aviso({ children, tom = "info" }: { children: React.ReactNode; tom?: "info" | "erro" | "ok" }) {
  const cor = tom === "erro" ? "var(--s-vermelho)" : tom === "ok" ? "var(--s-verde)" : "var(--s-destaque)";
  return (
    <p role={tom === "erro" ? "alert" : "status"} className="rounded-xl border px-3 py-2 text-[13px]" style={{ borderColor: cor, color: cor, background: "color-mix(in srgb, currentColor 8%, transparent)" }}>
      {children}
    </p>
  );
}

const BOTAO = {
  destaque: "bg-[var(--s-destaque)] text-[var(--s-destaque-texto)] hover:brightness-110",
  borda: "border border-[var(--s-borda)] bg-[var(--s-cartao-2)] text-[var(--s-texto)] hover:border-[var(--s-suave)]",
  perigo: "border border-[var(--s-vermelho)]/40 text-[var(--s-vermelho)] hover:bg-[var(--s-vermelho)]/10",
};
export function classeBotao(tipo: keyof typeof BOTAO = "borda", extra = "") {
  return `inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-3.5 text-[13px] font-bold disabled:opacity-50 ${BOTAO[tipo]} ${extra}`;
}

/** 512.900 -> "512,9 mil"; 5.122 -> "5.122"; null -> "sem dado". */
export function numero(v: number | null | undefined, compacto = true): string {
  if (v == null) return "sem dado";
  if (compacto && Math.abs(v) >= 100_000) return `${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  if (compacto && Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  return v.toLocaleString("pt-BR");
}

/** Faixa do topo: "Dados reais · 1 conta(s)" e o aviso quando o filtro não tem conta com números. */
export function FaixaDados({ contas, comDados, children }: { contas: number; comDados: boolean; children?: React.ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-[var(--s-suave)]">
      <span className="rounded-md bg-[var(--s-cartao-2)] px-2 py-1 font-bold text-[var(--s-texto)]">{comDados ? `Dados reais · ${contas} conta(s)` : "Sem dados ainda"}</span>
      {children}
    </div>
  );
}
