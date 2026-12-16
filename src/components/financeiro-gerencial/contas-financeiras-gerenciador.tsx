"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { criarContaFinanceiraAction, editarContaFinanceiraAction, excluirContaFinanceiraAction } from "@/app/(app)/financeiro-gerencial/contas/actions";
import { CampoNumero } from "@/components/campo-numero";
import { DicaCalculo } from "@/components/dica-calculo";
import { ModalFlutuante } from "@/components/modal-flutuante";
import { BotaoTransferencia } from "@/components/financeiro-gerencial/transferencia-modal";
import { SeletorComBusca } from "@/components/financeiro-gerencial/seletor-com-busca";
import { EXPLICACAO_FATURA_CARTAO, contasQuePagam } from "@/lib/financeiro-gerencial/cartao";
import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";
import type { ContaFinanceira, ContaFinanceiraComSaldos, TipoContaFinanceira } from "@/lib/financeiro-gerencial/tipos";

const TIPO_LABEL: Record<TipoContaFinanceira, string> = {
  banco: "Conta bancária",
  caixa: "Caixa físico",
  carteira_digital: "Carteira digital",
  cartao_credito: "Cartão de crédito",
};

function hoje(): string {
  return new Date().toISOString().slice(0, 10);
}

function brl(v: number): string {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Criar/editar em modal (item 1 da correção de 25/08), cartão com saldo
 * atual e projetado (item 4) em vez da lista simples anterior. */
export function ContasFinanceirasGerenciador({ contas }: { contas: ContaFinanceiraComSaldos[] }) {
  const [criando, setCriando] = useState(false);
  const [editando, setEditando] = useState<ContaFinanceiraComSaldos | null>(null);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5 pb-10">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-azul-noite">Contas financeiras</h1>
          <p className="text-sm text-cinza-medio">
            Conta bancária, caixa físico, carteira digital ou cartão de crédito - base do Fluxo de Caixa Realizado.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2">
          <BotaoTransferencia contas={contas} />
          <button
            type="button"
            onClick={() => setCriando(true)}
            className="shrink-0 rounded-md bg-ambar px-3 py-1.5 text-xs font-bold text-azul-noite hover:brightness-95"
          >
            + Nova conta
          </button>
        </div>
      </div>

      {contas.length === 0 ? (
        <p className="rounded-lg border border-cinza-claro bg-branco p-4 text-sm text-cinza-medio">
          Nenhuma conta financeira cadastrada.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {contas.map((conta) => (
            <CartaoConta key={conta.id} conta={conta} onEditar={() => setEditando(conta)} />
          ))}
        </div>
      )}

      <ModalFlutuante aberto={criando} onFechar={() => setCriando(false)}>
        <FormularioConta contas={contas} onSalvo={() => setCriando(false)} onCancelar={() => setCriando(false)} />
      </ModalFlutuante>

      <ModalFlutuante aberto={editando !== null} onFechar={() => setEditando(null)}>
        {editando && (
          <FormularioConta conta={editando} contas={contas} onSalvo={() => setEditando(null)} onCancelar={() => setEditando(null)} />
        )}
      </ModalFlutuante>
    </div>
  );
}

function CartaoConta({ conta, onEditar }: { conta: ContaFinanceiraComSaldos; onEditar: () => void }) {
  return (
    <div className="rounded-lg border border-cinza-claro bg-branco p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className={`font-semibold ${conta.ativo ? "text-cinza" : "text-cinza-medio line-through"}`}>{conta.nome}</div>
          <div className="text-xs text-cinza-medio">{TIPO_LABEL[conta.tipo]}</div>
        </div>
        <button type="button" onClick={onEditar} className="shrink-0 text-xs font-semibold text-azul-petroleo">
          Editar
        </button>
      </div>
      {conta.tipo === "cartao_credito" ? (
        <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-cinza-medio">Fechamento</div>
            <div className="text-cinza">Dia {conta.diaFechamento}</div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-cinza-medio">Vencimento</div>
            <div className="text-cinza">Dia {conta.diaVencimento}</div>
          </div>
          <div>
            <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-cinza-medio">
              Compras em aberto
              <DicaCalculo
                rotulo="Compras em aberto"
                texto="Soma do que ainda não foi pago das compras lançadas neste cartão, em todas as faturas. O pagamento da fatura sai da conta bancária."
              />
            </div>
            <div className="font-mono font-semibold text-azul-noite">{brl(Math.max(0, conta.saldoAtual - conta.saldoProjetado))}</div>
          </div>
        </div>
      ) : (
      <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-cinza-medio">Saldo inicial</div>
          <div className="font-mono text-cinza">{brl(conta.saldoInicial)}</div>
          <div className="text-[10px] text-cinza-medio">{formatarDataBr(conta.dataSaldoInicial)}</div>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-cinza-medio">Saldo atual</div>
          <div className="font-mono font-semibold text-azul-noite">{brl(conta.saldoAtual)}</div>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-cinza-medio">Saldo projetado</div>
          <div className="font-mono text-cinza">{brl(conta.saldoProjetado)}</div>
        </div>
      </div>
      )}
    </div>
  );
}

