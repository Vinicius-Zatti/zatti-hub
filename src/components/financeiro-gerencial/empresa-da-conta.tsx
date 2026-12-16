"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { definirEmpresaAction } from "@/app/(app)/financeiro-gerencial/lancamentos/documentos-actions";
import { SeletorComBusca } from "@/components/financeiro-gerencial/seletor-com-busca";
import type { GrupoTitulo } from "@/lib/financeiro-gerencial/contas-pagar-receber";
import { rotuloEmpresa, type Empresa } from "@/lib/financeiro-gerencial/empresa-que-paga";

/** Escolher ou trocar a empresa que paga de uma conta já lançada (16/12/2026). Conta de nota vale para a nota
 * inteira; conta avulsa ou recorrente, para ela e, se marcado, para as próximas da recorrência sem empresa. */
export function EmpresaDaConta({ grupo, empresas, onFeito }: { grupo: GrupoTitulo; empresas: Empresa[]; onFeito: () => void }) {
  const router = useRouter();
  const [empresaId, setEmpresaId] = useState(grupo.empresaId ?? "");
  const [seguintes, setSeguintes] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const recorrente = grupo.titulos[0].recorrente === true;

  function salvar() {
    setErro(null);
    startTransition(async () => {
      const r = await definirEmpresaAction({
        lancamentoId: grupo.titulos[0].lancamentoId,
        empresaId: empresaId || null,
        seguintes: recorrente && seguintes && empresaId !== "",
      });
      if (!r.ok) {
        setErro(r.mensagem);
        return;
      }
      router.refresh();
      onFeito();
    });
  }

  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-col gap-1 text-sm font-semibold text-cinza-medio">
        <span>Empresa que paga</span>
        <SeletorComBusca
          value={empresaId}
          opcoes={empresas.map((e) => ({ id: e.id, label: rotuloEmpresa(e) }))}
          onChange={setEmpresaId}
          placeholder="Escolher a empresa..."
          vazioLabel="Sem empresa definida"
        />
      </div>
      <p className="text-xs text-cinza-medio">É o CNPJ contra quem a nota ou o boleto foi emitido. Confira no documento antes de escolher.</p>
      {recorrente && (
        <label className="flex items-center gap-2 text-xs text-cinza-medio">
          <input type="checkbox" checked={seguintes} onChange={(e) => setSeguintes(e.target.checked)} />
          Usar também nas próximas desta conta recorrente que estão sem empresa
        </label>
      )}
      {erro && <p className="text-sm text-vermelho">{erro}</p>}
      <button
        type="button"
        onClick={salvar}
        disabled={isPending || (empresaId === (grupo.empresaId ?? "") && (!recorrente || !empresaId || !seguintes))}
        className="self-start rounded-md bg-azul-noite px-3 py-2 text-xs font-bold text-branco disabled:opacity-50"
      >
        {isPending ? "Salvando..." : "Salvar empresa que paga"}
      </button>
    </section>
  );
}
