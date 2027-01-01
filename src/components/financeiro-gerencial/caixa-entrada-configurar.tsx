"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { configurarAlertaAction, configurarCaixaAction, ligarParcelasAConferirAction } from "@/app/(app)/financeiro-gerencial/caixa-entrada/actions";
import { Interruptor } from "@/components/avaliacoes/ui";
import { NumeroDaZatti } from "@/components/financeiro-gerencial/numero-da-zatti";
import { SeletorComBusca } from "@/components/financeiro-gerencial/seletor-com-busca";
import type { ConfigCaixa, DestinatarioAlerta } from "@/lib/banco/caixa-entrada";

type Resposta = { ok: boolean; mensagem: string };

const CAMPO = "w-full rounded-md border border-cinza-claro px-2 py-1.5 text-sm text-cinza";

/** Seção "Configurar" da Caixa de Entrada (só Gestão/master): números autorizados no WhatsApp,
 * e-mails autorizados (endereço da unidade), pasta do Google Drive e quem recebe o alerta diário
 * de contas a pagar. */
export function CaixaEntradaConfigurar({ config, alertas }: { config: ConfigCaixa; alertas: DestinatarioAlerta[] }) {
  const [aberta, setAberta] = useState(false);
  return (
    <section className="rounded-lg border border-cinza-claro bg-branco">
      <button
        type="button"
        onClick={() => setAberta((a) => !a)}
        aria-expanded={aberta}
        className="flex w-full items-center justify-between px-4 py-3 text-left"
      >
        <span className="font-display text-lg font-bold text-azul-noite">Configurar</span>
        <span className="text-xs font-semibold text-azul-petroleo">{aberta ? "Fechar" : "Abrir"}</span>
      </button>
      {aberta && (
        <div className="grid gap-4 border-t border-cinza-claro p-4 lg:grid-cols-3">
          <ListaTelefones
            titulo="WhatsApp autorizado a mandar documentos"
            explicacao="Quem estiver nesta lista pode mandar foto, PDF ou XML da nota para o WhatsApp da Zatti, no número abaixo. O documento cai aqui na Caixa de Entrada desta unidade, já lido. Nota de número fora da lista não entra."
            extra={<NumeroDaZatti />}
            itens={config.remetentes}
            adicionar={(nome, telefone) => configurarCaixaAction({ acao: "adicionar_remetente", nome, telefone })}
            remover={(id) => configurarCaixaAction({ acao: "remover_remetente", id })}
          />
          {config.grupos.doVini ? (
            <GruposWhatsapp grupos={config.grupos} doVini={config.grupos.doVini} />
          ) : (
            config.grupos.autorizados.length > 0 && <GruposAutorizadosLeitura autorizados={config.grupos.autorizados} />
          )}
          {config.email && <PorEmail email={config.email} />}
          <PastaDrive pasta={config.pasta} />
          {config.parcelasAConferir !== null && <ChaveParcelasAConferir ligado={config.parcelasAConferir} />}
          <div className="flex flex-col gap-3">
            <ListaTelefones
              titulo="Alerta diário das 8h"
              explicacao="Em dia útil, às 8h, quem está nesta lista recebe no WhatsApp as contas a pagar e a receber que vencem no dia, com o total e o link. Dia sem conta não manda nada. Pode ser número ou grupo."
              itens={alertas}
              adicionar={(nome, telefone) => configurarAlertaAction({ acao: "adicionar", nome, telefone })}
              remover={(id) => configurarAlertaAction({ acao: "remover", id })}
            />
            {config.grupos.doVini && <GrupoDoAlerta alertas={alertas} doVini={config.grupos.doVini} />}
          </div>
        </div>
      )}
    </section>
  );
}

