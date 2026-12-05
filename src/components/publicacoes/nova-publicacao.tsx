"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { agendarAction, pedirUploadAction } from "@/app/(app)/escritorio/publicacoes/actions";
import { GerarLegenda } from "@/components/publicacoes/gerar-legenda";
import { enviarMidia, prepararMidia, proporcaoFeed } from "@/components/publicacoes/preparar-midia";
import { PreviaPublicacao } from "@/components/publicacoes/previa-publicacao";
import { ACEITOS, limitesFormato, problemaMidias } from "@/lib/publicacoes/midia";
import { AJUDA_FORMATO, FORMATOS, LIMITE_COLABORADORES, LIMITE_HASHTAGS, LIMITE_LEGENDA, ROTULO_FORMATO, type Formato } from "@/lib/publicacoes/tipos";
import { contarHashtags, horarioJaPassou, lerColaboradores, proximaHoraCheia } from "@/lib/publicacoes/validacao";

type Arquivo = { chave: string; file: File; url: string };

/** "Nova publicação" igual à do LK Social: formato, mídia, legenda (com IA), colaboradores, agora ou agendar,
 * prévia ao lado. A tela só grava e pede; o Vini publica no horário. Conta: @viniciusczanetti. */
export function NovaPublicacao({ aoAgendar }: { aoAgendar: () => void }) {
  const router = useRouter();
  const [formato, setFormato] = useState<Formato>("reels");
  const [arquivos, setArquivos] = useState<Arquivo[]>([]);
  const [legenda, setLegenda] = useState("");
  const [colabTexto, setColabTexto] = useState("");
  const [tambemStory, setTambemStory] = useState(false);
  const [quando, setQuando] = useState<"agora" | "agendar">("agendar");
  const [dataHora, setDataHora] = useState(() => proximaHoraCheia(Date.now()));
  const [progresso, setProgresso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<string | null>(null);

  // Prévias locais (blob:) só são liberadas ao sair da tela: a mesma URL segue em uso enquanto a mídia estiver na lista.
  const criadas = useRef<string[]>([]);
  useEffect(() => () => criadas.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const colaboradores = useMemo(() => lerColaboradores(colabTexto), [colabTexto]);
  const stories = formato === "stories";
  const { max } = limitesFormato(formato);
  const problema =
    problemaMidias(formato, arquivos.map((a) => ({ tipo: a.file.type, tamanho: a.file.size }))) ??
    (legenda.length > LIMITE_LEGENDA ? `A legenda passa de ${LIMITE_LEGENDA} caracteres.` : null) ??
    (contarHashtags(legenda) > LIMITE_HASHTAGS ? `No máximo ${LIMITE_HASHTAGS} hashtags.` : null) ??
    (!stories && colaboradores.length > LIMITE_COLABORADORES ? `No máximo ${LIMITE_COLABORADORES} colaboradores.` : null);

  function escolher(lista: FileList | null) {
    if (!lista) return;
    const novos = [...lista].map((file) => ({ chave: `${file.name}-${file.size}-${Math.random()}`, file, url: URL.createObjectURL(file) }));
    criadas.current.push(...novos.map((a) => a.url));
    setArquivos((atuais) => (max === 1 ? novos.slice(0, 1) : [...atuais, ...novos].slice(0, max)));
    setFeito(null);
  }

  async function agendar() {
    if (problema || progresso) return;
    setErro(null);
    if (quando === "agendar" && horarioJaPassou(dataHora, Date.now())) {
      setErro("Esse horário já passou. Escolha outro ou use \"Agora\".");
      return;
    }
    try {
      const nomes: string[] = [];
      // Carrossel: todas as fotos na proporção da primeira (o Instagram força todas a ela).
      const proporcao = formato === "carrossel" ? await proporcaoFeed(arquivos[0].file) : null;
      for (const [n, a] of arquivos.entries()) {
        setProgresso(`Preparando ${n + 1}/${arquivos.length}...`);
        const corpo = await prepararMidia(a.file, formato, proporcao);
        const tipo = a.file.type.startsWith("video/") ? a.file.type : "image/jpeg";
        const bilhete = await pedirUploadAction();
        if (!bilhete.ok) throw new Error(bilhete.mensagem);
        nomes.push(await enviarMidia(bilhete.url, corpo, tipo, (p) => setProgresso(`Enviando ${n + 1}/${arquivos.length}: ${p}%`)));
      }
      setProgresso(quando === "agora" ? "Mandando publicar..." : "Agendando...");
      const r = await agendarAction({
        formato,
        midias: nomes,
        legenda: stories ? "" : legenda,
        titulo: "",
        colaboradores: stories ? [] : colaboradores,
        tambemStory: !stories && tambemStory,
        quando: quando === "agora" ? "agora" : dataHora,
      });
      if (!r.ok) throw new Error(r.mensagem);
      setFeito(r.aviso ?? (quando === "agora" ? "Na fila. O Vini publica no próximo minuto e avisa no grupo de Conteúdo." : "Agendado. O Vini publica no horário e avisa no grupo de Conteúdo."));
      setArquivos([]);
      setLegenda("");
      setColabTexto("");
      setTambemStory(false);
      router.refresh();
      aoAgendar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível agendar.");
    } finally {
      setProgresso(null);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex flex-col gap-4 rounded-xl border border-cinza-claro bg-branco p-4">
        <p className="text-sm text-cinza">
          Conta: <span className="font-semibold text-azul-noite">@viniciusczanetti</span> (Instagram). Outras contas e o Facebook entram depois.
        </p>

        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-bold text-azul-noite">Formato</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {FORMATOS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={formato === f}
                title={AJUDA_FORMATO[f]}
                onClick={() => {
                  setFormato(f);
                  setArquivos((a) => a.slice(0, limitesFormato(f).max));
                }}
                className={`rounded-lg border px-3 py-2 text-left ${formato === f ? "border-azul-noite bg-azul-noite text-branco" : "border-cinza-claro text-azul-noite hover:border-azul-noite"}`}
              >
                <span className="block text-sm font-semibold">{ROTULO_FORMATO[f]}</span>
                <span className={`block text-xs ${formato === f ? "text-branco/80" : "text-cinza-medio"}`}>{AJUDA_FORMATO[f]}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-col gap-2">
          <label className="text-sm font-bold text-azul-noite" htmlFor="pub-midia">
            Mídia {max > 1 ? `(${arquivos.length}/${max})` : ""}
          </label>
          <input id="pub-midia" type="file" accept={ACEITOS.join(",")} multiple={max > 1} onChange={(e) => {
              escolher(e.target.files);
              e.target.value = "";
            }} className="text-sm" />
          <p className="text-xs text-cinza-medio">Foto vira JPEG e, no Feed e no Carrossel, é cortada no centro entre 4:5 e 1,91:1. Vídeo até 300 MB.</p>
          {arquivos.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {arquivos.map((a, n) => (
                <li key={a.chave} className="flex items-center gap-1 rounded-md border border-cinza-claro px-2 py-1 text-xs text-azul-noite">
                  {n + 1}. {a.file.name.slice(0, 24)}
                  <button type="button" title="Tirar esta mídia" onClick={() => setArquivos(arquivos.filter((x) => x !== a))} className="font-bold text-vermelho">
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {!stories && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-sm font-bold text-azul-noite" htmlFor="pub-legenda">
                Legenda
              </label>
              <span className="text-xs text-cinza-medio">
                {legenda.length}/{LIMITE_LEGENDA} · {contarHashtags(legenda)} hashtags
              </span>
            </div>
            <GerarLegenda formato={formato} legendaAtual={legenda} aoEscolher={setLegenda} />
            <textarea id="pub-legenda" rows={8} value={legenda} onChange={(e) => setLegenda(e.target.value)} className="rounded-lg border border-cinza-claro p-2 text-sm" />

            <label className="text-sm font-bold text-azul-noite" htmlFor="pub-colab">
              Colaboradores (até {LIMITE_COLABORADORES})
            </label>
            <input id="pub-colab" value={colabTexto} onChange={(e) => setColabTexto(e.target.value)} placeholder="@perfil1, @perfil2" className="rounded-lg border border-cinza-claro p-2 text-sm" />
            <p className="text-xs text-cinza-medio">O post vai também para o perfil de quem aceitar o convite no Instagram.</p>

            <label className="flex items-center gap-2 text-sm text-azul-noite">
              <input type="checkbox" checked={tambemStory} onChange={(e) => setTambemStory(e.target.checked)} />
              Postar a mídia também no Stories
            </label>
          </div>
        )}

        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-bold text-azul-noite">Quando</legend>
          <div className="flex flex-wrap items-center gap-3 text-sm text-azul-noite">
            <label className="flex items-center gap-1">
              <input type="radio" name="pub-quando" checked={quando === "agora"} onChange={() => setQuando("agora")} /> Agora
            </label>
            <label className="flex items-center gap-1">
              <input type="radio" name="pub-quando" checked={quando === "agendar"} onChange={() => setQuando("agendar")} /> Agendar
            </label>
            {quando === "agendar" && (
              <input type="datetime-local" aria-label="Data e hora (Brasília)" value={dataHora} onChange={(e) => setDataHora(e.target.value)} className="rounded-lg border border-cinza-claro p-1.5" />
            )}
          </div>
        </fieldset>

        {(problema || erro) && arquivos.length > 0 && (
          <p role="alert" className="rounded-lg border border-vermelho/40 bg-vermelho/5 px-3 py-2 text-sm text-vermelho">
            {erro ?? problema}
          </p>
        )}
        {feito && <p className="rounded-lg border border-verde/40 bg-verde/5 px-3 py-2 text-sm text-verde">{feito}</p>}
        <button
          type="button"
          disabled={!!problema || !!progresso}
          onClick={agendar}
          title={quando === "agora" ? "Sobe a mídia e o Vini publica no próximo minuto" : "Sobe a mídia e o Vini publica no horário escolhido"}
          className="self-start rounded-lg bg-azul-noite px-4 py-2 text-sm font-semibold text-branco hover:bg-azul-petroleo disabled:opacity-50"
        >
          {progresso ?? (quando === "agora" ? "Publicar agora" : "Agendar publicação")}
        </button>
      </div>

      <PreviaPublicacao formato={formato} midias={arquivos.map((a) => ({ url: a.url, video: a.file.type.startsWith("video/") }))} legenda={stories ? "" : legenda} colaboradores={stories ? [] : colaboradores} />
    </div>
  );
}
