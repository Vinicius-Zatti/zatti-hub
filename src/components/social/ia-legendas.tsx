"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { estudarAction, salvarIAAction } from "@/app/(social)/social/actions";
import { Icone } from "@/components/social/icones";
import { Aviso, Segmentado, classeBotao } from "@/components/social/ui";
import type { ConfigIA, ConfigSocial } from "@/lib/social/tipos";

const CAMPO = "w-full rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao-2)] px-3 py-2 text-[13px] outline-none focus:border-[var(--s-destaque)]";

/** Modal "IA das legendas", igual ao do LK: Jeito de escrever, Aprendizado e Uso e custo. Grava no Vini. */
export function IALegendas({ config, aoFechar, aoSalvar }: { config: ConfigSocial; aoFechar: () => void; aoSalvar: (c: ConfigSocial) => void }) {
  const router = useRouter();
  const [aba, setAba] = useState<"jeito" | "aprendizado" | "uso">("jeito");
  const [ia, setIa] = useState<ConfigIA>(config.ia);
  const [guia, setGuia] = useState(config.guia?.texto ?? "");
  const [info, setInfo] = useState(config.guia);
  const [estado, setEstado] = useState<"livre" | "salvando" | "estudando">("livre");
  const [erro, setErro] = useState<string | null>(null);
  const muda = <K extends keyof ConfigIA>(k: K, v: ConfigIA[K]) => setIa((a) => ({ ...a, [k]: v }));

  async function salvar() {
    setEstado("salvando");
    setErro(null);
    const r = await salvarIAAction({ ia, ...(guia.trim() && guia !== (config.guia?.texto ?? "") ? { guiaTexto: guia } : {}) });
    setEstado("livre");
    if (!r.ok) return setErro(r.mensagem);
    aoSalvar(r.config);
    router.refresh();
    aoFechar();
  }
  async function estudar() {
    setEstado("estudando");
    setErro(null);
    const r = await estudarAction();
    setEstado("livre");
    if (!r.ok) return setErro(r.mensagem);
    setGuia(r.config.guia?.texto ?? "");
    setInfo(r.config.guia);
    aoSalvar(r.config);
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="IA das legendas" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={aoFechar}>
      <div className="flex max-h-[92dvh] w-full max-w-[550px] flex-col rounded-2xl border border-[var(--s-borda)] bg-[var(--s-cartao)]" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-col gap-3 border-b border-[var(--s-borda)] p-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--s-destaque-fundo)] text-[var(--s-destaque)]">
              <Icone nome="ia" className="h-5 w-5" />
            </span>
            <div className="flex-1">
              <p className="text-[17px] font-bold">IA das legendas</p>
              <p className="text-xs text-[var(--s-suave)]">Como ela escreve, o que aprendeu com os posts e quanto já gastou.</p>
            </div>
            <button type="button" onClick={aoFechar} aria-label="Fechar" className={classeBotao("borda", "h-9 w-9 px-0")}>
              <Icone nome="fechar" />
            </button>
          </div>
          <div className="self-start">
            <Segmentado
              rotulo="Seção"
              valor={aba}
              aoMudar={setAba}
              opcoes={[
                { valor: "jeito", texto: "Jeito de escrever" },
                { valor: "aprendizado", texto: "Aprendizado" },
                { valor: "uso", texto: "Uso e custo" },
              ]}
            />
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4 text-[13px]">
          {aba === "jeito" && (
            <>
              <p className="text-[15px] font-bold">Jeito de escrever</p>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-[var(--s-suave)]">Tom de voz</span>
                <textarea rows={3} maxLength={1500} value={ia.tom} onChange={(e) => muda("tom", e.target.value)} className={CAMPO} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-[var(--s-suave)]">Regras (sempre / nunca), uma por linha</span>
                <textarea rows={4} maxLength={3000} value={ia.regras} onChange={(e) => muda("regras", e.target.value)} className={CAMPO} />
              </label>
              <div className="flex flex-col gap-1">
                <span className="text-xs text-[var(--s-suave)]">Emojis</span>
                <div className="self-start">
                  <Segmentado rotulo="Emojis" valor={ia.emoji} aoMudar={(v) => muda("emoji", v)} opcoes={[{ valor: "nenhum", texto: "Nenhum" }, { valor: "poucos", texto: "Poucos" }, { valor: "alguns", texto: "Alguns" }, { valor: "muitos", texto: "Muitos" }]} />
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-xs text-[var(--s-suave)]">Tamanho</span>
                <div className="self-start">
                  <Segmentado rotulo="Tamanho" valor={ia.tamanho} aoMudar={(v) => muda("tamanho", v)} opcoes={[{ valor: "curta", texto: "Curta" }, { valor: "media", texto: "Média" }, { valor: "longa", texto: "Longa" }]} />
                </div>
              </div>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-[var(--s-suave)]">Chamada final preferida (opcional)</span>
                <input maxLength={200} value={ia.chamada} onChange={(e) => muda("chamada", e.target.value)} placeholder="Ex.: Me chama no direct que eu te mostro." className={CAMPO} />
              </label>
              <p className="mt-2 text-[15px] font-bold">Hashtags e sugestões</p>
              <label className="flex items-center justify-between gap-3">
                <span>Quantas hashtags sugerir</span>
                <input type="number" min={0} max={30} value={ia.nHashtags} onChange={(e) => muda("nHashtags", Math.max(0, Math.min(30, Number(e.target.value) || 0)))} className={`${CAMPO} w-20 text-center`} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-[var(--s-suave)]">Hashtags que sempre entram (separe por espaço)</span>
                <input maxLength={300} value={ia.hashtagsFixas} onChange={(e) => muda("hashtagsFixas", e.target.value)} placeholder="#gestaoderestaurante" className={CAMPO} />
              </label>
              <div className="flex flex-col gap-1">
                <span className="text-xs text-[var(--s-suave)]">Opções por pedido</span>
                <div className="self-start">
                  <Segmentado rotulo="Opções por pedido" valor={String(ia.opcoes) as "1" | "2" | "3"} aoMudar={(v) => muda("opcoes", Number(v))} opcoes={[{ valor: "1", texto: "1" }, { valor: "2", texto: "2" }, { valor: "3", texto: "3" }]} />
                </div>
              </div>
            </>
          )}

          {aba === "aprendizado" && (
            <>
              <p className="flex items-center gap-2 text-[15px] font-bold">
                <Icone nome="livro" /> Aprender com as publicações
              </p>
              <p className="text-xs text-[var(--s-suave)]">
                A IA lê até 200 publicações do último ano, escreve um guia do jeito do perfil e usa as legendas que mais engajaram como exemplo. Você pode corrigir o guia à vontade.
              </p>
              <p className="text-xs">
                {info?.feitoEm ? (
                  <>
                    <b>{info.posts}</b> publicações lidas · guia feito em {new Date(info.feitoEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
                  </>
                ) : (
                  "Ainda sem guia aprendido: a IA usa o guia base da linha editorial."
                )}
              </p>
              <button type="button" disabled={estado !== "livre"} onClick={estudar} title="Busca as publicações no Instagram e a IA reescreve o guia (até 1 minuto e meio)" className={classeBotao("borda", "self-start")}>
                <Icone nome="ia" /> {estado === "estudando" ? "Estudando as publicações..." : info?.feitoEm ? "Buscar publicações e estudar de novo" : "Buscar publicações e estudar"}
              </button>
              <textarea rows={10} maxLength={12000} value={guia} onChange={(e) => setGuia(e.target.value)} placeholder="O guia aparece aqui depois do estudo." className={`${CAMPO} font-mono text-xs`} />
              <label className="flex items-center justify-between gap-3">
                <span>Usar o guia e os exemplos nas sugestões</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={ia.usarGuia}
                  onClick={() => muda("usarGuia", !ia.usarGuia)}
                  className={`relative h-6 w-11 rounded-full transition ${ia.usarGuia ? "bg-[var(--s-destaque)]" : "bg-[var(--s-borda)]"}`}
                >
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition ${ia.usarGuia ? "left-[22px]" : "left-0.5"}`} />
                </button>
              </label>
            </>
          )}

          {aba === "uso" && (
            <>
              <div className="grid grid-cols-3 gap-2">
                {[
                  [String(config.uso.hoje), "pedidos hoje"],
                  [String(config.uso.mes), "no mês"],
                  [`US$ ${config.uso.custoMes.toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 })}`, "gasto no mês"],
                ].map(([v, r]) => (
                  <div key={r} className="rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao-2)] p-3 text-center">
                    <p className="text-[17px] font-extrabold">{v}</p>
                    <p className="text-[11px] text-[var(--s-suave)]">{r}</p>
                  </div>
                ))}
              </div>
              <p className="text-[15px] font-bold">Limites</p>
              <div className="flex flex-col gap-1">
                <span className="text-xs text-[var(--s-suave)]">Modelo</span>
                <div className="self-start">
                  <Segmentado rotulo="Modelo" valor={ia.modelo} aoMudar={(v) => muda("modelo", v)} opcoes={[{ valor: "economico", texto: "Econômico (Haiku)" }, { valor: "caprichado", texto: "Caprichado (Sonnet)" }]} />
                </div>
                <p className="text-[11px] text-[var(--s-suave)]">O econômico custa uma fração de centavo por legenda. O caprichado custa cerca de 20 vezes mais.</p>
              </div>
              <label className="flex items-center justify-between gap-3">
                <span>Limite de pedidos por dia (todos juntos)</span>
                <input type="number" min={1} max={500} value={ia.limiteDia} onChange={(e) => muda("limiteDia", Math.max(1, Math.min(500, Number(e.target.value) || 1)))} className={`${CAMPO} w-20 text-center`} />
              </label>
            </>
          )}
          {erro && <Aviso tom="erro">{erro}</Aviso>}
        </div>

        <div className="flex gap-2 border-t border-[var(--s-borda)] p-3">
          <button type="button" onClick={aoFechar} className={classeBotao("borda", "h-11")}>
            Cancelar
          </button>
          <button type="button" disabled={estado !== "livre"} onClick={salvar} className={classeBotao("destaque", "h-11 flex-1")}>
            {estado === "salvando" ? "Salvando..." : "Salvar configurações"}
          </button>
        </div>
      </div>
    </div>
  );
}
