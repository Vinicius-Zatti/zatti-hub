import { describe, expect, it } from "vitest";
import { ID_UNIDADE } from "./destino-seguro";

describe("link do alerta diário", () => {
  it("aceita id de unidade em texto, como os do banco", () => {
    for (const id of ["betones-bbq", "zatti-burger", "unid_1", "0370a903-59fc-4e89-9db4-8dcb7dbefab0"]) expect(ID_UNIDADE.test(id)).toBe(true);
  });
  it("recusa caminho, espaço, quebra de linha e vírgula", () => {
    for (const id of ["", "../x", "a b", "a\nb", "a,b", "-x", "a".repeat(81)]) expect(ID_UNIDADE.test(id)).toBe(false);
  });
});
