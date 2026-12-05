"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { salvarPerfisAction } from "@/app/(social)/social/actions";
import { Icone } from "@/components/social/icones";
import { Aviso, Cartao, classeBotao } from "@/components/social/ui";
import type { ConfigSocial, Perfil } from "@/lib/social/tipos";

const CAMPO = "rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao-2)] px-3 py-2 text-[13px] outline-none focus:border-[var(--s-destaque)]";
const novoPerfil = (): Perfil => ({ id: "", nome: "", descricao: "", cor: "#4f8cf7", tipo: "marca" });

/** "Unidades" do LK viraram Perfis: os donos das contas (Vinícius, Zatti, outros depois). Cada conta social
 * pertence a um perfil e o seletor do topo filtra por ele. */
export function Perfis({ config }: { config: ConfigSocial }) {
  const router = useRouter();
  const [perfis, setPerfis] = useState(config.perfis);
  const [editando, setEditando] = useState<{ n: number | null; p: Perfil } | null>(null);
  const [apagar, setApagar] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const ligadas = (id: string) => config.contas.filter((c) => c.perfil === id).length;

  async function gravar(lista: Perfil[]) {
    setSalvando(true);
    setErro(null);
    const r = await salvarPerfisAction({ perfis: lista });
    setSalvando(false);
    if (!r.ok) return setErro(r.mensagem), false;
    setPerfis(r.config.perfis);
    router.refresh();
    return true;
  }

  return (
    <div className="mx-auto flex max-w-[760px] flex-col gap-3">
      <Cartao
        titulo="Perfis"
        sub={
          <>
            Cadastre cada perfil que produz conteúdo (você, a Zatti, outros depois). Em <b>Contas sociais</b>, diga a qual perfil pertence cada Instagram, Facebook, YouTube e TikTok. O seletor do topo usa esta lista.
          </>
        }
        acao={
          <button type="button" onClick={() => setEditando({ n: null, p: novoPerfil() })} className={classeBotao("destaque", "h-10")}>
            <Icone nome="mais" /> Novo perfil
          </button>
        }
      />
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      {editando && (
        <Cartao titulo={editando.n == null ? "Novo perfil" : "Editar perfil"}>
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
            <input value={editando.p.nome} maxLength={60} onChange={(e) => setEditando({ ...editando, p: { ...editando.p, nome: e.target.value } })} placeholder="Nome (ex.: Food Sistemas)" className={CAMPO} />
            <input value={editando.p.descricao} maxLength={80} onChange={(e) => setEditando({ ...editando, p: { ...editando.p, descricao: e.target.value } })} placeholder="Descrição (ex.: Marca)" className={CAMPO} />
            <select value={editando.p.tipo} onChange={(e) => setEditando({ ...editando, p: { ...editando.p, tipo: e.target.value as Perfil["tipo"] } })} className={CAMPO}>
              <option value="pessoal">Pessoal</option>
              <option value="marca">Marca</option>
            </select>
            <input type="color" aria-label="Cor" value={editando.p.cor} onChange={(e) => setEditando({ ...editando, p: { ...editando.p, cor: e.target.value } })} className="h-10 w-12 rounded-lg bg-transparent" />
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={salvando || !editando.p.nome.trim()}
              onClick={async () => {
                const lista = editando.n == null ? [...perfis, editando.p] : perfis.map((p, i) => (i === editando.n ? editando.p : p));
                if (await gravar(lista)) setEditando(null);
              }}
              className={classeBotao("destaque")}
            >
              {salvando ? "Salvando..." : "Salvar"}
            </button>
            <button type="button" onClick={() => setEditando(null)} className={classeBotao("borda")}>
              Cancelar
            </button>
          </div>
        </Cartao>
      )}
      {perfis.map((p, n) => (
        <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--s-borda)] bg-[var(--s-cartao)] p-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl text-white" style={{ background: p.cor }}>
            <Icone nome={p.tipo === "marca" ? "campanhas" : "pessoas"} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold">
              {p.nome} {p.descricao && <span className="font-normal text-[var(--s-suave)]">· {p.descricao}</span>}
            </p>
            <p className="text-[11px] text-[var(--s-suave)]">
              {p.tipo === "marca" ? "Marca" : "Pessoal"} · {ligadas(p.id) ? `${ligadas(p.id)} conta(s) ligada(s)` : "nenhuma conta ligada ainda"}
            </p>
          </div>
          <span className="flex items-center gap-2 text-xs text-[var(--s-suave)]">
            Cor <span className="h-4 w-4 rounded" style={{ background: p.cor }} />
          </span>
          {apagar === p.id ? (
            <span className="flex items-center gap-2 text-xs">
              Apagar {p.nome}? As contas ficam sem perfil.
              <button type="button" disabled={salvando} onClick={async () => (await gravar(perfis.filter((x) => x.id !== p.id))) && setApagar(null)} className={classeBotao("perigo", "h-8")}>
                Sim, apagar
              </button>
              <button type="button" onClick={() => setApagar(null)} className={classeBotao("borda", "h-8")}>
                Voltar
              </button>
            </span>
          ) : (
            <>
              <button type="button" onClick={() => setEditando({ n, p })} className={classeBotao("borda", "h-9")}>
                <Icone nome="lapis" /> Editar
              </button>
              <button type="button" disabled={perfis.length === 1} onClick={() => setApagar(p.id)} aria-label={`Apagar ${p.nome}`} title={perfis.length === 1 ? "Precisa ter ao menos um perfil" : "Apagar perfil"} className={classeBotao("borda", "h-9 w-9 px-0")}>
                <Icone nome="lixo" />
              </button>
            </>
          )}
        </div>
      ))}
      <p className="text-center text-xs text-[var(--s-suave)]">
        Próximo passo:{" "}
        <Link href="/social/contas" className="font-bold text-[var(--s-destaque)]">
          ligar as contas aos perfis em Contas sociais
        </Link>
        .
      </p>
    </div>
  );
}
