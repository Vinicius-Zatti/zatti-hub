"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { abrirDocumentoPainelAction, responderItemPainelAction } from "@/app/(app)/agenda/painel/actions";
import { SECOES_PAINEL, type ItemPainel } from "@/lib/agenda/painel";
import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";
import { ambienteDoNavegador } from "@/lib/agenda/ambiente";
import { ehConversaWhatsapp, linkDiretoDoWhatsapp } from "@/lib/agenda/link-conversa";
import { codigoDaAtaNoLink } from "@/lib/agenda/link-ata";
import { separarDocumentos, idDoDocumento, type DocumentoPainel } from "@/lib/agenda/documentos";
import { cliqueAbreOutraAba } from "@/lib/guarda-clique";
import { AtaSobreposta, useAtaSobreposta } from "@/components/atas/ata-sobreposta";
import { BotaoAbrirDocumento } from "@/components/botao-abrir-documento";
import { BotaoDitado } from "./botao-ditado";

/** Painel diário da Agenda: a sessão de Agenda preenche, Vinícius responde.
 * Cada item tem marcar, escolha (opções definidas pela Agenda), comentário e
 * Enviar. O envio vai para o banco e de lá para a sessão de Agenda do dia. */

type Rascunho = { marcado: boolean; escolha: string | null; comentario: string };

function somarDias(dataIso: string, dias: number): string {
  const [ano, mes, dia] = dataIso.split("-").map(Number);
  const base = new Date(Date.UTC(ano, mes - 1, dia));
  base.setUTCDate(base.getUTCDate() + dias);
  return base.toISOString().slice(0, 10);
}

