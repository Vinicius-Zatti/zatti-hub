"use client";

import { useEffect, useState, useTransition } from "react";
import {
  editarDocumentoAction,
  linkArquivoDocumentoAction,
  obterDocumentoParaEdicaoAction,
} from "@/app/(app)/financeiro-gerencial/lancamentos/documentos-actions";
import { FormularioDocumento } from "@/components/financeiro-gerencial/documento-modal";
import type { DocumentoParaEdicao } from "@/lib/banco/financeiro-documentos";
import type { CategoriaFinanceira, ContaFinanceira } from "@/lib/financeiro-gerencial/tipos";

type ResultadoLink = { ok: true; url: string } | { ok: false; mensagem: string };

/** Abre o arquivo em outra aba. A aba nasce no clique (senão o bloqueador de pop-up barra) e recebe
 * o endereço quando o link assinado chega. */
export function abrirEmNovaAba(obterLink: () => Promise<ResultadoLink>, onErro: (mensagem: string) => void): void {
  const janela = window.open("", "_blank");
  obterLink()
    .then((r) => {
      if (!r.ok) {
        janela?.close();
        onErro(r.mensagem);
        return;
      }
      if (janela) janela.location.href = r.url;
      else window.open(r.url, "_blank", "noopener");
    })
    .catch(() => {
      janela?.close();
      onErro("Não foi possível abrir o arquivo agora. Tente de novo.");
    });
}

/** Botão "Abrir documento" (01/12/2026): ver a nota, o XML ou a foto de novo sem sair da tela. */
export function BotaoAbrirDocumento({
  obterLink,
  rotulo = "Abrir documento",
  className = "",
}: {
  obterLink: () => Promise<ResultadoLink>;
  rotulo?: string;
  className?: string;
}) {
  const [erro, setErro] = useState<string | null>(null);
  return (
    <span className={`inline-flex flex-col gap-1 ${className}`}>
      <button
        type="button"
        onClick={() => {
          setErro(null);
          abrirEmNovaAba(obterLink, setErro);
        }}
        className="inline-flex items-center gap-1.5 self-start rounded-md bg-azul-petroleo px-3 py-1.5 text-xs font-bold text-branco hover:brightness-110"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
          <path d="M14 3h7v7" />
          <path d="M10 14 21 3" />
          <path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5" />
        </svg>
        {rotulo}
      </button>
      {erro && <span className="text-xs text-vermelho">{erro}</span>}
    </span>
  );
}

/** Arquivos ligados à nota ou ao lançamento, cada um com "Abrir documento". */
export function ArquivosDaNota({ arquivos }: { arquivos: DocumentoParaEdicao["arquivos"] }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="text-[11px] font-bold uppercase tracking-wide text-cinza-medio">Documento</div>
      {arquivos.length === 0 && <p className="text-xs text-cinza-medio">Nenhum arquivo ligado a este lançamento.</p>}
      {arquivos.map((a) => (
        <div key={a.entradaId} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-cinza-claro bg-branco px-3 py-2 text-sm">
          <span className="min-w-0 flex-1 truncate" title={a.nome}>
            {a.nome}
          </span>
          <BotaoAbrirDocumento obterLink={() => linkArquivoDocumentoAction(a.entradaId)} />
        </div>
      ))}
    </div>
  );
}

/** Formulário da nota já lançada, preenchido com o que foi salvo (mesmo do Revisar e lançar). */
export function FormularioNotaLancada({
  nota,
  categorias,
  contas,
  onCancelar,
  onSalvo,
}: {
  nota: DocumentoParaEdicao;
  categorias: CategoriaFinanceira[];
  contas: ContaFinanceira[];
  onCancelar: () => void;
  onSalvo: () => void;
}) {
  const rotulo = nota.tipo === "receita" ? "cliente" : "fornecedor";
  return (
    <FormularioDocumento
      titulo="Editar nota"
      categorias={categorias}
      contas={contas}
      tipoFixo
      valoresIniciais={{
        tipo: nota.tipo,
        contraparteId: nota.contraparteId,
        empresaId: nota.empresaId,
        numero: nota.numero,
        descricao: nota.descricao,
        dataEmissao: nota.dataEmissao,
        dataCompetencia: nota.dataCompetencia,
        contaFinanceiraId: nota.contaFinanceiraId,
        observacao: nota.observacao,
        linhas: nota.linhas,
        vencimentos: nota.vencimentos,
      }}
      cabecalho={
        <div className="flex flex-col gap-2">
          <ArquivosDaNota arquivos={nota.arquivos} />
          {nota.travado && (
            <p className="rounded-md bg-ambar/10 px-3 py-2 text-xs text-cinza">
              Esta nota já tem {nota.tipo === "receita" ? "recebimento" : "pagamento"}: dá para mudar {rotulo}, dados e Plano de Contas, mas
              valores e vencimentos ficam como estão.
            </p>
          )}
        </div>
      }
      aoSalvar={(documento) => editarDocumentoAction({ documentoId: nota.documentoId, documento })}
      onCancelar={onCancelar}
      onSalvo={onSalvo}
    />
  );
}

/** Lápis de Despesas e Receitas num lançamento que veio de nota (01/12/2026): abre a nota inteira,
 * igual ao Revisar e lançar da Caixa de Entrada. */
export function EditarNotaLancada({
  documentoId,
  categorias,
  contas,
  onFechar,
}: {
  documentoId: string;
  categorias: CategoriaFinanceira[];
  contas: ContaFinanceira[];
  onFechar: () => void;
}) {
  const [nota, setNota] = useState<DocumentoParaEdicao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  useEffect(() => {
    let ativo = true;
    startTransition(async () => {
      try {
        const r = await obterDocumentoParaEdicaoAction(documentoId);
        if (!ativo) return;
        if (r.ok) setNota(r.documento);
        else setErro(r.mensagem);
      } catch {
        if (ativo) setErro("Não foi possível falar com o servidor. Confira a conexão e tente de novo.");
      }
    });
    return () => {
      ativo = false;
    };
  }, [documentoId]);

  if (!nota) {
    return (
      <div className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-bold text-azul-noite">Editar nota</h2>
        {erro ? <p className="text-sm text-vermelho">{erro}</p> : <p className="text-sm text-cinza-medio">Abrindo a nota...</p>}
        <button type="button" onClick={onFechar} className="rounded-lg border border-cinza-claro px-4 py-2.5 text-sm font-semibold text-cinza-medio">
          Fechar
        </button>
      </div>
    );
  }

  return <FormularioNotaLancada nota={nota} categorias={categorias} contas={contas} onCancelar={onFechar} onSalvo={onFechar} />;
}
