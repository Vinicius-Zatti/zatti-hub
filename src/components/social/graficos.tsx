"use client";

import { useState } from "react";

/** Gráficos do Social em SVG puro, no desenho do LK: curva suave com área, minigráfico, rosca e barras.
 * `null` é "sem dado": a curva pula o ponto, nunca desenha zero. */

type Ponto = [number, number];

/** Curva suave (Catmull-Rom para Bézier) que não passa do valor dos vizinhos. */
function curva(p: Ponto[]): string {
  if (p.length === 0) return "";
  if (p.length === 1) return `M${p[0][0]},${p[0][1]}`;
  let d = `M${p[0][0]},${p[0][1]}`;
  for (let i = 0; i < p.length - 1; i++) {
    const [p0, p1, p2, p3] = [p[i - 1] ?? p[i], p[i], p[i + 1], p[i + 2] ?? p[i + 1]];
    const c1: Ponto = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Ponto = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
  }
  return d;
}

/** Trechos contínuos (sem null) da série, já em coordenadas. */
function trechos(valores: (number | null)[], x: (i: number) => number, y: (v: number) => number): Ponto[][] {
  const out: Ponto[][] = [];
  let atual: Ponto[] = [];
  valores.forEach((v, i) => {
    if (v == null) {
      if (atual.length) out.push(atual);
      atual = [];
    } else atual.push([x(i), y(v)]);
  });
  if (atual.length) out.push(atual);
  return out;
}

function topo(max: number): number {
  if (max <= 0) return 4;
  const passo = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 1.2, 1.5, 2, 2.4, 3, 4, 5, 6, 8, 10]) if (m * passo >= max) return m * passo;
  return 10 * passo;
}
const curto = (v: number) => (v >= 1_000_000 ? `${+(v / 1_000_000).toFixed(1)}M` : v >= 1000 ? `${+(v / 1000).toFixed(1)}k` : `${Math.round(v)}`);
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function Minigrafico({ valores, cor = "var(--s-destaque)" }: { valores: (number | null)[]; cor?: string }) {
  const nums = valores.filter((v): v is number => v != null);
  if (nums.length < 2) return <div className="h-7 w-20" />;
  const max = Math.max(...nums, 1);
  const min = Math.min(...nums, 0);
  const x = (i: number) => (i / (valores.length - 1)) * 80;
  const y = (v: number) => 26 - ((v - min) / (max - min || 1)) * 22;
  const linhas = trechos(valores, x, y);
  return (
    <svg viewBox="0 0 80 28" className="h-7 w-20 shrink-0" aria-hidden="true">
      {linhas.map((t, n) => (
        <g key={n}>
          <path d={`M${t[0][0]},28 L${t.map((p) => p.join(",")).join(" L")} L${t[t.length - 1][0]},28Z`} fill={cor} opacity={0.18} />
          <path d={`M${t.map((p) => p.join(",")).join(" L")}`} fill="none" stroke={cor} strokeWidth={1.4} />
        </g>
      ))}
    </svg>
  );
}

export type Serie = { nome: string; cor: string; valores: (number | null)[]; tracejada?: boolean; area?: boolean };

