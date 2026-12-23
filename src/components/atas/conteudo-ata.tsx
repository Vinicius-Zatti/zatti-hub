import { DecisaoAta } from "@/components/atas/decisao-ata";
import { Selo, Vazio } from "@/components/clientes/ui";
import { ataAberta, situacaoAta, tarefasPorLado, type ItemAta } from "@/lib/operacao/atas";
import { dataHoraBr, diaBr } from "@/lib/operacao/quadro";
import type { TarefaAta } from "@/lib/operacao/tipos";

/** A ata inteira com a decisão no fim. Serve à página /escritorio/atas/ATA-xxx e à ata aberta por cima do
 * painel do dia (`ata-sobreposta.tsx`): mudou aqui, muda nas duas. */
export function ConteudoAta({ ata, aoDecidir }: { ata: ItemAta; aoDecidir?: () => void }) {
  const d = ata.detalhe;
  const s = situacaoAta(ata);
  const lados = tarefasPorLado(d.tarefas);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-cinza-medio">{ata.codigo}</span>
          <Selo tom={s.tom}>{s.rotulo}</Selo>
        </span>
        <h1 className="font-display text-2xl font-bold text-azul-noite">{ata.cliente ?? "Cliente não identificado"}</h1>
        <p className="text-sm text-cinza">
          {[d.reuniaoEm && `Reunião de ${diaBr(d.reuniaoEm)}`, ata.titulo].filter(Boolean).join(" · ")}
        </p>
        {ata.criadoEm && <p className="text-xs text-cinza-medio">Ata feita em {dataHoraBr(ata.criadoEm)}</p>}
      </header>

      <Bloco titulo="Resumo">
        {d.resumo.trim() ? <p className="whitespace-pre-wrap text-sm text-azul-noite">{d.resumo}</p> : <Vazio>Sem resumo.</Vazio>}
      </Bloco>

      <Bloco titulo="Decisões">
        {d.decisoes.length === 0 ? (
          <Vazio>Nenhuma decisão registrada.</Vazio>
        ) : (
          <ul className="list-disc pl-5 text-sm text-azul-noite">
            {d.decisoes.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        )}
      </Bloco>

      <div className="grid gap-4 lg:grid-cols-3">
        <ListaTarefas titulo="Tarefas do cliente" tarefas={lados.cliente} />
        <ListaTarefas titulo="Tarefas nossas" tarefas={lados.zatti} />
        <ListaTarefas titulo="Sem dono" tarefas={lados.semDono} aviso="Ninguém assumiu na reunião: defina no ajuste." />
      </div>

      <DecisaoAta
        codigo={ata.codigo}
        aberta={ataAberta(ata)}
        podeEnviar={d.podeEnviar}
        podeEnviarDepois={ata.acoes.includes("aprovar") && !ataAberta(ata)}
        canalNome={d.canalNome}
        mensagem={d.mensagem}
        aoDecidir={aoDecidir}
      />
    </div>
  );
}

function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1 rounded-lg border border-cinza-claro bg-branco p-4">
      <h2 className="text-xs font-bold uppercase tracking-wide text-cinza-medio">{titulo}</h2>
      {children}
    </section>
  );
}

function ListaTarefas({ titulo, tarefas, aviso }: { titulo: string; tarefas: TarefaAta[]; aviso?: string }) {
  return (
    <Bloco titulo={`${titulo} (${tarefas.length})`}>
      {tarefas.length === 0 ? (
        <Vazio>Nenhuma.</Vazio>
      ) : (
        <>
          {aviso && <p className="text-xs text-cinza-medio">{aviso}</p>}
          <ul className="flex flex-col gap-1 text-sm text-azul-noite">
            {tarefas.map((t, i) => (
              <li key={i} className="rounded-md border border-cinza-claro px-3 py-2">
                <span className="block">{t.tarefa}</span>
                <span className="text-xs text-cinza-medio">
                  {[t.responsavel, t.prazo && `prazo: ${t.prazo}`].filter(Boolean).join(" · ") || "sem responsável nem prazo"}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Bloco>
  );
}
