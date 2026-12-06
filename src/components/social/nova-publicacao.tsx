"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { agendarAction, legendaAction, pedirUploadAction } from "@/app/(app)/escritorio/publicacoes/actions";
import { salvarHashtagsAction } from "@/app/(social)/social/actions";
import { enviarMidia, prepararMidia, proporcaoFeed } from "@/components/publicacoes/preparar-midia";
import { IALegendas } from "@/components/social/ia-legendas";
import { Icone, IconeRede, type NomeIcone } from "@/components/social/icones";
import { PreviaSocial } from "@/components/social/previa-social";
import { Aviso, Cartao, Segmentado, classeBotao } from "@/components/social/ui";
import { ACEITOS, limitesFormato, problemaMidias } from "@/lib/publicacoes/midia";
import { FORMATOS, LIMITE_COLABORADORES, LIMITE_HASHTAGS, LIMITE_LEGENDA, ROTULO_FORMATO, type Formato } from "@/lib/publicacoes/tipos";
import { contarHashtags, horarioJaPassou, proximaHoraCheia } from "@/lib/publicacoes/validacao";
import { ROTULO_REDE, podePublicar, type ConfigSocial } from "@/lib/social/tipos";

type Arquivo = { chave: string; file: File; url: string };
const ICONE_FORMATO: Record<Formato, NomeIcone> = { feed: "quadrado", carrossel: "carrossel", reels: "reels", stories: "stories" };
const AJUDA: Record<Formato, string> = { feed: "1 foto ou vídeo", carrossel: "2 a 10 mídias", reels: "Vídeo em pé", stories: "Some em 24 h" };
const CAMPO = "w-full rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao-2)] px-3 py-2 text-[13px] outline-none focus:border-[var(--s-destaque)]";

/** "Nova publicação" igual à do LK Social, com a marca Zatti. A tela só sobe a mídia e grava na fila;
 * o publicador do Vini publica no horário. Nada sai sem o clique em Publicar/Agendar. */
