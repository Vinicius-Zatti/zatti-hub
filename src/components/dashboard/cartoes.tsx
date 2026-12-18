import Link from "next/link";
import { DicaCalculo } from "@/components/dica-calculo";
import type { NomeIconeNavegacao } from "@/components/icones-navegacao";
import { GraficoVendas } from "./grafico-vendas";
import { Cabecalho, Cartao, COR_TOM, Divisoria, Numero, PilulaVariacao, Rotulo, Trilho } from "./pecas";
import type { DadosAvaliacoes, DadosCardapio, DadosEstoque, DadosFinanceiro, DadosGarante, DadosVendas } from "./tipos";

// Cores dos canais: as mesmas do Dashboard de Vendas (iFood e 99Food são as das marcas).
const COR_CANAL = { salao: "var(--dash-salao)", deliveryProprio: "#C9882A", ifood: "#EA1D2C", food99: "#FFDD00" } as const;
const LINK = "font-semibold text-azul-petroleo hover:text-ambar";

export function CartaoErro(p: { titulo: string; icone: NomeIconeNavegacao; href: string; rotuloLink: string; className: string }) {
  return (
    <Cartao rotulo={p.titulo} className={p.className}>
      <Cabecalho icone={p.icone} titulo={p.titulo} href={p.href} rotuloLink={p.rotuloLink} />
      <p className="border-t border-[var(--dash-linha)] pt-3 text-[13px] text-cinza-medio">
        Não foi possível carregar agora. Os números continuam na tela de origem.
      </p>
    </Cartao>
  );
}

export function CartaoVendas({ d, className }: { d: DadosVendas; className: string }) {
  const maior = Math.max(1, ...d.semana.canais.map((c) => c.numero));
  return (
    <Cartao rotulo="Vendas" className={className}>
      <Cabecalho icone="financeiro" titulo="Vendas" contexto={d.contexto} href="/financeiro/consolidado/dashboard" rotuloLink="Abrir Dashboard de Vendas" />
      <div className="grid gap-5 @min-[900px]:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] @min-[900px]:gap-[26px]">
        <div className="min-w-0">
          <Rotulo texto={d.faturamento.rotulo} dica={d.faturamento.dica} />
          <div className="mb-1 flex flex-wrap items-end gap-3">
            <span className="text-[32px] leading-[1.05] font-extrabold tracking-tight text-azul-noite tabular-nums @min-[620px]:text-[38px]">
              {d.faturamento.valor}
            </span>
            {d.variacaoMes && <PilulaVariacao v={d.variacaoMes} />}
          </div>
          {d.notaAnterior && <p className="text-xs text-cinza-medio tabular-nums">{d.notaAnterior}</p>}
          <GraficoVendas serie={d.serie} nomeMes={d.nomeMes} nomeMesAnterior={d.nomeMesAnterior} mesAbrev={d.mesAbrev} />
        </div>
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-[13px] font-bold text-azul-noite">
            {d.semana.rotulo}
            <DicaCalculo rotulo={d.semana.rotulo} texto={d.semana.dica} />
          </h3>
          <div className="mt-0.5 mb-3 flex flex-wrap items-baseline justify-between gap-2">
            {d.semana.variacao ? <PilulaVariacao v={d.semana.variacao} /> : <span />}
            <span className="text-xl font-extrabold text-azul-noite tabular-nums">{d.semana.valor}</span>
          </div>
          {d.semana.canais.map((c) => (
            <div key={c.chave} className="mb-[11px]">
              <div className="flex items-baseline justify-between gap-2 text-[13px]">
                <span className="flex items-center gap-1.5 font-semibold text-azul-noite">
                  <span
                    className="h-[9px] w-[9px] shrink-0 rounded-[2px]"
                    style={{ background: COR_CANAL[c.chave], boxShadow: c.chave === "food99" ? "inset 0 0 0 1px #0d1f2d66" : undefined }}
                  />
                  {c.nome}
                  <DicaCalculo rotulo={`${c.nome} (7 dias)`} texto={c.dica} />
                </span>
                <span className="whitespace-nowrap">
                  <span className="font-bold text-azul-noite tabular-nums">{c.valor}</span>
                  <span className="ml-1.5 text-xs font-medium text-cinza-medio tabular-nums">{c.pct}</span>
                </span>
              </div>
              <Trilho className="mt-[5px]" fracao={c.numero / maior} cor={COR_CANAL[c.chave]} contorno={c.chave === "food99"} />
            </div>
          ))}
          {d.diasSemLancamento && (
            <div className="mt-3 rounded-[10px] bg-ambar/15 px-3 py-2.5 text-xs text-azul-noite">
              <span className="inline-flex items-center gap-1">
                <b>{d.diasSemLancamento.titulo}</b> {d.diasSemLancamento.datas}
                <DicaCalculo rotulo="Dias sem lançamento no mês" texto={d.diasSemLancamento.dica} />
              </span>
              <br />
              <Link href="/financeiro/consolidado" className={LINK}>
                Lançar no Consolidado ›
              </Link>
            </div>
          )}
        </div>
      </div>
    </Cartao>
  );
}

