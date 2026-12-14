import { describe, expect, it } from "vitest";
import {
  importacaoDoArquivo,
  motivoDescarteSugerido,
  pareceArquivoRepetido,
  periodoDaImportacao,
  type ImportacaoParaTela,
} from "./importacao-tela";

const base: ImportacaoParaTela & { id: string; contaConferencia: string | null } = {
  id: "imp-1",
  situacao: "concluida",
  periodoInicio: null,
  periodoFim: null,
  movimentosNovos: 10,
  possiveisDuplicidades: 0,
  mesmoIdentificador: 0,
  conflitosIdentificador: 0,
  duplicadaDeId: null,
  caminhoArquivo: "uni/imp-1/original.pdf",
  arquivoGuardado: true,
  contaConferencia: null,
};

describe("periodoDaImportacao", () => {
  it("usa o período declarado no extrato", () => {
    expect(periodoDaImportacao({ ...base, periodoInicio: "2026-12-07", periodoFim: "2026-12-14" }, { inicio: "2026-12-08", fim: "2026-12-09" })).toBe(
      "07/12 a 14/12",
    );
  });
  it("sem período no documento, usa a primeira e a última data dos movimentos", () => {
    expect(periodoDaImportacao(base, { inicio: "2026-11-03", fim: "2026-11-30" })).toBe("03/11 a 30/11");
  });
  it("um dia só mostra uma data", () => {
    expect(periodoDaImportacao(base, { inicio: "2026-12-10", fim: "2026-12-10" })).toBe("10/12");
  });
  it("anos diferentes levam o ano", () => {
    expect(periodoDaImportacao({ ...base, periodoInicio: "2026-12-20", periodoFim: "2027-01-05" }, null)).toBe("20/12/2026 a 05/01/2027");
  });
  it("sem nada, sem período", () => {
    expect(periodoDaImportacao(base, null)).toBeNull();
  });
});

describe("arquivo repetido", () => {
  it("mesmo arquivo já enviado", () => {
    expect(pareceArquivoRepetido({ ...base, duplicadaDeId: "imp-0", movimentosNovos: 0 })).toBe(true);
  });
  it("nada novo, só movimentos que já estavam em outro arquivo", () => {
    expect(pareceArquivoRepetido({ ...base, movimentosNovos: 0, possiveisDuplicidades: 12 })).toBe(true);
    expect(pareceArquivoRepetido({ ...base, movimentosNovos: 0, mesmoIdentificador: 40 })).toBe(true);
  });
  it("com movimento novo não é repetido", () => {
    expect(pareceArquivoRepetido({ ...base, movimentosNovos: 3, possiveisDuplicidades: 12 })).toBe(false);
  });
  it("falhou sem ler nada não é repetido", () => {
    expect(pareceArquivoRepetido({ ...base, movimentosNovos: 0 })).toBe(false);
  });
  it("sugere Arquivo repetido antes de Conta errada", () => {
    expect(motivoDescarteSugerido({ ...base, duplicadaDeId: "imp-0", contaConferencia: "divergente" })).toBe("arquivo_repetido");
    expect(motivoDescarteSugerido({ ...base, contaConferencia: "divergente" })).toBe("conta_errada");
    expect(motivoDescarteSugerido(base)).toBe("");
  });
});

describe("importacaoDoArquivo", () => {
  it("abre o arquivo da própria importação", () => {
    expect(importacaoDoArquivo(base)).toBe("imp-1");
  });
  it("arquivo repetido não é guardado de novo: abre o original", () => {
    expect(importacaoDoArquivo({ ...base, arquivoGuardado: false, duplicadaDeId: "imp-0" })).toBe("imp-0");
  });
  it("sem arquivo guardado e sem original, nada a abrir", () => {
    expect(importacaoDoArquivo({ ...base, arquivoGuardado: false, caminhoArquivo: null })).toBeNull();
  });
});
