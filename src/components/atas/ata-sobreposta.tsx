"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { lerAtaAction } from "@/app/(app)/escritorio/atas/actions";
import { ConteudoAta } from "@/components/atas/conteudo-ata";
import { classeBotaoLeve } from "@/components/clientes/ui";
import { ModalFlutuante } from "@/components/modal-flutuante";
import type { ItemAta } from "@/lib/operacao/atas";

const SEM_RESPOSTA = "Não consegui abrir a ata agora. Confira a internet e tente de novo.";

/** Ata aberta por cima de outra tela (Vinícius, 23/12/2026: "abrir como uma página acima da agenda").
 * Abrir põe uma entrada no histórico com o mesmo endereço: o Voltar do celular tira essa entrada e só fecha a
 * ata. A tela de baixo nunca desmonta, então comentário e ditado em andamento continuam lá. */
export function useAtaSobreposta() {
  const [codigo, setCodigo] = useState<string | null>(null);
  const aberta = useRef(false);

  useEffect(() => {
    const aoVoltar = () => {
      aberta.current = false;
      setCodigo(null);
    };
    window.addEventListener("popstate", aoVoltar);
    return () => window.removeEventListener("popstate", aoVoltar);
  }, []);

  const abrir = useCallback((novo: string) => {
    if (aberta.current) return;
    aberta.current = true;
    window.history.pushState(null, "");
    setCodigo(novo);
  }, []);

  // O ref segura o toque duplo no Fechar: um segundo back() sairia da agenda.
  const fechar = useCallback(() => {
    if (!aberta.current) return;
    aberta.current = false;
    setCodigo(null);
    window.history.back();
  }, []);

  return { codigo, abrir, fechar };
}

export function AtaSobreposta({ codigo, onFechar }: { codigo: string | null; onFechar: () => void }) {
  return (
    <ModalFlutuante aberto={codigo !== null} onFechar={onFechar} larga>
      {codigo && <CorpoAta key={codigo} codigo={codigo} onFechar={onFechar} />}
    </ModalFlutuante>
  );
}

function CorpoAta({ codigo, onFechar }: { codigo: string; onFechar: () => void }) {
  const [ata, setAta] = useState<ItemAta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [vez, setVez] = useState(0);

  // `vez` sobe para ler de novo: depois da decisão e no "Tentar de novo". A ata já aberta fica na tela enquanto isso.
  useEffect(() => {
    let viva = true;
    lerAtaAction(codigo)
      .catch(() => ({ ok: false as const, mensagem: SEM_RESPOSTA }))
      .then((r) => {
        if (!viva) return;
        if (r.ok) setAta(r.ata);
        else setErro(r.mensagem);
      });
    return () => {
      viva = false;
    };
  }, [codigo, vez]);

  const lerDeNovo = () => {
    setErro(null);
    setVez((v) => v + 1);
  };

  return (
    <div className="flex flex-col gap-4">
      {ata ? (
        <ConteudoAta ata={ata} aoDecidir={lerDeNovo} />
      ) : erro ? (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="w-full rounded-lg border border-ambar bg-ambar/10 px-3 py-2 text-sm text-azul-noite">{erro}</p>
          <button type="button" className={classeBotaoLeve} onClick={lerDeNovo}>
            Tentar de novo
          </button>
        </div>
      ) : (
        <p role="status" className="py-8 text-center text-sm text-cinza-medio">Abrindo a {codigo}...</p>
      )}
      <button type="button" className={`${classeBotaoLeve} self-start`} onClick={onFechar}>
        Fechar e voltar para a agenda
      </button>
    </div>
  );
}
