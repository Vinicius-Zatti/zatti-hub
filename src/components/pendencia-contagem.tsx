"use client";

import { useMemo, useState } from "react";
import type { ItemPendente, Produto } from "@/lib/types";
import {
  criarProdutoPendenciaAction,
  recusarPendenciaAction,
  sugerirSkuAction,
} from "@/app/(app)/estoque/produtos/actions";
import { GRUPO_OPCOES } from "@/lib/grupos";
import { skuParaGrupo } from "@/lib/skus/montar";
import { criarFilaSerial } from "@/lib/fila-serial";
import { CodigoSelect } from "@/components/codigo-select";
import { DicaCalculo } from "@/components/dica-calculo";
import { ModalFlutuante } from "@/components/modal-flutuante";
import { SeletorComBusca } from "@/components/financeiro-gerencial/seletor-com-busca";

const ERRO_CONEXAO = "Não foi possível falar com o servidor. Confira a conexão e tente de novo.";

// Uma sugestão de IA por vez na tela inteira, mesmo com vários cliques seguidos.
const filaSugestoes = criarFilaSerial();

const DICA_SKU =
  "O código sai sozinho pela metodologia M.E.G.A.: 3 letras do grupo + 3 letras do produto + número " +
  "(Pré-preparo: PRE + 6 letras, sem número). Trocou o grupo ou o nome, o sistema refaz o código e " +
  "usa o próximo número livre do grupo.";

/** Item contado como avulso (fora do cadastro) esperando a gestão decidir
 * (10/12/2026, pedido de Vinícius): virar produto com o nome corrigido,
 * ser juntado a um produto que já existe ou ser recusado. O SKU é do
 * sistema: muda sozinho com o grupo e com o nome. */
