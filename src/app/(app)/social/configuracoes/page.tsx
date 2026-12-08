import Link from "next/link";
import { Aparencia } from "@/components/social/aparencia";
import { Icone, type NomeIcone } from "@/components/social/icones";
import { Cartao, Vazio, classeBotao } from "@/components/social/ui";
import { requireEscritorio } from "@/lib/acesso";
import { createAdminClient } from "@/lib/supabase/admin";

const ABAS: { id: string; nome: string; icone: NomeIcone }[] = [
  { id: "acessos", nome: "Acessos", icone: "pessoas" },
  { id: "auditoria", nome: "Auditoria", icone: "historico" },
  { id: "redes", nome: "Redes sociais", icone: "link" },
  { id: "aparencia", nome: "Aparência", icone: "paleta" },
];
const ACAO: Record<string, { texto: string; icone: NomeIcone }> = {
  publicacao_agendar: { texto: "agendou ou mandou publicar", icone: "enviar" },
  publicacao_cancelar: { texto: "tirou uma publicação da fila", icone: "lixo" },
  publicacao_reagendar: { texto: "reagendou uma publicação", icone: "agendar" },
  publicacao_legenda: { texto: "pediu legenda à IA", icone: "ia" },
  social_perfis: { texto: "alterou os perfis", icone: "lapis" },
  social_contas: { texto: "alterou as contas sociais", icone: "link" },
  social_hashtags: { texto: "alterou as hashtags", icone: "hashtag" },
  social_ia_legendas: { texto: "alterou as configurações da IA das legendas", icone: "lapis" },
  social_estudo_ia: { texto: "pediu um novo estudo das publicações à IA", icone: "livro" },
};

type Registro = { id: string; acao: string; criado_em: string; user_id: string };

/** Auditoria do Social: o que foi feito no painel (publicações, agendamentos, IA, perfis e contas), por dia. */
async function lerAuditoria(): Promise<{ registros: Registro[]; nomes: Map<string, string> } | null> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("logs_auditoria")
      .select("id, acao, criado_em, user_id")
      .in("entidade", ["publicacao", "social"])
      .order("criado_em", { ascending: false })
      .limit(200);
    if (error) return null;
    const ids = [...new Set((data ?? []).map((r) => r.user_id))];
    const { data: perfis } = ids.length ? await admin.from("perfis").select("id, nome").in("id", ids) : { data: [] };
    return { registros: data ?? [], nomes: new Map((perfis ?? []).map((p: { id: string; nome: string | null }) => [p.id, p.nome ?? "Master"])) };
  } catch {
    return null;
  }
}

export default async function ConfiguracoesSocial({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const acesso = await requireEscritorio();
  const sp = await searchParams;
  const aba = ABAS.some((a) => a.id === sp.aba) ? (sp.aba as string) : "acessos";
  const auditoria = aba === "auditoria" ? await lerAuditoria() : null;
  const dia = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "long" }).toUpperCase();
  const porDia = new Map<string, Registro[]>();
  for (const r of auditoria?.registros ?? []) porDia.set(dia(r.criado_em), [...(porDia.get(dia(r.criado_em)) ?? []), r]);

  return (
    <div className="grid gap-4 lg:grid-cols-[200px_minmax(0,1fr)]">
      <nav aria-label="Configurações" className="flex h-fit flex-col gap-1 rounded-2xl border border-[var(--s-borda)] bg-[var(--s-cartao)] p-2">
        {ABAS.map((a) => (
          <Link
            key={a.id}
            href={`/social/configuracoes?aba=${a.id}`}
            className={`flex h-9 items-center gap-2 rounded-xl px-3 text-[13px] font-semibold ${aba === a.id ? "bg-[var(--s-destaque)] text-[var(--s-destaque-texto)]" : "hover:bg-[var(--s-cartao-2)]"}`}
          >
            <Icone nome={a.icone} /> {a.nome}
          </Link>
        ))}
      </nav>

      {aba === "acessos" && (
        <Cartao titulo="Acessos" sub="Quem entra no Social">
          <ul className="flex flex-col gap-2 text-[13px]">
            <li className="flex items-center gap-3 rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao-2)] p-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--s-destaque)] text-xs font-bold text-[var(--s-destaque-texto)]">{(acesso.usuarioNome ?? "V")[0]}</span>
              <div className="flex-1">
                <p className="font-bold">{acesso.usuarioNome ?? "Master"}</p>
                <p className="text-xs text-[var(--s-suave)]">Master · acesso total</p>
              </div>
            </li>
          </ul>
          <p className="mt-3 text-xs text-[var(--s-suave)]">
            Hoje o Social é só do master. Para dar acesso a alguém da equipe, use{" "}
            <Link href="/acessos" className="font-bold text-[var(--s-destaque)]">
              Acessos do Hub
            </Link>
            .
          </p>
        </Cartao>
      )}

      {aba === "auditoria" && (
        <Cartao titulo="Auditoria" sub="Tudo o que foi feito no painel: publicações, agendamentos e alterações. Do mais recente para o mais antigo.">
          {!auditoria && <Vazio>Não consegui ler a auditoria agora. Atualize a página.</Vazio>}
          {auditoria && auditoria.registros.length === 0 && <Vazio>Nada registrado ainda.</Vazio>}
          <div className="flex flex-col gap-4">
            {[...porDia.entries()].map(([d, lista]) => (
              <div key={d}>
                <p className="mb-2 text-[11px] font-bold text-[var(--s-suave)]">{d}</p>
                <ul className="s-lista flex flex-col gap-1">
                  {lista.map((r) => {
                    const a = ACAO[r.acao] ?? { texto: r.acao.replace(/_/g, " "), icone: "info" as NomeIcone };
                    return (
                      <li key={r.id} className="flex items-center gap-3 rounded-lg px-1 py-1.5 text-[13px]">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--s-cartao-2)] text-[var(--s-suave)]">
                          <Icone nome={a.icone} className="h-3.5 w-3.5" />
                        </span>
                        <p className="flex-1">
                          <b>{auditoria?.nomes.get(r.user_id) ?? "Master"}</b> {a.texto}
                        </p>
                        <span className="text-xs text-[var(--s-suave)]">{new Date(r.criado_em).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </Cartao>
      )}

      {aba === "redes" && (
        <Cartao titulo="Redes sociais" sub="Contas do Instagram, Facebook, YouTube e TikTok">
          <p className="mb-3 text-[13px] text-[var(--s-suave)]">Cadastre, conecte e escolha o perfil de cada conta.</p>
          <Link href="/social/contas" className={classeBotao("destaque")}>
            Gerenciar contas sociais <Icone nome="direita" />
          </Link>
        </Cartao>
      )}

      {aba === "aparencia" && (
        <Cartao titulo="Aparência" sub="Tema claro ou escuro e preferências visuais">
          <Aparencia />
        </Cartao>
      )}
    </div>
  );
}
