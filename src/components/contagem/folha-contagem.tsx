"use client";

import { createPortal } from "react-dom";
import { IconeNavegacao } from "@/components/icones-navegacao";
import { contarEm, type SecaoFolha } from "@/lib/contagem/folha-impressao";

/** Mesmo modelo da folha que a The House usou em 08/12/2026 (Vinícius, 15/12/2026):
 * linha de 11 mm para escrever à mão, grade inteira e coluna Observação.
 * Só existe enquanto a contagem está aberta: na impressão some o app inteiro e
 * fica a folha. Sem faixa colorida (economia de tinta) e sem logo: os arquivos
 * oficiais de `public/brand` têm fundo escuro. O quadro sai na primeira página; a
 * linha com loja, lista e data mora no <thead>, que o navegador repete em todas. */
const ESTILO = `
.folha-contagem { display: none; }
@media print {
  @page {
    size: A4 portrait;
    margin: 12mm 12mm 14mm;
    @bottom-right { content: "Página " counter(page) " de " counter(pages); font: 9pt Arial, sans-serif; color: #000; }
  }
  html, body { display: block !important; height: auto !important; min-height: 0 !important; overflow: visible !important; background: #fff !important; }
  body > *:not(.folha-contagem) { display: none !important; }
  .folha-contagem { display: block; color: #000; font-family: var(--font-dm-sans), Arial, sans-serif; }
  .folha-contagem table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .folha-contagem thead { display: table-header-group; }
  .folha-contagem tr { break-inside: avoid; page-break-inside: avoid; }
  .folha-contagem th, .folha-contagem td { text-align: left; vertical-align: middle; }
  .folha-contagem .quadro { border: 0.5mm solid #000; padding: 2.5mm 3mm; margin-bottom: 3mm; break-inside: avoid; }
  .folha-contagem .topo { padding: 0 0 1.5mm; font-size: 9pt; font-weight: 400; }
  .folha-contagem .loja { font-size: 15pt; font-weight: 700; line-height: 1.2; }
  .folha-contagem .quem { display: flex; align-items: flex-end; gap: 2mm; margin: 3mm 0; font-size: 11pt; }
  .folha-contagem .quem i { flex: 1; border-bottom: 0.3mm solid #000; }
  .folha-contagem .instrucao { font-size: 10.5pt; line-height: 1.35; }
  .folha-contagem .colunas th, .folha-contagem .secao th, .folha-contagem .item td { border: 0.3mm solid #000; padding: 0.8mm 1.5mm; }
  .folha-contagem .colunas th { height: 7mm; font-size: 10pt; font-weight: 700; }
  .folha-contagem .secao { break-after: avoid; page-break-after: avoid; }
  .folha-contagem .secao th { height: 9mm; font-size: 13pt; font-weight: 700; }
  .folha-contagem .secao small { font-size: 10pt; font-weight: 400; }
  .folha-contagem .item td { height: 11mm; font-size: 12pt; line-height: 1.2; overflow-wrap: anywhere; }
  .folha-contagem .item td.num, .folha-contagem .colunas th.num { padding-left: 0; padding-right: 0; text-align: center; font-size: 9pt; }
  .folha-contagem .item td.uni, .folha-contagem .colunas th.uni { text-align: center; font-size: 10pt; white-space: nowrap; }
}
`;

export function FolhaContagem({
  unidadeNome,
  lista,
  dataBr,
  secoes,
}: {
  unidadeNome: string;
  lista: string;
  dataBr: string;
  secoes: SecaoFolha[];
}) {
  return createPortal(
    <div className="folha-contagem" aria-hidden="true">
      <style>{ESTILO}</style>
      <div className="quadro">
        <div className="loja">
          Contagem de estoque · {lista} · {unidadeNome}
        </div>
        <div className="quem">
          <span>
            Data: <b>{dataBr}</b>
          </span>
          <span style={{ marginLeft: "6mm" }}>Quem contou:</span>
          <i />
        </div>
        <div className="instrucao">
          Escreva o número na unidade da coluna &quot;Contar em&quot;. Use vírgula para quebrado (ex.: 2,5). Item que
          não tem: escreva 0. Não deixe linha em branco. Se o item estiver em outra embalagem, anote em Observação.
        </div>
      </div>
      <table>
        <colgroup>
          <col style={{ width: "10mm" }} />
          <col />
          <col style={{ width: "23mm" }} />
          <col style={{ width: "36mm" }} />
          <col style={{ width: "41mm" }} />
        </colgroup>
        <thead>
          <tr>
            <th colSpan={5} className="topo">
              {unidadeNome} · {lista} · {dataBr}
            </th>
          </tr>
          <tr className="colunas">
            <th className="num">Nº</th>
            <th>Produto</th>
            <th className="uni">Contar em</th>
            <th>Quantidade</th>
            <th>Observação</th>
          </tr>
        </thead>
        <tbody>
          {secoes.flatMap((secao) => [
            <tr key={`secao-${secao.titulo}`} className="secao">
              <th colSpan={5}>
                {secao.titulo} <small>({secao.itens.length === 1 ? "1 item" : `${secao.itens.length} itens`})</small>
              </th>
            </tr>,
            ...secao.itens.map((item) => (
              <tr key={item.sku} className="item">
                <td className="num">{item.numero}</td>
                <td>{item.nome}</td>
                <td className="uni">{contarEm(item.unidadeBase)}</td>
                <td />
                <td />
              </tr>
            )),
          ])}
        </tbody>
      </table>
    </div>,
    document.body,
  );
}

/** Abre a impressão do aparelho (no computador, no Android e no iPhone), que
 * também salva em PDF. A chamada fica direto no toque: o Safari do iPhone
 * recusa impressão pedida depois. */
export function BotaoImprimirLista({ className, curto = false }: { className: string; curto?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      aria-label="Imprimir lista"
      title="Imprimir a lista inteira em branco, para contar no papel"
      className={`flex items-center justify-center gap-1.5 ${className}`}
    >
      <IconeNavegacao nome="imprimir" className="h-4 w-4 shrink-0" />
      {curto ? (
        <span>
          Imprimir<span className="hidden sm:inline"> lista</span>
        </span>
      ) : (
        "Imprimir lista"
      )}
    </button>
  );
}
