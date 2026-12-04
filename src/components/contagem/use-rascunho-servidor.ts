"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { salvarRascunhoContagemAction } from "@/app/(app)/estoque/contagem/rascunho-actions";
import type { RascunhoContagemDados } from "@/lib/contagem/rascunho";

/** Guarda o rascunho da contagem no servidor enquanto a pessoa conta
 * (04/12/2026): pouco depois de cada mudança e na hora em que o app vai para
 * segundo plano (celular bloqueado, troca de aba, outro menu). Assim a
 * contagem pode ser retomada em qualquer aparelho e o app avisa que ela NÃO
 * foi enviada.
 *
 * Só grava depois que a tela leu o servidor e restaurou (`base`): até lá, um
 * aparelho vazio apagaria o rascunho bom de outro. Cada gravação vai sobre a
 * versão lida ou gravada por último; se outro aparelho gravou no meio, fica
 * em "conflito" e para de gravar. Falha de conexão tenta de novo sozinha. */

export type SituacaoRascunhoServidor =
  | { tipo: "aguardando" }
  | { tipo: "ocioso" }
  | { tipo: "salvando" }
  | { tipo: "salvo"; em: string }
  | { tipo: "falhou" }
  | { tipo: "conflito" };

/** Ponto de partida depois da leitura: a versão do servidor (null = não
 * existe lá) e o conteúdo que já está igual lá (não regrava sem mudança). */
export type BaseRascunhoServidor = { versao: number | null; assinatura: string };

const ESPERA_MS = 1500;
const NOVA_TENTATIVA_MS = 30_000;

export function assinaturaRascunho(dados: RascunhoContagemDados): string {
  return JSON.stringify(dados);
}

export function useRascunhoServidor({
  ativo,
  base,
  dataISO,
  setorChave,
  setorNome,
  totalItens,
  dados,
}: {
  ativo: boolean;
  base: BaseRascunhoServidor | null;
  dataISO: string;
  setorChave: string;
  setorNome?: string;
  totalItens: number;
  dados: RascunhoContagemDados;
}): { situacao: SituacaoRascunhoServidor; versao: number | null } {
  const [situacao, setSituacao] = useState<SituacaoRascunhoServidor>({ tipo: "aguardando" });
  const [versao, setVersao] = useState<number | null>(null);
  const texto = assinaturaRascunho(dados);
  const versaoRef = useRef<number | null>(null);
  const gravado = useRef<string | null>(null);
  const pendente = useRef<(() => void) | null>(null);
  const emConflito = useRef(false);
  const gravando = useRef(false);

  // Nova base (data aberta e restaurada): parte dela.
  useEffect(() => {
    if (!base) return;
    versaoRef.current = base.versao;
    gravado.current = base.assinatura;
    emConflito.current = false;
    const id = window.setTimeout(() => {
      setVersao(base.versao);
      setSituacao({ tipo: "ocioso" });
    }, 0);
    return () => window.clearTimeout(id);
  }, [base]);

  // O que está na tela agora: a gravação sempre manda o mais novo, mesmo que
  // tenha sido agendada antes da última digitação.
  const ultimo = useRef({ ativo, texto, dataISO, setorChave, setorNome, totalItens, base });
  useEffect(() => {
    ultimo.current = { ativo, texto, dataISO, setorChave, setorNome, totalItens, base };
  });

  // Grava em sequência até o servidor ficar igual à tela (o que mudou
  // enquanto uma gravação ia também sobe).
  const gravar = useCallback(async () => {
    if (emConflito.current || gravando.current) return;
    gravando.current = true;
    try {
      for (;;) {
        const atual = ultimo.current;
        if (!atual.ativo || !atual.base || !atual.setorChave || gravado.current === atual.texto) break;
        setSituacao({ tipo: "salvando" });
        const resultado = await salvarRascunhoContagemAction({
          dataISO: atual.dataISO,
          setorChave: atual.setorChave,
          ...(atual.setorNome ? { setorNome: atual.setorNome } : {}),
          totalItens: atual.totalItens,
          dados: JSON.parse(atual.texto) as RascunhoContagemDados,
          versaoBase: versaoRef.current,
        });
        if ("conflito" in resultado) {
          emConflito.current = true;
          setSituacao({ tipo: "conflito" });
          break;
        }
        if ("erro" in resultado) {
          setSituacao({ tipo: "falhou" });
          break;
        }
        versaoRef.current = resultado.versao;
        gravado.current = atual.texto;
        setVersao(resultado.versao);
        setSituacao({ tipo: "salvo", em: resultado.atualizadoEm });
      }
    } catch {
      setSituacao({ tipo: "falhou" });
    } finally {
      gravando.current = false;
    }
  }, []);

  useEffect(() => {
    if (!ativo || !base || !setorChave) {
      pendente.current = null;
      return;
    }
    if (gravado.current === texto) {
      pendente.current = null;
      return;
    }
    pendente.current = () => void gravar();
    const id = window.setTimeout(() => {
      pendente.current = null;
      void gravar();
    }, ESPERA_MS);
    return () => window.clearTimeout(id);
  }, [ativo, base, setorChave, texto, gravar]);

  // Falhou (sem conexão): tenta de novo quando a internet volta e a cada 30 s.
  useEffect(() => {
    if (situacao.tipo !== "falhou" || !ativo) return;
    const tentar = () => void gravar();
    window.addEventListener("online", tentar);
    const id = window.setInterval(tentar, NOVA_TENTATIVA_MS);
    return () => {
      window.removeEventListener("online", tentar);
      window.clearInterval(id);
    };
  }, [situacao.tipo, ativo, gravar]);

  // App indo para segundo plano ou saindo da tela: grava já o que estiver esperando.
  useEffect(() => {
    function aoEsconder(evento: Event) {
      if (evento.type === "visibilitychange" && document.visibilityState !== "hidden") return;
      const gravarAgora = pendente.current;
      pendente.current = null;
      gravarAgora?.();
    }
    document.addEventListener("visibilitychange", aoEsconder);
    window.addEventListener("pagehide", aoEsconder);
    return () => {
      document.removeEventListener("visibilitychange", aoEsconder);
      window.removeEventListener("pagehide", aoEsconder);
      const gravarAgora = pendente.current;
      pendente.current = null;
      gravarAgora?.();
    };
  }, []);

  return { situacao, versao };
}