function ListaTelefones({
  titulo,
  explicacao,
  extra,
  itens,
  adicionar,
  remover,
}: {
  titulo: string;
  explicacao: string;
  extra?: ReactNode;
  itens: { id: string; nome: string; telefone: string }[];
  adicionar: (nome: string, telefone: string) => Promise<Resposta>;
  remover: (id: string) => Promise<Resposta>;
}) {
  const router = useRouter();
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [mensagem, setMensagem] = useState<Resposta | null>(null);
  const [isPending, startTransition] = useTransition();

  function executar(acao: () => Promise<Resposta>, limpar: boolean) {
    setMensagem(null);
    startTransition(async () => {
      const r = await acao();
      setMensagem(r);
      if (r.ok) {
        if (limpar) {
          setNome("");
          setTelefone("");
        }
        router.refresh();
      }
    });
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    executar(() => adicionar(nome.trim(), telefone.trim()), true);
  }

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-bold text-azul-noite">{titulo}</h3>
      <p className="text-xs text-cinza-medio">{explicacao}</p>
      {extra}
      <ul className="flex flex-col gap-1">
        {itens.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-2 rounded-md bg-off-white px-2 py-1.5 text-sm">
            <span className="truncate" title={`${i.nome} - ${i.telefone}`}>
              {i.nome} <span className="text-xs text-cinza-medio">{/\D/.test(i.telefone) ? "grupo" : i.telefone}</span>
            </span>
            <button
              type="button"
              onClick={() => executar(() => remover(i.id), false)}
              disabled={isPending}
              className="shrink-0 text-xs font-semibold text-vermelho disabled:opacity-50"
            >
              Remover
            </button>
          </li>
        ))}
        {itens.length === 0 && <li className="text-xs text-cinza-medio">Nenhum número cadastrado.</li>}
      </ul>
      <form onSubmit={enviar} className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} placeholder="Nome" aria-label="Nome" className={CAMPO} />
          <input
            value={telefone}
            onChange={(e) => setTelefone(e.target.value)}
            maxLength={20}
            inputMode="tel"
            placeholder="(31) 99999-9999"
            aria-label="Telefone com DDD"
            className={CAMPO}
          />
        </div>
        <button
          type="submit"
          disabled={isPending || nome.trim() === "" || telefone.replace(/\D/g, "").length < 10}
          className="self-start rounded-md bg-azul-noite px-3 py-1.5 text-xs font-bold text-branco disabled:opacity-50"
        >
          {isPending ? "Salvando..." : "+ Adicionar"}
        </button>
      </form>
      {mensagem && <p className={`text-xs ${mensagem.ok ? "text-verde" : "text-vermelho"}`}>{mensagem.mensagem}</p>}
    </div>
  );
}

/** Só a equipe Zatti vê (15/12/2026): liga, por cliente, as duplicatas da Sefaz em Contas a pagar. */
function ChaveParcelasAConferir({ ligado }: { ligado: boolean }) {
  const router = useRouter();
  const [mensagem, setMensagem] = useState<Resposta | null>(null);
  const [isPending, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-bold text-azul-noite">Parcelas a conferir em Contas a pagar</h3>
      <p className="text-xs text-cinza-medio">
        Ligada: o vencimento e o valor das notas da Sefaz ainda não lançadas aparecem em Contas a pagar, numa lista à parte. Não entram na DRE nem no saldo, e
        ninguém recebe aviso novo. Só a equipe Zatti vê esta chave.
      </p>
      <Interruptor
        ligado={ligado}
        rotulo="Parcelas a conferir em Contas a pagar"
        desabilitado={isPending}
        aoMudar={(valor) =>
          startTransition(async () => {
            const r = await ligarParcelasAConferirAction({ ligado: valor });
            setMensagem(r);
            if (r.ok) router.refresh();
          })
        }
      />
      {mensagem && <p className={`text-xs ${mensagem.ok ? "text-verde" : "text-vermelho"}`}>{mensagem.mensagem}</p>}
    </div>
  );
}

