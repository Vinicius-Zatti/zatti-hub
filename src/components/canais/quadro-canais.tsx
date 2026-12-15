"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { mudarChaveCanalAction } from "@/app/(app)/escritorio/canais/actions";
import { Interruptor } from "@/components/avaliacoes/ui";
import { DicaCalculo } from "@/components/dica-calculo";
import { Th } from "@/components/tabela";
import { TabelaRolavel } from "@/components/tabela-rolavel";
import {
  DICA_ATENDE,
  DICA_GUARDAR,
  DICA_LER,
  DICA_SITUACAO,
  DICA_ULTIMA,
  rotuloCanal,
  type CanalCliente,
} from "@/lib/canais/canais";
import { dataHoraBr } from "@/lib/operacao/quadro";

const SITUACAO: Record<CanalCliente["situacao"], { rotulo: string; classe: string }> = {
  ativo: { rotulo: "Ativo", classe: "bg-verde/10 text-verde" },
  desligado: { rotulo: "Desligado", classe: "bg-cinza-claro text-cinza-medio" },
  provisorio: { rotulo: "Provisório", classe: "bg-ambar/15 text-azul-noite" },
  inativo: { rotulo: "Inativo", classe: "bg-cinza-claro text-cinza-medio" },
};

/** Quadro Canais dos clientes (Vinícius, 07/12/2026): uma linha por canal,
 * com as duas chaves que o Vini segue. Mudar a chave vale na próxima
 * mensagem do canal; nada é apagado nem enviado a ninguém. */
export function QuadroCanais({ canais, ignorados, aviso }: { canais: CanalCliente[] | null; ignorados: number; aviso: string | null }) {
  const router = useRouter();
  const [mostrarOutros, setMostrarOutros] = useState(false);
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [mudando, setMudando] = useState<string | null>(null);
  const [, iniciar] = useTransition();

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return (canais ?? []).filter(
      (c) =>
        (mostrarOutros || c.secao === "clientes") &&
        (!termo || `${c.cliente} ${c.pessoa} ${c.nome} ${c.atende}`.toLowerCase().includes(termo)),
    );
  }, [canais, mostrarOutros, busca]);
  const outros = (canais ?? []).filter((c) => c.secao === "outros").length;

  function mudar(c: CanalCliente, campo: "ler" | "guardar", valor: boolean) {
    const chave = `${c.id}:${campo}`;
    setErro(null);
    setMudando(chave);
    iniciar(async () => {
      const r = await mudarChaveCanalAction({ id: c.id, campo, valor });
      setMudando(null);
      if (!r.ok) setErro(`${c.nome}: ${r.mensagem}`);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4 pb-10">
      <div>
        <h1 className="font-display text-2xl font-bold text-azul-noite">Canais dos clientes</h1>
        <p className="text-sm text-cinza">
          O que o Vini faz em cada conversa de cliente no WhatsApp. Mudou a chave aqui, o Vini segue a partir da próxima mensagem.
        </p>
      </div>

      {aviso && (
        <p role="alert" className="rounded-lg border border-ambar bg-ambar/10 px-3 py-2 text-sm text-azul-noite">
          {aviso}
        </p>
      )}
      {erro && (
        <p role="alert" className="rounded-lg border border-vermelho bg-vermelho/10 px-3 py-2 text-sm text-azul-noite">
          {erro}
        </p>
      )}
      {ignorados > 0 && (
        <p className="rounded-lg border border-cinza-claro bg-branco px-3 py-2 text-xs text-cinza-medio">
          {ignorados} canal{ignorados === 1 ? "" : "is"} do Vini veio fora do formato e ficou de fora. Isso é um erro do app, não da operação.
        </p>
      )}

      {canais && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar cliente, pessoa ou agente"
              aria-label="Buscar canal"
              className="w-full max-w-xs rounded-md border border-cinza-claro bg-branco px-3 py-2 text-sm focus:border-azul-petroleo focus:outline-none"
            />
            {outros > 0 && (
              <label className="flex items-center gap-2 text-sm text-cinza-medio">
                <input type="checkbox" checked={mostrarOutros} onChange={(e) => setMostrarOutros(e.target.checked)} />
                Mostrar também fornecedores, família e Verato ({outros})
              </label>
            )}
          </div>

          <TabelaRolavel ariaLabel="Canais dos clientes">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-azul-petroleo text-branco">
                  <Th fixo soTelaLarga>Cliente</Th>
                  <Th>Canal</Th>
                  <Th>
                    Lê as mensagens <DicaCalculo rotulo="O que a chave Lê as mensagens faz" texto={DICA_LER} />
                  </Th>
                  <Th>
                    Guarda arquivos <DicaCalculo rotulo="O que a chave Guarda arquivos faz" texto={DICA_GUARDAR} />
                  </Th>
                  <Th>
                    Quem atende <DicaCalculo rotulo="De onde vem quem atende" texto={DICA_ATENDE} />
                  </Th>
                  <Th>
                    Situação <DicaCalculo rotulo="Como a situação é definida" texto={DICA_SITUACAO} />
                  </Th>
                  <Th larguraFixa="128px">
                    Última mensagem recebida <DicaCalculo rotulo="Como a última mensagem é contada" texto={DICA_ULTIMA} />
                  </Th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((c) => {
                  const s = SITUACAO[c.situacao];
                  const r = rotuloCanal(c);
                  return (
                    <tr key={c.id} className="border-t border-cinza-claro align-top">
                      <td className="sticky left-0 z-10 bg-branco px-3 py-2 md:static">
                        <span className="font-semibold text-azul-noite">{c.cliente}</span>
                        {c.sigla && <span className="ml-1 text-xs text-cinza-medio">{c.sigla}</span>}
                      </td>
                      <td className="max-w-[260px] px-3 py-2">
                        <span className="block truncate" title={r.titulo}>
                          {r.titulo}
                        </span>
                        <span className="block truncate text-xs text-cinza-medio" title={r.detalhe}>
                          {r.detalhe}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <Interruptor
                          ligado={c.ler}
                          rotulo={`Lê as mensagens: ${c.nome}`}
                          desabilitado={mudando !== null}
                          aoMudar={(v) => mudar(c, "ler", v)}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1">
                          <Interruptor
                            ligado={c.guardar}
                            rotulo={`Guarda arquivos: ${c.nome}`}
                            desabilitado={mudando !== null}
                            aoMudar={(v) => mudar(c, "guardar", v)}
                          />
                          {(c.quarentenaTheHouse || c.outrasGuardas.length > 0) && (
                            <DicaCalculo
                              rotulo={`Outras guardas de ${c.nome}`}
                              texto={[
                                ...(c.quarentenaTheHouse
                                  ? ["Neste canal a guarda é a quarentena da The House (documento e foto, que a Nara organiza na pasta do cliente)."]
                                  : []),
                                ...c.outrasGuardas,
                              ].join(" ")}
                            />
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">{c.atende}</td>
                      <td className="px-3 py-2">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${s.classe}`}>{s.rotulo}</span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-cinza-medio">
                        {c.ultimaMensagemEm ? dataHoraBr(Date.parse(c.ultimaMensagemEm)) : "-"}
                      </td>
                    </tr>
                  );
                })}
                {visiveis.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-cinza-medio">
                      Nenhum canal com esse filtro.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </TabelaRolavel>
        </>
      )}
    </div>
  );
}