function horaBr(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

const ehNegativa = (escolha: string | null) => Boolean(escolha && /^n[ãa]o\b/i.test(escolha));

function rascunhoDo(item: ItemPainel): Rascunho {
  return { marcado: item.marcado, escolha: item.escolha, comentario: item.comentario };
}

function mudou(item: ItemPainel, r: Rascunho): boolean {
  return r.marcado !== item.marcado || (r.escolha ?? null) !== (item.escolha ?? null) || r.comentario.trim() !== item.comentario;
}

const semAssinatura = () => () => {};
const noAppDoIphone = () => {
  const a = ambienteDoNavegador();
  return a.plataforma === "ios" && a.instalado;
};

/** Continua sendo link de verdade: Ctrl+clique e segurar o dedo ainda abrem a página da ata em outra aba. */
function LinkDaAta({ codigo, rotulo, classe, aoAbrir }: { codigo: string; rotulo: string; classe: string; aoAbrir: (codigo: string) => void }) {
  return (
    <a
      href={`/escritorio/atas/${codigo}`}
      className={classe}
      onClick={(e) => {
        if (cliqueAbreOutraAba(e, e.currentTarget)) return;
        e.preventDefault();
        aoAbrir(codigo);
      }}
    >
      {rotulo}
    </a>
  );
}

function LinkDoItem({ item, aoAbrirAta }: { item: ItemPainel; aoAbrirAta: (codigo: string) => void }) {
  const appDoIphone = useSyncExternalStore(semAssinatura, noAppDoIphone, () => false);
  if (!item.link) return null;
  const conversa = ehConversaWhatsapp(item.link);
  const rotulo = item.linkRotulo || (conversa ? "Abrir a conversa no WhatsApp" : "Abrir");
  const classe = "inline-flex w-fit items-center rounded-lg border border-azul-petroleo px-3 py-1.5 text-sm font-semibold text-azul-petroleo";
  const ata = codigoDaAtaNoLink(item.link);
  if (ata) return <LinkDaAta codigo={ata} rotulo={rotulo} classe={classe} aoAbrir={aoAbrirAta} />;
  const direto = appDoIphone && conversa ? linkDiretoDoWhatsapp(item.link) : item.link;
  if (direto !== item.link) return <a href={direto} className={classe}>{rotulo}</a>;
  return item.link.startsWith("/") ? (
    <Link href={item.link} className={classe}>{rotulo}</Link>
  ) : (
    <a href={item.link} target="_blank" rel="noopener noreferrer" className={classe}>{rotulo}</a>
  );
}

/** Um botão por documento (Vinícius, 21/12/2026: "tem que vir no botão abrir documento"). O arquivo do Hub abre
 * pelo link temporário: assim funciona também no app da tela de início do iPhone, sem pedir login de novo. */
function DocumentosDoItem({ documentos, aoAbrirAta }: { documentos: DocumentoPainel[]; aoAbrirAta: (codigo: string) => void }) {
  if (documentos.length === 0) return null;
  const classe =
    "inline-flex items-center self-start rounded-md bg-azul-petroleo px-3 py-1.5 text-xs font-bold text-branco hover:brightness-110";
  return (
    <div className="flex flex-wrap gap-2">
      {documentos.map((d) => {
        const ata = codigoDaAtaNoLink(d.link);
        if (ata) return <LinkDaAta key={d.link} codigo={ata} rotulo={d.rotulo} classe={classe} aoAbrir={aoAbrirAta} />;
        const id = idDoDocumento(d.link);
        return id ? (
          <BotaoAbrirDocumento key={d.link} rotulo={d.rotulo} obterLink={() => abrirDocumentoPainelAction(id)} />
        ) : (
          <a
            key={d.link}
            href={d.link}
            target="_blank"
            rel="noopener noreferrer"
            className={classe}
          >
            {d.rotulo}
          </a>
        );
      })}
    </div>
  );
}

function CartaoItem({
  item,
  rascunho,
  enviando,
  erro,
  aoMudar,
  aoEnviar,
  aoAbrirAta,
}: {
  item: ItemPainel;
  rascunho: Rascunho;
  enviando: boolean;
  erro: string | null;
  aoMudar: (r: Rascunho) => void;
  aoEnviar: () => void;
  aoAbrirAta: (codigo: string) => void;
}) {
  const pendente = mudou(item, rascunho);
  const { texto, documentos } = separarDocumentos(item.contexto);
  const [ouvindo, setOuvindo] = useState(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  const fundo = !item.respondivel
    ? "border-cinza-claro bg-branco"
    : ehNegativa(rascunho.escolha)
      ? "border-vermelho/40 bg-vermelho/5"
      : rascunho.marcado || rascunho.escolha
        ? "border-verde/40 bg-verde/5"
        : "border-cinza-claro bg-branco";

  return (
    <li className={`flex flex-col gap-2 rounded-lg border p-3 ${fundo}`}>
      <div className="flex items-start gap-3">
        {item.respondivel && (
          <input
            type="checkbox"
            aria-label={`Marcar: ${item.titulo}`}
            checked={rascunho.marcado}
            onChange={(e) => aoMudar({ ...rascunho, marcado: e.target.checked })}
            className="mt-1 h-5 w-5 shrink-0 accent-azul-petroleo"
          />
        )}
        <div className="min-w-0 flex-1">
          <p className="break-words font-semibold text-azul-noite">{item.titulo}</p>
          {texto && <p className="mt-0.5 whitespace-pre-line break-words text-sm text-cinza-medio">{texto}</p>}
        </div>
      </div>
      <DocumentosDoItem documentos={documentos} aoAbrirAta={aoAbrirAta} />
      <LinkDoItem item={item} aoAbrirAta={aoAbrirAta} />
      {item.respondivel && (
        <>
          {item.opcoes.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {item.opcoes.map((opcao) => {
                const sel = rascunho.escolha === opcao;
                return (
                  <button
                    key={opcao}
                    type="button"
                    aria-pressed={sel}
                    onClick={() => aoMudar({ ...rascunho, escolha: sel ? null : opcao })}
                    className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${
                      sel ? "border-azul-petroleo bg-azul-petroleo text-branco" : "border-cinza-claro text-azul-noite"
                    }`}
                  >
                    {opcao}
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex flex-wrap items-start gap-2">
            <textarea
              ref={campo}
              rows={1}
              maxLength={4000}
              placeholder="Comentário (opcional): digite ou toque em Falar"
              value={rascunho.comentario}
              onChange={(e) => aoMudar({ ...rascunho, comentario: e.target.value })}
              className="max-h-48 min-h-[40px] basis-full rounded-lg border border-cinza-claro bg-branco px-3 py-2 text-sm text-azul-noite [field-sizing:content] sm:min-w-0 sm:flex-1 sm:basis-0"
            />
            <BotaoDitado
              valor={rascunho.comentario}
              aoMudar={(comentario) => aoMudar({ ...rascunho, comentario: comentario.slice(0, 4000) })}
              aoMudarOuvindo={setOuvindo}
              aoFocarCampo={() => campo.current?.focus()}
              desabilitado={enviando}
            />
            <button
              type="button"
              disabled={!pendente || enviando || ouvindo}
              onClick={aoEnviar}
              className="flex-1 rounded-lg bg-azul-petroleo px-4 py-2 text-sm font-semibold text-branco disabled:opacity-40 sm:flex-none"
            >
              {enviando ? "Enviando..." : "Enviar"}
            </button>
          </div>
          {erro && <p className="text-sm text-vermelho">{erro}</p>}
          {item.respondidoEm && !pendente && (
            <p className="text-xs text-cinza-medio">Enviado às {horaBr(item.respondidoEm)}. A Agenda recebe sozinha.</p>
          )}
          {pendente && <p className="text-xs font-semibold text-ambar">Ainda não enviado.</p>}
        </>
      )}
    </li>
  );
}

export function PainelDiarioAgenda({
  data,
  hoje,
  itens,
  avisoData,
}: {
  data: string;
  hoje: string;
  itens: ItemPainel[];
  avisoData: string | null;
}) {
  const router = useRouter();
  const [rascunhos, setRascunhos] = useState<Record<string, Rascunho>>({});
  const [enviando, setEnviando] = useState<Record<string, boolean>>({});
  const [erros, setErros] = useState<Record<string, string | null>>({});
  const [enviandoTudo, setEnviandoTudo] = useState(false);
  const ata = useAtaSobreposta();

  const rascunhoDe = (item: ItemPainel) => rascunhos[item.id] ?? rascunhoDo(item);
  const respondiveis = itens.filter((i) => i.respondivel);
  const pendentes = respondiveis.filter((i) => mudou(i, rascunhoDe(i)));
  const respondidos = respondiveis.filter((i) => i.respondidoEm).length;

  const porSecao = useMemo(
    () => SECOES_PAINEL.map((s) => ({ ...s, itens: itens.filter((i) => i.secao === s.chave) })).filter((s) => s.itens.length > 0),
    [itens],
  );

  async function enviar(item: ItemPainel): Promise<boolean> {
    const r = rascunhoDe(item);
    setEnviando((e) => ({ ...e, [item.id]: true }));
    setErros((e) => ({ ...e, [item.id]: null }));
    const res = await responderItemPainelAction({ id: item.id, marcado: r.marcado, escolha: r.escolha, comentario: r.comentario });
    setEnviando((e) => ({ ...e, [item.id]: false }));
    if (!res.ok) {
      setErros((e) => ({ ...e, [item.id]: res.mensagem }));
      return false;
    }
    setRascunhos((atual) => {
      const resto = { ...atual };
      delete resto[item.id];
      return resto;
    });
    return true;
  }

  async function enviarUm(item: ItemPainel) {
    if (await enviar(item)) router.refresh();
  }

  async function enviarTudo() {
    setEnviandoTudo(true);
    for (const item of pendentes) await enviar(item);
    setEnviandoTudo(false);
    router.refresh();
  }

  const irPara = (d: string) => router.push(d === hoje ? "/agenda/painel" : `/agenda/painel?data=${d}`);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 pb-6 lg:pb-28">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-2xl font-bold text-azul-noite">Painel do dia {formatarDataBr(data)}</h1>
        <p className="text-sm text-cinza-medio">
          A Agenda preenche, você responde. Cada envio chega sozinho na sessão de Agenda do dia.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => irPara(somarDias(data, -1))} className="rounded-lg border border-cinza-claro px-3 py-2 text-sm font-semibold text-cinza-medio">
            Dia anterior
          </button>
          <button type="button" onClick={() => irPara(somarDias(data, 1))} className="rounded-lg border border-cinza-claro px-3 py-2 text-sm font-semibold text-cinza-medio">
            Próximo dia
          </button>
          {data !== hoje && (
            <button type="button" onClick={() => irPara(hoje)} className="text-sm font-semibold text-ambar underline">
              Voltar para hoje
            </button>
          )}
        </div>
      </header>

      {avisoData && <p className="rounded-lg border border-ambar bg-branco p-3 text-sm text-azul-noite">{avisoData}</p>}

      {porSecao.length === 0 ? (
        <p className="rounded-lg border border-cinza-claro bg-branco p-4 text-sm text-cinza-medio">
          A Agenda ainda não preencheu o painel deste dia.
        </p>
      ) : (
        porSecao.map((secao) => (
          <section key={secao.chave} className="rounded-lg border border-cinza-claro bg-branco p-4">
            <h2 className="mb-3 font-display text-lg font-bold text-azul-noite">{secao.titulo}</h2>
            <ul className="flex flex-col gap-3">
              {secao.itens.map((item) => (
                <CartaoItem
                  key={item.id}
                  item={item}
                  rascunho={rascunhoDe(item)}
                  enviando={Boolean(enviando[item.id]) || enviandoTudo}
                  erro={erros[item.id] ?? null}
                  aoMudar={(r) => setRascunhos((atual) => ({ ...atual, [item.id]: r }))}
                  aoEnviar={() => enviarUm(item)}
                  aoAbrirAta={ata.abrir}
                />
              ))}
            </ul>
          </section>
        ))
      )}

      {/* No celular o Hub tem barra de navegação fixa embaixo: aqui o envio fica no fim da lista; barra fixa só no desktop. */}
      {respondiveis.length > 0 && (
        <div className="rounded-lg border border-cinza-claro bg-branco px-4 py-3 lg:fixed lg:inset-x-0 lg:bottom-0 lg:z-20 lg:rounded-none lg:border-x-0 lg:border-b-0">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <span className="text-sm text-cinza-medio">
              {respondidos} de {respondiveis.length} respondidos{pendentes.length ? `, ${pendentes.length} sem enviar` : ""}
            </span>
            <button
              type="button"
              disabled={!pendentes.length || enviandoTudo}
              onClick={enviarTudo}
              className="rounded-lg bg-azul-petroleo px-4 py-2 text-sm font-semibold text-branco disabled:opacity-40"
            >
              {enviandoTudo ? "Enviando..." : `Enviar tudo${pendentes.length ? ` (${pendentes.length})` : ""}`}
            </button>
          </div>
        </div>
      )}

      <AtaSobreposta codigo={ata.codigo} onFechar={ata.fechar} />
    </div>
  );
}