function PastaDrive({ pasta }: { pasta: ConfigCaixa["pasta"] }) {
  const router = useRouter();
  const [email, setEmail] = useState(pasta?.emailCompartilhar ?? "");
  const [mensagem, setMensagem] = useState<Resposta | null>(null);
  const [isPending, startTransition] = useTransition();

  function executar(input: Record<string, unknown>) {
    setMensagem(null);
    startTransition(async () => {
      const r = await configurarCaixaAction(input);
      setMensagem(r);
      if (r.ok) router.refresh();
    });
  }

  const situacao = pasta?.situacao ?? "desligada";

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-bold text-azul-noite">Pasta do Google Drive</h3>
      <p className="text-xs text-cinza-medio">
        Uma pasta no Drive onde a equipe solta notas e boletos. A cada poucos minutos o Vini lê o que entrou e traz para cá.
      </p>
      {situacao === "ativa" && (
        <div className="flex flex-col gap-2 rounded-md bg-verde/10 p-2 text-sm">
          <span className="font-semibold text-verde">Pasta ativa</span>
          {pasta?.link ? (
            <a href={pasta.link} target="_blank" rel="noopener noreferrer" className="break-all text-xs font-semibold text-azul-petroleo underline">
              Abrir a pasta no Drive
            </a>
          ) : (
            <span className="text-xs text-cinza-medio">Link ainda não informado.</span>
          )}
          {pasta?.emailCompartilhar && <span className="text-xs text-cinza-medio">Compartilhada com {pasta.emailCompartilhar}</span>}
          <button
            type="button"
            onClick={() => executar({ acao: "desligar_pasta" })}
            disabled={isPending}
            className="self-start rounded-md border border-vermelho px-3 py-1.5 text-xs font-semibold text-vermelho disabled:opacity-50"
          >
            Desligar leitura da pasta
          </button>
        </div>
      )}
      {situacao === "solicitada" && (
        <div className="flex flex-col gap-2 rounded-md bg-ambar/10 p-2 text-sm">
          <span className="font-semibold text-azul-noite">Pasta pedida, aguardando o Vini criar</span>
          <span className="text-xs text-cinza-medio">Em até 15 minutos o link aparece aqui.</span>
          <button
            type="button"
            onClick={() => executar({ acao: "desligar_pasta" })}
            disabled={isPending}
            className="self-start text-xs font-semibold text-vermelho disabled:opacity-50"
          >
            Cancelar pedido
          </button>
        </div>
      )}
      {situacao === "desligada" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            executar({ acao: "solicitar_pasta", email: email.trim() });
          }}
          className="flex flex-col gap-2"
        >
          <label className="flex flex-col gap-1 text-xs font-semibold text-cinza-medio">
            E-mail para compartilhar a pasta (opcional)
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={120} className={CAMPO} />
          </label>
          <button
            type="submit"
            disabled={isPending}
            className="self-start rounded-md bg-azul-noite px-3 py-1.5 text-xs font-bold text-branco disabled:opacity-50"
          >
            {isPending ? "Pedindo..." : "Pedir pasta"}
          </button>
        </form>
      )}
      {mensagem && <p className={`text-xs ${mensagem.ok ? "text-verde" : "text-vermelho"}`}>{mensagem.mensagem}</p>}
    </div>
  );
}

/** Bloco "Por e-mail" (23/11/2026): endereço conta+apelido da unidade e a lista de quem pode
 * encaminhar nota. Mesmo desenho da lista de números do WhatsApp. */