export function CartaoFinanceiro({ d, className }: { d: DadosFinanceiro; className: string }) {
  return (
    <Cartao rotulo="Financeiro" className={className}>
      <Cabecalho icone="financeiroGerencial" titulo="Financeiro" contexto={d.contexto} href={d.href} rotuloLink={d.rotuloLink} />
      <Numero i={d.faturamento} tamanho="heroi" />
      {d.variacao && (
        <div className="mt-1">
          <PilulaVariacao v={d.variacao} />
        </div>
      )}
      {d.fracaoCmv !== null && (
        <div className="mt-3.5" aria-hidden="true">
          <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-[5px]">
            <span className={d.fracaoCmv > 1 ? "bg-vermelho" : "bg-azul-petroleo"} style={{ width: `${Math.min(1, Math.max(0, d.fracaoCmv)) * 100}%` }} />
            <span className="flex-1 bg-[var(--dash-cmv-resto)]" />
          </div>
          <div className="mt-1 flex justify-between text-[11.5px] text-cinza-medio">
            <span className={d.fracaoCmv > 1 ? "font-semibold text-vermelho" : ""}>{d.rotuloCmv}</span>
            {d.fracaoCmv <= 1 && <span>Restante</span>}
          </div>
        </div>
      )}
      <Divisoria className="mt-[18px] pt-4">
        <Numero i={d.cmv} />
        <Numero i={d.resultado} />
        <div className="col-span-2">
          <Numero i={d.caixa} />
        </div>
      </Divisoria>
      {d.aviso && <p className="mt-auto pt-3.5 text-xs text-cinza-medio">{d.aviso}</p>}
    </Cartao>
  );
}

export function CartaoCardapio({ d, className }: { d: DadosCardapio; className: string }) {
  return (
    <Cartao rotulo="Cardápio" className={className}>
      <Cabecalho icone="fichas" titulo="Cardápio" contexto="Fichas técnicas, Margem Ideal e cotações" href="/fichas-tecnicas/precificacao" rotuloLink="Abrir Precificação" />
      <div className={`grid gap-[22px] ${d.altas ? "@min-[620px]:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]" : ""}`}>
        {d.altas && (
          <div className="rounded-[14px] bg-ambar/15 px-3.5 pt-3.5 pb-2.5">
            <Rotulo texto={d.altas.indicador.rotulo} dica={d.altas.indicador.dica} forte />
            <div className="text-[32px] leading-[1.05] font-extrabold text-azul-noite tabular-nums @min-[620px]:text-[38px]">{d.altas.indicador.valor}</div>
            {d.altas.lista.length > 0 ? (
              <>
                <h3 className="mt-1.5 text-[13px] font-bold text-azul-noite">Maiores altas</h3>
                <ol className="mt-1">
                  {d.altas.lista.map((a) => (
                    <li key={a.nome} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2.5 gap-y-0.5 border-t border-[var(--dash-linha-ambar)] py-2 first:border-t-0">
                      <span className="truncate text-[13px] font-semibold text-azul-noite" title={a.nome}>
                        {a.nome}
                      </span>
                      <span className="col-start-1 text-xs text-cinza-medio tabular-nums">
                        <s className="decoration-[var(--dash-eixo)]">{a.antes}</s> → <b className="text-azul-noite">{a.depois}</b>
                      </span>
                      <span className="col-start-2 row-span-2 row-start-1 self-center text-right text-sm font-extrabold text-vermelho tabular-nums">{a.variacao}</span>
                    </li>
                  ))}
                </ol>
                {d.altas.restantes > 0 && (
                  <p className="pt-1.5 text-xs text-cinza-medio">
                    e mais {d.altas.restantes} ·{" "}
                    <Link href="/estoque/pedidos/cotacoes" className={LINK}>
                      ver todos na cotação
                    </Link>
                  </p>
                )}
              </>
            ) : (
              d.altas.indicador.complemento && <p className="mt-1 text-[12.5px] text-cinza-medio">{d.altas.indicador.complemento}</p>
            )}
          </div>
        )}
        <div className="flex flex-col gap-4">
          {d.fichas.map((f) => (
            <div key={f.rotulo}>
              <Rotulo texto={f.rotulo} dica={f.dica} />
              <div className={`mt-0.5 mb-0.5 text-xl font-extrabold tabular-nums ${COR_TOM[f.tom ?? "neutro"]}`}>{f.valor}</div>
              {f.complemento && <div className="text-[12.5px] text-cinza-medio tabular-nums">{f.complemento}</div>}
              <Trilho className="mt-1.5" fracao={f.fracao} cor="var(--ambar)" />
            </div>
          ))}
        </div>
      </div>
    </Cartao>
  );
}

