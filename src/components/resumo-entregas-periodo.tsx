"use client";

import type { ConsolidadoVenda } from "@/lib/types";
import type { PeriodoAplicado } from "@/components/filtro-periodo";
import { StatCard } from "@/components/stat-card";
import { DicaCalculo } from "@/components/dica-calculo";
import {
  EXPLICACAO_CUSTO_MEDIO_ENTREGA,
  EXPLICACAO_QUANTIDADE_ENTREGAS,
  EXPLICACAO_VALOR_PAGO_ENTREGAS,
  resumirEntregas,
} from "@/lib/consolidado-entregas";
import { formatarDataBr, hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";

function brl(n: number): string {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function tituloPeriodo(periodo: PeriodoAplicado, mesAtual: string): string {
  if (periodo.de && periodo.ate) return `de ${formatarDataBr(periodo.de)} a ${formatarDataBr(periodo.ate)}`;
  if (periodo.de) return `desde ${formatarDataBr(periodo.de)}`;
  if (periodo.ate) return `até ${formatarDataBr(periodo.ate)}`;
  const [ano, mes] = mesAtual.split("-");
  return `do mês (${mes}/${ano})`;
}

/** Gasto com motoboy no mês corrente ou, com período aplicado, no período. O
 * filtro de status da tabela não entra na conta: entrega não tem divergência. */
export function ResumoEntregasPeriodo({
  lancamentos,
  periodo,
}: {
  lancamentos: ConsolidadoVenda[];
  periodo: PeriodoAplicado;
}) {
  const mesAtual = hojeIsoBrasil().slice(0, 7);
  const comPeriodo = Boolean(periodo.de || periodo.ate);
  const dias = lancamentos.filter((l) =>
    comPeriodo
      ? (!periodo.de || l.data >= periodo.de) && (!periodo.ate || l.data <= periodo.ate)
      : l.data.startsWith(mesAtual),
  );
  const r = resumirEntregas(dias);

  return (
    <section aria-label="Resumo das entregas" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-sm font-bold text-azul-noite">Entregas {tituloPeriodo(periodo, mesAtual)}</h2>
        <p className="text-xs text-cinza-medio">
          {r.diasCompletos} de {r.diasLancados} {r.diasLancados === 1 ? "dia lançado" : "dias lançados"} com os dois
          números informados
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard
          label={
            <>
              Pago aos motoboys{" "}
              <DicaCalculo rotulo="Como o valor pago é calculado" texto={EXPLICACAO_VALOR_PAGO_ENTREGAS} />
            </>
          }
          value={r.valorPago === null ? "Não informado" : brl(r.valorPago)}
        />
        <StatCard
          label={
            <>
              Entregas <DicaCalculo rotulo="Como as entregas são contadas" texto={EXPLICACAO_QUANTIDADE_ENTREGAS} />
            </>
          }
          value={r.quantidade === null ? "Não informado" : r.quantidade.toLocaleString("pt-BR")}
        />
        <StatCard
          label={
            <>
              Custo médio por entrega{" "}
              <DicaCalculo rotulo="Como o custo médio é calculado" texto={EXPLICACAO_CUSTO_MEDIO_ENTREGA} />
            </>
          }
          value={r.custoMedio === null ? "-" : brl(r.custoMedio)}
        />
      </div>
    </section>
  );
}
