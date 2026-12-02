"use client";

import { CampoNumero } from "@/components/campo-numero";
import { DicaCalculo } from "@/components/dica-calculo";
import { SeletorComBusca } from "@/components/financeiro-gerencial/seletor-com-busca";
import { dividirPorRateio, MAXIMO_LINHAS_RATEIO, problemaDoRateio, type LinhaRateio } from "@/lib/financeiro-gerencial/recorrencia-rateio";

function moeda(v: number): string {
  return v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Plano de Contas da conta recorrente, com a opção de dividir em vários (Vinícius, 01/12/2026: contas da
 * Betones rateadas com a Tex). Sem rateio, é o seletor de sempre. Com rateio, cada linha tem o seu
 * percentual e o valor em R$ calculado ao lado. */
export function RateioPlanoContas({
  opcoes,
  categoriaId,
  onCategoria,
  rateio,
  onRateio,
  valor,
}: {
  opcoes: { id: string; label: string }[];
  categoriaId: string;
  onCategoria: (id: string) => void;
  rateio: LinhaRateio[] | null;
  onRateio: (r: LinhaRateio[] | null) => void;
  /** Valor de cada mês, em reais: base do R$ de cada linha. */
  valor: number | null;
}) {
  const botao = "self-start text-xs font-semibold text-azul-petroleo hover:underline";

  if (!rateio) {
    return (
      <div className="flex flex-col gap-1">
        <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
          Plano de Contas
          <SeletorComBusca value={categoriaId} opcoes={opcoes} onChange={onCategoria} placeholder="Selecionar conta..." />
        </label>
        <button
          type="button"
          onClick={() => onRateio([{ categoriaId, percentual: 50 }, { categoriaId: "", percentual: 50 }])}
          className={botao}
          title="Para conta dividida, como o rateio com a Tex: cada parte vai para o seu Plano de Contas."
        >
          + Dividir em outro Plano de Contas
        </button>
      </div>
    );
  }

  const valoresC = dividirPorRateio(Math.round((valor ?? 0) * 100), rateio);
  const problema = problemaDoRateio(rateio);

  function mudar(i: number, patch: Partial<LinhaRateio>) {
    const novo = rateio!.map((l, j) => (j === i ? { ...l, ...patch } : l));
    onRateio(novo);
    if (i === 0 && patch.categoriaId !== undefined) onCategoria(patch.categoriaId);
  }

  function remover(i: number) {
    const resto = rateio!.filter((_, j) => j !== i);
    if (resto.length <= 1) {
      onCategoria(resto[0]?.categoriaId ?? "");
      onRateio(null);
      return;
    }
    onRateio(resto);
    onCategoria(resto[0].categoriaId);
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-cinza-claro p-3">
      <div className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-cinza-medio">
        Plano de Contas dividido
        <DicaCalculo
          rotulo="Plano de Contas dividido"
          texto="Cada mês a conta é uma só, com o valor cheio para pagar. O valor de cada linha é o percentual do valor do mês; o centavo que sobra do arredondamento vai para a 1ª linha."
        />
      </div>
      {rateio.map((l, i) => (
        <div key={i} className="grid items-end gap-2 sm:grid-cols-[minmax(0,2fr)_6rem_7rem_auto]">
          <label className="flex flex-col gap-1 text-xs font-semibold text-cinza-medio">
            Plano de Contas
            <SeletorComBusca value={l.categoriaId} opcoes={opcoes} onChange={(v) => mudar(i, { categoriaId: v })} placeholder="Selecionar conta..." />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-cinza-medio">
            %
            <CampoNumero value={l.percentual} onChange={(v) => mudar(i, { percentual: v ?? 0 })} className="w-full" />
          </label>
          <div className="flex flex-col gap-1 text-xs font-semibold text-cinza-medio">
            Valor no mês
            <span className="whitespace-nowrap py-1.5 text-sm font-normal text-cinza">R$ {moeda((valoresC[i] ?? 0) / 100)}</span>
          </div>
          <button type="button" onClick={() => remover(i)} className="mb-1.5 text-xs font-semibold text-vermelho">
            Remover
          </button>
        </div>
      ))}
      {rateio.length < MAXIMO_LINHAS_RATEIO && (
        <button type="button" onClick={() => onRateio([...rateio, { categoriaId: "", percentual: 0 }])} className={botao}>
          + Dividir em outro Plano de Contas
        </button>
      )}
      {problema && <p className="text-xs font-semibold text-vermelho">{problema}</p>}
    </div>
  );
}
