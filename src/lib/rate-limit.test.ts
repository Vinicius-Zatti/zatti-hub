import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Chave que existe no app e não existe na função do banco derruba a ação inteira com "Limite de requisicao
// desconhecido": foi assim que a transferência manual ficou quebrada de 20/10 a 16/12/2026.
const PASTA = path.resolve("supabase/migrations");
const DEFINICAO = /create or replace function public\.consumir_limite_requisicao\(p_chave text\)[\s\S]*?\$\$;/gi;

function chavesDoApp(): string[] {
  const fonte = readFileSync(path.resolve("src/lib/rate-limit.ts"), "utf8");
  const tipo = fonte.match(/export type ChaveLimiteRequisicao =([\s\S]*?);/)?.[1] ?? "";
  return [...tipo.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
}

function chavesDoBanco(): string[] {
  const definicoes = readdirSync(PASTA)
    .filter((arquivo) => arquivo.endsWith(".sql"))
    .sort()
    .flatMap((arquivo) => readFileSync(path.join(PASTA, arquivo), "utf8").match(DEFINICAO) ?? []);
  return [...(definicoes.at(-1) ?? "").matchAll(/\('([a-z_]+)',\s*\d+,\s*\d+\)/g)].map((m) => m[1]);
}

describe("limite de requisições", () => {
  it("toda chave do app existe na versão mais recente da função do banco", () => {
    const app = chavesDoApp();
    const banco = chavesDoBanco();
    expect(app.length).toBeGreaterThan(50);
    expect(banco.length).toBeGreaterThan(50);
    expect(app.filter((chave) => !banco.includes(chave))).toEqual([]);
  });
});
