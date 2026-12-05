import { z } from "zod";
import { REDES, type ConfigSocial } from "@/lib/social/tipos";

/** Leitura tolerante da config do Vini e entrada estrita das actions do Social. */

const perfil = z.object({ id: z.string().max(40), nome: z.string().max(60), descricao: z.string().max(80).catch(""), cor: z.string().regex(/^#[0-9a-f]{6}$/i).catch("#c9882a"), tipo: z.enum(["pessoal", "marca"]).catch("pessoal") });
const conta = z.object({ id: z.string().max(40), rede: z.enum(REDES), perfil: z.string().max(40).nullable().catch(null), nome: z.string().max(80), conectada: z.boolean().catch(false) });
const ia = z.object({
  tom: z.string().catch(""),
  regras: z.string().catch(""),
  emoji: z.enum(["nenhum", "poucos", "alguns", "muitos"]).catch("poucos"),
  tamanho: z.enum(["curta", "media", "longa"]).catch("media"),
  chamada: z.string().catch(""),
  nHashtags: z.number().int().catch(3),
  hashtagsFixas: z.string().catch(""),
  opcoes: z.number().int().min(1).max(3).catch(3),
  modelo: z.enum(["economico", "caprichado"]).catch("economico"),
  limiteDia: z.number().int().catch(50),
  usarGuia: z.boolean().catch(true),
});
const config = z.object({
  perfis: z.array(perfil).min(1),
  contas: z.array(conta.nullable().catch(null)).transform((l) => l.filter((c): c is z.infer<typeof conta> => c != null)),
  hashtags: z.array(z.string().max(41)).catch([]),
  ia,
  guia: z.object({ texto: z.string(), feitoEm: z.string().nullable().catch(null), posts: z.number().catch(0) }).nullable().catch(null),
  uso: z.object({ hoje: z.number(), mes: z.number(), custoMes: z.number() }).catch({ hoje: 0, mes: 0, custoMes: 0 }),
});

export function lerConfigSocial(v: unknown): ConfigSocial | null {
  const r = config.safeParse(v);
  return r.success ? r.data : null;
}

const SEM_CONTROLE = (max: number) => z.string().max(max).refine((s) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(s));
export const salvarPerfisSchema = z.object({ perfis: z.array(z.object({ id: z.string().max(40), nome: z.string().trim().min(1).max(60), descricao: z.string().max(80), cor: z.string().regex(/^#[0-9a-f]{6}$/i), tipo: z.enum(["pessoal", "marca"]) })).min(1).max(20) }).strict();
export const salvarContasSchema = z.object({ contas: z.array(z.object({ id: z.string().max(40), rede: z.enum(REDES), perfil: z.string().max(40).nullable(), nome: z.string().trim().min(1).max(80), conectada: z.boolean() })).max(40) }).strict();
export const salvarHashtagsSchema = z.object({ hashtags: z.array(z.string().trim().min(1).max(40)).max(40) }).strict();
export const salvarIASchema = z
  .object({
    ia: z.object({
      tom: SEM_CONTROLE(1500),
      regras: SEM_CONTROLE(3000),
      emoji: z.enum(["nenhum", "poucos", "alguns", "muitos"]),
      tamanho: z.enum(["curta", "media", "longa"]),
      chamada: SEM_CONTROLE(200),
      nHashtags: z.number().int().min(0).max(30),
      hashtagsFixas: SEM_CONTROLE(300),
      opcoes: z.number().int().min(1).max(3),
      modelo: z.enum(["economico", "caprichado"]),
      limiteDia: z.number().int().min(1).max(500),
      usarGuia: z.boolean(),
    }),
    guiaTexto: SEM_CONTROLE(12000).optional(),
  })
  .strict();
