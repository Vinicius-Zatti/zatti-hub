import Link from "next/link";
import { DicaCalculo } from "@/components/dica-calculo";
import { IconeNavegacao, type NomeIconeNavegacao } from "@/components/icones-navegacao";

// Dashboard por área do piloto (Navegação V2, fase 3, 24/10/2026), separado do
// Início de atalhos. Cada área é um cartão com os números que o app JÁ calcula
// em outra tela (mesma função, mesmo número) e o "i" com a fórmula. Área sem
// dado não aparece: nada de cartão "proposta" (Vinícius, 18/12/2026).

/** `valor` é o número principal (grande); `complemento`, o par pequeno embaixo
 * (CMV: % e R$; resultado: R$ e %; faturamento: R$ e % contra o mês anterior).
 * Regra de Vinícius, 18/12/2026: nenhum indicador fica com um número só. */
export type NumeroArea = { rotulo: string; valor: string; complemento?: string; dica: string; alerta?: boolean };

export type AreaDashboard = {
  area: string;
  icone: NomeIconeNavegacao;
  /** Tela onde o número nasce (mesmo cálculo). */
  href: string;
  rotuloLink: string;
} & (
  | { tipo: "dados"; contexto: string; numeros: NumeroArea[] }
  | { tipo: "erro" }
);

export function DashboardAreas({ areas, mes }: { areas: AreaDashboard[]; mes: string }) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">Dashboard</h1>
      <p className="text-sm text-cinza-medio">
        Os números de cada área em {mes}, os mesmos das telas de origem. Toque no{" "}
        <span className="font-semibold italic">i</span> para ver como cada um é calculado.
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        {areas.map((area) => (
          <CartaoArea key={area.area} area={area} />
        ))}
      </div>
    </div>
  );
}

function CartaoArea({ area }: { area: AreaDashboard }) {
  return (
    <section aria-label={area.area} className="flex flex-col rounded-2xl border border-cinza-claro bg-branco p-4 sm:p-5">
      <div className="flex items-center gap-2.5">
        <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] bg-ambar/15 text-azul-noite">
          <IconeNavegacao nome={area.icone} className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold text-azul-noite">{area.area}</h2>
          {area.tipo === "dados" && <p className="text-[12.5px] leading-snug text-cinza-medio">{area.contexto}</p>}
        </div>
      </div>

      {area.tipo === "dados" && (
        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3 border-t border-cinza-claro pt-3">
          {area.numeros.map((numero) => (
            <div key={numero.rotulo} className="min-w-0">
              {/* Rótulo quebra linha (no celular "Itens que pedem compra" não cabe numa linha). */}
              <dt className="flex items-start gap-1 text-[12.5px] leading-snug text-cinza-medio">
                <span>{numero.rotulo}</span>
                <span className="mt-px">
                  <DicaCalculo rotulo={numero.rotulo} texto={numero.dica} />
                </span>
              </dt>
              <dd className={`break-words text-lg font-extrabold sm:text-xl ${numero.alerta ? "text-ambar" : "text-azul-noite"}`}>
                {numero.valor}
              </dd>
              {numero.complemento && <dd className="text-[12px] font-semibold leading-snug text-cinza-medio">{numero.complemento}</dd>}
            </div>
          ))}
        </dl>
      )}

      {area.tipo === "erro" && (
        <p className="mt-3 border-t border-cinza-claro pt-3 text-sm text-cinza-medio">
          Não foi possível carregar agora. Os números continuam na tela de origem.
        </p>
      )}

      <Link
        href={area.href}
        className="mt-3 self-start text-sm font-semibold text-azul-petroleo hover:text-ambar focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ambar"
      >
        {area.rotuloLink}
      </Link>
    </section>
  );
}
