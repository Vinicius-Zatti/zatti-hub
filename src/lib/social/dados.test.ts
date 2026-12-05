import { describe, expect, it } from "vitest";
import type { ItemFila, LeituraAnalytics, PostAnalytics } from "@/lib/publicacoes/tipos";
import { formatosDoPeriodo, gradeMes, itensCalendario, kpisDashboard } from "@/lib/social/dados";
import { contasDoFiltro, filtroTemDados, lerFiltros, nomesDasContas, podePublicar, type ConfigSocial } from "@/lib/social/tipos";
import { agendarSchema, lerRespostaFila } from "@/lib/publicacoes/validacao";

const AGORA = Date.parse("2026-12-05T15:00:00Z");
const post = (id: string, diasAtras: number, formato = "Reels", link: string | null = null): PostAnalytics => ({
  id, link, quando: AGORA - diasAtras * 86400000, formato, legenda: id, capa: null, views: null, alcance: 10, curtidas: 1, comentarios: 1, compartilhamentos: null, salvamentos: null,
});
const item = (id: string, p: Partial<ItemFila>): ItemFila => ({
  id, formato: "reels", horario: AGORA, titulo: "", legenda: "x", status: "publicado", erro: null, link: null, colaboradores: [], midias: 1, junto: null, origem: "hub", previa: null, previaVideo: false, ...p,
});
const config: ConfigSocial = {
  perfis: [{ id: "vinicius", nome: "V", descricao: "", cor: "#c9882a", tipo: "pessoal" }, { id: "zatti", nome: "Z", descricao: "", cor: "#315a73", tipo: "marca" }],
  contas: [{ id: "ig-vinicius", rede: "instagram", perfil: "vinicius", nome: "@v", conectada: true }, { id: "yt", rede: "youtube", perfil: "zatti", nome: "Canal", conectada: false }],
  hashtags: [], ia: { tom: "", regras: "", emoji: "poucos", tamanho: "media", chamada: "", nHashtags: 3, hashtagsFixas: "", opcoes: 3, modelo: "economico", limiteDia: 50, usarGuia: true }, guia: null, uso: { hoje: 0, mes: 0, custoMes: 0 },
};

describe("Social: filtros", () => {
  it("lê perfil, rede e dias da URL com padrão seguro", () => {
    expect(lerFiltros({ perfil: "zatti", rede: "youtube", dias: "7" })).toEqual({ perfil: "zatti", rede: "youtube", dias: "7" });
    expect(lerFiltros({ perfil: "../x", rede: "orkut", dias: "15" })).toEqual({ perfil: "todos", rede: "todas", dias: "30" });
  });
  it("só tem número quando o filtro inclui o Instagram conectado", () => {
    expect(filtroTemDados(config, lerFiltros({}))).toBe(true);
    expect(filtroTemDados(config, lerFiltros({ perfil: "zatti" }))).toBe(false);
    expect(filtroTemDados(config, lerFiltros({ rede: "facebook" }))).toBe(false);
    expect(contasDoFiltro(config, lerFiltros({ perfil: "zatti" })).map((c) => c.id)).toEqual(["yt"]);
  });
});

describe("Social: dashboard", () => {
  const leitura: LeituraAnalytics = {
    atualizadoEm: AGORA, seguidores: 5000, alcance90Somado: true,
    periodos: { 7: { atual: { alcance: 1000, views: null, interacoes: 50, curtidas: null, comentarios: null, compartilhamentos: null, salvamentos: null, seguidoresNovos: 9 }, anterior: null }, 30: null, 90: null },
    porDia: Array.from({ length: 10 }, (_, i) => ({ dia: `2026-11-${String(25 + i).padStart(2, "0")}`.replace("2026-11-31", "2026-12-01").replace("2026-11-32", "2026-12-02").replace("2026-11-33", "2026-12-03").replace("2026-11-34", "2026-12-04"), alcance: i, interacoes: i, views: null, seguidoresNovos: null })),
    posts: [post("a", 1), post("b", 3, "Foto"), post("c", 10), post("d", 15)],
  };
  it("cartões com taxa de interação e publicações do período contra o anterior", () => {
    const k = kpisDashboard(leitura, "7", AGORA);
    expect(k.map((x) => x.atual)).toEqual([1000, 50, 9, 2]);
    expect(k[1].rodape).toBe("taxa de 5%");
    expect(k[3].anterior).toBe(1);
    expect(kpisDashboard({ ...leitura, posts: [post("a", 1)] }, "7", AGORA)[3].anterior).toBeNull();
    expect(k[0].serie).toHaveLength(7);
  });
  it("formatos somam os Stories publicados pelo painel", () => {
    const f = formatosDoPeriodo(leitura, [item("s", { formato: "stories", horario: AGORA - 86400000 })], "7", AGORA);
    expect(Object.fromEntries(f.map((x) => [x.nome, x.valor]))).toEqual({ Reels: 1, Foto: 1, Stories: 1 });
  });
});

describe("Social: calendário", () => {
  it("grade de 6 semanas começando na segunda", () => {
    const g = gradeMes(2026, 12);
    expect(g).toHaveLength(6);
    expect(g[0][0]).toBe("2026-11-30");
    expect(g[0][1]).toBe("2026-12-01");
  });
  it("junta painel e rede sem repetir o post que saiu pelo painel; teste e cancelado tratados", () => {
    const itens = itensCalendario(
      [item("1", { link: "https://ig/p/1" }), item("2", { formato: "teste", status: "agendado" }), item("3", { status: "cancelado" })],
      [post("x", 0, "Reels", "https://ig/p/1"), post("y", 2)],
    );
    expect(itens.map((i) => [i.id, i.status, i.origem])).toEqual([
      ["p-y", "publicado", "rede"],
      ["f-1", "publicado", "painel"],
      ["f-2", "teste", "painel"],
    ]);
  });
});

describe("Social: duas contas do Instagram (05/12)", () => {
  const zatti = { id: "ig-zatti", rede: "instagram" as const, perfil: "zatti", nome: "@vinicius.zatti", conectada: true };
  it("publica só em Instagram conectado e conhecido do publicador", () => {
    expect(podePublicar(zatti)).toBe(true);
    expect(podePublicar({ ...zatti, conectada: false })).toBe(false);
    expect(podePublicar({ ...zatti, id: "ig-outra" })).toBe(false);
    expect(podePublicar(config.contas[1])).toBe(false);
    expect(nomesDasContas({ ...config, contas: [...config.contas, zatti] })["ig-zatti"]).toBe("@vinicius.zatti");
  });
  it("a fila traz a conta de cada item; sem conta é o @viniciusczanetti", () => {
    const base = { id: "abcd1234", formato: "feed", horario: "2026-12-06T12:00:00Z", status: "agendado", midias: 1 };
    const r = lerRespostaFila({ ok: true, itens: [{ ...base, conta: "ig-zatti" }, { ...base, id: "abcd1235" }] });
    expect(r?.itens.map((i) => i.conta)).toEqual(["ig-zatti", "ig-vinicius"]);
  });
  it("o pedido de agendar aceita a conta e recusa conta malformada", () => {
    const e = { formato: "feed", midias: [`${"a".repeat(32)}.jpg`], legenda: "", titulo: "", colaboradores: [], tambemStory: false, quando: "agora" };
    expect(agendarSchema.safeParse({ ...e, conta: "ig-zatti" }).success).toBe(true);
    expect(agendarSchema.safeParse({ ...e, conta: "IG ZATTI!" }).success).toBe(false);
  });
});