export function PendenciaContagem({ pendente, produtos }: { pendente: ItemPendente; produtos: Produto[] }) {
  const skusExistentes = useMemo(() => new Set(produtos.map((p) => p.sku)), [produtos]);
  const [nome, setNome] = useState(pendente.nome);
  const [grupo, setGrupo] = useState("");
  const [sku, setSku] = useState("");
  const [motivo, setMotivo] = useState<string | null>(null);
  const [avisoSku, setAvisoSku] = useState<string | null>(null);
  const [preco, setPreco] = useState("");
  const [estNecessario, setEstNecessario] = useState("");
  const [estMinimo, setEstMinimo] = useState("");
  const [posicao, setPosicao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [resolvido, setResolvido] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [recusando, setRecusando] = useState(false);

  function refazerSku(nomeAtual: string, grupoAtual: string, skuAtual: string) {
    if (!grupoAtual) return;
    const r = skuParaGrupo({ nome: nomeAtual, grupo: grupoAtual, skuAtual, skusExistentes });
    setSku(r.sku);
    setAvisoSku(r.avisoColisao);
  }

  function trocarGrupo(novo: string) {
    setGrupo(novo);
    setMotivo(null);
    refazerSku(nome, novo, sku);
  }

  function trocarNome(novo: string) {
    setNome(novo);
    // Nome novo, letras novas: o SKU da sugestão anterior não vale mais.
    refazerSku(novo, grupo, "");
  }

  function sugerir() {
    setErro(null);
    setPending(true);
    filaSugestoes(() => sugerirSkuAction(nome))
      .catch(() => ({ erro: ERRO_CONEXAO }))
      .then((r) => {
        setPending(false);
        if ("erro" in r) {
          setErro(r.erro);
          return;
        }
        setSku(r.sku);
        setGrupo(r.grupo);
        setMotivo(r.motivo);
        setAvisoSku(null);
      });
  }

  function salvar() {
    if (!nome.trim()) {
      setErro("Escreva o nome do produto antes de salvar.");
      return;
    }
    if (!grupo || !sku.trim()) {
      setErro("Escolha o grupo antes de salvar (ou use \"Sugerir o grupo\").");
      return;
    }
    setErro(null);
    setPending(true);
    const nomeFinal = nome.trim();
    criarProdutoPendenciaAction(
      {
        sku: sku.toUpperCase().trim(),
        posicao: posicao ? Number(posicao) : null,
        grupo,
        nome: nomeFinal,
        unidadeBase: pendente.unidadeBase,
        precoUnitario: preco ? Number(preco.replace(",", ".")) : null,
        estoqueNecessarioSemana: estNecessario ? Number(estNecessario.replace(",", ".")) : null,
        estoqueMinimo: estMinimo ? Number(estMinimo.replace(",", ".")) : null,
        nomeCompra: nomeFinal,
        unidadeEmbalagemFornecedor: "",
        qtdUnidadeBasePorEmbalagem: null,
        precoFornecedor: null,
        fornecedor1: "",
        fornecedor2: "",
        fornecedor3: "",
        fornecedor4: "",
        observacoes: "",
        ativo: true,
        revenda: false,
      },
      pendente.nome,
    )
      .catch(() => ({ erro: ERRO_CONEXAO }))
      .then((r) => {
        setPending(false);
        if ("erro" in r) {
          setErro(r.erro);
          return;
        }
        setAviso(r.aviso ?? null);
        setResolvido(`${nomeFinal} cadastrado como ${sku}.`);
      });
  }

  if (resolvido) {
    return (
      <div className="rounded-lg border border-verde/40 bg-verde/5 px-4 py-3 text-sm text-verde">
        {resolvido}
        {aviso && <div className="mt-1 text-ambar">{aviso}</div>}
      </div>
    );
  }

  const nomeMudou = nome.trim().toLowerCase() !== pendente.nome.trim().toLowerCase();

  return (
    <div className="rounded-lg border border-ambar/60 bg-ambar/5 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-semibold text-cinza">Contado como &quot;{pendente.nome}&quot;</div>
          <div className="text-xs text-cinza-medio">
            {pendente.unidadeBase} · última contagem {pendente.ultimaContagem}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={sugerir}
            disabled={pending || !nome.trim()}
            className="rounded-md border border-ambar px-3 py-1.5 text-xs font-semibold text-ambar hover:bg-ambar/10 disabled:opacity-40"
          >
            {pending ? "Pensando..." : "Sugerir o grupo"}
          </button>
          <button
            type="button"
            onClick={() => setRecusando(true)}
            disabled={pending}
            title="Para item escrito errado de um produto que já existe, ou lançado por engano"
            className="rounded-md border border-cinza-claro px-3 py-1.5 text-xs font-semibold text-cinza hover:bg-branco disabled:opacity-40"
          >
            Recusar
          </button>
        </div>
      </div>
      {motivo && <p className="mt-2 text-xs text-cinza-medio">{motivo}</p>}
      <div className="mt-3">
        <label className="text-[10px] font-semibold text-cinza-medio">Nome do produto</label>
        <input
          value={nome}
          onChange={(e) => trocarNome(e.target.value)}
          className="mt-0.5 w-full rounded border border-cinza-claro bg-branco px-1.5 py-1.5 text-sm"
        />
        {nomeMudou && nome.trim() && (
          <p className="mt-1 text-xs text-cinza-medio">
            Entra no cadastro como &quot;{nome.trim()}&quot;. O que foi contado como &quot;{pendente.nome}&quot; passa a
            usar esse nome.
          </p>
        )}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6">
        <div>
          <label className="text-[10px] font-semibold text-cinza-medio">Grupo</label>
          <CodigoSelect value={grupo} opcoes={GRUPO_OPCOES} onChange={trocarGrupo} className="mt-0.5" />
        </div>
        <div>
          <label className="flex items-center gap-1 text-[10px] font-semibold text-cinza-medio">
            SKU (automático) <DicaCalculo rotulo="Como o SKU é gerado" texto={DICA_SKU} />
          </label>
          <input
            value={sku}
            placeholder="sai com o grupo"
            onChange={(e) => setSku(e.target.value.toUpperCase())}
            className="mt-0.5 w-full rounded border border-cinza-claro px-1.5 py-1.5 font-mono text-sm"
          />
        </div>
        <CampoTexto label="Preço" valor={preco} onChange={setPreco} decimal />
        <CampoTexto label="Estoque p/ semana" valor={estNecessario} onChange={setEstNecessario} decimal />
        <CampoTexto label="Estoque mínimo" valor={estMinimo} onChange={setEstMinimo} decimal />
        <CampoTexto label="Posição" valor={posicao} onChange={setPosicao} />
      </div>
      {avisoSku && <p className="mt-2 text-xs text-ambar">{avisoSku}</p>}
      {erro && <p className="mt-2 text-xs text-vermelho">{erro}</p>}
      <button
        type="button"
        onClick={salvar}
        disabled={pending}
        className="mt-3 rounded-md bg-azul-noite px-4 py-2 text-xs font-bold text-branco hover:bg-azul-petroleo disabled:opacity-50"
      >
        {pending ? "Salvando..." : "Salvar como produto"}
      </button>
      <RecusarPendencia
        aberto={recusando}
        pendente={pendente}
        produtos={produtos}
        onFechar={() => setRecusando(false)}
        onResolvido={(texto) => {
          setRecusando(false);
          setResolvido(texto);
        }}
      />
    </div>
  );
}

function CampoTexto({
  label,
  valor,
  onChange,
  decimal = false,
}: {
  label: string;
  valor: string;
  onChange: (v: string) => void;
  decimal?: boolean;
}) {
  return (
    <div>
      <label className="text-[10px] font-semibold text-cinza-medio">{label}</label>
      <input
        type="text"
        inputMode={decimal ? "decimal" : "numeric"}
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        className="mt-0.5 w-full rounded border border-cinza-claro px-1.5 py-1.5 text-sm"
      />
    </div>
  );
}

function RecusarPendencia({
  aberto,
  pendente,
  produtos,
  onFechar,
  onResolvido,
}: {
  aberto: boolean;
  pendente: ItemPendente;
  produtos: Produto[];
  onFechar: () => void;
  onResolvido: (texto: string) => void;
}) {
  const [destino, setDestino] = useState("");
  const [confirmarApagar, setConfirmarApagar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const opcoes = useMemo(
    () =>
      produtos
        .map((p) => ({ id: p.sku, label: `${p.nome} (${p.unidadeBase})` }))
        .sort((a, b) => a.label.localeCompare(b.label, "pt-BR")),
    [produtos],
  );
  const produtoDestino = produtos.find((p) => p.sku === destino);
  const unidadeDiferente =
    produtoDestino !== undefined &&
    produtoDestino.unidadeBase.trim().toUpperCase() !== pendente.unidadeBase.trim().toUpperCase();

  function executar(acao: "juntar" | "excluir") {
    setErro(null);
    setPending(true);
    const pedido =
      acao === "juntar"
        ? { acao: "juntar" as const, nome: pendente.nome, skuDestino: destino }
        : { acao: "excluir" as const, nome: pendente.nome };
    recusarPendenciaAction(pedido)
      .catch(() => ({ erro: ERRO_CONEXAO }))
      .then((r) => {
        setPending(false);
        if ("erro" in r) {
          setErro(r.erro);
          return;
        }
        onResolvido(
          acao === "juntar"
            ? `"${pendente.nome}" recusado: o que foi contado foi para "${produtoDestino?.nome ?? destino}".`
            : `"${pendente.nome}" recusado e apagado da contagem.`,
        );
      });
  }

  return (
    <ModalFlutuante aberto={aberto} onFechar={onFechar}>
      <h2 className="font-display text-xl font-bold text-azul-noite">Recusar &quot;{pendente.nome}&quot;</h2>
      <p className="mt-1 text-xs text-cinza-medio">
        Contado em {pendente.unidadeBase}, última contagem {pendente.ultimaContagem}. Escolha o que aconteceu.
      </p>

      <div className="mt-4 rounded-lg border border-cinza-claro bg-branco p-3">
        <div className="text-sm font-semibold text-azul-noite">É um produto que já está cadastrado</div>
        <p className="mt-0.5 text-xs text-cinza-medio">
          Exemplo: escreveram &quot;ovvo&quot; e o produto é &quot;ovo&quot;. O que foi contado passa para o produto
          escolhido, em todas as contagens, e o item sai daqui. Se o produto já foi contado no mesmo dia e setor,
          as quantidades somam.
        </p>
        <SeletorComBusca
          value={destino}
          opcoes={opcoes}
          onChange={setDestino}
          placeholder="Buscar o produto certo..."
          className="mt-2"
        />
        {unidadeDiferente && (
          <p className="mt-2 text-xs text-vermelho">
            Foi contado em {pendente.unidadeBase} e o produto é em {produtoDestino?.unidadeBase}: a quantidade não pode
            ir direto. Corrija a quantidade na Conferência da contagem ou recuse e apague.
          </p>
        )}
        <button
          type="button"
          onClick={() => executar("juntar")}
          disabled={pending || !destino || unidadeDiferente}
          className="mt-3 rounded-md bg-azul-noite px-4 py-2 text-xs font-bold text-branco hover:bg-azul-petroleo disabled:opacity-50"
        >
          {pending ? "Enviando..." : "Mandar a contagem para este produto"}
        </button>
      </div>

      <div className="mt-3 rounded-lg border border-cinza-claro bg-branco p-3">
        <div className="text-sm font-semibold text-azul-noite">Foi lançado por engano</div>
        <p className="mt-0.5 text-xs text-cinza-medio">
          Apaga &quot;{pendente.nome}&quot; das contagens em que ele aparece. A quantidade contada some e não dá para
          desfazer.
        </p>
        {confirmarApagar ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => executar("excluir")}
              disabled={pending}
              className="rounded-md bg-vermelho px-4 py-2 text-xs font-bold text-branco hover:opacity-90 disabled:opacity-50"
            >
              {pending ? "Apagando..." : "Sim, apagar da contagem"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmarApagar(false)}
              disabled={pending}
              className="rounded-md border border-cinza-claro px-4 py-2 text-xs font-semibold text-cinza"
            >
              Voltar
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmarApagar(true)}
            disabled={pending}
            className="mt-3 rounded-md border border-vermelho px-4 py-2 text-xs font-bold text-vermelho hover:bg-vermelho/5 disabled:opacity-50"
          >
            Recusar e apagar da contagem
          </button>
        )}
      </div>
      {erro && <p className="mt-3 text-xs text-vermelho">{erro}</p>}
    </ModalFlutuante>
  );
}
