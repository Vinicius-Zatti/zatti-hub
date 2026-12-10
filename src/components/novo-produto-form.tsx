"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  criarProdutoAction,
  criarProdutoPelaFichaAction,
  skuParaGrupoAction,
  sugerirSkuAction,
  sugerirSkuPelaFichaAction,
} from "@/app/(app)/estoque/produtos/actions";
import { CampoNumero } from "@/components/campo-numero";
import { DicaCalculo } from "@/components/dica-calculo";
import { GRUPO_OPCOES } from "@/lib/grupos";
import { grupoEntraEmFicha } from "@/lib/cadastro-rapido";
import type { Produto } from "@/lib/types";

// Chamada que nem chega a responder (rede, servidor fora do ar). Sem o catch,
// a falha dentro da transição derrubava a tela inteira no cartão de erro.
const ERRO_CONEXAO = "Não foi possível falar com o servidor. Confira a conexão e tente de novo.";

export function NovoProdutoForm({
  nomeInicial,
  unidadeInicial,
  avisoNomeInicial = "Preenchido a partir de um item contado como avulso.",
  pelaFicha = false,
  restrito = false,
  onSalvo,
  onCancelar,
}: {
  nomeInicial?: string;
  unidadeInicial?: string;
  /** Frase abaixo do título quando o nome já vem preenchido - cada tela que
   * abre o cadastro rápido diz de onde veio o nome. */
  avisoNomeInicial?: string;
  /** "+ Novo insumo" dentro da ficha técnica (29/10/2026): grava pela action da ficha, que aceita
   * quem edita a ficha (inclusive o chef) mesmo sem "editar" em Cadastros. */
  pelaFicha?: boolean;
  /** Com `pelaFicha`, quem não tem "editar" em Cadastros (30/10/2026): só grupos que entram em
   * ficha e sem estoque mínimo nem estoque necessário da semana. O servidor e o banco repetem. */
  restrito?: boolean;
  /** Quando informado, o form vira "in-place" (usado dentro de uma janela sobreposta) -
   * em vez de navegar pra `/estoque/produtos`, avisa o componente pai que salvou. */
  onSalvo?: (produto: Produto) => void;
  onCancelar?: () => void;
}) {
  const router = useRouter();
  const soFicha = pelaFicha && restrito;
  const gruposDoForm = soFicha ? GRUPO_OPCOES.filter(({ codigo }) => grupoEntraEmFicha(codigo)) : GRUPO_OPCOES;
  const [grupo, setGrupo] = useState("");
  const [nome, setNome] = useState(nomeInicial ?? "");
  const [sku, setSku] = useState("");
  const [motivo, setMotivo] = useState<string | null>(null);
  const [erroSugestao, setErroSugestao] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [sugerindo, startTransitionSugestao] = useTransition();
  const [salvando, startTransitionSalvar] = useTransition();

  function sugerirSku() {
    setErroSugestao(null);
    setMotivo(null);
    startTransitionSugestao(async () => {
      let r: Awaited<ReturnType<typeof sugerirSkuAction>>;
      try {
        r = await (pelaFicha ? sugerirSkuPelaFichaAction : sugerirSkuAction)(nome);
      } catch {
        r = { erro: ERRO_CONEXAO };
      }
      if ("erro" in r) {
        setErroSugestao(r.erro);
        return;
      }
      setSku(r.sku);
      setGrupo(r.grupo);
      setMotivo(r.motivo);
    });
  }

  /** Trocou o grupo: o sistema refaz o SKU pelo grupo novo (próximo número
   * livre do cadastro). Sem nome ainda não há letras para montar. */
  const pedidoSkuRef = useRef(0);
  function trocarGrupo(novo: string) {
    setGrupo(novo);
    setMotivo(null);
    if (!nome.trim()) return;
    // Só a resposta da última troca vale (trocas seguidas não se atropelam).
    const pedido = ++pedidoSkuRef.current;
    skuParaGrupoAction(nome, novo, sku)
      .catch(() => ({ erro: ERRO_CONEXAO }))
      .then((r) => {
        if (pedido !== pedidoSkuRef.current) return;
        if ("erro" in r) {
          setErroSugestao(r.erro);
          return;
        }
        setSku(r.sku);
        setErroSugestao(r.aviso);
      });
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro(null);
    const dados = new FormData(e.currentTarget);
    startTransitionSalvar(async () => {
      let resultado: Awaited<ReturnType<typeof criarProdutoAction>>;
      try {
        resultado = await (pelaFicha ? criarProdutoPelaFichaAction : criarProdutoAction)(dados);
      } catch {
        resultado = { ok: false, mensagem: ERRO_CONEXAO };
      }
      if (!resultado.ok) {
        setErro(resultado.mensagem);
        return;
      }
      if (onSalvo) {
        onSalvo(resultado.produto);
      } else {
        router.push("/estoque/produtos");
        router.refresh();
      }
    });
  }

  return (
    <div>
      <h1 data-titulo-proprio className="font-display text-2xl font-bold text-azul-noite">Novo produto</h1>
      {nomeInicial && (
        <p className="mt-1 text-xs text-cinza-medio">{avisoNomeInicial}</p>
      )}
      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3">
        <div>
          <label className="text-xs font-semibold text-cinza-medio">Nome (contagem)</label>
          <div className="mt-1 flex gap-2">
            <input
              name="nome"
              required
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              className="min-w-0 flex-1 rounded-md border border-cinza-claro px-3 py-2 text-sm focus:border-ambar focus:outline-none"
            />
            <button
              type="button"
              onClick={sugerirSku}
              disabled={sugerindo || !nome.trim()}
              className="shrink-0 rounded-md border border-ambar px-3 py-2 text-xs font-semibold text-ambar hover:bg-ambar/10 disabled:opacity-40"
            >
              {sugerindo ? "Pensando..." : "Sugerir grupo + SKU"}
            </button>
          </div>
          {motivo && <p className="mt-1 text-xs text-cinza-medio">{motivo}</p>}
          {erroSugestao && <p className="mt-1 text-xs text-vermelho">{erroSugestao}</p>}
        </div>

        <div>
          <label className="text-xs font-semibold text-cinza-medio">Grupo</label>
          <select
            name="grupo"
            required
            value={grupo}
            onChange={(e) => trocarGrupo(e.target.value)}
            className="mt-1 w-full rounded-md border border-cinza-claro px-3 py-2 text-sm"
          >
            <option value="" disabled>
              {grupo ? grupo : "Use \"Sugerir\" ou escolha na mão"}
            </option>
            {/* Lê de GRUPO_OPCOES em vez de repetir a lista aqui: essa cópia
                existia e ficou pra trás quando PRE entrou no padrão, então o
                grupo existia no cadastro mas não dava pra escolher na tela. */}
            {gruposDoForm.map(({ codigo, descricao }) => (
              <option key={codigo} value={codigo}>
                {codigo} — {descricao}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="flex items-center gap-1 text-xs font-semibold text-cinza-medio">
            SKU (automático)
            <DicaCalculo
              rotulo="Como o SKU é gerado"
              texto="O código sai sozinho pela metodologia M.E.G.A.: 3 letras do grupo + 3 letras do produto + número (Pré-preparo: PRE + 6 letras, sem número). Trocou o grupo, o sistema refaz o código e usa o próximo número livre do grupo."
            />
          </label>
          <input
            name="sku"
            required
            placeholder="Ex: MERPBA001"
            value={sku}
            onChange={(e) => setSku(e.target.value.toUpperCase())}
            className="mt-1 w-full rounded-md border border-cinza-claro px-3 py-2 font-mono text-sm focus:border-ambar focus:outline-none"
          />
        </div>

        <Campo label="Nome de compra" name="nomeCompra" />
        <Campo label="Unidade base (KG / LT / UN)" name="unidadeBase" defaultValue={unidadeInicial || "UN"} />
        <CampoDecimal label="Preço unitário" name="precoUnitario" />
        {soFicha ? (
          <p className="text-xs text-cinza-medio">
            Estoque mínimo e estoque necessário da semana ficam em Cadastros, com a gestão.
          </p>
        ) : (
          <>
            <CampoDecimal label="Estoque necessário da semana" name="estoqueNecessarioSemana" />
            <CampoDecimal label="Estoque mínimo" name="estoqueMinimo" />
          </>
        )}
        <Campo
          label="Posição (ordem física de contagem)"
          name="posicao"
          type="number"
          step="1"
          placeholder="Opcional"
        />
        <div>
          <label className="text-xs font-semibold text-cinza-medio">Observações</label>
          <textarea
            name="observacoes"
            rows={2}
            className="mt-1 w-full rounded-md border border-cinza-claro px-3 py-2 text-sm"
          />
        </div>

        {erro && <p className="text-sm text-vermelho">{erro}</p>}

        <div className="mt-2 flex gap-2">
          {onCancelar && (
            <button
              type="button"
              onClick={onCancelar}
              disabled={salvando}
              className="rounded-md border border-cinza-claro px-4 py-2.5 text-sm font-semibold text-cinza-medio disabled:opacity-50"
            >
              Cancelar
            </button>
          )}
          <button
            type="submit"
            disabled={salvando}
            className="flex-1 rounded-md bg-azul-noite px-4 py-2.5 text-sm font-semibold text-branco hover:bg-azul-petroleo disabled:opacity-50"
          >
            {salvando ? "Salvando..." : "Salvar produto"}
          </button>
        </div>
      </form>
    </div>
  );
}

function Campo({
  label,
  name,
  ...rest
}: { label: string; name: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label className="text-xs font-semibold text-cinza-medio">{label}</label>
      <input
        name={name}
        {...rest}
        className="mt-1 w-full rounded-md border border-cinza-claro px-3 py-2 text-sm focus:border-ambar focus:outline-none"
      />
    </div>
  );
}

/** Campo decimal em pt-BR (aceita "3,50", mostra "3,50" fora de foco). O
 * `<input type="number">` antigo exibia "3.50" e recusava vírgula no
 * celular. O hidden manda pro servidor o mesmo formato de antes ("3.5"), então
 * o que é gravado não muda. */
function CampoDecimal({ label, name }: { label: string; name: string }) {
  const [valor, setValor] = useState<number | null>(null);
  return (
    <label className="flex flex-col text-xs font-semibold text-cinza-medio">
      {label}
      <CampoNumero value={valor} onChange={setValor} className="mt-1 h-[38px] w-full text-sm font-normal text-cinza" />
      <input type="hidden" name={name} value={valor === null ? "" : String(valor)} />
    </label>
  );
}