export function NovaPublicacaoSocial({ config, diaInicial }: { config: ConfigSocial; diaInicial: string | null }) {
  const router = useRouter();
  const [cfg, setCfg] = useState(config);
  const conectadas = cfg.contas.filter(podePublicar);
  // Começa só com a primeira conta marcada: publicar em duas é escolha de quem clica.
  const [contas, setContas] = useState<string[]>(conectadas.slice(0, 1).map((c) => c.id));
  const [formato, setFormato] = useState<Formato>("feed");
  const [arquivos, setArquivos] = useState<Arquivo[]>([]);
  const [legenda, setLegenda] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [novaTag, setNovaTag] = useState("");
  const [colabs, setColabs] = useState<string[]>([]);
  const [colab, setColab] = useState("");
  const [tambemStory, setTambemStory] = useState(false);
  const [quando, setQuando] = useState<"agora" | "agendar">(diaInicial ? "agendar" : "agora");
  const [dataHora, setDataHora] = useState(() => (diaInicial ? `${diaInicial}T10:00` : proximaHoraCheia(Date.now())));
  const [ia, setIa] = useState<{ aberto: boolean; assunto: string; opcoes: string[]; carregando: boolean; erro: string | null }>({ aberto: false, assunto: "", opcoes: [], carregando: false, erro: null });
  const [config_, setConfigAberta] = useState(false);
  const [progresso, setProgresso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<string | null>(null);
  const criadas = useRef<string[]>([]);
  useEffect(() => () => criadas.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const stories = formato === "stories";
  const { max } = limitesFormato(formato);
  const textoFinal = useMemo(() => {
    const faltam = tags.filter((t) => !legenda.toLowerCase().includes(t.toLowerCase()));
    return faltam.length ? `${legenda.trimEnd()}${legenda.trim() ? "\n\n" : ""}${faltam.join(" ")}` : legenda;
  }, [legenda, tags]);
  const conta = cfg.contas.find((c) => c.id === contas[0])?.nome ?? conectadas[0]?.nome ?? "@viniciusczanetti";
  const problema =
    (contas.length === 0 ? "Escolha onde publicar." : null) ??
    (arquivos.length === 0 ? "O Instagram exige uma foto ou vídeo." : null) ??
    problemaMidias(formato, arquivos.map((a) => ({ tipo: a.file.type, tamanho: a.file.size }))) ??
    (textoFinal.length > LIMITE_LEGENDA ? `O texto passa de ${LIMITE_LEGENDA} caracteres.` : null) ??
    (contarHashtags(textoFinal) > LIMITE_HASHTAGS ? `No máximo ${LIMITE_HASHTAGS} hashtags.` : null);

  function escolher(lista: FileList | null) {
    if (!lista) return;
    const novos = [...lista].map((file) => ({ chave: `${file.name}-${file.size}-${Math.random()}`, file, url: URL.createObjectURL(file) }));
    criadas.current.push(...novos.map((a) => a.url));
    setArquivos((atuais) => (max === 1 ? novos.slice(0, 1) : [...atuais, ...novos].slice(0, max)));
    setFeito(null);
  }

  function convidar() {
    const u = colab.trim().replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9._]{1,30}$/.test(u) || colabs.includes(u) || colabs.length >= LIMITE_COLABORADORES) return;
    setColabs([...colabs, u]);
    setColab("");
  }

  async function adicionarTag() {
    const t = `#${novaTag.trim().replace(/^#+/, "").replace(/\s+/g, "")}`;
    if (t.length < 2) return;
    setNovaTag("");
    setTags((x) => (x.includes(t) ? x : [...x, t]));
    if (!cfg.hashtags.includes(t)) {
      const r = await salvarHashtagsAction({ hashtags: [...cfg.hashtags, t] });
      if (r.ok) setCfg(r.config);
    }
  }

  async function sugerir() {
    setIa((s) => ({ ...s, carregando: true, erro: null }));
    const r = await legendaAction({ formato, assunto: ia.assunto, legendaAtual: legenda });
    setIa((s) => ({ ...s, carregando: false, opcoes: r.ok ? r.opcoes : s.opcoes, erro: r.ok ? null : r.mensagem }));
  }

  async function publicar() {
    if (problema || progresso) return;
    setErro(null);
    if (quando === "agendar" && horarioJaPassou(dataHora, Date.now())) return setErro('Esse horário já passou. Escolha outro ou use "Agora".');
    try {
      const nomes: string[] = [];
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
      // Uma peça na fila por conta marcada; a mídia é a mesma. Se uma conta recusar, as anteriores já estão na fila.
      const feitas: string[] = [];
      let aviso: string | null = null;
      // A Página do Facebook não recebe Stories pela API: no Stories ela fica de fora e o resto segue.
      const destino = stories ? contas.filter((id) => cfg.contas.find((c) => c.id === id)?.rede !== "facebook") : contas;
      if (!destino.length) throw new Error("A Página do Facebook não recebe Stories por aqui. Escolha Feed, Carrossel ou Reels.");
      for (const id of destino) {
        const nome = cfg.contas.find((c) => c.id === id)?.nome ?? id;
        const r = await agendarAction({
          formato,
          midias: nomes,
          legenda: stories ? "" : textoFinal,
          titulo: "",
          colaboradores: stories ? [] : colabs,
          tambemStory: !stories && tambemStory,
          quando: quando === "agora" ? "agora" : dataHora,
          conta: id,
        });
        if (!r.ok) throw new Error(feitas.length ? `${nome}: ${r.mensagem} (${feitas.join(", ")} já está na fila)` : r.mensagem);
        feitas.push(nome);
        aviso = aviso ?? r.aviso;
      }
      const onde = feitas.join(" e ");
      setFeito(aviso ?? (quando === "agora" ? `Na fila (${onde}). O Vini publica no próximo minuto e avisa no grupo de Conteúdo.` : `Agendado (${onde}). O Vini publica no horário e avisa no grupo de Conteúdo.`));
      setArquivos([]);
      setLegenda("");
      setTags([]);
      setColabs([]);
      setTambemStory(false);
      router.refresh();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível publicar.");
    } finally {
      setProgresso(null);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,524px)_minmax(0,404px)] lg:justify-center">
      <Cartao titulo="Nova publicação" sub="Texto, foto ou vídeo, enviados pelo Vini direto para a Meta">
        <div className="flex flex-col gap-3 text-[13px]">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-[var(--s-suave)]">Onde publicar</span>
            <div className="flex flex-wrap gap-2">
              {cfg.contas.map((c) => {
                const pode = podePublicar(c);
                const marcado = contas.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={!pode}
                    aria-pressed={marcado}
                    title={pode ? `Publicar em ${c.nome}` : `${ROTULO_REDE[c.rede]}: conecte em Contas sociais para publicar aqui`}
                    onClick={() => setContas((x) => (marcado ? x.filter((y) => y !== c.id) : [...x, c.id]))}
                    className={`flex h-9 items-center gap-2 rounded-xl border px-3 font-bold disabled:opacity-40 ${marcado ? "border-[var(--s-destaque)] bg-[var(--s-destaque-fundo)]" : "border-[var(--s-borda)] bg-[var(--s-cartao-2)]"}`}
                  >
                    <IconeRede rede={c.rede} /> {c.nome}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-[var(--s-suave)]">Formato</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {FORMATOS.map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={formato === f}
                  onClick={() => {
                    setFormato(f);
                    setArquivos((a) => a.slice(0, limitesFormato(f).max));
                  }}
                  className={`flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left ${formato === f ? "border-[var(--s-destaque)] bg-[var(--s-destaque-fundo)]" : "border-[var(--s-borda)] bg-[var(--s-cartao-2)]"}`}
                >
                  <Icone nome={ICONE_FORMATO[f]} className={`h-4 w-4 ${formato === f ? "text-[var(--s-destaque)]" : "text-[var(--s-suave)]"}`} />
                  <b>{ROTULO_FORMATO[f]}</b>
                  <span className="text-[11px] text-[var(--s-suave)]">{AJUDA[f]}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-[var(--s-suave)]">Mídia {max > 1 ? `(${arquivos.length}/${max})` : ""}</span>
            <div className="flex flex-wrap gap-2">
              {arquivos.map((a, n) => (
                <div key={a.chave} className="relative h-[92px] w-[92px] overflow-hidden rounded-xl border border-[var(--s-borda)]">
                  {a.file.type.startsWith("video/") ? (
                    <video src={a.url} className="h-full w-full object-cover" muted />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:)
                    <img src={a.url} alt={`Mídia ${n + 1}`} className="h-full w-full object-cover" />
                  )}
                  <button type="button" aria-label="Tirar esta mídia" onClick={() => setArquivos(arquivos.filter((x) => x !== a))} className="absolute right-1 top-1 rounded-full bg-black/70 p-0.5 text-white">
                    <Icone nome="fechar" className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {arquivos.length < max && (
                <label className="flex h-[92px] w-[92px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[var(--s-borda)] text-[11px] font-semibold text-[var(--s-suave)] hover:border-[var(--s-destaque)]">
                  <Icone nome="imagemMais" className="h-5 w-5" /> Escolher mídia
                  <input type="file" className="sr-only" accept={ACEITOS.join(",")} multiple={max > 1} onChange={(e) => { escolher(e.target.files); e.target.value = ""; }} />
                </label>
              )}
            </div>
            <p className="text-[11px] text-[var(--s-suave)]">Uma foto (convertida para JPEG, entre 4:5 e 1,91:1) ou um vídeo, que no Instagram sai como Reels. Vídeo até 300 MB.</p>
          </div>

          {!stories && (
            <>
              <div className="rounded-xl border border-[var(--s-destaque)]/40 bg-[var(--s-destaque-fundo)] p-3">
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setIa((s) => ({ ...s, aberto: !s.aberto }))} className="flex flex-1 items-center gap-2 text-left font-bold text-[var(--s-destaque)]">
                    <Icone nome="ia" /> Sugerir legenda com IA
                  </button>
                  <button type="button" onClick={() => setConfigAberta(true)} className={classeBotao("borda", "h-8")}>
                    <Icone nome="ajustes" /> Configurar
                  </button>
                </div>
                {ia.aberto && (
                  <div className="mt-3 flex flex-col gap-2">
                    <textarea rows={2} maxLength={1500} value={ia.assunto} onChange={(e) => setIa((s) => ({ ...s, assunto: e.target.value }))} placeholder="Do que é o post? Se já escreveu um rascunho no texto, a IA melhora mantendo suas frases." className={CAMPO} />
                    <button type="button" disabled={ia.carregando || (ia.assunto.trim().length < 5 && legenda.trim().length < 5)} onClick={sugerir} className={classeBotao("destaque", "self-start")}>
                      {ia.carregando ? "Escrevendo..." : ia.opcoes.length ? "Sugerir de novo" : "Sugerir"}
                    </button>
                    {ia.erro && <Aviso tom="erro">{ia.erro}</Aviso>}
                    {ia.opcoes.map((o, n) => (
                      <div key={n} className="flex flex-col gap-1.5 rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao)] p-2.5">
                        <p className="whitespace-pre-line text-xs">{o}</p>
                        <button type="button" onClick={() => { setLegenda(o); setIa((s) => ({ ...s, aberto: false })); }} className="self-start text-xs font-bold text-[var(--s-destaque)]">
                          Usar esta
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="flex justify-between text-xs text-[var(--s-suave)]">
                  Texto <span>{textoFinal.length}/{LIMITE_LEGENDA}</span>
                </span>
                <textarea rows={6} value={legenda} onChange={(e) => setLegenda(e.target.value)} placeholder="Escreva a legenda do post..." className={CAMPO} />
              </label>

              <div className="flex flex-col gap-1.5">
                <span className="flex items-center gap-1 text-xs text-[var(--s-suave)]">
                  <Icone nome="hashtag" className="h-3.5 w-3.5" /> Hashtags · {tags.length} selecionada(s)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {cfg.hashtags.map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={tags.includes(t)}
                      onClick={() => setTags((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]))}
                      className={`h-8 rounded-full border px-3 text-xs font-semibold ${tags.includes(t) ? "border-[var(--s-destaque)] bg-[var(--s-destaque)] text-[var(--s-destaque-texto)]" : "border-[var(--s-borda)] text-[var(--s-suave)]"}`}
                    >
                      {t}
                    </button>
                  ))}
                  <span className="flex h-8 items-center rounded-full border border-[var(--s-borda)] pl-3 pr-1">
                    <input value={novaTag} onChange={(e) => setNovaTag(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), adicionarTag())} placeholder="nova hashtag" maxLength={40} className="w-24 bg-transparent text-xs outline-none" />
                    <button type="button" onClick={adicionarTag} aria-label="Adicionar hashtag" className="p-1 text-[var(--s-suave)]">
                      <Icone nome="mais" className="h-3.5 w-3.5" />
                    </button>
                  </span>
                </div>
                <p className="text-[11px] text-[var(--s-suave)]">Entram no fim do texto. O Instagram aceita até 30.</p>
              </div>

              <div className="flex flex-col gap-2 rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao-2)] p-3">
                <p className="flex items-center gap-1.5">
                  <Icone nome="pessoas" /> <b>Colaboradores no Instagram</b> <span className="text-xs text-[var(--s-suave)]">· opcional, até {LIMITE_COLABORADORES}</span>
                </p>
                <p className="text-xs text-[var(--s-suave)]">O post sai no seu perfil e vai junto para o perfil de cada colaborador que aceitar o convite no app do Instagram.</p>
                <div className="flex gap-2">
                  <input value={colab} onChange={(e) => setColab(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), convidar())} placeholder="@ usuario.do.perfil" className={CAMPO} />
                  <button type="button" disabled={colabs.length >= LIMITE_COLABORADORES} onClick={convidar} className={classeBotao("borda", "h-10 shrink-0")}>
                    <Icone nome="mais" /> Convidar
                  </button>
                </div>
                {colabs.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {colabs.map((c) => (
                      <span key={c} className="flex items-center gap-1 rounded-full bg-[var(--s-cartao)] px-2.5 py-1 text-xs font-semibold">
                        @{c}
                        <button type="button" aria-label={`Tirar @${c}`} onClick={() => setColabs(colabs.filter((x) => x !== c))}>
                          <Icone nome="fechar" className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--s-borda)] bg-[var(--s-cartao-2)] p-3">
                <input type="checkbox" checked={tambemStory} onChange={(e) => setTambemStory(e.target.checked)} className="mt-1 accent-[var(--s-destaque)]" />
                <span>
                  <b>Postar a mídia também no Stories</b>
                  <span className="block text-xs text-[var(--s-suave)]">
                    Sai como um Stories novo, com a mesma foto ou vídeo. Não é o &quot;compartilhar post&quot; do app: a Meta não libera isso para sistemas. Para compartilhar o post de verdade, use o app depois de publicar.
                  </span>
                </span>
              </label>
            </>
          )}

          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-[var(--s-suave)]">Quando</span>
            <div className="flex flex-wrap items-center gap-2">
              <Segmentado rotulo="Quando" valor={quando} aoMudar={setQuando} opcoes={[{ valor: "agora", texto: "Agora" }, { valor: "agendar", texto: "Agendar" }]} />
              {quando === "agendar" && <input type="datetime-local" aria-label="Data e hora (Brasília)" value={dataHora} onChange={(e) => setDataHora(e.target.value)} className={`${CAMPO} w-auto`} />}
            </div>
          </div>

          {(problema || erro) && <p className={`text-xs ${erro ? "text-[var(--s-vermelho)]" : "text-[var(--s-suave)]"}`}>{erro ?? problema}</p>}
          {feito && <Aviso tom="ok">{feito}</Aviso>}
          <button type="button" disabled={!!problema || !!progresso} onClick={publicar} className={classeBotao("destaque", "h-11 w-full")}>
            <Icone nome={quando === "agora" ? "enviar" : "agendar"} /> {progresso ?? (quando === "agora" ? "Publicar agora" : "Agendar publicação")}
          </button>
        </div>
      </Cartao>

      <div>
        <div className="lg:sticky lg:top-[90px]">
          <PreviaSocial formato={formato} midias={arquivos.map((a) => ({ url: a.url, video: a.file.type.startsWith("video/") }))} legenda={stories ? "" : textoFinal} colaboradores={stories ? [] : colabs} conta={conta} />
        </div>
      </div>
      {config_ && <IALegendas config={cfg} aoFechar={() => setConfigAberta(false)} aoSalvar={setCfg} />}
    </div>
  );
}
