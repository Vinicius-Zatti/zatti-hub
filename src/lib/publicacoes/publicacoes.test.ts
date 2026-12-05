import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { abaAtiva } from "@/components/escritorio/abas-escritorio";
import { cartoes, interacoesPost, porFormato, postsRecentes, serieComparada, topPosts } from "@/lib/publicacoes/analytics";
import { problemaMidias, recorteFeed, recorteProporcao } from "@/lib/publicacoes/midia";
import type { PostAnalytics } from "@/lib/publicacoes/tipos";
import {
  agendarSchema,
  contarHashtags,
  horarioJaPassou,
  horarioSaoPaulo,
  proximaHoraCheia,
  lerColaboradores,
  lerRespostaAnalytics,
  lerRespostaFila,
  paraInputSaoPaulo,
  reagendarSchema,
} from "@/lib/publicacoes/validacao";
import { assinarBilhete, urlUpload } from "@/lib/publicacoes/vini";

const NOME = `${"a".repeat(32)}.jpg`;
const base = { formato: "feed", midias: [NOME], legenda: "Oi", titulo: "", colaboradores: [], tambemStory: false, quando: "agora" };

describe("entrada da tela", () => {
  it("aceita o pedido certo e recusa o que o Vini recusaria", () => {
    expect(agendarSchema.safeParse(base).success).toBe(true);
    expect(agendarSchema.safeParse({ ...base, quando: "2026-12-06T12:00" }).success).toBe(true);
    expect(agendarSchema.safeParse({ ...base, midias: ["../x.jpg"] }).success).toBe(false);
    expect(agendarSchema.safeParse({ ...base, legenda: "x".repeat(2201) }).success).toBe(false);
    expect(agendarSchema.safeParse({ ...base, legenda: Array(31).fill("#a").join(" ") }).success).toBe(false);
    expect(agendarSchema.safeParse({ ...base, colaboradores: ["a", "b", "c", "d"] }).success).toBe(false);
    expect(agendarSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
  });
  it("colaboradores sem @, minúsculos e sem repetir; hashtags contadas", () => {
    expect(lerColaboradores("@Fulano.Silva, beltrano @fulano.silva")).toEqual(["fulano.silva", "beltrano"]);
    expect(contarHashtags("#cmv e #gestão_restaurante, não # sozinho")).toBe(2);
  });
  it("horário do input é de Brasília", () => {
    expect(horarioSaoPaulo("2026-12-06T12:00")).toBe("2026-12-06T15:00:00.000Z");
  });
});

describe("mídia", () => {
  it("limites por formato", () => {
    const foto = { tipo: "image/png", tamanho: 1000 };
    const video = { tipo: "video/mp4", tamanho: 1000 };
    expect(problemaMidias("feed", [foto])).toBeNull();
    expect(problemaMidias("carrossel", [foto])).toMatch(/pelo menos 2/);
    expect(problemaMidias("carrossel", Array(11).fill(foto))).toMatch(/10/);
    expect(problemaMidias("reels", [foto])).toMatch(/vídeo/);
    expect(problemaMidias("reels", [video])).toBeNull();
    expect(problemaMidias("stories", [{ tipo: "image/gif", tamanho: 1 }])).toMatch(/JPG/);
    expect(problemaMidias("feed", [{ tipo: "video/mp4", tamanho: 301 * 1024 * 1024 }])).toMatch(/300 MB/);
  });
  it("recorte do feed entre 4:5 e 1,91:1", () => {
    expect(recorteFeed(1080, 1920)).toEqual({ x: 0, y: 285, largura: 1080, altura: 1350 });
    expect(recorteFeed(3000, 1000)).toEqual({ x: 545, y: 0, largura: 1910, altura: 1000 });
    expect(recorteFeed(1080, 1080)).toEqual({ x: 0, y: 0, largura: 1080, altura: 1080 });
  });
});

describe("bilhete do upload", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("é o mesmo que o Vini confere (valor gerado por publicacoes-hub.js)", () => {
    expect(assinarBilhete("segredo-de-teste", 1765000000000, "nonce-de-teste-0001")).toBe(
      "1765000000000.nonce-de-teste-0001.aMRFFiFAHYhC3VpX6hYhsOwald0k2LNIlczpo4cgbL8",
    );
  });
  it("URL leva só o bilhete, nunca o token", () => {
    vi.stubEnv("VINI_URL", "https://vini.exemplo.com/");
    vi.stubEnv("ZATTI_HUB_OPERACAO_TOKEN", "token-secreto");
    const r = urlUpload(1765000000000);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.url).toMatch(/^https:\/\/vini\.exemplo\.com\/publicacoes\/midia\?bilhete=1765000600000\./);
      expect(r.url).not.toContain("token-secreto");
    }
  });
  it("sem configuração não monta URL", () => {
    vi.stubEnv("VINI_URL", "");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(urlUpload().ok).toBe(false);
  });
});

