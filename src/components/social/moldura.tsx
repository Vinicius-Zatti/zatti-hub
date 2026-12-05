"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Icone, IconeRede, type NomeIcone } from "@/components/social/icones";
import { REDES, ROTULO_REDE, type Perfil } from "@/lib/social/tipos";

/** Moldura do Social, igual à do LK Social: menu de ícones à esquerda, topo com título, perfil, rede, período,
 * tema, notificações e "Nova publicação". Filtros ficam na URL (?perfil=&rede=&dias=). */

type Item = { nome: string; icone: NomeIcone; href?: string };
const GRUPOS: Item[][] = [
  [
    { nome: "Dashboard", icone: "dashboard", href: "/social/dashboard" },
    { nome: "Calendário", icone: "calendario", href: "/social/calendario" },
    { nome: "Publicações", icone: "publicacoes", href: "/social/publicacoes" },
    { nome: "Biblioteca", icone: "biblioteca" },
    { nome: "Campanhas", icone: "campanhas" },
  ],
  [
    { nome: "Perfis", icone: "perfis", href: "/social/perfis" },
    { nome: "Caixa de entrada", icone: "caixa" },
    { nome: "Aprovações", icone: "aprovacoes" },
  ],
  [
    { nome: "Agente de IA", icone: "agente" },
    { nome: "Analytics", icone: "analytics", href: "/social/analytics" },
  ],
];
const TITULO: Record<string, string> = {
  dashboard: "Dashboard",
  calendario: "Calendário editorial",
  publicacoes: "Publicações",
  perfis: "Perfis",
  contas: "Contas sociais",
  analytics: "Analytics",
  configuracoes: "Configurações",
};
const COM_FILTROS = ["dashboard", "analytics", "calendario", "publicacoes"];
const COM_PERIODO = ["dashboard", "analytics"];

export type Notificacao = { id: string; titulo: string; detalhe: string; quando: number; capa: string | null; status: "publicado" | "erro" };

