"use client";

import { useEffect, useRef, useState } from "react";
import type { PontoSerieMes } from "@/lib/consolidado-resumo";

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const moeda0 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const dd = (n: number) => String(n).padStart(2, "0");

/** Faturamento acumulado do mês (linha cheia) contra o mês anterior nos mesmos
 * dias (tracejada), eixo até o fim do mês, dia sem lançamento marcado com "!".
 * O último ponto é o "Faturamento do mês" do cartão. SVG sem biblioteca. */
export function GraficoVendas(p: { serie: PontoSerieMes[]; nomeMes: string; nomeMesAnterior: string; mesAbrev: string }) {
  const [foco, setFoco] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const caixaRef = useRef<HTMLDivElement>(null);
  // O SVG desenha na largura real da caixa: no celular o texto não encolhe.
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = caixaRef.current;
    if (!el) return;
    const medir = () => setW(Math.max(280, Math.round(el.clientWidth)));
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  const H = W < 500 ? 200 : 220;
  const pl = W < 500 ? 44 : 56;
  const pr = 12;
  const pt = 12;
  const pb = 26;
  const n = p.serie.length;
  const atual = p.serie.filter((x) => x.acumulado !== null);
  const anterior = p.serie.filter((x) => x.acumuladoAnterior !== null);
  const ultimo = atual.at(-1);
  const ultimoAnt = anterior[Math.min(anterior.length, atual.length) - 1] ?? anterior.at(-1);
  const max = Math.max(1, ...atual.map((x) => x.acumulado ?? 0), ...anterior.map((x) => x.acumuladoAnterior ?? 0)) * 1.08;
  const X = (d: number) => pl + ((d - 1) * (W - pl - pr)) / Math.max(1, n - 1);
  const Y = (v: number) => pt + (H - pt - pb) * (1 - v / max);
  const brutos = [1000, 2000, 5000, 10000, 20000, 25000, 50000, 100000, 200000, 500000];
  const passo = brutos.find((b) => max / b <= 5) ?? 1000000;
  const linhasGrade: number[] = [];
  for (let v = 0; v <= max; v += passo) linhasGrade.push(v);
  const caminho = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  const linhaAtual = caminho(atual.map((x) => [X(x.dia), Y(x.acumulado!)]));
  const linhaAnt = caminho(anterior.map((x) => [X(x.dia), Y(x.acumuladoAnterior!)]));
  const area = ultimo ? `${linhaAtual}L${X(ultimo.dia)},${Y(0)}L${X(1)},${Y(0)}Z` : "";
  const eixo = (W < 500 ? [1, 15, 29] : [1, 8, 15, 22, 29]).filter((d) => d <= n);
  const rotuloMil = (v: number) => (v === 0 ? "0" : v >= 1000 ? `${Math.round(v / 1000)} mil` : String(v));
  const pontoFoco = foco !== null ? p.serie[foco - 1] : null;
  const capitalizar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

  function mover(e: React.PointerEvent<SVGRectElement>) {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r || !ultimo) return;
    const sx = ((e.clientX - r.left) * W) / r.width;
    const d = Math.max(1, Math.min(ultimo.dia, Math.round(((sx - pl) * (n - 1)) / (W - pl - pr)) + 1));
    setFoco(d);
  }

  const textoDia = (x: PontoSerieMes) =>
    x.situacao === "lancado" ? moeda.format(x.valorDia ?? 0) : x.situacao === "folga" ? "folga" : "sem lançamento";

  return (
    <div>
      <div ref={caixaRef} className="relative mt-2">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full overflow-visible"
          role="img"
          aria-label={`Faturamento acumulado de ${p.nomeMes} até ${ultimo ? `${dd(ultimo.dia)}/${p.mesAbrev}` : "hoje"} (${moeda0.format(ultimo?.acumulado ?? 0)}) contra os mesmos dias de ${p.nomeMesAnterior} (${moeda0.format(ultimoAnt?.acumuladoAnterior ?? 0)})`}
        >
          {linhasGrade.map((v) => (
            <g key={v}>
              <line x1={pl} x2={W - pr} y1={Y(v)} y2={Y(v)} style={{ stroke: "var(--dash-grade)" }} />
              <text x={pl - 8} y={Y(v) + 4} textAnchor="end" fontSize="10.5" style={{ fill: "var(--dash-eixo)" }}>
                {rotuloMil(v)}
              </text>
            </g>
          ))}
          {p.serie
            .filter((x) => x.situacao === "sem_lancamento")
            .map((x) => (
              <g key={x.dia}>
                <rect x={X(x.dia) - 5} y={pt} width="10" height={H - pt - pb} fill="#c9882a" opacity=".13" />
                <text x={X(x.dia)} y={pt + 11} textAnchor="middle" fontSize="11" fontWeight="800" style={{ fill: "var(--dash-ambar-texto)" }}>
                  !
                </text>
              </g>
            ))}
          {eixo.map((d) => (
            <text key={d} x={X(d)} y={H - 8} textAnchor="middle" fontSize="10.5" style={{ fill: "var(--dash-eixo)" }}>
              {dd(d)}/{p.mesAbrev}
            </text>
          ))}
          {area && <path d={area} style={{ fill: "var(--dash-serie-area)" }} />}
          <path d={linhaAnt} fill="none" style={{ stroke: "var(--dash-serie-anterior)" }} strokeWidth="2" strokeDasharray="5 4" />
          <path d={linhaAtual} fill="none" style={{ stroke: "var(--dash-serie)" }} strokeWidth="2.5" strokeLinejoin="round" />
          {ultimo && (
            <>
              <circle cx={X(ultimo.dia)} cy={Y(ultimo.acumulado!)} r="5" style={{ fill: "var(--dash-serie)", stroke: "var(--branco)" }} strokeWidth="2" />
              <text x={X(ultimo.dia) + 9} y={Y(ultimo.acumulado!) - 8} fontSize="11.5" fontWeight="700" style={{ fill: "var(--dash-texto-forte)" }}>
                {capitalizar(p.nomeMes)}
              </text>
              {ultimoAnt && (
                <text x={X(ultimo.dia) + 9} y={Y(ultimoAnt.acumuladoAnterior!) + 14} fontSize="11.5" style={{ fill: "var(--dash-eixo)" }}>
                  {capitalizar(p.nomeMesAnterior)}
                </text>
              )}
            </>
          )}
          {foco !== null && <line x1={X(foco)} x2={X(foco)} y1={pt} y2={H - pb} style={{ stroke: "var(--dash-texto-forte)" }} strokeWidth="1" opacity=".35" />}
          <rect
            x={pl}
            y={pt}
            width={W - pl - pr}
            height={H - pt - pb}
            fill="transparent"
            onPointerMove={mover}
            onPointerDown={mover}
            onPointerLeave={() => setFoco(null)}
          />
        </svg>
        {pontoFoco && (
          <div
            className="pointer-events-none absolute -top-1.5 z-20 rounded-lg bg-azul-noite px-2.5 py-1.5 text-xs leading-snug whitespace-nowrap text-off-white"
            style={{ left: `clamp(0px, calc(${(X(pontoFoco.dia) / W) * 100}% - 90px), calc(100% - 210px))` }}
          >
            <b className="text-branco">
              {dd(pontoFoco.dia)}/{p.mesAbrev}
            </b>{" "}
            · no dia: <span className={pontoFoco.situacao === "sem_lancamento" ? "text-[#f3c27a]" : ""}>{textoDia(pontoFoco)}</span>
            <br />
            Acumulado {p.nomeMes}: <b className="text-branco">{moeda.format(pontoFoco.acumulado ?? 0)}</b>
            {pontoFoco.acumuladoAnterior !== null && (
              <>
                <br />
                {capitalizar(p.nomeMesAnterior)} até o mesmo dia: {moeda.format(pontoFoco.acumuladoAnterior)}
              </>
            )}
          </div>
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-3.5 text-xs text-cinza-medio">
        <span className="flex items-center gap-1.5">
          <i className="inline-block w-4 border-t-[2.5px] border-[var(--dash-serie)]" />
          {capitalizar(p.nomeMes)}, acumulado
        </span>
        <span className="flex items-center gap-1.5">
          <i className="inline-block w-4 border-t-2 border-dashed border-[var(--dash-serie-anterior)]" />
          {capitalizar(p.nomeMesAnterior)}, mês inteiro
        </span>
        {p.serie.some((x) => x.situacao === "sem_lancamento") && (
          <span className="flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-4 rounded-sm bg-ambar/20" />
            Dia sem lançamento
          </span>
        )}
      </div>
      <details className="mt-3 text-[12.5px]">
        <summary className="cursor-pointer font-semibold text-azul-petroleo">Ver dia a dia em tabela</summary>
        <table className="mt-2 w-full border-collapse">
          <thead>
            <tr className="bg-azul-petroleo text-branco">
              <th className="px-2 py-1 text-left font-semibold">Dia</th>
              <th className="px-2 py-1 text-right font-semibold">Faturamento</th>
              <th className="px-2 py-1 text-right font-semibold">Acumulado</th>
            </tr>
          </thead>
          <tbody>
            {atual.map((x) => (
              <tr key={x.dia} className={`border-b border-[var(--dash-linha)] ${x.situacao === "sem_lancamento" ? "font-semibold text-[var(--dash-ambar-texto)]" : ""}`}>
                <td className="px-2 py-1">
                  {dd(x.dia)}/{p.mesAbrev}
                </td>
                <td className="px-2 py-1 text-right tabular-nums">{textoDia(x)}</td>
                <td className="px-2 py-1 text-right tabular-nums">{moeda.format(x.acumulado ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
