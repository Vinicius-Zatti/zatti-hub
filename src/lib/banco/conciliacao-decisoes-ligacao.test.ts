import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// 15/12/2026: a segunda ligação (movimento_igual_id) deixou a consulta ambígua e derrubou a tela de Conciliação.
describe("consulta das decisões da Conciliação", () => {
  it("diz qual ligação usar ao buscar o movimento", () => {
    const fonte = readFileSync(join(process.cwd(), "src/lib/banco/conciliacao-decisoes.ts"), "utf8");
    expect(fonte).toContain("fin_movimentos_importados!fin_conciliacao_decisoes_unidade_id_movimento_id_fkey(");
    expect(fonte).not.toMatch(/select\([^)]*fin_movimentos_importados\(/);
  });
});
