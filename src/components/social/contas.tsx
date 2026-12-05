"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { salvarContasAction } from "@/app/(social)/social/actions";
import { Icone, IconeRede } from "@/components/social/icones";
import { Aviso, Cartao, classeBotao } from "@/components/social/ui";
import { CONTA_COM_DADOS, REDES, podePublicar, ROTULO_REDE, type Conta, type ConfigSocial, type Rede } from "@/lib/social/tipos";

const CAMPO = "rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao-2)] px-3 py-2 text-[13px] outline-none focus:border-[var(--s-destaque)]";
const COMO_CONECTAR: Record<Rede, string> = {
  instagram: "Conta profissional do Instagram ligada a uma página do Facebook. A conexão é feita pelo Anderson com o login do Facebook (permissões de publicação e métricas).",
  facebook: "Página do Facebook. A conexão é feita pelo Anderson com o login do Facebook da pessoa que administra a página.",
  youtube: "Canal do YouTube. A conexão é feita pelo Anderson com o login do Google do dono do canal (YouTube Data API).",
  tiktok: "Conta do TikTok. A conexão é feita pelo Anderson com o login do TikTok (TikTok for Developers, publicação de conteúdo).",
};

/** Contas sociais: cada conta (Instagram, Facebook, YouTube, TikTok) ligada a um perfil. Hoje só o Instagram do
 * @viniciusczanetti está conectado ao Vini; as outras ficam cadastradas e aparecem como "não conectada". */
export function Contas({ config }: { config: ConfigSocial }) {
  const router = useRouter();
  const [contas, setContas] = useState(config.contas);
  const [nova, setNova] = useState<{ rede: Rede; nome: string; perfil: string }>({ rede: "instagram", nome: "", perfil: config.perfis[0]?.id ?? "" });
  const [ajuda, setAjuda] = useState<string | null>(null);
  const [apagar, setApagar] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function gravar(lista: Conta[]) {
    setSalvando(true);
    setErro(null);
    const r = await salvarContasAction({ contas: lista });
    setSalvando(false);
    if (!r.ok) return setErro(r.mensagem), false;
    setContas(r.config.contas);
    router.refresh();
    return true;
  }

  return (
    <div className="mx-auto flex max-w-[860px] flex-col gap-3">
      <Cartao titulo="Contas sociais" sub="Instagram, Facebook, YouTube e TikTok de cada perfil, num lugar só. Diga a qual perfil cada conta pertence.">
        <div className="grid gap-2 sm:grid-cols-[auto_1fr_auto_auto]">
          <select aria-label="Rede" value={nova.rede} onChange={(e) => setNova({ ...nova, rede: e.target.value as Rede })} className={CAMPO}>
            {REDES.map((r) => (
              <option key={r} value={r}>
                {ROTULO_REDE[r]}
              </option>
            ))}
          </select>
          <input value={nova.nome} maxLength={80} onChange={(e) => setNova({ ...nova, nome: e.target.value })} placeholder="@usuario, nome da página ou do canal" className={CAMPO} />
          <select aria-label="Perfil" value={nova.perfil} onChange={(e) => setNova({ ...nova, perfil: e.target.value })} className={CAMPO}>
            {config.perfis.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={salvando || !nova.nome.trim()}
            onClick={async () => (await gravar([...contas, { id: "", rede: nova.rede, perfil: nova.perfil, nome: nova.nome.trim(), conectada: false }])) && setNova({ ...nova, nome: "" })}
            className={classeBotao("destaque", "h-10")}
          >
            <Icone nome="mais" /> Adicionar conta
          </button>
        </div>
      </Cartao>
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      {REDES.map((rede) => {
        const daRede = contas.filter((c) => c.rede === rede);
        return (
          <Cartao key={rede} titulo={<span className="flex items-center gap-2"><IconeRede rede={rede} className="h-4 w-4" /> {ROTULO_REDE[rede]}</span>} sub={`${daRede.length} conta(s)`}>
            {daRede.length === 0 && <p className="text-xs text-[var(--s-suave)]">Nenhuma conta do {ROTULO_REDE[rede]} ainda. Adicione acima.</p>}
            <ul className="flex flex-col gap-2">
              {daRede.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao-2)] p-2.5">
                  <IconeRede rede={c.rede} className="h-5 w-5" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-bold">{c.nome}</p>
                    <p className={`text-[11px] ${c.conectada ? "text-[var(--s-verde)]" : "text-[var(--s-suave)]"}`}>
                      {c.conectada ? (podePublicar(c) ? "Conectada · publica pelo Vini e traz as métricas todo dia às 8h" : "Conectada") : "Não conectada · cadastrada para quando conectar"}
                    </p>
                  </div>
                  <select
                    aria-label={`Perfil de ${c.nome}`}
                    value={c.perfil ?? ""}
                    disabled={salvando}
                    onChange={(e) => gravar(contas.map((x) => (x.id === c.id ? { ...x, perfil: e.target.value || null } : x)))}
                    className={CAMPO}
                  >
                    <option value="">Sem perfil</option>
                    {config.perfis.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </select>
                  {!c.conectada && (
                    <button type="button" onClick={() => setAjuda(ajuda === c.id ? null : c.id)} className={classeBotao("borda", "h-9")}>
                      <Icone nome="link" /> Conectar
                    </button>
                  )}
                  {!podePublicar(c) && c.id !== CONTA_COM_DADOS &&
                    (apagar === c.id ? (
                      <span className="flex items-center gap-2 text-xs">
                        Tirar {c.nome}?
                        <button type="button" disabled={salvando} onClick={async () => (await gravar(contas.filter((x) => x.id !== c.id))) && setApagar(null)} className={classeBotao("perigo", "h-8")}>
                          Sim, tirar
                        </button>
                        <button type="button" onClick={() => setApagar(null)} className={classeBotao("borda", "h-8")}>
                          Voltar
                        </button>
                      </span>
                    ) : (
                      <button type="button" onClick={() => setApagar(c.id)} aria-label={`Tirar ${c.nome}`} className={classeBotao("borda", "h-9 w-9 px-0")}>
                        <Icone nome="lixo" />
                      </button>
                    ))}
                  {ajuda === c.id && <p className="w-full rounded-lg bg-[var(--s-cartao)] p-2 text-xs text-[var(--s-suave)]">{COMO_CONECTAR[c.rede]} Peça pelo Vini: &quot;conectar {c.nome} no Social&quot;.</p>}
                </li>
              ))}
            </ul>
          </Cartao>
        );
      })}
    </div>
  );
}
