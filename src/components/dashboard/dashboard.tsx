import Link from "next/link";
import { CartaoAvaliacoes, CartaoCardapio, CartaoErro, CartaoEstoque, CartaoFinanceiro, CartaoGarante, CartaoVendas } from "./cartoes";
import type { DadosDashboard } from "./tipos";

// Grade de 12 colunas do desenho; abaixo de 900px de contêiner vira uma coluna.
const C12 = "col-span-12";
const C7 = "col-span-12 @min-[900px]:col-span-7";
const C5 = "col-span-12 @min-[900px]:col-span-5";
const C6 = "col-span-12 @min-[900px]:col-span-6";

/** Dashboard do Início (visual A da Helena, aprovado por Vinícius em 18/12/2026):
 * faixa do que pede atenção no alto, Vendas na largura toda, depois Financeiro e
 * Cardápio, Avaliações (quando a loja tem), Estoque e Garante. */
export function Dashboard({ d }: { d: DadosDashboard }) {
  const algumaArea = [d.vendas, d.financeiro, d.cardapio, d.avaliacoes, d.estoque, d.garante].some(Boolean);
  return (
    <div className="@container">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[34px] leading-none font-bold text-azul-noite">Dashboard</h1>
          <p className="mt-1.5 text-[13px] text-cinza-medio">
            Os números de cada área, os mesmos das telas de origem. Toque no <i className="font-bold">i</i> para ver a conta.
          </p>
        </div>
        <span className="rounded-full border border-cinza-claro bg-branco px-3 py-1 text-[12.5px] whitespace-nowrap text-cinza-medio">Hoje, {d.hoje}</span>
      </div>

      {!algumaArea ? (
        <div className="rounded-[18px] border border-dashed border-cinza-claro bg-branco px-5 py-14 text-center">
          <h2 className="mb-2 font-display text-[26px] font-bold text-azul-noite">Ainda não há números para mostrar</h2>
          <p className="mx-auto mb-1.5 max-w-[460px] text-cinza-medio">
            O Dashboard aparece quando a loja tem vendas no Consolidado, fichas técnicas, contagem de estoque ou DRE com receita.
          </p>
        </div>
      ) : (
        <>
          {d.alertas.length > 0 ? (
            <nav aria-label="O que pede atenção" className="mb-[18px] flex flex-wrap gap-2">
              {d.alertas.map((a) => (
                <Link
                  key={a.texto}
                  href={a.href}
                  className={`flex items-center gap-2 rounded-xl border py-2 pr-3 pl-2.5 text-[13px] font-semibold text-[var(--dash-texto-forte)] hover:brightness-[.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ambar ${
                    a.serio ? "border-[var(--dash-serio-borda)] bg-[var(--dash-serio-fundo)]" : "border-[var(--dash-alerta-borda)] bg-[var(--dash-alerta-fundo)]"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs font-extrabold text-branco ${a.serio ? "bg-vermelho" : "bg-ambar"}`}
                  >
                    {a.serio ? "↑" : "!"}
                  </span>
                  <span>
                    {a.texto} <span className="text-xs font-medium text-cinza-medio">· {a.area}</span>
                  </span>
                </Link>
              ))}
            </nav>
          ) : (
            <div className="mb-[18px] flex items-center gap-2 rounded-xl bg-verde/12 px-3 py-2.5 text-[13px] font-semibold text-verde">
              <span aria-hidden="true">✓</span> {d.textoSemAlerta}
            </div>
          )}

          <div className="grid grid-cols-12 gap-3.5">
            {d.vendas &&
              (d.vendas.estado === "dados" ? (
                <CartaoVendas d={d.vendas.dados} className={C12} />
              ) : (
                <CartaoErro titulo="Vendas" icone="financeiro" href="/financeiro/consolidado/dashboard" rotuloLink="Abrir Dashboard de Vendas" className={C12} />
              ))}
            {d.financeiro &&
              (d.financeiro.estado === "dados" ? (
                <CartaoFinanceiro d={d.financeiro.dados} className={d.cardapio ? C5 : C12} />
              ) : (
                <CartaoErro titulo="Financeiro" icone="financeiroGerencial" href="/financeiro-gerencial/painel-mega" rotuloLink="Abrir Painel M.E.G.A." className={d.cardapio ? C5 : C12} />
              ))}
            {d.cardapio &&
              (d.cardapio.estado === "dados" ? (
                <CartaoCardapio d={d.cardapio.dados} className={d.financeiro ? C7 : C12} />
              ) : (
                <CartaoErro titulo="Cardápio" icone="fichas" href="/fichas-tecnicas/precificacao" rotuloLink="Abrir Precificação" className={d.financeiro ? C7 : C12} />
              ))}
            {d.avaliacoes &&
              (d.avaliacoes.estado === "dados" ? (
                <CartaoAvaliacoes d={d.avaliacoes.dados} className={C12} />
              ) : (
                <CartaoErro titulo="Avaliações" icone="avaliacoes" href="/avaliacoes?periodo=30" rotuloLink="Abrir Avaliações" className={C12} />
              ))}
            {d.estoque &&
              (d.estoque.estado === "dados" ? (
                <CartaoEstoque d={d.estoque.dados} className={d.garante ? C6 : C12} />
              ) : (
                <CartaoErro titulo="Estoque" icone="estoque" href="/estoque/visao-geral" rotuloLink="Abrir Estoque" className={d.garante ? C6 : C12} />
              ))}
            {d.garante &&
              (d.garante.estado === "dados" ? (
                <CartaoGarante d={d.garante.dados} className={d.estoque ? C6 : C12} />
              ) : (
                <CartaoErro titulo="Garante" icone="tarefas" href="/garante/quadro" rotuloLink="Abrir Quadro do dia" className={d.estoque ? C6 : C12} />
              ))}
          </div>
        </>
      )}
    </div>
  );
}