export function CartaoAvaliacoes({ d, className }: { d: DadosAvaliacoes; className: string }) {
  const { promotores: pr, neutros: ne, detratores: de } = d.distribuicao;
  const total = Math.max(1, pr + ne + de);
  return (
    <Cartao rotulo="Avaliações" className={className}>
      <Cabecalho icone="avaliacoes" titulo="Avaliações" contexto={d.contexto} href="/avaliacoes?periodo=30" rotuloLink="Abrir Avaliações" />
      <div className="grid gap-5 @min-[900px]:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,.9fr)] @min-[900px]:gap-[26px]">
        <div>
          <Numero i={d.nps} tamanho="heroi" />
          {d.variacaoNps && (
            <div className="mt-1">
              <PilulaVariacao v={d.variacaoNps} />
            </div>
          )}
          <div className="mt-3.5 flex h-2.5 gap-0.5 overflow-hidden rounded-[5px]" aria-hidden="true">
            <span className="bg-verde" style={{ width: `${(pr / total) * 100}%` }} />
            <span className="bg-[var(--dash-nps-neutro)]" style={{ width: `${(ne / total) * 100}%` }} />
            <span className="bg-vermelho" style={{ width: `${(de / total) * 100}%` }} />
          </div>
          <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-cinza-medio tabular-nums">
            <span><i className="mr-1 inline-block h-[9px] w-[9px] rounded-[2px] bg-verde" />{pr} promotores</span>
            <span><i className="mr-1 inline-block h-[9px] w-[9px] rounded-[2px] bg-[var(--dash-nps-neutro)]" />{ne} neutros</span>
            <span><i className="mr-1 inline-block h-[9px] w-[9px] rounded-[2px] bg-vermelho" />{de} detratores</span>
          </div>
        </div>
        <div>
          <Rotulo texto="Nota de cada pergunta, de 1 a 5" dica={d.dicaNotas} />
          <div className="mt-2.5 flex flex-col gap-[9px]">
            {d.notas.map((n) => (
              <div key={n.nome} className="grid grid-cols-[112px_1fr_30px] items-center gap-2.5 text-[13px]">
                <span className="truncate font-semibold text-azul-noite" title={n.nome}>
                  {n.nome}
                </span>
                <Trilho fracao={n.media / 5} cor={n.media < 4.3 ? "var(--ambar)" : "var(--azul-petroleo)"} />
                <span className="text-right font-bold text-azul-noite tabular-nums">{n.texto}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-3.5">
          {d.lado.map((i) => (
            <Numero key={i.rotulo} i={i} />
          ))}
          <Link href="/avaliacoes?periodo=30" className={`text-[12.5px] ${LINK}`}>
            ver comentários ›
          </Link>
        </div>
      </div>
    </Cartao>
  );
}

export function CartaoEstoque({ d, className }: { d: DadosEstoque; className: string }) {
  return (
    <Cartao rotulo="Estoque" className={className}>
      <Cabecalho icone="estoque" titulo="Estoque" contexto={d.contexto} href="/estoque/visao-geral" rotuloLink="Abrir Estoque" />
      <Numero i={d.principal} tamanho="heroi" />
      <Divisoria>
        {d.outros.map((i) => (
          <Numero key={i.rotulo} i={i} />
        ))}
      </Divisoria>
    </Cartao>
  );
}

export function CartaoGarante({ d, className }: { d: DadosGarante; className: string }) {
  const c = 2 * Math.PI * 30;
  return (
    <Cartao rotulo="Garante" className={className}>
      <Cabecalho icone="tarefas" titulo="Garante" contexto="Rotina da unidade: últimos 7 dias e hoje" href="/garante/quadro" rotuloLink="Abrir Quadro do dia" />
      <div className="flex items-center gap-4">
        <svg className="h-[66px] w-[66px] shrink-0 @min-[620px]:h-[76px] @min-[620px]:w-[76px]" viewBox="0 0 76 76" aria-hidden="true">
          <circle cx="38" cy="38" r="30" fill="none" style={{ stroke: "var(--dash-trilho)" }} strokeWidth="8" />
          {d.notaNumero !== null && d.notaNumero > 0 && (
            <circle
              cx="38"
              cy="38"
              r="30"
              fill="none"
              style={{ stroke: "var(--dash-serie)" }}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={`${(c * Math.max(0, Math.min(100, d.notaNumero))) / 100} ${c}`}
              transform="rotate(-90 38 38)"
            />
          )}
        </svg>
        <Numero i={d.nota} tamanho="heroi" />
      </div>
      <Divisoria>
        {d.outros.map((i) => (
          <Numero key={i.rotulo} i={i} />
        ))}
      </Divisoria>
    </Cartao>
  );
}
