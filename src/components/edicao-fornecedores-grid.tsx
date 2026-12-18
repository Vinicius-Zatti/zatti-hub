"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Fornecedor } from "@/lib/types";
import { fornecedorIncompleto } from "@/lib/fornecedor";
import { salvarFornecedorAction, salvarFornecedoresAction } from "@/app/(app)/estoque/fornecedores/actions";
import { StatCard } from "@/components/stat-card";
import { CampoNumero } from "@/components/campo-numero";
import { Th } from "@/components/tabela";
import { GRUPO_OPCOES } from "@/lib/grupos";
import { useTabelaExpansivel } from "@/components/use-tabela-expansivel";
import { useArrastarParaRolar } from "@/components/use-arrastar-para-rolar";
import { ControlesTabela } from "@/components/tabela-rolavel";
import { AvisoErroSalvar } from "@/components/aviso-erro-salvar";
import { DicaVirarCelular } from "@/components/dica-virar-celular";
import { useGuardaEdicao } from "@/components/guarda-edicao";
import { NovoFornecedorModal } from "@/components/novo-fornecedor-modal";
import { normalizarBusca } from "@/lib/busca";

const VAZIO_CLASSE = "border-ambar bg-ambar/10";
const NORMAL_CLASSE = "border-cinza-claro bg-branco";

type StatusLinha = { tipo: "salvando" | "ok" | "erro"; msg?: string } | undefined;