/** Gráfico de linha com área, grade e valores ao passar o cursor (Evolução do Dashboard e o Alcance do Analytics). */
export function GraficoLinha({ dias, series, altura = 260 }: { dias: string[]; series: Serie[]; altura?: number }) {
  const [foco, setFoco] = useState<number | null>(null);
  const L = 900;
  const H = altura;
  const M = { e: 38, d: 10, t: 10, b: 26 };
  const max = topo(Math.max(0, ...series.flatMap((s) => s.valores.filter((v): v is number => v != null))));
  const x = (i: number) => M.e + (dias.length <= 1 ? 0 : (i / (dias.length - 1)) * (L - M.e - M.d));
  const y = (v: number) => M.t + (1 - v / max) * (H - M.t - M.b);
  const passo = Math.max(1, Math.ceil(dias.length / 15));
  if (dias.length === 0) return <div className="flex h-40 items-center justify-center text-xs text-[var(--s-suave)]">Sem dados no período.</div>;
  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${L} ${H}`}
        className="w-full"
        role="img"
        aria-label={series.map((s) => s.nome).join(", ")}
        onMouseLeave={() => setFoco(null)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * L;
          setFoco(Math.max(0, Math.min(dias.length - 1, Math.round(((px - M.e) / (L - M.e - M.d)) * (dias.length - 1)))));
        }}
      >
        <defs>
          {series.map((s, n) => (
            <linearGradient key={n} id={`sg-${n}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={s.cor} stopOpacity={0.32} />
              <stop offset="1" stopColor={s.cor} stopOpacity={0.02} />
            </linearGradient>
          ))}
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line x1={M.e} x2={L - M.d} y1={y(max * f)} y2={y(max * f)} stroke="var(--s-borda)" strokeWidth={0.6} />
            <text x={M.e - 8} y={y(max * f) + 4} textAnchor="end" fontSize={11} fill="var(--s-suave)">
              {curto(max * f)}
            </text>
          </g>
        ))}
        {dias.map((d, i) =>
          (i % passo === 0 && dias.length - 1 - i >= passo / 2) || i === dias.length - 1 ? (
            <text key={d} x={x(i)} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--s-suave)">
              {diaMes(d)}
            </text>
          ) : null,
        )}
        {series.map((s, n) =>
          trechos(s.valores, x, y).map((t, k) => (
            <g key={`${n}-${k}`}>
              {s.area !== false && !s.tracejada && <path d={`${curva(t)} L${t[t.length - 1][0]},${y(0)} L${t[0][0]},${y(0)}Z`} fill={`url(#sg-${n})`} />}
              <path d={curva(t)} fill="none" stroke={s.cor} strokeWidth={s.tracejada ? 1.4 : 2.2} strokeDasharray={s.tracejada ? "5 5" : undefined} opacity={s.tracejada ? 0.7 : 1} />
            </g>
          )),
        )}
        {foco != null && (
          <g>
            <line x1={x(foco)} x2={x(foco)} y1={M.t} y2={H - M.b} stroke="var(--s-suave)" strokeWidth={0.8} strokeDasharray="3 3" />
            {series.map((s, n) => (s.valores[foco] != null ? <circle key={n} cx={x(foco)} cy={y(s.valores[foco] as number)} r={4} fill={s.cor} stroke="var(--s-cartao)" strokeWidth={2} /> : null))}
          </g>
        )}
      </svg>
      {foco != null && (
        <div
          className="pointer-events-none absolute top-2 rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao-2)] px-3 py-2 text-xs shadow-xl"
          style={{ left: `${Math.min(78, (x(foco) / L) * 100)}%` }}
        >
          <p className="mb-1 font-bold">{diaMes(dias[foco])}</p>
          {series.map((s) => (
            <p key={s.nome} className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full" style={{ background: s.cor }} />
              {s.nome}: <b>{s.valores[foco] == null ? "sem dado" : (s.valores[foco] as number).toLocaleString("pt-BR")}</b>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

export function Rosca({ fatias, centro, sub }: { fatias: { nome: string; cor: string; valor: number }[]; centro: string; sub: string }) {
  const total = fatias.reduce((s, f) => s + f.valor, 0);
  let acum = 0;
  const R = 52;
  const C = 2 * Math.PI * R;
  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg viewBox="0 0 140 140" className="h-[132px] w-[132px] shrink-0" role="img" aria-label={`${centro} ${sub}`}>
        <circle cx={70} cy={70} r={R} fill="none" stroke="var(--s-cartao-2)" strokeWidth={24} />
        {total > 0 &&
          fatias.map((f) => {
            const parte = (f.valor / total) * C;
            const el = <circle key={f.nome} cx={70} cy={70} r={R} fill="none" stroke={f.cor} strokeWidth={24} strokeDasharray={`${parte} ${C - parte}`} strokeDashoffset={-acum} transform="rotate(-90 70 70)" />;
            acum += parte;
            return el;
          })}
        <text x={70} y={70} textAnchor="middle" fontSize={22} fontWeight={800} fill="var(--s-texto)" className="font-display">
          {centro}
        </text>
        <text x={70} y={86} textAnchor="middle" fontSize={10} fill="var(--s-suave)">
          {sub}
        </text>
      </svg>
      <ul className="flex min-w-40 flex-1 flex-col gap-2 text-[13px]">
        {fatias.map((f) => (
          <li key={f.nome} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: f.cor }} />
            <span className="flex-1 text-[var(--s-suave)]">{f.nome}</span>
            <b>{total ? Math.round((f.valor / total) * 100) : 0}%</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Barras({ dias, valores, cor = "var(--s-texto)" }: { dias: string[]; valores: number[]; cor?: string }) {
  const [foco, setFoco] = useState<number | null>(null);
  const L = 440;
  const H = 170;
  const M = { e: 24, d: 6, t: 8, b: 22 };
  const max = Math.max(4, ...valores);
  const larg = (L - M.e - M.d) / Math.max(1, dias.length);
  const y = (v: number) => M.t + (1 - v / max) * (H - M.t - M.b);
  const passo = Math.max(1, Math.ceil(dias.length / 7));
  return (
    <svg viewBox={`0 0 ${L} ${H}`} className="w-full" role="img" aria-label="Publicações por dia" onMouseLeave={() => setFoco(null)}>
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <g key={f}>
          <line x1={M.e} x2={L - M.d} y1={y(max * f)} y2={y(max * f)} stroke="var(--s-borda)" strokeWidth={0.6} />
          <text x={M.e - 6} y={y(max * f) + 4} textAnchor="end" fontSize={10} fill="var(--s-suave)">
            {Math.round(max * f)}
          </text>
        </g>
      ))}
      {valores.map((v, i) => (
        <g key={dias[i]} onMouseEnter={() => setFoco(i)}>
          <rect x={M.e + i * larg} y={M.t} width={larg} height={H - M.t - M.b} fill="transparent" />
          {v > 0 && <rect x={M.e + i * larg + larg * 0.15} y={y(v)} width={larg * 0.7} height={y(0) - y(v)} rx={2} fill={cor} opacity={foco === i ? 1 : 0.9} />}
          {(i % passo === 0 || i === dias.length - 1) && (
            <text x={M.e + i * larg + larg / 2} y={H - 6} textAnchor="middle" fontSize={10} fill="var(--s-suave)">
              {diaMes(dias[i])}
            </text>
          )}
          {foco === i && (
            <text x={M.e + i * larg + larg / 2} y={y(v) - 5} textAnchor="middle" fontSize={11} fontWeight={700} fill="var(--s-texto)">
              {v}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

/** Duas barras frente a frente (Instagram x Facebook do LK): esquerda e direita somam 100%. */
export function Duelo({ rotulo, a, b, corA, corB }: { rotulo: string; a: number | null; b: number | null; corA: string; corB: string }) {
  const total = (a ?? 0) + (b ?? 0);
  const pa = total ? ((a ?? 0) / total) * 100 : 50;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <b>{a == null ? "sem dado" : a.toLocaleString("pt-BR")}</b>
        <span className="text-[var(--s-suave)]">{rotulo}</span>
        <b>{b == null ? "sem dado" : b.toLocaleString("pt-BR")}</b>
      </div>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-[var(--s-cartao-2)]">
        {total > 0 && <span style={{ width: `${pa}%`, background: corA }} />}
        {total > 0 && <span style={{ width: `${100 - pa}%`, background: corB }} />}
      </div>
    </div>
  );
}
