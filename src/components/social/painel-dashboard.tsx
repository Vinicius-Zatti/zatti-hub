"use client";

import Link from "next/link";
import { useState } from "react";
import { Barras, Duelo, GraficoLinha, Minigrafico, Rosca } from "@/components/social/graficos";
import { Icone, IconeRede, type NomeIcone } from "@/components/social/icones";
import { Cartao, FaixaDados, Segmentado, Variacao, Vazio, numero } from "@/components/social/ui";
import type { Kpi } from "@/lib/social/dados";
import type { Perfil } from "@/lib/social/tipos";

const ICONE_KPI: NomeIcone[] = ["olho", "coracao", "pessoas", "enviar"];

export type DadosDashboard = {
  comDados: boolean;
  contas: number;
  aviso: string | null;
  dias: string[];
  kpis: Kpi[];
  evolucao: { alcance: (number | null)[]; engajamento: (number | null)[]; instagram: (number | null)[]; facebook: (number | null)[] };
  formatos: { nome: string; cor: string; valor: number }[];
  perfis: { perfil: Perfil; alcance: number | null; conectado: boolean }[];
  redes: { instagram: Record<"alcance" | "interacoes" | "publicacoes" | "seguidores", number | null>; facebook: Record<"alcance" | "interacoes" | "publicacoes" | "seguidores", number | null> };
  porDia: number[];
  periodo: string;
  busca: string;
};

/** Dashboard igual ao do LK Social: 4 cartões, Evolução, Formatos, Desempenho por perfil, Instagram x Facebook e
 * Publicações por período. */
export function PainelDashboard({ d }: { d: DadosDashboard }) {
  const [aba, setAba] = useState<"alcance" | "engajamento" | "plataforma">("alcance");
  const series =
    aba === "alcance"
      ? [{ nome: "Alcance", cor: "var(--s-destaque)", valores: d.evolucao.alcance }]
      : aba === "engajamento"
        ? [{ nome: "Interações", cor: "var(--s-destaque)", valores: d.evolucao.engajamento }]
        : [
            { nome: "Instagram", cor: "var(--s-insta)", valores: d.evolucao.instagram, area: false },
            { nome: "Facebook", cor: "var(--s-face)", valores: d.evolucao.facebook, area: false },
          ];
  const totalFormatos = d.formatos.reduce((s, f) => s + f.valor, 0);
  const maxPerfil = Math.max(1, ...d.perfis.map((p) => p.alcance ?? 0));
  return (
    <div className="flex flex-col gap-4">
      <FaixaDados contas={d.contas} comDados={d.comDados}>
        <span>{d.aviso ?? "coletados da Meta. Publicações programadas e o que falhou aparecem no sino e no Calendário."}</span>
      </FaixaDados>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {d.kpis.map((k, n) => (
          <Cartao key={k.rotulo}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-[13px] text-[var(--s-suave)]">
                <Icone nome={ICONE_KPI[n]} /> {k.rotulo}
              </p>
              <Variacao atual={k.atual} anterior={k.anterior} />
            </div>
            <div className="flex items-end justify-between gap-2">
              <div>
                <p className="font-display text-[34px] font-bold leading-none">{numero(k.atual)}</p>
                <p className="mt-1.5 text-xs text-[var(--s-suave)]">{k.rodape}</p>
              </div>
              <Minigrafico valores={k.serie} />
            </div>
          </Cartao>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Cartao
          titulo="Evolução"
          sub={`últimos ${d.periodo} dias · passe o cursor para ver os valores`}
          acao={
            <Segmentado
              rotulo="Série"
              valor={aba}
              aoMudar={setAba}
              opcoes={[
                { valor: "alcance", texto: "Alcance" },
                { valor: "engajamento", texto: "Engajamento" },
                { valor: "plataforma", texto: "Por plataforma" },
              ]}
            />
          }
        >
          <GraficoLinha dias={d.dias} series={series} />
        </Cartao>
        <Cartao titulo="Formatos de conteúdo" sub="Distribuição das publicações">
          {totalFormatos ? <Rosca fatias={d.formatos} centro={String(totalFormatos)} sub="publicações" /> : <Vazio>Nenhuma publicação no período.</Vazio>}
        </Cartao>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Cartao titulo="Desempenho por perfil" sub="Alcance · clique para filtrar">
          <ul className="flex flex-col gap-3">
            {d.perfis.map(({ perfil, alcance, conectado }) => (
              <li key={perfil.id}>
                <Link href={`?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(d.busca)), perfil: perfil.id })}`} className="block hover:opacity-90">
                  <div className="mb-1 flex items-center justify-between text-[13px]">
                    <span>
                      <b>{perfil.nome}</b> <span className="text-[var(--s-suave)]">· {conectado ? perfil.descricao : "conecte em Contas sociais"}</span>
                    </span>
                    <b>{numero(alcance)}</b>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--s-cartao-2)]">
                    <span className="block h-full rounded-full" style={{ width: `${((alcance ?? 0) / maxPerfil) * 100}%`, background: perfil.cor }} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Cartao>
        <Cartao titulo="Instagram × Facebook" sub="Comparação direta">
          <div className="mb-3 flex items-center justify-between text-[13px] font-bold">
            <span className="flex items-center gap-1.5">
              <IconeRede rede="instagram" /> Instagram
            </span>
            <span className="flex items-center gap-1.5">
              Facebook <IconeRede rede="facebook" />
            </span>
          </div>
          <div className="flex flex-col gap-3">
            <Duelo rotulo="Alcance" a={d.redes.instagram.alcance} b={d.redes.facebook.alcance} corA="var(--s-insta)" corB="var(--s-face)" />
            <Duelo rotulo="Engajamento" a={d.redes.instagram.interacoes} b={d.redes.facebook.interacoes} corA="var(--s-insta)" corB="var(--s-face)" />
            <Duelo rotulo="Publicações" a={d.redes.instagram.publicacoes} b={d.redes.facebook.publicacoes} corA="var(--s-insta)" corB="var(--s-face)" />
            <Duelo rotulo="Novos seguidores" a={d.redes.instagram.seguidores} b={d.redes.facebook.seguidores} corA="var(--s-insta)" corB="var(--s-face)" />
          </div>
          {d.redes.facebook.alcance == null && <p className="mt-3 text-xs text-[var(--s-suave)]">Facebook entra quando a página for conectada em Contas sociais.</p>}
        </Cartao>
        <Cartao titulo="Publicações por período" sub={`últimos ${d.periodo} dias`}>
          <Barras dias={d.dias} valores={d.porDia} />
        </Cartao>
      </div>
    </div>
  );
}