describe("leitura tolerante do Vini", () => {
  it("fila: item estranho sai e é contado", () => {
    const r = lerRespostaFila({
      ok: true,
      itens: [
        { id: "0000000a", formato: "carrossel", horario: "2026-12-06T15:00:00Z", titulo: "T", status: "agendado", midias: 3, origem: "hub", link: "javascript:x" },
        { id: "x", formato: "feed", horario: "2026-12-06T15:00:00Z", status: "agendado" },
      ],
    });
    expect(r?.ignorados).toBe(1);
    expect(r?.itens[0]).toMatchObject({ id: "0000000a", formato: "carrossel", midias: 3, origem: "hub", link: null });
    expect(lerRespostaFila({ ok: false })).toBeNull();
  });
  it("analytics: número ausente fica null, nunca 0", () => {
    const r = lerRespostaAnalytics({
      ok: true,
      metricas: {
        perfil: { seguidores: 1200 },
        periodos: { "7": { alcance: 100, views: 300, curtidas: null, anterior: { alcance: 50 } } },
        porDia: [{ dia: "2026-12-02", alcance: 5, interacoes: 1 }, { dia: "ruim" }],
        posts: [{ id: "p1", formato: "Reels", curtidas: 10, comentarios: 2 }],
      },
    });
    expect(r?.seguidores).toBe(1200);
    expect(r?.periodos["7"]?.atual).toMatchObject({ alcance: 100, views: 300, curtidas: null, compartilhamentos: null });
    expect(r?.periodos["7"]?.anterior?.alcance).toBe(50);
    expect(r?.periodos["30"]).toBeNull();
    expect(r?.porDia).toHaveLength(1);
    expect(cartoes(r!, "7").map((c) => c.rotulo)).toHaveLength(9);
  });
});

describe("contas do painel", () => {
  const post = (id: string, formato: string, curtidas: number | null, comentarios: number | null): PostAnalytics => ({
    id, link: null, quando: null, formato, legenda: "", capa: null, views: null, alcance: null, curtidas, comentarios, compartilhamentos: null, salvamentos: null,
  });
  it("interações por post, top e formatos ignoram post sem número", () => {
    const posts = [post("a", "Reels", 10, 2), post("b", "Foto", 3, null), post("c", "Reels", null, null), post("d", "Reels", 4, 0)];
    expect(interacoesPost(posts[2])).toBeNull();
    expect(topPosts(posts).map((p) => p.id)).toEqual(["a", "d", "b"]);
    expect(porFormato(posts)).toEqual([
      { formato: "Reels", posts: 2, interacoes: 16, mediaPorPost: 8 },
      { formato: "Foto", posts: 1, interacoes: 3, mediaPorPost: 3 },
    ]);
  });
  it("série atual x anterior; 90 dias sem anterior", () => {
    const porDia = Array.from({ length: 14 }, (_, i) => ({ dia: `2026-11-${String(i + 1).padStart(2, "0")}`, alcance: i, interacoes: null, views: null, seguidoresNovos: null }));
    const s = serieComparada(porDia, "7");
    expect(s[0]).toEqual({ dia: "2026-11-08", atual: 7, anterior: 0 });
    expect(serieComparada(porDia, "90").every((d) => d.anterior === null)).toBe(true);
  });
  it("aba Social acende no menu do Escritório (Publicações virou o Social)", () => {
    expect(abaAtiva("/social/dashboard")).toBe("/social/dashboard");
    expect(abaAtiva("/social/publicacoes")).toBe("/social/dashboard");
  });
});

