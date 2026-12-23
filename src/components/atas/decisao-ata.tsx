"use client";

import { useState } from "react";
import { ajustarAtaAction, decidirAtaAction } from "@/app/(app)/escritorio/atas/actions";
import { Campo, classeBotao, classeBotaoLeve, classeCampo, useAcao } from "@/components/clientes/ui";

/** As três opções da ata (Vinícius, 10/12/2026): Aprovar, Aprovar e enviar ao
 * cliente e Ajustar. Nunca "só salva" nem "descarta". O que sai ao cliente pede
 * um segundo clique aqui dentro (sem window.confirm), com o texto à vista. */
export function DecisaoAta({
  codigo,
  aberta,
  podeEnviar,
  podeEnviarDepois,
  canalNome,
  mensagem,
  aoDecidir,
}: {
  codigo: string;
  aberta: boolean;
  podeEnviar: boolean;
  podeEnviarDepois: boolean;
  canalNome: string | null;
  mensagem: string;
  /** Quem abriu a ata por cima de outra tela relê a situação depois da decisão. */
  aoDecidir?: () => void;
}) {
  const { pendente, erro, executar } = useAcao();
  const [modo, setModo] = useState<"nada" | "enviar" | "ajustar">("nada");
  const [texto, setTexto] = useState(mensagem);
  const [ajuste, setAjuste] = useState("");
  const [feito, setFeito] = useState<string | null>(null);
  const editado = texto.trim() !== mensagem.trim();
  // A tela mostra a mensagem sem contato; texto mudado com a máscara não pode sair (o Vini também recusa).
  const mascarado = editado && /\[(telefone|e-mail|grupo)\]/.test(texto);
  const destino = canalNome ?? "o cliente";

  if (feito) {
    return <p role="status" className="rounded-lg border border-verde bg-verde/10 px-3 py-2 text-sm text-azul-noite">{feito}</p>;
  }
  if (!aberta && !podeEnviarDepois) return null;

  function concluir(texto: string) {
    setFeito(texto);
    aoDecidir?.();
  }

  function enviar() {
    executar(
      () => decidirAtaAction({ codigo, decisao: "aprovar_enviar", ...(editado ? { texto: texto.trim() } : {}) }),
      () => concluir(`Ata aprovada e tarefas enviadas para ${destino}.`),
    );
  }

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-ambar bg-ambar/5 p-4">
      <h2 className="text-xs font-bold uppercase tracking-wide text-cinza-medio">{aberta ? "Sua decisão" : "Tarefas ainda não foram ao cliente"}</h2>
      {aberta && !podeEnviar && (
        <p className="text-sm text-cinza">Sem canal seguro do cliente para esta reunião: aprovar não envia nada a ninguém.</p>
      )}

      {erro && <p className="rounded-md bg-vermelho/10 px-3 py-2 text-sm text-vermelho">{erro}</p>}

      {modo === "nada" && (
        <div className="flex flex-wrap gap-2">
          {aberta && (
            <button
              type="button"
              className={classeBotao}
              disabled={pendente}
              onClick={() => executar(() => decidirAtaAction({ codigo, decisao: "aprovar" }), () => concluir("Ata aprovada. Nada foi ao cliente."))}
            >
              {pendente ? "Aprovando..." : "Aprovar"}
            </button>
          )}
          {(podeEnviar || podeEnviarDepois) && (
            <button type="button" className={classeBotao} disabled={pendente} onClick={() => setModo("enviar")}>
              {aberta ? "Aprovar e enviar ao cliente" : "Enviar as tarefas ao cliente"}
            </button>
          )}
          {aberta && (
            <button type="button" className={classeBotaoLeve} disabled={pendente} onClick={() => setModo("ajustar")}>
              Ajustar
            </button>
          )}
        </div>
      )}

      {modo === "enviar" && (
        <div className="flex flex-col gap-2">
          <Campo rotulo="Mensagem ao cliente" dica={`Vai para: ${destino}. Pode mudar o texto antes de enviar.`}>
            <textarea className={`${classeCampo} min-h-40`} value={texto} maxLength={2500} onChange={(e) => setTexto(e.target.value)} />
          </Campo>
          {mascarado && (
            <p className="text-sm text-vermelho">O texto tem [telefone], [e-mail] ou [grupo], que é a máscara da tela. Escreva o contato de verdade ou volte ao texto original.</p>
          )}
          <p className="text-sm font-semibold text-azul-noite">Confirma? A mensagem sai agora para {destino}, uma vez só.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={classeBotao} disabled={pendente || !texto.trim() || mascarado} onClick={enviar}>
              {pendente ? "Enviando..." : "Sim, aprovar e enviar"}
            </button>
            <button type="button" className={classeBotaoLeve} disabled={pendente} onClick={() => setModo("nada")}>
              Voltar sem enviar
            </button>
          </div>
        </div>
      )}

      {modo === "ajustar" && (
        <div className="flex flex-col gap-2">
          <Campo rotulo="O que precisa mudar?" dica="Vai para a Agenda, que abre uma sessão para ajustar a ata com você. Nada sai ao cliente.">
            <textarea className={`${classeCampo} min-h-28`} value={ajuste} maxLength={4000} onChange={(e) => setAjuste(e.target.value)} />
          </Campo>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={classeBotao}
              disabled={pendente || ajuste.trim().length < 3}
              onClick={() =>
                executar(() => ajustarAtaAction({ codigo, comentario: ajuste.trim() }), () =>
                  concluir("Pedido de ajuste enviado à Agenda. Ela abre a sessão com você."),
                )
              }
            >
              {pendente ? "Enviando..." : "Pedir ajuste"}
            </button>
            <button type="button" className={classeBotaoLeve} disabled={pendente} onClick={() => setModo("nada")}>
              Voltar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