function PorEmail({ email }: { email: NonNullable<ConfigCaixa["email"]> }) {
  const router = useRouter();
  const [nome, setNome] = useState("");
  const [endereco, setEndereco] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [mensagem, setMensagem] = useState<Resposta | null>(null);
  const [isPending, startTransition] = useTransition();

  function executar(input: Record<string, unknown>, limpar: boolean) {
    setMensagem(null);
    startTransition(async () => {
      const r = await configurarCaixaAction(input);
      setMensagem(r);
      if (r.ok) {
        if (limpar) {
          setNome("");
          setEndereco("");
        }
        router.refresh();
      }
    });
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    executar({ acao: "adicionar_email", nome: nome.trim(), email: endereco.trim() }, true);
  }

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-bold text-azul-noite">Por e-mail</h3>
      <p className="text-xs text-cinza-medio">
        Encaminhe a nota para este endereço. Só entra e-mail vindo de quem está na lista abaixo. Aceita PDF, foto e XML até 3 MB.
      </p>
      {email.endereco ? (
        <div className="flex items-center justify-between gap-2 rounded-md bg-verde/10 p-2 text-sm">
          <code className="break-all text-xs font-semibold text-azul-noite">{email.endereco}</code>
          <button
            type="button"
            onClick={() =>
              navigator.clipboard?.writeText(email.endereco ?? "").then(
                () => setCopiado(true),
                () => setCopiado(false),
              )
            }
            className="shrink-0 rounded-md border border-azul-petroleo px-3 py-1.5 text-xs font-semibold text-azul-petroleo hover:bg-azul-petroleo/10"
          >
            {copiado ? "Copiado" : "Copiar endereço"}
          </button>
        </div>
      ) : (
        <p className="rounded-md bg-ambar/10 p-2 text-xs text-cinza-medio">O endereço aparece quando você autorizar o primeiro e-mail.</p>
      )}
      <ul className="flex flex-col gap-1">
        {email.autorizados.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-2 rounded-md bg-off-white px-2 py-1.5 text-sm">
            <span className="truncate" title={`${i.nome} - ${i.email}`}>
              {i.nome} <span className="text-xs text-cinza-medio">{i.email}</span>
            </span>
            <button
              type="button"
              onClick={() => executar({ acao: "remover_email", id: i.id }, false)}
              disabled={isPending}
              className="shrink-0 text-xs font-semibold text-vermelho disabled:opacity-50"
            >
              Remover
            </button>
          </li>
        ))}
        {email.autorizados.length === 0 && <li className="text-xs text-cinza-medio">Nenhum e-mail autorizado.</li>}
      </ul>
      <form onSubmit={enviar} className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} placeholder="Nome" aria-label="Nome" className={CAMPO} />
          <input
            type="email"
            value={endereco}
            onChange={(e) => setEndereco(e.target.value)}
            maxLength={120}
            placeholder="nome@empresa.com"
            aria-label="E-mail autorizado"
            className={CAMPO}
          />
        </div>
        <button
          type="submit"
          disabled={isPending || nome.trim() === "" || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(endereco.trim())}
          className="self-start rounded-md bg-azul-noite px-3 py-1.5 text-xs font-bold text-branco disabled:opacity-50"
        >
          {isPending ? "Salvando..." : "+ Autorizar e-mail"}
        </button>
      </form>
      {mensagem && <p className={`text-xs ${mensagem.ok ? "text-verde" : "text-vermelho"}`}>{mensagem.mensagem}</p>}
    </div>
  );
}

/** Grupos de WhatsApp autorizados (02/12/2026): alguns clientes mandam as notas no grupo. A lista vem dos grupos em
 * que o Vini está; o arquivo mandado no grupo autorizado cai nesta unidade. Texto do grupo nunca vem para o Hub. */
