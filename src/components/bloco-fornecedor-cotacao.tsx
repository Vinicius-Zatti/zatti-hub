"use client";

import { useState } from "react";
import type { Fornecedor, SugestaoCompra } from "@/lib/types";
import { Th } from "@/components/tabela";
import { TabelaRolavel } from "@/components/tabela-rolavel";
import { formatarQuantidade, textoEdicaoQuantidade } from "@/lib/unidades";
import { SEM_FORNECEDOR } from "@/lib/pedido";
import { CodigoSelect, type OpcaoCodigo } from "@/components/codigo-select";
import { NovoFornecedorModal } from "@/components/novo-fornecedor-modal";
import { definirFornecedor1Action } from "@/app/(app)/estoque/produtos/actions";
import {
  gerarImagemCotacao,
  compartilharOuCopiarImagem,
  CompartilharCancelado,
  type LinhaCotacao,
} from "@/lib/canvas-tabela";

type Modo = "interno" | "fornecedor";

function formatMoeda(v: number): string {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function itemIncompleto(item: SugestaoCompra): boolean {
  return (
    !item.nomeCompra.trim() || !item.unidadeEmbalagemFornecedor.trim() || !item.qtdUnidadeBasePorEmbalagem
  );
}

/** Bloco de um fornecedor dentro de Criar Cotação: além de mostrar/editar
 * quantidade (igual a Conferência por Grupo), cada fornecedor tem seu
 * próprio modo de visualização e botão de Compartilhar - dois fornecedores
 * podem estar em modos diferentes ao mesmo tempo. Quantidade em si continua
 * compartilhada com o resto da página (vem de `valorAtual`/`onConfirmarValor`
 * do componente pai), só a exibição/edição em embalagem é local daqui.
 * Confirmar já grava no banco na hora - não existe mais botão Salvar. */
export function BlocoFornecedorCotacao({
  fornecedor,
  linhas,
  linhasNaTela = linhas,
  pedidoMinimo,
  legenda,
  valorAtual,
  onConfirmarValor,
  confirmando,
  erroConfirmar,
  podeEditar,
  fornecedoresCadastro,
  onFornecedorAtribuido,
  catalogo = [],
  onAdicionarItem,
}: {
  fornecedor: string;
  linhas: SugestaoCompra[];
  /** Só o que a busca deixou à mostra. Subtotal, pedido mínimo e Compartilhar usam `linhas`. */
  linhasNaTela?: SugestaoCompra[];
  pedidoMinimo: number | null;
  legenda: string;
  valorAtual: (item: SugestaoCompra) => number;
  onConfirmarValor: (item: SugestaoCompra, valorBase: number) => void;
  /** Mesmo estado de gravação da tabela por Grupo: sem ele, quem editava
   * aqui via o número aplicado mesmo com a gravação recusada. */
  confirmando: Record<string, boolean>;
  erroConfirmar: Record<string, string>;
  podeEditar: boolean;
  fornecedoresCadastro: Fornecedor[];
  onFornecedorAtribuido: (sku: string, fornecedor: string) => void;
  /** Cadastro inteiro, para trazer a este fornecedor um produto que no
   * Cadastro está em outro (ou em nenhum). Vazio esconde o botão. */
  catalogo?: SugestaoCompra[];
  onAdicionarItem?: (item: SugestaoCompra) => void;
}) {
  const [modo, setModo] = useState<Modo>("interno");
  const [editando, setEditando] = useState<Record<string, string>>({});
  const [status, setStatus] = useState("");
  const [compartilhando, setCompartilhando] = useState(false);

  // Só o bloco "Sem fornecedor cadastrado" mostra a coluna de atribuir
  // fornecedor - os outros já têm pelo menos Fornecedor 1 preenchido.
  const ehSemFornecedor = fornecedor === SEM_FORNECEDOR;
  const [fornecedoresLocais, setFornecedoresLocais] = useState<Fornecedor[]>(fornecedoresCadastro);
  const [atribuindo, setAtribuindo] = useState<Record<string, boolean>>({});
  const [erroAtribuir, setErroAtribuir] = useState<Record<string, string>>({});
  const [novoFornecedorParaSku, setNovoFornecedorParaSku] = useState<string | null>(null);

  const opcoesFornecedor: OpcaoCodigo[] = fornecedoresLocais.map((f) => ({
    codigo: f.nomeFantasia || f.razaoSocial,
    descricao: f.razaoSocial && f.razaoSocial !== f.nomeFantasia ? f.razaoSocial : "",
  }));

  async function atribuirFornecedor(sku: string, nomeFornecedor: string) {
    setAtribuindo((a) => ({ ...a, [sku]: true }));
    setErroAtribuir((e) => ({ ...e, [sku]: "" }));
    const r = await definirFornecedor1Action(sku, nomeFornecedor);
    setAtribuindo((a) => ({ ...a, [sku]: false }));
    if ("erro" in r) {
      setErroAtribuir((e) => ({ ...e, [sku]: r.erro }));
      return;
    }
    onFornecedorAtribuido(sku, nomeFornecedor);
  }

  function valorExibido(item: SugestaoCompra): number | null {
    const base = valorAtual(item);
    if (modo === "interno") return base;
    if (!item.qtdUnidadeBasePorEmbalagem) return null;
    return Math.ceil(base / item.qtdUnidadeBasePorEmbalagem);
  }

  function iniciarEdicao(item: SugestaoCompra) {
    const exibido = valorExibido(item);
    const unidade = modo === "interno" ? item.unidadeBase : "UN";
    setEditando((e) => ({ ...e, [item.sku]: exibido !== null ? textoEdicaoQuantidade(exibido, unidade) : "" }));
  }

  function confirmarEdicao(item: SugestaoCompra) {
    const raw = (editando[item.sku] ?? "").trim().replace(",", ".");
    const num = Number(raw);
    if (raw !== "" && !Number.isNaN(num) && num >= 0) {
      const base = modo === "interno" ? num : num * (item.qtdUnidadeBasePorEmbalagem ?? 1);
      onConfirmarValor(item, base);
    }
    setEditando((e) => {
      const novo = { ...e };
      delete novo[item.sku];
      return novo;
    });
  }

  const skusDoBloco = new Set(linhas.map((i) => i.sku));
  const opcoesAdicionar =
    podeEditar && !ehSemFornecedor && onAdicionarItem ? catalogo.filter((i) => !skusDoBloco.has(i.sku)) : [];

  function adicionarItem(sku: string) {
    const item = opcoesAdicionar.find((i) => i.sku === sku);
    if (!item || !onAdicionarItem) return;
    onAdicionarItem(item);
    // Sem embalagem cadastrada, o modo Nome Fornecedor não deixa digitar.
    setModo("interno");
    const atual = valorAtual(item);
    setEditando({ [sku]: atual > 0 ? textoEdicaoQuantidade(atual, item.unidadeBase) : "" });
    setStatus(`"${item.nome}" incluído. Digite a quantidade e clique em Confirmar para gravar.`);
  }

  const subtotal = linhas.reduce((soma, item) => {
    if (item.precoUnitario === null) return soma;
    return soma + valorAtual(item) * item.precoUnitario;
  }, 0);
  const bateuMinimo = pedidoMinimo === null || subtotal >= pedidoMinimo;

  async function compartilhar() {
    const paraCompartilhar = linhas.filter((item) => valorAtual(item) > 0);
    const incompletos = modo === "fornecedor" ? paraCompartilhar.filter(itemIncompleto) : [];
    if (incompletos.length > 0) {
      setStatus(
        `Falta completar o cadastro de ${incompletos.length} ${incompletos.length === 1 ? "item" : "itens"} em Produtos > Edição de Dados antes de compartilhar.`,
      );
      return;
    }
    if (paraCompartilhar.length === 0) {
      setStatus("Nenhum item com quantidade pra compartilhar ainda.");
      return;
    }

    setCompartilhando(true);
    const dadosImagem: LinhaCotacao[] = paraCompartilhar.map((item) => ({
      item: modo === "interno" ? item.nome : item.nomeCompra,
      und: modo === "interno" ? item.unidadeBase : item.unidadeEmbalagemFornecedor,
      qtd: String(valorExibido(item) ?? ""),
    }));

    try {
      const imagem = gerarImagemCotacao(fornecedor, dadosImagem, legenda);
      const nomeArquivo = `cotacao-${fornecedor.toLowerCase().replace(/\s+/g, "-")}.png`;
      const resultado = await compartilharOuCopiarImagem(imagem, nomeArquivo, `Cotação ${fornecedor}`);
      setStatus(
        resultado === "compartilhado"
          ? "Compartilhado."
          : resultado === "copiado"
            ? "Imagem copiada. Abra a conversa no WhatsApp e cole (Cmd+V no Mac, Ctrl+V no Windows)."
            : "Esse navegador não copia/compartilha direto - baixei a imagem.",
      );
    } catch (err) {
      if (err instanceof CompartilharCancelado) {
        setStatus("");
      } else {
        setStatus("Não foi possível gerar a imagem da cotação. Tenta de novo.");
      }
    }
    setCompartilhando(false);
    setTimeout(() => setStatus(""), 6000);
  }

  return (
    <div className="rounded-lg border border-cinza-claro bg-branco">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cinza-claro bg-azul-noite px-4 py-2.5">
        <span className="truncate text-sm font-bold text-branco">{fornecedor}</span>
        <div className="flex items-center gap-3">
          <span className={`text-xs font-semibold ${bateuMinimo ? "text-cinza-claro" : "text-ambar"}`}>
            {formatMoeda(subtotal)}
            {pedidoMinimo !== null && ` de ${formatMoeda(pedidoMinimo)} mínimo`}
          </span>
          <button
            type="button"
            onClick={compartilhar}
            disabled={compartilhando}
            className="shrink-0 rounded-md bg-ambar px-2.5 py-1 text-[11px] font-bold text-azul-noite hover:bg-[#b07720] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {compartilhando ? "Gerando..." : "Compartilhar"}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-b border-cinza-claro px-4 py-2">
        <button
          type="button"
          onClick={() => setModo("interno")}
          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
            modo === "interno"
              ? "border-azul-noite bg-azul-noite text-branco"
              : "border-cinza-claro text-cinza-medio hover:border-azul-noite"
          }`}
        >
          Nome Interno
        </button>
        <button
          type="button"
          onClick={() => setModo("fornecedor")}
          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
            modo === "fornecedor"
              ? "border-azul-noite bg-azul-noite text-branco"
              : "border-cinza-claro text-cinza-medio hover:border-azul-noite"
          }`}
        >
          Nome Fornecedor
        </button>
      </div>

      {modo === "fornecedor" && linhas.some(itemIncompleto) && (
        <div className="border-b border-vermelho/30 bg-vermelho/5 px-4 py-2 text-xs text-vermelho">
          Tem item sem Nome de Compra, Und. Embalagem ou Qtd. Base/Embalagem cadastrados. Completa em{" "}
          <a href="/estoque/produtos/edicao" className="font-semibold underline">
            Produtos → Edição de Dados
          </a>{" "}
          antes de compartilhar.
        </div>
      )}

      <TabelaRolavel className="max-h-[50vh]" ariaLabel={`Cotação de ${fornecedor}`}>
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-off-white text-cinza-medio">
              <Th>{modo === "interno" ? "Item" : "Nome de Compra"}</Th>
              <Th>{modo === "interno" ? "Und" : "Embalagem"}</Th>
              <Th align="right">Qtd</Th>
              <Th>Alerta</Th>
              {ehSemFornecedor && <Th>Fornecedor</Th>}
            </tr>
          </thead>
          <tbody>
            {linhasNaTela.map((item) => {
              const emEdicao = editando[item.sku] !== undefined;
              const incompleto = modo === "fornecedor" && itemIncompleto(item);
              const qtdExibida = valorExibido(item);
              const precisa = valorAtual(item) > 0;
              const nomeExibido = modo === "interno" ? item.nome : item.nomeCompra || item.nome;
              const unidadeExibida = modo === "interno" ? item.unidadeBase : item.unidadeEmbalagemFornecedor;

              return (
                <tr
                  key={item.sku}
                  className={`border-t border-cinza-claro ${incompleto ? "bg-vermelho/5" : ""}`}
                >
                  <td className={`px-3 py-1.5 ${incompleto ? "text-vermelho" : "text-cinza"}`}>
                    {nomeExibido}
                    {incompleto && <span className="ml-1 text-[10px] font-bold">(cadastro incompleto)</span>}
                  </td>
                  <td className="px-3 py-1.5 text-cinza-medio">{unidadeExibida || "—"}</td>
                  <td className="px-3 py-1.5 text-right">
                    {incompleto ? (
                      <span className="text-xs font-semibold text-vermelho">sem embalagem</span>
                    ) : emEdicao ? (
                      <div className="flex items-center justify-end gap-1.5">
                        <input
                          type="text"
                          inputMode="decimal"
                          autoFocus
                          value={editando[item.sku]}
                          onChange={(e) =>
                            setEditando((ed) => ({ ...ed, [item.sku]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              confirmarEdicao(item);
                            }
                          }}
                          className="w-14 rounded border border-ambar px-1.5 py-1 text-right focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => confirmarEdicao(item)}
                          className="rounded bg-ambar px-2 py-1 text-[10px] font-bold text-azul-noite hover:bg-[#b07720]"
                        >
                          Confirmar
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-col items-end gap-0.5">
                        <div className="flex items-center justify-end gap-1.5">
                          {confirmando[item.sku] ? (
                            <span className="text-xs text-cinza-medio">salvando...</span>
                          ) : precisa ? (
                            <span className="font-bold tabular-nums text-ambar">
                              {formatarQuantidade(qtdExibida, modo === "interno" ? item.unidadeBase : "UN")}
                            </span>
                          ) : (
                            <span className="text-xs text-cinza-medio">não precisa comprar</span>
                          )}
                          {podeEditar && (
                            <button
                              type="button"
                              onClick={() => iniciarEdicao(item)}
                              className="rounded-md border border-cinza-claro px-2 py-1 text-[10px] font-semibold text-cinza-medio hover:bg-off-white"
                            >
                              {precisa ? "Editar" : "Adicionar"}
                            </button>
                          )}
                        </div>
                        {erroConfirmar[item.sku] && (
                          <span className="text-[10px] text-vermelho">{erroConfirmar[item.sku]}</span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-1.5">
                    {item.alerta && (
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${
                          item.alerta.startsWith("Comprar emergencial")
                            ? "bg-vermelho/10 text-vermelho"
                            : "bg-ambar/10 text-ambar"
                        }`}
                      >
                        {item.alerta}
                      </span>
                    )}
                  </td>
                  {ehSemFornecedor && (
                    <td className="px-3 py-1.5">
                      <CodigoSelect
                        value=""
                        placeholder={atribuindo[item.sku] ? "Salvando..." : "Escolher"}
                        opcoes={opcoesFornecedor}
                        onChange={(v) => atribuirFornecedor(item.sku, v)}
                        extra={{ label: "+ Adicionar fornecedor", onClick: () => setNovoFornecedorParaSku(item.sku) }}
                        className="w-32"
                      />
                      {erroAtribuir[item.sku] && (
                        <p className="mt-1 text-[10px] text-vermelho">{erroAtribuir[item.sku]}</p>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </TabelaRolavel>
      {opcoesAdicionar.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-cinza-claro px-4 py-2">
          <span className="text-xs text-cinza-medio">Quer cotar mais algum item com esse fornecedor?</span>
          <CodigoSelect
            value=""
            placeholder="+ Adicionar item"
            opcoes={opcoesAdicionar.map((i) => ({ codigo: i.sku, descricao: i.nome }))}
            onChange={adicionarItem}
            busca
            semResultado="Nenhum produto encontrado."
            className="w-64"
          />
        </div>
      )}
      {status && <div className="border-t border-cinza-claro px-4 py-2 text-xs text-cinza-medio">{status}</div>}
      {ehSemFornecedor && (
        <NovoFornecedorModal
          aberto={novoFornecedorParaSku !== null}
          onFechar={() => setNovoFornecedorParaSku(null)}
          onCriado={(novoFornecedor) => {
            setFornecedoresLocais((fs) => [...fs, novoFornecedor]);
            const sku = novoFornecedorParaSku;
            setNovoFornecedorParaSku(null);
            if (sku) atribuirFornecedor(sku, novoFornecedor.nomeFantasia || novoFornecedor.razaoSocial);
          }}
        />
      )}
    </div>
  );
}