export function EdicaoFornecedoresGrid({ fornecedores }: { fornecedores: Fornecedor[] }) {
  const [busca, setBusca] = useState("");
  const [somenteIncompletos, setSomenteIncompletos] = useState(false);
  const [filtroGrupos, setFiltroGrupos] = useState<string[]>([]);

  function alternarFiltroGrupo(codigo: string) {
    setFiltroGrupos((g) => (g.includes(codigo) ? g.filter((c) => c !== codigo) : [...g, codigo]));
  }

  const [baseline, setBaseline] = useState<Record<string, Fornecedor>>(() =>
    Object.fromEntries(fornecedores.map((f) => [f.codigo, f]))
  );
  const [estado, setEstado] = useState<Record<string, Fornecedor>>(() =>
    Object.fromEntries(fornecedores.map((f) => [f.codigo, f]))
  );
  const [statusPorCodigo, setStatusPorCodigo] = useState<Record<string, StatusLinha>>({});
  const [salvandoTodos, setSalvandoTodos] = useState(false);

  // Cópia local pra poder inserir um fornecedor criado na hora (modal "+
  // Novo Fornecedor") sem esperar o Server Component recarregar.
  const [fornecedoresLocais, setFornecedoresLocais] = useState<Fornecedor[]>(fornecedores);
  const [novoFornecedorAberto, setNovoFornecedorAberto] = useState(false);

  const alterados = useMemo(
    () => Object.keys(estado).filter((cod) => JSON.stringify(estado[cod]) !== JSON.stringify(baseline[cod])),
    [estado, baseline]
  );

  const incompletos = useMemo(
    () => fornecedoresLocais.filter((f) => fornecedorIncompleto(estado[f.codigo] ?? f)),
    [fornecedoresLocais, estado]
  );

  // Ref sempre com a versão mais nova de `salvarTodos` (redefinida a cada
  // render, closando sobre o `estado` atual) - o aviso de sair guarda essa
  // ref, não a função direto, senão "Salvar e sair" clicado bem depois do
  // aviso abrir salvaria um estado velho.
  const salvarTodosRef = useRef<() => Promise<boolean>>(async () => true);

  const campo = useCallback(<K extends keyof Fornecedor>(codigo: string, key: K, value: Fornecedor[K]) => {
    setEstado((e) => ({ ...e, [codigo]: { ...e[codigo], [key]: value } }));
    setStatusPorCodigo((s) => ({ ...s, [codigo]: undefined }));
  }, []);

  const salvarUm = useCallback(
    async (codigo: string) => {
      setStatusPorCodigo((s) => ({ ...s, [codigo]: { tipo: "salvando" } }));
      const r = await salvarFornecedorAction(estado[codigo]);
      if ("erro" in r) {
        setStatusPorCodigo((s) => ({ ...s, [codigo]: { tipo: "erro", msg: r.erro } }));
        return false;
      }
      setBaseline((b) => ({ ...b, [codigo]: estado[codigo] }));
      setStatusPorCodigo((s) => ({ ...s, [codigo]: { tipo: "ok" } }));
      return true;
    },
    [estado]
  );

  async function salvarTodos(): Promise<boolean> {
    const codigos = alterados;
    if (codigos.length === 0) return true;
    setSalvandoTodos(true);
    setStatusPorCodigo((s) => {
      const novo = { ...s };
      for (const codigo of codigos) novo[codigo] = { tipo: "salvando" };
      return novo;
    });
    const r = await salvarFornecedoresAction(codigos.map((codigo) => estado[codigo]));
    setSalvandoTodos(false);
    if ("erro" in r) {
      setStatusPorCodigo((s) => {
        const novo = { ...s };
        for (const codigo of codigos) novo[codigo] = { tipo: "erro", msg: r.erro };
        return novo;
      });
      return false;
    }
    setBaseline((b) => {
      const novo = { ...b };
      for (const codigo of codigos) novo[codigo] = estado[codigo];
      return novo;
    });
    setStatusPorCodigo((s) => {
      const novo = { ...s };
      for (const codigo of codigos) novo[codigo] = { tipo: "ok" };
      return novo;
    });
    return true;
  }
  useEffect(() => {
    salvarTodosRef.current = salvarTodos;
  });

  const filtrados = useMemo(() => {
    const termo = normalizarBusca(busca);
    return fornecedoresLocais.filter((f) => {
      const atual = estado[f.codigo] ?? f;
      if (
        termo &&
        !normalizarBusca(atual.nomeFantasia).includes(termo) &&
        !normalizarBusca(atual.nomeVendedor).includes(termo)
      ) {
        return false;
      }
      if (somenteIncompletos && !fornecedorIncompleto(atual)) return false;
      if (filtroGrupos.length > 0 && !filtroGrupos.some((g) => atual.grupos.includes(g))) return false;
      return true;
    });
  }, [fornecedoresLocais, estado, busca, somenteIncompletos, filtroGrupos]);

  const { expandido, alternar } = useTabelaExpansivel();
  const { scrollRef, handlers, arrastando } = useArrastarParaRolar<HTMLDivElement>();

  const { ativar: ativarGuarda, desativar: desativarGuarda } = useGuardaEdicao();
  useEffect(() => {
    if (alterados.length > 0) {
      ativarGuarda(
        "Você editou fornecedores que ainda não foram salvos. Se sair agora, essas alterações se perdem.",
        () => salvarTodosRef.current(),
      );
    } else {
      desativarGuarda();
    }
  }, [alterados.length, ativarGuarda, desativarGuarda]);
  useEffect(() => () => desativarGuarda(), [desativarGuarda]);

  return (
    // `data-tabela-larga`: com o celular deitado o shell solta cabeçalho e barra inferior.
    <div data-tabela-larga>
      <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard label="Fornecedores cadastrados" value={String(fornecedoresLocais.length)} />
        <button
          type="button"
          onClick={() => setSomenteIncompletos((v) => !v)}
          className={`text-left ${somenteIncompletos ? "rounded-lg ring-2 ring-ambar" : ""}`}
        >
          <StatCard
            label={
              somenteIncompletos
                ? "Cadastro incompleto (filtrando - clique p/ ver todos)"
                : "Cadastro incompleto (clique p/ filtrar)"
            }
            value={String(incompletos.length)}
            tone={incompletos.length > 0 ? "alerta" : "neutral"}
          />
        </button>
      </div>

      {/* Tela cheia com o celular deitado: borda e espaço menores, como em `TabelaRolavel`,
          e sem o título e a explicação, que comiam um terço da altura. */}
      <div className={expandido ? "fixed inset-0 z-40 flex flex-col gap-2 bg-branco p-3 deitado:gap-1 deitado:p-2" : ""}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className={`font-display text-xl font-bold text-azul-noite ${expandido ? "deitado:hidden" : ""}`}>
            Cadastro completo ({filtrados.length}
            {filtrados.length !== fornecedoresLocais.length ? ` de ${fornecedoresLocais.length}` : ""})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="Buscar por nome fantasia ou vendedor..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="w-full max-w-xs rounded-md border border-cinza-claro bg-branco px-3 py-1.5 text-sm focus:border-ambar focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setNovoFornecedorAberto(true)}
              className="shrink-0 rounded-md border border-cinza-claro bg-branco px-3 py-1.5 text-sm font-semibold text-azul-noite hover:bg-off-white"
            >
              + Novo Fornecedor
            </button>
            <button
              type="button"
              onClick={salvarTodos}
              disabled={alterados.length === 0 || salvandoTodos}
              className="shrink-0 rounded-md bg-azul-noite px-4 py-1.5 text-sm font-bold text-branco hover:bg-azul-petroleo disabled:opacity-40"
            >
              {salvandoTodos ? "Salvando..." : `Salvar todos (${alterados.length})`}
            </button>
            <ControlesTabela scrollRef={scrollRef} expandido={expandido} onAlternarExpandir={alternar} />
          </div>
        </div>
        <AvisoErroSalvar status={statusPorCodigo} rotulo={(codigo) => estado[codigo]?.nomeFantasia || codigo} />
        <p className={`text-xs text-cinza-medio ${expandido ? "deitado:hidden" : ""}`}>
          Células em destaque estão vazias e são obrigatórias (Nome Fantasia, Vendedor, WhatsApp).
        </p>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setFiltroGrupos([])}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${
              filtroGrupos.length === 0
                ? "border-azul-noite bg-azul-noite text-branco"
                : "border-cinza-claro text-cinza-medio hover:border-azul-noite"
            }`}
          >
            Todos
          </button>
          {GRUPO_OPCOES.map((g) => (
            <button
              key={g.codigo}
              type="button"
              onClick={() => alternarFiltroGrupo(g.codigo)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                filtroGrupos.includes(g.codigo)
                  ? "border-ambar bg-ambar/10 text-ambar"
                  : "border-cinza-claro text-cinza-medio hover:border-ambar"
              }`}
            >
              {g.descricao}
            </button>
          ))}
        </div>

        {!expandido && <DicaVirarCelular />}
        <div
          ref={scrollRef}
          {...handlers}
          className={`${expandido ? "min-h-0 flex-1" : "max-h-[70vh] group-has-[[data-tabela-larga]]/app:deitado:max-h-[calc(100dvh-4rem)]"} overflow-auto rounded-lg border border-cinza-claro bg-branco ${arrastando ? "cursor-grabbing select-none" : "cursor-grab"}`}
        >
        <table className="w-full min-w-[1600px] text-xs">
          <thead>
            <tr className="bg-azul-petroleo text-branco">
              <Th>Código</Th>
              <Th>Razão Social</Th>
              <Th fixo>Nome Fantasia</Th>
              <Th>Grupos</Th>
              <Th>Vendedor</Th>
              <Th>WhatsApp</Th>
              <Th>Condições Pagamento</Th>
              <Th>Prazo Boleto</Th>
              <Th align="right">Limite Crédito</Th>
              <Th align="right">Pedido Mínimo</Th>
              <Th>Dias de Entrega</Th>
              <Th>Observações</Th>
              <Th></Th>
            </tr>
          </thead>
          <tbody>
            {filtrados.map((f) => (
              <LinhaFornecedor
                key={f.codigo}
                codigo={f.codigo}
                editado={estado[f.codigo]}
                mudou={JSON.stringify(estado[f.codigo]) !== JSON.stringify(baseline[f.codigo])}
                status={statusPorCodigo[f.codigo]}
                onChange={campo}
                onSalvar={salvarUm}
              />
            ))}
            {filtrados.length === 0 && (
              <tr>
                <td colSpan={13} className="px-3 py-8 text-center text-cinza-medio">
                  Nenhum fornecedor encontrado com esse filtro.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      </div>
      <NovoFornecedorModal
        aberto={novoFornecedorAberto}
        onFechar={() => setNovoFornecedorAberto(false)}
        onCriado={(fornecedor) => {
          setFornecedoresLocais((fs) => [...fs, fornecedor]);
          setBaseline((b) => ({ ...b, [fornecedor.codigo]: fornecedor }));
          setEstado((e) => ({ ...e, [fornecedor.codigo]: fornecedor }));
          setNovoFornecedorAberto(false);
        }}
      />
    </div>
  );
}