function GruposWhatsapp({ grupos, doVini }: { grupos: ConfigCaixa["grupos"]; doVini: { grupoId: string; nome: string }[] }) {
  const router = useRouter();
  const [grupoId, setGrupoId] = useState("");
  const [mensagem, setMensagem] = useState<Resposta | null>(null);
  const [isPending, startTransition] = useTransition();
  const jaAutorizados = new Set(grupos.autorizados.map((g) => g.grupoId));
  const opcoes = doVini.filter((g) => !jaAutorizados.has(g.grupoId)).map((g) => ({ id: g.grupoId, label: g.nome }));

  function executar(acao: () => Promise<Resposta>) {
    setMensagem(null);
    startTransition(async () => {
      const r = await acao();
      setMensagem(r);
      if (r.ok) {
        setGrupoId("");
        router.refresh();
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-bold text-azul-noite">Grupos de WhatsApp autorizados</h3>
      <p className="text-xs text-cinza-medio">
        Foto, PDF ou XML de nota mandado num grupo autorizado cai aqui na Caixa de Entrada desta unidade, já lido. O Vini precisa estar no
        grupo. A conversa do grupo não vem para o Hub e o Vini não responde nada no grupo.
      </p>
      {grupos.autorizados.length === 0 && <p className="text-xs text-cinza-medio">Nenhum grupo autorizado.</p>}
      <ul className="flex flex-col gap-1">
        {grupos.autorizados.map((g) => (
          <li key={g.id} className="flex items-center justify-between gap-2 rounded-md border border-cinza-claro px-2 py-1.5 text-sm">
            <span className="min-w-0 flex-1 truncate" title={g.nome}>
              {g.nome}
            </span>
            <button
              type="button"
              disabled={isPending}
              onClick={() => executar(() => configurarCaixaAction({ acao: "remover_grupo", id: g.id }))}
              className="text-xs font-semibold text-vermelho disabled:opacity-50"
            >
              Remover
            </button>
          </li>
        ))}
      </ul>
      {doVini.length === 0 ? (
        <p className="text-xs text-cinza-medio">A lista de grupos do Vini ainda não chegou. Ela é atualizada algumas vezes por dia.</p>
      ) : (
        <div className="flex flex-col gap-2">
          <SeletorComBusca value={grupoId} opcoes={opcoes} onChange={setGrupoId} placeholder="Escolha o grupo..." />
          <button
            type="button"
            disabled={isPending || !grupoId}
            onClick={() => executar(() => configurarCaixaAction({ acao: "adicionar_grupo", grupo_id: grupoId }))}
            className="self-start rounded-md bg-azul-noite px-3 py-1.5 text-xs font-bold text-branco disabled:opacity-50"
          >
            {isPending ? "Salvando..." : "Autorizar grupo"}
          </button>
        </div>
      )}
      {mensagem && <p className={`text-xs ${mensagem.ok ? "text-verde" : "text-vermelho"}`}>{mensagem.mensagem}</p>}
    </div>
  );
}

/** Alerta diário num grupo de WhatsApp (Vinícius, 16/12/2026). Só a equipe Zatti escolhe: a lista tem grupos de outros
 * clientes. A confirmação mostra o nome do grupo porque as contas da unidade vão para todos que estão nele. */
function GrupoDoAlerta({ alertas, doVini }: { alertas: DestinatarioAlerta[]; doVini: { grupoId: string; nome: string }[] }) {
  const router = useRouter();
  const [grupoId, setGrupoId] = useState("");
  const [mensagem, setMensagem] = useState<Resposta | null>(null);
  const [isPending, startTransition] = useTransition();
  const jaRecebem = new Set(alertas.map((a) => a.telefone));
  const opcoes = doVini.filter((g) => !jaRecebem.has(g.grupoId)).map((g) => ({ id: g.grupoId, label: g.nome }));
  const escolhido = opcoes.find((o) => o.id === grupoId);

  if (doVini.length === 0) return <p className="text-xs text-cinza-medio">A lista de grupos do Vini ainda não chegou. Ela é atualizada algumas vezes por dia.</p>;
  return (
    <div className="flex flex-col gap-2 border-t border-cinza-claro pt-3">
      <span className="text-xs font-semibold text-cinza-medio">Mandar para um grupo</span>
      <SeletorComBusca value={grupoId} opcoes={opcoes} onChange={setGrupoId} placeholder="Escolha o grupo..." />
      {escolhido && (
        <p className="text-xs text-cinza">
          Todos do grupo <strong>{escolhido.label}</strong> vão ver as contas desta unidade.
        </p>
      )}
      <button
        type="button"
        disabled={isPending || !escolhido}
        onClick={() => {
          setMensagem(null);
          startTransition(async () => {
            const r = await configurarAlertaAction({ acao: "adicionar_grupo", grupo_id: grupoId });
            setMensagem(r);
            if (r.ok) {
              setGrupoId("");
              router.refresh();
            }
          });
        }}
        className="self-start rounded-md bg-azul-noite px-3 py-1.5 text-xs font-bold text-branco disabled:opacity-50"
      >
        {isPending ? "Salvando..." : "+ Adicionar grupo"}
      </button>
      {mensagem && <p className={`text-xs ${mensagem.ok ? "text-verde" : "text-vermelho"}`}>{mensagem.mensagem}</p>}
    </div>
  );
}

/** Gestão da unidade: só vê os grupos já autorizados nela (quem autoriza é a equipe Zatti). */
function GruposAutorizadosLeitura({ autorizados }: { autorizados: { id: string; nome: string }[] }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-bold text-azul-noite">Grupos de WhatsApp autorizados</h3>
      <p className="text-xs text-cinza-medio">Nota mandada nestes grupos cai aqui na Caixa de Entrada. Para incluir ou tirar um grupo, fale com a equipe Zatti.</p>
      <ul className="flex flex-col gap-1">
        {autorizados.map((g) => (
          <li key={g.id} className="truncate rounded-md border border-cinza-claro px-2 py-1.5 text-sm" title={g.nome}>
            {g.nome}
          </li>
        ))}
      </ul>
    </div>
  );
}
