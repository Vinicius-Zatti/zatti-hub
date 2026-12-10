import { describe, expect, it } from "vitest";
import { acharAta, ordenarAtas, situacaoAta, tarefasPorLado, type ItemAta } from "@/lib/operacao/atas";
import type { ItemOperacao } from "@/lib/operacao/tipos";

function ata(codigo: string, extra: { situacao?: string | null; criadoEm?: number; coluna?: ItemOperacao["coluna"] } = {}): ItemAta {
  return {
    chave: `ata:${codigo}`, tipo: "ata", subtipo: null, codigo, cliente: "Dom Quixote", sigla: "DQ", titulo: "Reunião",
    resumo: "", coluna: extra.coluna ?? "esperando_voce", colunaManual: false, criadoEm: extra.criadoEm ?? 1, desdeEm: null,
    encerradoEm: null, nota: "", acoes: [],
    detalhe: { tipo: "ata", reuniaoEm: "2026-12-03", resumo: "", decisoes: [], tarefas: [], mensagem: "", canalNome: null,
      situacao: extra.situacao === undefined ? "aberta" : extra.situacao, podeEnviar: false },
  };
}

describe("lista de atas", () => {
  it("abertas primeiro, da mais antiga; decididas depois, da mais nova", () => {
    const pauta = { ...ata("X"), tipo: "pauta" } as unknown as ItemOperacao;
    const lista = ordenarAtas([
      ata("ATA-038", { situacao: "aprovada", criadoEm: 5 }),
      ata("ATA-041", { criadoEm: 9 }),
      ata("ATA-040", { criadoEm: 3 }),
      ata("ATA-039", { situacao: "enviada", criadoEm: 7 }),
      pauta,
    ]);
    expect(lista.map((a) => a.codigo)).toEqual(["ATA-040", "ATA-041", "ATA-039", "ATA-038"]);
  });

  it("Vini antigo sem situação usa a coluna", () => {
    expect(situacaoAta(ata("A", { situacao: null })).rotulo).toBe("Esperando sua decisão");
    expect(situacaoAta(ata("A", { situacao: null, coluna: "resolvida" })).rotulo).toBe("Decidida");
    expect(situacaoAta(ata("A", { situacao: "envio_incerto" })).tom).toBe("critico");
  });

  it("acha pela sigla da ata e ignora o resto", () => {
    expect(acharAta([ata("ATA-040")], "ATA-040")?.codigo).toBe("ATA-040");
    expect(acharAta([ata("ATA-040")], "ATA-041")).toBeNull();
  });
});

describe("tarefas por lado", () => {
  it("sem dono = lado indefinido ou sem responsável", () => {
    const r = tarefasPorLado([
      { responsavel: "Ana", lado: "cliente", tarefa: "Contagem", prazo: "" },
      { responsavel: "Vinícius", lado: "zatti", tarefa: "DRE", prazo: "" },
      { responsavel: "", lado: "cliente", tarefa: "Ver preço", prazo: "" },
      { responsavel: "Bruno", lado: "indefinido", tarefa: "Ficha", prazo: "" },
    ]);
    expect(r.cliente.map((t) => t.tarefa)).toEqual(["Contagem"]);
    expect(r.zatti.map((t) => t.tarefa)).toEqual(["DRE"]);
    expect(r.semDono.map((t) => t.tarefa)).toEqual(["Ver preço", "Ficha"]);
  });
});
