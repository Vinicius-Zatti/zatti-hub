import { describe, expect, it } from "vitest";
import { codigoDaAtaNoLink } from "./link-ata";

describe("link de ata no painel do dia", () => {
  it("reconhece a ata pelo caminho e pelo endereço completo do Hub", () => {
    expect(codigoDaAtaNoLink("/escritorio/atas/ATA-048")).toBe("ATA-048");
    expect(codigoDaAtaNoLink("/escritorio/atas/ata-1048/")).toBe("ATA-1048");
    expect(codigoDaAtaNoLink("https://zatti-hub.vercel.app/escritorio/atas/ATA-048?de=grupo")).toBe("ATA-048");
  });

  it("lista de atas, outro site e outros links seguem abrindo como antes", () => {
    expect(codigoDaAtaNoLink("/escritorio/atas")).toBeNull();
    expect(codigoDaAtaNoLink("https://exemplo.com/escritorio/atas/ATA-048")).toBeNull();
    expect(codigoDaAtaNoLink("/escritorio/atas/ATA-048/outra")).toBeNull();
    expect(codigoDaAtaNoLink("https://wa.me/5511999999999")).toBeNull();
  });
});
