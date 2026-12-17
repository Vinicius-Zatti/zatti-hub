"use client";

import { useRef, useState, useSyncExternalStore, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CampoNumero } from "@/components/campo-numero";
import { LinkVideoAjuda } from "@/components/videos-ajuda";
import { AvisoDivergenciaModal } from "@/components/aviso-divergencia-modal";
import {
  criarConsolidadoAction,
  editarConsolidadoAction,
  type EntradaForm,
} from "@/app/(app)/financeiro/consolidado/actions";
import type { ConsolidadoVenda } from "@/lib/types";
import { bloqueioDataLancamento, type JanelaLancamento } from "@/lib/consolidado-data";
import { formatarDataBr, hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";
import {
  bloqueioQuantidadeEntregas,
  custoMedioEntrega,
  entregasObrigatorias,
  faltaNasEntregas,
  EXPLICACAO_CUSTO_MEDIO_ENTREGA,
} from "@/lib/consolidado-entregas";
import { DicaCalculo } from "@/components/dica-calculo";
import { useGuardaEdicao } from "@/components/guarda-edicao";
import { mensagemFalhaChamada } from "@/lib/erro-chamada";
import {
  chaveRascunho,
  lerRascunho,
  lerRascunhoBruto,
  limparRascunho,
  quandoFoiSalvo,
  salvarRascunho,
} from "@/lib/rascunho-local";

function brl(n: number): string {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

type Campos = {
  credito: number | null;
  debito: number | null;
  pix: number | null;
  dinheiro: number | null;
  valeAlimentacao: number | null;
  salao: number | null;
  deliveryProprio: number | null;
  ifood: number | null;
  food99: number | null;
  /** Vazio = não informado, nunca zero. */
  entregasQuantidade: number | null;
  entregasValorPago: number | null;
};

const ZERADOS: Campos = {
  credito: 0,
  debito: 0,
  pix: 0,
  dinheiro: 0,
  valeAlimentacao: 0,
  salao: 0,
  deliveryProprio: 0,
  ifood: 0,
  food99: 0,
  entregasQuantidade: null,
  entregasValorPago: null,
};

function num(v: number | null): number {
  return v ?? 0;
}

const CHAVES_CAMPOS = Object.keys(ZERADOS) as (keyof Campos)[];

function todosZerados(campos: Campos): boolean {
  // Nas entregas, zero digitado é informação e vale guardar no rascunho.
  return CHAVES_CAMPOS.every((c) => campos[c] === null || campos[c] === ZERADOS[c]);
}

function camposDoRascunho(bruto: unknown): Campos | null {
  if (!bruto || typeof bruto !== "object") return null;
  const origem = (bruto as { campos?: unknown }).campos;
  if (!origem || typeof origem !== "object") return null;
  const campos = { ...ZERADOS };
  for (const chave of CHAVES_CAMPOS) {
    const v = (origem as Record<string, unknown>)[chave];
    campos[chave] = typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
  }
  return campos;
}

// O localStorage não avisa mudança na mesma aba; o rascunho só é lido na
// abertura da tela, então não há o que assinar.
function semAssinatura(): () => void {
  return () => {};
}

/** Formulário de fechamento diário - usado tanto em "Novo Lançamento" quanto
 * em "Editar" (passando `existente`). A data é a chave natural do registro
 * (unique unidade+data). No lançamento novo a pessoa escolhe hoje ou um dia
 * anterior ainda não lançado (17/12/2026); na edição fica travada no dia salvo,
 * exceto para o master (06/11/2026). */
export function NovoLancamentoForm({
  existente,
  userId,
  unidadeId,
  janela: janelaInicial,
  diasLancados,
  podeEditarLancado = false,
  comEntregas = false,
}: {
  existente?: ConsolidadoVenda;
  /** Datas que podem ser escolhidas; sem isso a data fica travada. A action e o
   * banco conferem de novo. */
  janela?: JanelaLancamento;
  /** Só no lançamento novo: dias já lançados (data -> id), para avisar antes de
   * a pessoa digitar tudo. */
  diasLancados?: Record<string, string>;
  podeEditarLancado?: boolean;
  /** Mostra o quadro "Entregas do dia" (ligado por unidade, 17/12/2026). */
  comEntregas?: boolean;
  /** Só no lançamento novo: usuário e unidade separam o rascunho guardado
   * no navegador (outro usuário no mesmo aparelho não herda os valores). */
  userId?: string;
  unidadeId?: string;
}) {
  const router = useRouter();
  const [dataISO, setDataISO] = useState(existente?.data ?? janelaInicial?.ate ?? hojeIsoBrasil());
  const [campos, setCampos] = useState<Campos>(
    existente
      ? {
          credito: existente.credito,
          debito: existente.debito,
          pix: existente.pix,
          dinheiro: existente.dinheiro,
          valeAlimentacao: existente.valeAlimentacao,
          salao: existente.salao,
          deliveryProprio: existente.deliveryProprio,
          ifood: existente.ifood,
          food99: existente.food99,
          entregasQuantidade: existente.entregasQuantidade,
          entregasValorPago: existente.entregasValorPago,
        }
      : ZERADOS
  );
  const [divergencia, setDivergencia] = useState<{
    totalFormasPagamento: number;
    totalCanais: number;
    diferenca: number;
  } | null>(null);
  const [jaExiste, setJaExiste] = useState<{ idExistente: string; podeEditar: boolean } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  // Tentou salvar sem as entregas: o quadro diz o que falta, pelo nome.
  const [tentouSemEntregas, setTentouSemEntregas] = useState(false);
  const [isPending, startTransition] = useTransition();
  const { ativar, desativar } = useGuardaEdicao();
  // Chave em que ESTA tela guardou o rascunho: ao trocar a data, os valores
  // mudam de dia junto e não sobram como rascunho do dia errado.
  const chaveGravada = useRef<string | null>(null);

  // Tela aberta de um dia para o outro: o "hoje" do limite anda junto.
  const hojeAgora = hojeIsoBrasil();
  const janela = janelaInicial && { ...janelaInicial, ate: hojeAgora > janelaInicial.ate ? hojeAgora : janelaInicial.ate };
  // Durante o salvar, a lista já volta com o dia recém-lançado: não é aviso.
  const idLancado = !existente && !isPending ? diasLancados?.[dataISO] : undefined;
  const avisoJaExiste = jaExiste ?? (idLancado ? { idExistente: idLancado, podeEditar: podeEditarLancado } : null);
  const bloqueioData = janela && dataISO && dataISO !== existente?.data ? bloqueioDataLancamento(janela, dataISO) : null;

  // Rascunho do lançamento novo, por unidade e data: o que foi digitado
  // sobrevive a um F5 ou a uma falha ao salvar. Edição não guarda rascunho.
  const chaveDoDia = (data: string) =>
    !existente && userId && unidadeId ? chaveRascunho("desempenho", userId, unidadeId, data) : null;
  const chave = chaveDoDia(dataISO);
  const rascunhoBruto = useSyncExternalStore(
    semAssinatura,
    () => (chave ? lerRascunhoBruto(chave) : null),
    () => null,
  );
  const [rascunhoResolvido, setRascunhoResolvido] = useState(false);
  const rascunho = chave && rascunhoBruto && !rascunhoResolvido ? lerRascunho<{ campos: Campos }>(chave) : null;
  const camposRascunho = rascunho ? camposDoRascunho(rascunho) : null;

  function recuperarRascunho() {
    if (camposRascunho) {
      setCampos(camposRascunho);
      // Passa a ser o rascunho desta tela: se a data mudar, ele muda de dia junto.
      chaveGravada.current = chave;
      ativar("Você tem um lançamento não salvo. Se sair agora, ele se perde.");
    }
    setRascunhoResolvido(true);
  }

  function descartarRascunho() {
    if (chave) limparRascunho(chave);
    setRascunhoResolvido(true);
  }

  const totalFormasPagamento =
    num(campos.credito) + num(campos.debito) + num(campos.pix) + num(campos.dinheiro) + num(campos.valeAlimentacao);
  const totalCanais = num(campos.salao) + num(campos.deliveryProprio);
  const totalMarketplaces = num(campos.ifood) + num(campos.food99);
  const faturamentoTotal = totalCanais + totalMarketplaces;
  const custoMedio = custoMedioEntrega(campos);
  const exigeEntregas = entregasObrigatorias(existente ?? null);
  const faltaEntregas = tentouSemEntregas && exigeEntregas ? faltaNasEntregas(campos) : null;
  const bloqueioEntregas = comEntregas ? bloqueioQuantidadeEntregas(campos.entregasQuantidade) : null;

  function atualizarCampo(campo: keyof Campos, valor: number | null) {
    const novos = { ...campos, [campo]: valor };
    setCampos(novos);
    if (chave) {
      guardarRascunho(novos);
      // Digitou por cima: o rascunho antigo deixa de ser oferecido.
      setRascunhoResolvido(true);
    }
    ativar("Você tem um lançamento não salvo. Se sair agora, ele se perde.");
  }

  /** Grava o rascunho e devolve se a gravação foi confirmada. Formulário
   * todo zerado de novo apaga o rascunho. */
  function guardarRascunho(valores: Campos, destino: string | null = chave): boolean {
    if (!destino) return false;
    if (chaveGravada.current && chaveGravada.current !== destino) limparRascunho(chaveGravada.current);
    chaveGravada.current = null;
    if (todosZerados(valores)) {
      limparRascunho(destino);
      return false;
    }
    const guardado = salvarRascunho(destino, { campos: valores });
    if (guardado) chaveGravada.current = destino;
    return guardado;
  }

  function trocarData(nova: string) {
    setDataISO(nova);
    setJaExiste(null);
    setErro(null);
    const destino = chaveDoDia(nova);
    // Ano ainda sendo digitado (0002, 0020...) não é dia de verdade: espera a data valer.
    if (destino && nova && janela && !bloqueioDataLancamento(janela, nova)) {
      if (todosZerados(campos)) {
        setRascunhoResolvido(false); // oferece o rascunho do outro dia, se houver
      } else if (lerRascunhoBruto(destino) && destino !== chaveGravada.current) {
        setRascunhoResolvido(false); // não passa por cima do rascunho que já era daquele dia
      } else {
        guardarRascunho(campos, destino);
        setRascunhoResolvido(true);
      }
    }
    if (existente && nova !== existente.data) {
      ativar("Você trocou a data deste lançamento e ainda não salvou. Se sair agora, a troca se perde.");
    }
  }

  function montarInput(confirmarDivergencia: boolean): EntradaForm {
    return {
      data: dataISO,
      credito: num(campos.credito),
      debito: num(campos.debito),
      pix: num(campos.pix),
      dinheiro: num(campos.dinheiro),
      valeAlimentacao: num(campos.valeAlimentacao),
      salao: num(campos.salao),
      deliveryProprio: num(campos.deliveryProprio),
      ifood: num(campos.ifood),
      food99: num(campos.food99),
      ...(comEntregas
        ? { entregasQuantidade: campos.entregasQuantidade, entregasValorPago: campos.entregasValorPago }
        : {}),
      confirmarDivergencia,
    };
  }

  function salvar(confirmarDivergencia: boolean) {
    setErro(null);
    setJaExiste(null);
    const guardado = guardarRascunho(campos);
    startTransition(async () => {
      let resultado: Awaited<ReturnType<typeof criarConsolidadoAction>>;
      try {
        resultado = existente
          ? await editarConsolidadoAction(existente.id, montarInput(confirmarDivergencia))
          : await criarConsolidadoAction(montarInput(confirmarDivergencia));
      } catch (falha) {
        setDivergencia(null);
        setErro(
          mensagemFalhaChamada(
            falha,
            guardado
              ? "Não deu pra salvar agora. Os valores estão guardados neste aparelho: tente de novo em instantes."
              : "Não deu pra salvar agora. Anote os valores antes de recarregar a página e tente de novo em instantes.",
            {
              guardado,
              semGuarda:
                "O app foi atualizado e este aparelho não guardou os valores. Anote os valores, " +
                "recarregue a página (Cmd+R no Mac, F5 no Windows) e salve de novo.",
            },
          ),
        );
        return;
      }

      if (resultado.ok) {
        if (chave) limparRascunho(chave);
        desativar();
        setDivergencia(null);
        router.push("/financeiro/consolidado");
        router.refresh();
        return;
      }

      if (resultado.tipo === "divergencia") {
        setDivergencia(resultado.totais);
        return;
      }
      if (resultado.tipo === "ja_existe") {
        setJaExiste(resultado);
        return;
      }
      setErro(resultado.mensagem);
    });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    salvar(false);
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-5 pb-10">
      <div>
        <h1
          data-titulo-proprio={existente ? "" : undefined}
          className="font-display text-2xl font-bold text-azul-noite"
        >
          {existente ? "Editar Lançamento" : "Novo Lançamento"}
        </h1>
        <p className="text-sm text-cinza-medio">
          Fechamento diário: formas de pagamento contra canais próprios, com marketplaces separados.
        </p>
        {/* Vídeo desta tela (28/10/2026), mesmo link discreto do Estoque. */}
        {!existente && (
          <div className="-ml-2">
            <LinkVideoAjuda id="vendas-novo" pergunta="Como lançar as vendas do dia?" />
          </div>
        )}
      </div>

      {camposRascunho && rascunho && (
        <div className="rounded-lg border border-ambar/60 bg-ambar/10 p-4 text-sm text-cinza">
          <p>
            Há valores deste dia digitados neste aparelho
            {quandoFoiSalvo(rascunho.salvoEm) ? ` em ${quandoFoiSalvo(rascunho.salvoEm)}` : ""} que ainda
            não foram salvos.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={recuperarRascunho}
              className="rounded-md bg-ambar px-3 py-2 text-xs font-bold text-azul-noite"
            >
              Recuperar valores
            </button>
            <button
              type="button"
              onClick={descartarRascunho}
              className="rounded-md border border-cinza-claro px-3 py-2 text-xs font-semibold text-cinza-medio hover:bg-off-white"
            >
              Descartar
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <label className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
          Data da venda
          {janela ? (
            <input
              type="date"
              value={dataISO}
              required
              min={janela.de ?? undefined}
              max={janela.ate}
              onChange={(e) => trocarData(e.target.value)}
              className="w-full rounded-md border border-cinza-claro bg-branco px-3 py-2 text-base font-bold text-cinza"
            />
          ) : (
            <input
              type="date"
              value={dataISO}
              disabled
              className="w-full rounded-md border border-cinza-claro bg-off-white px-3 py-2 text-base font-bold text-cinza opacity-80"
            />
          )}
          {janela && (
            <span className="text-xs font-normal text-cinza-medio">
              {existente
                ? "Seu acesso pode trocar a data deste lançamento. Se a nova data já tiver lançamento, nada é sobrescrito."
                : janela.de
                  ? `Esqueceu um dia? Troque a data: dá para lançar desde ${formatarDataBr(janela.de)}, em dias que ainda não foram lançados.`
                  : "Seu acesso pode lançar qualquer data até hoje. Se a data já tiver lançamento, nada é sobrescrito."}
            </span>
          )}
          {bloqueioData && <span className="text-xs font-semibold text-vermelho">{bloqueioData}</span>}
          {avisoJaExiste && (
            <span className="text-xs font-semibold text-cinza">
              O dia {formatarDataBr(dataISO)} já foi lançado. Escolha outro dia.
            </span>
          )}
        </label>

        <div className="rounded-lg border border-cinza-claro bg-branco p-4">
          <div className="mb-3 text-[11px] font-bold uppercase tracking-wide text-cinza-medio">
            Formas de pagamento
          </div>
          <div className="flex flex-col gap-3">
            <CampoLinha label="Crédito" value={campos.credito} onChange={(v) => atualizarCampo("credito", v)} />
            <CampoLinha label="Débito" value={campos.debito} onChange={(v) => atualizarCampo("debito", v)} />
            <CampoLinha label="Pix" value={campos.pix} onChange={(v) => atualizarCampo("pix", v)} />
            <CampoLinha label="Dinheiro" value={campos.dinheiro} onChange={(v) => atualizarCampo("dinheiro", v)} />
            <CampoLinha
              label="Vale-alimentação"
              value={campos.valeAlimentacao}
              onChange={(v) => atualizarCampo("valeAlimentacao", v)}
            />
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-cinza-claro pt-3">
            <span className="text-sm font-semibold text-cinza-medio">Total das formas de pagamento</span>
            <span className="font-display text-lg font-bold text-azul-noite">{brl(totalFormasPagamento)}</span>
          </div>
        </div>

        <div className="rounded-lg border border-cinza-claro bg-branco p-4">
          <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-cinza-medio">
            Canais próprios conciliados
          </div>
          <p className="mb-3 text-xs text-cinza-medio">
            Salão e Delivery próprio devem bater com o total das formas de pagamento.
          </p>
          <div className="flex flex-col gap-3">
            <CampoLinha label="Salão" value={campos.salao} onChange={(v) => atualizarCampo("salao", v)} />
            <CampoLinha
              label="Delivery próprio"
              value={campos.deliveryProprio}
              onChange={(v) => atualizarCampo("deliveryProprio", v)}
            />
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-cinza-claro pt-3">
            <span className="text-sm font-semibold text-cinza-medio">Total dos canais próprios</span>
            <span className="font-display text-lg font-bold text-azul-noite">{brl(totalCanais)}</span>
          </div>
        </div>

        <div className="rounded-lg border border-cinza-claro bg-branco p-4">
          <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-cinza-medio">Marketplaces</div>
          <p className="mb-3 text-xs text-cinza-medio">
            Entram no faturamento do dia, mas ficam fora da conciliação.
          </p>
          <div className="flex flex-col gap-3">
            <CampoLinha
              label="iFood"
              value={campos.ifood}
              onChange={(v) => atualizarCampo("ifood", v)}
              cor="#EA1D2C"
            />
            <CampoLinha
              label="99Food"
              value={campos.food99}
              onChange={(v) => atualizarCampo("food99", v)}
              cor="#FFDD00"
            />
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-cinza-claro pt-3">
            <span className="text-sm font-semibold text-cinza-medio">Total dos marketplaces</span>
            <span className="font-display text-lg font-bold text-azul-noite">{brl(totalMarketplaces)}</span>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-lg bg-azul-noite p-4 text-branco">
          <span className="text-sm font-semibold">Faturamento total do dia</span>
          <span className="font-display text-xl font-bold text-ambar">{brl(faturamentoTotal)}</span>
        </div>

        {comEntregas && (
          <div
            className="rounded-lg border border-cinza-claro bg-branco p-4"
            onInvalidCapture={() => setTentouSemEntregas(true)}
          >
            <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-cinza-medio">
              Entregas do dia{" "}
              {/* No título, e não ao lado do custo médio: ali o Tab do último campo abria o balão em cima do Salvar. */}
              <DicaCalculo
                rotulo="Como o custo médio por entrega é calculado"
                texto={`Custo médio por entrega: ${EXPLICACAO_CUSTO_MEDIO_ENTREGA}`}
              />
            </div>
            <p className="mb-3 text-xs text-cinza-medio">
              Para acompanhar o gasto com motoboy. Não muda o faturamento.{" "}
              {exigeEntregas
                ? "Se não teve entrega, coloque 0."
                : "Este dia foi lançado sem as entregas: se não tiver a informação, deixe em branco."}
            </p>
            <div className="flex flex-col gap-3">
              <CampoLinha
                label="Quantidade de entregas"
                value={campos.entregasQuantidade}
                onChange={(v) => atualizarCampo("entregasQuantidade", v)}
                decimais={bloqueioEntregas ? 2 : 0}
                opcional={!exigeEntregas}
                obrigatorio={exigeEntregas}
              />
              <CampoLinha
                label="Valor pago aos motoboys"
                value={campos.entregasValorPago}
                onChange={(v) => atualizarCampo("entregasValorPago", v)}
                opcional={!exigeEntregas}
                obrigatorio={exigeEntregas}
              />
            </div>
            {(bloqueioEntregas ?? faltaEntregas) && (
              <p role="alert" className="mt-2 text-xs font-semibold text-vermelho">
                {bloqueioEntregas ?? faltaEntregas}
              </p>
            )}
            <div className="mt-3 flex items-center justify-between border-t border-cinza-claro pt-3">
              <span className="text-sm font-semibold text-cinza-medio">Custo médio por entrega</span>
              <span className="font-display text-lg font-bold text-azul-noite">
                {custoMedio === null || bloqueioEntregas ? "-" : brl(custoMedio)}
              </span>
            </div>
          </div>
        )}

        {avisoJaExiste && (
          <div className="rounded-lg border border-ambar/60 bg-ambar/10 p-4 text-sm text-cinza">
            Já existe um lançamento pra essa data.{" "}
            {avisoJaExiste.podeEditar ? (
              <a
                href={`/financeiro/consolidado/${avisoJaExiste.idExistente}/editar`}
                className="font-semibold text-azul-noite underline"
              >
                Abrir esse lançamento pra editar
              </a>
            ) : (
              "Peça pro gestor editar esse lançamento."
            )}
          </div>
        )}

        {erro && <p className="text-sm text-vermelho">{erro}</p>}

        <button
          type="submit"
          disabled={isPending || !!avisoJaExiste || !!bloqueioData || !!bloqueioEntregas}
          className="w-full rounded-lg bg-ambar px-4 py-3.5 text-sm font-bold text-azul-noite disabled:opacity-50"
        >
          {isPending ? "Salvando..." : "Salvar"}
        </button>
      </form>

      {divergencia && (
        <AvisoDivergenciaModal
          totais={divergencia}
          pending={isPending}
          onVoltar={() => setDivergencia(null)}
          onSalvarMesmoAssim={() => salvar(true)}
        />
      )}
    </div>
  );
}

function CampoLinha({
  label,
  value,
  onChange,
  cor,
  decimais,
  opcional,
  obrigatorio,
}: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  cor?: string;
  decimais?: number;
  opcional?: boolean;
  obrigatorio?: boolean;
}) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm text-cinza">
      <span className="flex items-center gap-2">
        {cor && <span className="h-2.5 w-2.5 rounded-full border border-black/10" style={{ backgroundColor: cor }} />}
        {label}
      </span>
      <CampoNumero
        value={value}
        onChange={onChange}
        className="w-32"
        decimais={decimais}
        opcional={opcional}
        obrigatorio={obrigatorio}
      />
    </label>
  );
}