const LinhaFornecedor = ({
  codigo,
  editado,
  mudou,
  status,
  onChange,
  onSalvar,
}: {
  codigo: string;
  editado: Fornecedor;
  mudou: boolean;
  status: StatusLinha;
  onChange: <K extends keyof Fornecedor>(codigo: string, key: K, value: Fornecedor[K]) => void;
  onSalvar: (codigo: string) => void;
}) => {
  const pending = status?.tipo === "salvando";

  function campo<K extends keyof Fornecedor>(key: K, value: Fornecedor[K]) {
    onChange(codigo, key, value);
  }

  return (
    <tr className="border-t border-cinza-claro">
      <td className="px-2 py-1.5 font-mono text-cinza-medio">{codigo}</td>
      <td className="px-2 py-1.5">
        <input
          value={editado.razaoSocial}
          onChange={(e) => campo("razaoSocial", e.target.value)}
          className="w-36 rounded border border-cinza-claro px-1.5 py-1"
        />
      </td>
      <td className="sticky left-0 z-10 bg-branco px-2 py-1.5">
        <input
          value={editado.nomeFantasia}
          onChange={(e) => campo("nomeFantasia", e.target.value)}
          className={`w-36 rounded border px-1.5 py-1 ${!editado.nomeFantasia.trim() ? VAZIO_CLASSE : NORMAL_CLASSE}`}
        />
      </td>
      <td className="px-2 py-1.5">
        <div className="flex w-40 flex-wrap gap-1">
          {GRUPO_OPCOES.map((g) => {
            const ativo = editado.grupos.includes(g.codigo);
            return (
              <button
                key={g.codigo}
                type="button"
                title={g.descricao}
                onClick={() =>
                  campo(
                    "grupos",
                    ativo ? editado.grupos.filter((c) => c !== g.codigo) : [...editado.grupos, g.codigo]
                  )
                }
                className={`rounded px-1 py-0.5 font-mono text-[9px] font-bold ${
                  ativo ? "bg-ambar text-branco" : "bg-off-white text-cinza-medio hover:bg-cinza-claro"
                }`}
              >
                {g.codigo}
              </button>
            );
          })}
        </div>
      </td>
      <td className="px-2 py-1.5">
        <input
          value={editado.nomeVendedor}
          onChange={(e) => campo("nomeVendedor", e.target.value)}
          className={`w-32 rounded border px-1.5 py-1 ${!editado.nomeVendedor.trim() ? VAZIO_CLASSE : NORMAL_CLASSE}`}
        />
      </td>
      <td className="px-2 py-1.5">
        <input
          value={editado.whatsapp}
          onChange={(e) => campo("whatsapp", e.target.value)}
          className={`w-32 rounded border px-1.5 py-1 ${!editado.whatsapp.trim() ? VAZIO_CLASSE : NORMAL_CLASSE}`}
        />
      </td>
      <td className="px-2 py-1.5">
        <input
          value={editado.condicoesPagamento}
          onChange={(e) => campo("condicoesPagamento", e.target.value)}
          className="w-36 rounded border border-cinza-claro px-1.5 py-1"
        />
      </td>
      <td className="px-2 py-1.5">
        <input
          value={editado.prazoBoleto}
          onChange={(e) => campo("prazoBoleto", e.target.value)}
          className="w-20 rounded border border-cinza-claro px-1.5 py-1"
        />
      </td>
      <td className="px-2 py-1.5">
        <CampoNumero value={editado.limiteCredito} onChange={(v) => campo("limiteCredito", v)} className="w-20" />
      </td>
      <td className="px-2 py-1.5">
        <CampoNumero value={editado.pedidoMinimo} onChange={(v) => campo("pedidoMinimo", v)} className="w-20" />
      </td>
      <td className="px-2 py-1.5">
        <input
          value={editado.diasEntrega}
          onChange={(e) => campo("diasEntrega", e.target.value)}
          className="w-28 rounded border border-cinza-claro px-1.5 py-1"
        />
      </td>
      <td className="px-2 py-1.5">
        <input
          value={editado.observacoes}
          onChange={(e) => campo("observacoes", e.target.value)}
          className="w-48 rounded border border-cinza-claro px-1.5 py-1"
        />
      </td>
      <td className="min-w-[80px] px-2 py-1.5 text-center">
        {mudou && !pending && (
          <button
            type="button"
            onClick={() => onSalvar(codigo)}
            className="rounded bg-azul-noite px-2 py-1 text-[10px] font-bold text-branco hover:bg-azul-petroleo"
          >
            Salvar
          </button>
        )}
        {pending && <span className="text-[10px] text-cinza-medio">Salvando...</span>}
        {status?.tipo === "ok" && !mudou && <span className="text-[10px] font-semibold text-verde">Salvo ✓</span>}
        {status?.tipo === "erro" && <span className="block text-[10px] text-vermelho">{status.msg}</span>}
      </td>
    </tr>
  );
};
