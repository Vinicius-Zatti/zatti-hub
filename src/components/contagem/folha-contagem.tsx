"use client";

import { createPortal } from "react-dom";
import { IconeNavegacao } from "@/components/icones-navegacao";
import type { SecaoFolha } from "@/lib/contagem/folha-impressao";

/** Só existe enquanto a contagem está aberta: na impressão some o app inteiro e
 * fica a folha. Sem faixa colorida (economia de tinta) e sem logo: os arquivos
 * oficiais de `public/brand` têm fundo escuro. O cabeçalho mora no <thead>, que
 * o navegador repete em cada página. */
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
  .folha-contagem .topo { padding: 0 0 3mm; font-weight: 400; }
  .folha-contagem .loja { font-size: 15pt; font-weight: 700; line-height: 1.2; }
  .folha-contagem .lista { font-size: 11pt; margin-top: 1mm; }
  .folha-contagem .quem { display: flex; align-items: flex-end; gap: 2mm; margin-top: 5mm; font-size: 11pt; }
  .folha-contagem .quem i { flex: 1; border-bottom: 0.3mm solid #000; }
  .folha-contagem .colunas th { border-bottom: 0.5mm solid #000; padding: 1mm 2mm; font-size: 10pt; font-weight: 700; }
  .folha-contagem .secao { break-after: avoid; page-break-after: avoid; }
  .folha-contagem .secao th { padding: 4mm 2mm 1mm; border-bottom: 0.3mm solid #000; font-size: 11pt; font-weight: 700; }
  .folha-contagem .item td { height: 8mm; padding: 0.8mm 2mm; border-bottom: 0.2mm solid #777; font-size: 12pt; line-height: 1.2; overflow-wrap: anywhere; }
  .folha-contagem .item td.campo { border: 0.3mm solid #000; }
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
      <table>
        <colgroup>
          <col style={{ width: "13mm" }} />
          <col />
          <col style={{ width: "24mm" }} />
          <col style={{ width: "38mm" }} />
        </colgroup>
        <thead>
          <tr>
            <th colSpan={4} className="topo">
              <div className="loja">{unidadeNome}</div>
              <div className="lista">
                Contagem de estoque: <b>{lista}</b> - Data: <b>{dataBr}</b>
              </div>
              <div className="quem">
                <span>Contado por:</span>
                <i />
              </div>
            </th>
          </tr>
          <tr className="colunas">
            <th>Nº</th>
            <th>Item</th>
            <th>Unidade</th>
            <th>Quantidade</th>
          </tr>
        </thead>
        <tbody>
          {secoes.flatMap((secao) => [
            <tr key={`secao-${secao.titulo}`} className="secao">
              <th colSpan={4}>{secao.titulo}</th>
            </tr>,
            ...secao.itens.map((item) => (
              <tr key={item.sku} className="item">
                <td>{item.numero}</td>
                <td>{item.nome}</td>
                <td>{item.unidadeBase}</td>
                <td className="campo" />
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