export function MolduraSocial({ perfis, notificacoes, children }: { perfis: Perfil[]; notificacoes: Notificacao[]; children: React.ReactNode }) {
  const caminho = usePathname();
  const router = useRouter();
  const sp = useSearchParams();
  const tela = caminho.split("/")[2] ?? "dashboard";
  const [tema, setTema] = useState<"escuro" | "claro">("escuro");
  const [prefs, setPrefs] = useState({ densidade: "confortavel", animacoes: "sim" });
  const [aviso, setAviso] = useState<string | null>(null);
  const [sinoAberto, setSinoAberto] = useState(false);
  const [lidasAte, setLidasAte] = useState(0);

  useEffect(() => {
    const ler = () => {
      setTema(localStorage.getItem("social-tema") === "claro" ? "claro" : "escuro");
      setPrefs({ densidade: localStorage.getItem("social-densidade") ?? "confortavel", animacoes: localStorage.getItem("social-animacoes") ?? "sim" });
      setLidasAte(Number(localStorage.getItem("social-lidas-ate") ?? 0));
    };
    ler();
    window.addEventListener("social-prefs", ler);
    return () => window.removeEventListener("social-prefs", ler);
  }, []);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 6000);
    return () => clearTimeout(t);
  }, [aviso]);

  function trocarTema() {
    const novo = tema === "escuro" ? "claro" : "escuro";
    localStorage.setItem("social-tema", novo);
    setTema(novo);
    window.dispatchEvent(new Event("social-prefs"));
  }
  function filtrar(chave: string, valor: string | null) {
    const p = new URLSearchParams(sp.toString());
    if (valor) p.set(chave, valor);
    else p.delete(chave);
    router.push(`${caminho}${p.size ? `?${p}` : ""}`);
  }
  const busca = sp.size ? `?${sp}` : "";
  const perfil = sp.get("perfil") ?? "todos";
  const rede = sp.get("rede") ?? "todas";
  const dias = sp.get("dias") ?? "30";
  const naoLidas = notificacoes.filter((n) => n.quando > lidasAte).length;
  const dataHoje = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" }).format(new Date());
  const hoje = dataHoje[0].toUpperCase() + dataHoje.slice(1);

  const botaoMenu = (i: Item) => {
    const ativo = i.href && caminho.startsWith(i.href);
    const classe = `flex h-[38px] w-[42px] items-center justify-center rounded-xl transition ${ativo ? "bg-[var(--s-destaque)] text-[var(--s-destaque-texto)]" : "text-[var(--s-suave)] hover:bg-[var(--s-cartao)] hover:text-[var(--s-texto)]"} ${i.href ? "" : "opacity-45"}`;
    return i.href ? (
      <Link key={i.nome} href={`${i.href}${busca}`} title={i.nome} aria-label={i.nome} className={classe}>
        <Icone nome={i.icone} className="h-[18px] w-[18px]" />
      </Link>
    ) : (
      <button
        key={i.nome}
        type="button"
        title={`${i.nome} (em breve)`}
        aria-label={i.nome}
        onClick={() => setAviso(`"${i.nome}" será liberada nas próximas etapas. Por enquanto estão liberados Dashboard, Calendário, Publicações, Perfis e Analytics.`)}
        className={classe}
      >
        <Icone nome={i.icone} className="h-[18px] w-[18px]" />
      </button>
    );
  };

  return (
    <div className="social-app flex min-h-dvh font-sans" data-tema={tema} data-densidade={prefs.densidade} data-animacoes={prefs.animacoes}>
      <aside className="sticky top-0 flex h-dvh w-[76px] shrink-0 flex-col items-center gap-3 border-r border-[var(--s-borda)] bg-[var(--s-lateral)] py-3">
        <Link href="/escritorio" title="Voltar ao Zatti Hub" className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--s-cartao)]">
          {/* eslint-disable-next-line @next/next/no-img-element -- símbolo da marca, arquivo do logo */}
          <img src="/brand/zatti-hub-simbolo.svg" alt="Zatti" className="h-7 w-7" />
        </Link>
        {GRUPOS.map((g, n) => (
          <nav key={n} aria-label={`Menu ${n + 1}`} className="flex flex-col items-center gap-2 border-t border-[var(--s-borda)] pt-3">
            {g.map(botaoMenu)}
          </nav>
        ))}
        <nav aria-label="Configurações" className="flex flex-col items-center gap-2 border-t border-[var(--s-borda)] pt-3">
          {botaoMenu({ nome: "Configurações", icone: "configuracoes", href: "/social/configuracoes" })}
        </nav>
        <span className="mt-auto flex h-8 w-8 items-center justify-center rounded-full bg-[var(--s-destaque)] text-xs font-bold text-[var(--s-destaque-texto)]" title="Vinícius">
          V
        </span>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex min-h-[73px] flex-wrap items-center gap-3 border-b border-[var(--s-borda)] bg-[var(--s-fundo)]/95 px-5 py-2 backdrop-blur">
          <div className="mr-auto">
            <h1 className="font-display text-[28px] font-bold uppercase leading-none tracking-wide">{TITULO[tela] ?? "Social"}</h1>
            <p className="mt-1 text-xs text-[var(--s-suave)]" suppressHydrationWarning>{hoje}</p>
          </div>
          {COM_FILTROS.includes(tela) && (
            <>
              <label className="flex h-10 items-center gap-2 rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao)] px-3 text-[13px] font-semibold">
                <Icone nome="loja" className="h-4 w-4 text-[var(--s-suave)]" />
                <span className="sr-only">Perfil</span>
                <select value={perfil} onChange={(e) => filtrar("perfil", e.target.value === "todos" ? null : e.target.value)} className="min-w-44 bg-transparent outline-none">
                  <option value="todos">Todos os perfis</option>
                  {perfis.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </label>
              <div role="group" aria-label="Rede" className="flex h-10 items-center gap-0.5 rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao)] p-1">
                {(["todas", ...REDES] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={rede === r}
                    onClick={() => filtrar("rede", r === "todas" ? null : r)}
                    className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold ${rede === r ? "bg-[var(--s-destaque)] text-[var(--s-destaque-texto)]" : "text-[var(--s-suave)] hover:text-[var(--s-texto)]"}`}
                  >
                    {r !== "todas" && <IconeRede rede={r} />}
                    {r === "todas" ? "Todas" : ROTULO_REDE[r]}
                  </button>
                ))}
              </div>
            </>
          )}
          {COM_PERIODO.includes(tela) && (
            <div role="group" aria-label="Período" className="flex h-10 items-center gap-0.5 rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao)] p-1">
              {["7", "30", "90"].map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={dias === d}
                  onClick={() => filtrar("dias", d === "30" ? null : d)}
                  className={`h-8 rounded-lg px-2.5 text-[13px] font-semibold ${dias === d ? "bg-[var(--s-destaque)] text-[var(--s-destaque-texto)]" : "text-[var(--s-suave)] hover:text-[var(--s-texto)]"}`}
                >
                  {d} dias
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={trocarTema}
            title={tema === "escuro" ? "Ativar tema claro" : "Ativar tema escuro"}
            aria-label={tema === "escuro" ? "Ativar tema claro" : "Ativar tema escuro"}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao)]"
          >
            <Icone nome={tema === "escuro" ? "sol" : "lua"} />
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setSinoAberto((v) => !v)}
              aria-label={`Notificações: ${naoLidas} nova(s)`}
              title="Notificações"
              className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao)]"
            >
              <Icone nome="sino" />
              {naoLidas > 0 && (
                <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--s-vermelho)] px-1 text-[10px] font-bold text-white">{naoLidas}</span>
              )}
            </button>
            {sinoAberto && (
              <div className="absolute right-0 top-12 z-30 w-80 rounded-2xl border border-[var(--s-borda)] bg-[var(--s-cartao)] p-3 shadow-2xl">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-sm font-bold">Notificações</p>
                  <button
                    type="button"
                    onClick={() => {
                      const agora = Date.now();
                      localStorage.setItem("social-lidas-ate", String(agora));
                      setLidasAte(agora);
                    }}
                    className="text-xs font-semibold text-[var(--s-destaque)]"
                  >
                    Marcar como lidas
                  </button>
                </div>
                <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto">
                  {notificacoes.length === 0 && <li className="py-6 text-center text-xs text-[var(--s-suave)]">Nada por aqui ainda.</li>}
                  {notificacoes.map((n) => (
                    <li key={n.id} className="flex items-center gap-3 rounded-xl p-2 hover:bg-[var(--s-cartao-2)]">
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${n.status === "erro" ? "bg-[var(--s-vermelho)]/15 text-[var(--s-vermelho)]" : "bg-[var(--s-verde)]/15 text-[var(--s-verde)]"}`}>
                        <Icone nome={n.status === "erro" ? "alerta" : "check"} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-semibold">
                          {n.quando > lidasAte && <span className="mr-1 text-[var(--s-vermelho)]">•</span>}
                          {n.status === "erro" ? "Falhou" : "Publicado"}
                        </p>
                        <p className="truncate text-xs text-[var(--s-suave)]">{n.titulo}</p>
                        <p className="text-[11px] text-[var(--s-suave)]">{n.detalhe}</p>
                      </div>
                      {n.capa && (
                        // eslint-disable-next-line @next/next/no-img-element -- prévia da mídia guardada no Vini
                        <img src={n.capa} alt="" className="h-9 w-9 shrink-0 rounded-md object-cover" />
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <Link
            href={`/social/publicacoes${busca}`}
            className="flex h-10 items-center gap-1.5 rounded-xl bg-[var(--s-destaque)] px-4 text-[13px] font-extrabold text-[var(--s-destaque-texto)] hover:brightness-110"
          >
            <Icone nome="mais" /> Nova publicação
          </Link>
        </header>

        <main className="flex-1 p-5">{children}</main>
      </div>

      {aviso && (
        <div role="status" className="fixed right-5 top-5 z-50 flex max-w-sm items-start gap-3 rounded-2xl border border-[var(--s-borda)] bg-[var(--s-cartao)] p-4 text-[13px] shadow-2xl">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--s-destaque-fundo)] text-[var(--s-destaque)]">
            <Icone nome="info" />
          </span>
          <p className="font-semibold">{aviso}</p>
          <button type="button" onClick={() => setAviso(null)} aria-label="Fechar aviso" className="text-[var(--s-suave)]">
            <Icone nome="fechar" />
          </button>
        </div>
      )}
    </div>
  );
}