describe("ajustes da revisão (05/12)", () => {
  it("padrão do Agendar é a próxima hora cheia de Brasília; horário passado é barrado antes de subir", () => {
    const agora = Date.parse("2026-12-05T16:20:00Z"); // 13h20 em Brasília
    expect(proximaHoraCheia(agora)).toBe("2026-12-05T14:00");
    expect(proximaHoraCheia(Date.parse("2026-12-06T02:30:00Z"))).toBe("2026-12-06T00:00");
    expect(horarioJaPassou("2026-12-05T12:00", agora)).toBe(true);
    expect(horarioJaPassou("2026-12-05T14:00", agora)).toBe(false);
  });
  it("carrossel recorta na proporção da primeira foto", () => {
    // Primeira foto saiu 4:5; a segunda, quadrada, perde as laterais; a terceira, em pé, perde em cima e embaixo.
    expect(recorteProporcao(1080, 1080, 0.8)).toEqual({ x: 108, y: 0, largura: 864, altura: 1080 });
    expect(recorteProporcao(1080, 1920, 0.8)).toEqual({ x: 0, y: 285, largura: 1080, altura: 1350 });
  });
  it("top posts e formatos só dos últimos 30 dias", () => {
    const agora = Date.parse("2026-12-05T12:00:00Z");
    const p = (id: string, dias: number | null) => ({ id, link: null, quando: dias == null ? null : agora - dias * 86400000, formato: "Reels", legenda: "", capa: null, views: null, alcance: null, curtidas: 1, comentarios: 0, compartilhamentos: null, salvamentos: null });
    expect(postsRecentes([p("a", 2), p("b", 40), p("c", null)], agora).map((x) => x.id)).toEqual(["a"]);
  });
});

describe("fila única do publicador (05/12)", () => {
  it("prévia: só nome de arquivo do Vini; vídeo reconhecido; nome estranho vira null", () => {
    const VID = `${"b".repeat(32)}.mp4`;
    const r = lerRespostaFila({
      ok: true,
      itens: [
        { id: "0000000a", formato: "reels", horario: "2026-12-06T15:00:00Z", status: "agendado", previa: VID },
        { id: "0000000b", formato: "feed", horario: "2026-12-06T15:00:00Z", status: "agendado", previa: "https://outro.site/x.jpg" },
        { id: "0000000c", formato: "teste", horario: "2026-12-06T15:00:00Z", status: "erro", previa: null },
      ],
    });
    expect(r?.itens.map((i) => [i.previa, i.previaVideo])).toEqual([
      [VID, true],
      [null, false],
      [null, false],
    ]);
  });
  it("reagendar: id do publicador e horário do input; volta para o input em Brasília", () => {
    expect(reagendarSchema.safeParse({ id: "0000000a", quando: "2026-12-07T18:30" }).success).toBe(true);
    expect(reagendarSchema.safeParse({ id: "0000000a", quando: "amanhã" }).success).toBe(false);
    expect(reagendarSchema.safeParse({ id: "x", quando: "2026-12-07T18:30" }).success).toBe(false);
    expect(paraInputSaoPaulo(Date.parse(horarioSaoPaulo("2026-12-07T18:30")))).toBe("2026-12-07T18:30");
  });
});
