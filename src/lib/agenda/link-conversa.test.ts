import { describe, expect, it } from "vitest";
import { ehConversaWhatsapp, linkDiretoDoWhatsapp } from "./link-conversa";

describe("link da conversa no painel", () => {
  it("reconhece WhatsApp e não confunde com outro site", () => {
    expect(ehConversaWhatsapp("https://wa.me/5511999999999")).toBe(true);
    expect(ehConversaWhatsapp("https://chat.whatsapp.com/AbC")).toBe(true);
    expect(ehConversaWhatsapp("https://exemplo.com/wa.me/55")).toBe(false);
    expect(ehConversaWhatsapp("/escritorio/atas/ATA-040")).toBe(false);
  });

  it("wa.me vira endereço direto do aplicativo, com o texto preservado", () => {
    expect(linkDiretoDoWhatsapp("https://wa.me/5511999999999")).toBe("whatsapp://send?phone=5511999999999");
    expect(linkDiretoDoWhatsapp("https://wa.me/5511999999999?text=Oi%2C%20tudo%20bem%3F%0AAbra%C3%A7o")).toBe(
      "whatsapp://send?phone=5511999999999&text=Oi%2C%20tudo%20bem%3F%0AAbra%C3%A7o",
    );
  });

  it("grupo e outros links ficam como vieram", () => {
    expect(linkDiretoDoWhatsapp("https://chat.whatsapp.com/AbC")).toBe("https://chat.whatsapp.com/AbC");
    expect(linkDiretoDoWhatsapp("https://exemplo.com")).toBe("https://exemplo.com");
  });
});