/** Exportado para cadastrar cartão sem sair da tela Cartões (01/12/2026): `tipoInicial` já abre no tipo. */
export function FormularioConta({
  conta,
  contas,
  tipoInicial,
  onSalvo,
  onExcluido,
  onCancelar,
}: {
  conta?: ContaFinanceira;
  contas: ContaFinanceira[];
  tipoInicial?: TipoContaFinanceira;
  onSalvo: () => void;
  /** Depois de excluir (16/12/2026). Sem ele, vale o `onSalvo`. */
  onExcluido?: () => void;
  onCancelar: () => void;
}) {
  const router = useRouter();
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const [nome, setNome] = useState(conta?.nome ?? "");
  const [tipo, setTipo] = useState<TipoContaFinanceira>(conta?.tipo ?? tipoInicial ?? "banco");
  const [saldoInicial, setSaldoInicial] = useState<number | null>(conta?.saldoInicial ?? 0);
  const [dataSaldoInicial, setDataSaldoInicial] = useState(conta?.dataSaldoInicial ?? hoje());
  const [ativo, setAtivo] = useState(conta?.ativo ?? true);
  const [bancoCodigo, setBancoCodigo] = useState(conta?.bancoCodigo ?? "");
  const [agencia, setAgencia] = useState(conta?.agencia ?? "");
  const [numeroConta, setNumeroConta] = useState(conta?.numeroConta ?? "");
  const [diaFechamento, setDiaFechamento] = useState<number | null>(conta?.diaFechamento ?? null);
  const [diaVencimento, setDiaVencimento] = useState<number | null>(conta?.diaVencimento ?? null);
  const [contaPagadoraId, setContaPagadoraId] = useState(conta?.contaPagadoraId ?? "");
  const ehCartao = tipo === "cartao_credito";
  // Conta já com movimento não vira cartão (nem o contrário): o tipo cartão fica travado na edição.
  const tiposPermitidos = (Object.keys(TIPO_LABEL) as TipoContaFinanceira[]).filter((t) =>
    !conta ? true : conta.tipo === "cartao_credito" ? t === "cartao_credito" : t !== "cartao_credito",
  );
  const opcoesPagadora = contasQuePagam(contas)
    .filter((c) => c.ativo || c.id === contaPagadoraId)
    .map((c) => ({ id: c.id, label: c.nome }));
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (ehCartao) {
      const diaValido = (d: number | null) => d !== null && Number.isInteger(d) && d >= 1 && d <= 31;
      if (!diaValido(diaFechamento) || !diaValido(diaVencimento)) {
        setErro("Informe os dias de fechamento e de vencimento do cartão (1 a 31).");
        return;
      }
    }
    startTransition(async () => {
      const dados = ehCartao
        ? { nome, tipo, saldoInicial: 0, dataSaldoInicial, diaFechamento, diaVencimento, contaPagadoraId: contaPagadoraId || null }
        : { nome, tipo, saldoInicial: saldoInicial ?? 0, dataSaldoInicial, bancoCodigo, agencia, numeroConta };
      const resultado = conta
        ? await editarContaFinanceiraAction({ id: conta.id, ...dados, ativo })
        : await criarContaFinanceiraAction(dados);
      if (!resultado.ok) {
        setErro(resultado.mensagem);
        return;
      }
      router.refresh();
      onSalvo();
    });
  }

  function excluir() {
    if (!conta) return;
    setErro(null);
    startTransition(async () => {
      const r = await excluirContaFinanceiraAction({ id: conta.id });
      if (!r.ok) {
        setErro(r.mensagem);
        setConfirmandoExclusao(false);
        return;
      }
      (onExcluido ?? onSalvo)();
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold text-azul-noite">{conta ? (ehCartao ? "Editar cartão de crédito" : "Editar conta financeira") : tipoInicial === "cartao_credito" ? "Novo cartão de crédito" : "Nova conta financeira"}</h2>
      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        Nome
        <input
          required
          autoFocus
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          placeholder="Ex: Banco do Brasil, Caixa da loja"
          className="w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        Tipo
        <select
          value={tipo}
          onChange={(e) => setTipo(e.target.value as TipoContaFinanceira)}
          className="w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza"
        >
          {tiposPermitidos.map((t) => (
            <option key={t} value={t}>
              {TIPO_LABEL[t]}
            </option>
          ))}
        </select>
      </label>
      {ehCartao && (
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <label className="flex flex-1 flex-col gap-1 text-sm font-semibold text-cinza-medio">
              Dia de fechamento
              <CampoNumero value={diaFechamento} onChange={setDiaFechamento} decimais={0} className="w-full" />
            </label>
            <label className="flex flex-1 flex-col gap-1 text-sm font-semibold text-cinza-medio">
              Dia de vencimento
              <CampoNumero value={diaVencimento} onChange={setDiaVencimento} decimais={0} className="w-full" />
            </label>
          </div>
          <div className="flex items-center gap-1 text-xs text-cinza-medio">
            <span>Como a fatura de cada compra é escolhida</span>
            <DicaCalculo rotulo="Como a fatura é escolhida" texto={EXPLICACAO_FATURA_CARTAO} />
          </div>
          <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
            Conta que paga a fatura (opcional)
            <SeletorComBusca
              value={contaPagadoraId}
              opcoes={opcoesPagadora}
              onChange={setContaPagadoraId}
              vazioLabel="Nenhuma (escolher no pagamento)"
              placeholder="Selecionar conta..."
            />
          </label>
          <p className="text-xs text-cinza-medio">
            Cartão não tem saldo próprio: a compra entra na DRE pela data da compra e o dinheiro sai do banco no pagamento da fatura.
          </p>
        </div>
      )}
      {!ehCartao && (
      <div className="flex gap-3">
        <label className="flex flex-1 flex-col gap-1 text-sm font-semibold text-cinza-medio">
          Saldo inicial
          <CampoNumero value={saldoInicial} onChange={setSaldoInicial} className="w-full" />
        </label>
        <label className="flex flex-1 flex-col gap-1 text-sm font-semibold text-cinza-medio">
          Data do saldo inicial
          <input
            type="date"
            value={dataSaldoInicial}
            onChange={(e) => setDataSaldoInicial(e.target.value)}
            className="w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza"
          />
        </label>
      </div>
      )}
      {tipo !== "caixa" && !ehCartao && (
        <div className="flex flex-col gap-1">
          <div className="flex gap-3">
            <label className="flex w-24 flex-col gap-1 text-sm font-semibold text-cinza-medio">
              Banco
              <input
                value={bancoCodigo}
                onChange={(e) => setBancoCodigo(e.target.value)}
                inputMode="numeric"
                maxLength={3}
                placeholder="Ex: 290"
                className="w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza"
              />
            </label>
            <label className="flex w-28 flex-col gap-1 text-sm font-semibold text-cinza-medio">
              Agência
              <input
                value={agencia}
                onChange={(e) => setAgencia(e.target.value)}
                inputMode="numeric"
                maxLength={6}
                placeholder="Ex: 0001"
                className="w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza"
              />
            </label>
            <label className="flex flex-1 flex-col gap-1 text-sm font-semibold text-cinza-medio">
              Número da conta
              <input
                value={numeroConta}
                onChange={(e) => setNumeroConta(e.target.value)}
                maxLength={22}
                placeholder="Ex: 51881143-5"
                className="w-full rounded-md border border-cinza-claro px-3 py-2 text-sm text-cinza"
              />
            </label>
          </div>
          <p className="text-xs text-cinza-medio">Opcional. Com eles a Conciliação avisa quando um extrato é enviado na conta errada.</p>
        </div>
      )}
      {conta && (
        <label className="flex items-center gap-2 text-xs text-cinza-medio">
          <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
          Ativa
        </label>
      )}
      {erro && <p className="text-sm text-vermelho">{erro}</p>}
      <div className="mt-1 flex gap-2">
        <button
          type="submit"
          disabled={isPending}
          className="flex-1 rounded-lg bg-ambar px-4 py-2.5 text-sm font-bold text-azul-noite disabled:opacity-50"
        >
          {isPending ? "Salvando..." : conta ? "Salvar" : ehCartao ? "Adicionar cartão" : "Adicionar conta"}
        </button>
        <button
          type="button"
          onClick={onCancelar}
          disabled={isPending}
          className="flex-1 rounded-lg border border-cinza-claro px-4 py-2.5 text-sm font-semibold text-cinza-medio"
        >
          Cancelar
        </button>
      </div>
      {conta &&
        (confirmandoExclusao ? (
          <div className="flex flex-col gap-2 rounded-lg border border-vermelho bg-vermelho/5 p-3 text-sm text-cinza">
            <span>
              Excluir <strong>{conta.nome}</strong>? Não dá para desfazer. Se já tiver lançamento, nada é apagado e o app avisa.
            </span>
            <div className="flex gap-2">
              <button type="button" onClick={excluir} disabled={isPending} className="rounded-md bg-vermelho px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">
                {isPending ? "Excluindo..." : "Sim, excluir"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmandoExclusao(false)}
                disabled={isPending}
                className="rounded-md border border-cinza-claro px-3 py-1.5 text-xs font-semibold text-cinza-medio"
              >
                Não excluir
              </button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmandoExclusao(true)} disabled={isPending} className="self-center text-xs font-semibold text-vermelho hover:underline">
            {ehCartao ? "Excluir este cartão" : "Excluir esta conta"}
          </button>
        ))}
    </form>
  );
}
