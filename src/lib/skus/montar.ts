// Montagem local do SKU a partir do que a IA devolveu. Função pura (sem IA,
// sem banco) para ser testada isolada. Regra canônica:
// `_conhecimento/negocios/padrao-sku-zatti.md` no Cérebro do Gestor.

export const GRUPOS_INSUMO = ["PRO", "HOR", "LAT", "MER", "CON", "BEB", "BAL", "EMB", "DES", "LIM", "OPE"];

/** Item produzido na casa sempre termina com "da casa" no nome cadastrado -
 * é o marcador que separa o PRE do insumo comprado de mesmo nome. */
export function ehProduzidoNaCasa(nome: string): boolean {
  return /\bda\s+casa\s*$/i.test(nome.trim());
}

function soLetras(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

const LIGACOES = new Set(["DE", "DA", "DO", "DAS", "DOS", "COM", "E"]);

/** As 6 letras do PRE saem do próprio nome, sem depender da IA (padrão
 * canônico): 3 da primeira palavra + 3 da segunda palavra significativa.
 * Palavra única: 6 primeiras letras; se ela tiver menos de 6, 3 primeiras +
 * CAS (pesto da casa -> PESCAS). "da casa" nunca entra fora dessa exceção. */
export function letrasPre(nome: string): string {
  const semMarcador = nome.trim().replace(/\bda\s+casa\s*$/i, "");
  const palavras = semMarcador
    .split(/\s+/)
    .map(soLetras)
    .filter((p) => p && !LIGACOES.has(p));
  if (palavras.length === 0) return "XXXCAS";
  if (palavras.length === 1) {
    const unica = palavras[0];
    return unica.length >= 6 ? unica.slice(0, 6) : unica.slice(0, 3).padEnd(3, "X") + "CAS";
  }
  const primeira = palavras[0].slice(0, 3).padEnd(3, "X");
  const segunda = palavras.slice(1).join("").slice(0, 3).padEnd(3, "X");
  return primeira + segunda;
}

export type EntradaMontagem = {
  nome: string;
  grupoIa: string;
  letrasIa: string;
  referenciaIa: string;
  skusExistentes: Set<string>;
};

export type SkuMontado = { sku: string; grupo: string; avisoColisao: string | null };

export function montarSkuSugerido(entrada: EntradaMontagem): SkuMontado {
  // PRE: PRE + 3 letras + 3 letras, sem número. O grupo sai do marcador
  // "da casa", não da IA - nome sem o marcador nunca vira PRE.
  if (ehProduzidoNaCasa(entrada.nome)) {
    const letras = letrasPre(entrada.nome);
    const sku = `PRE${letras}`;
    return {
      sku,
      grupo: "PRE",
      // PRE não tem número para subir: na colisão, avisa. Salvar com SKU que
      // já existe é recusado no servidor (`inserirProduto`).
      avisoColisao: entrada.skusExistentes.has(sku)
        ? `O SKU ${sku} já existe no cadastro. Ajuste as letras antes de salvar.`
        : null,
    };
  }

  const grupo = GRUPOS_INSUMO.includes(entrada.grupoIa) ? entrada.grupoIa : "MER";
  const letras = soLetras(entrada.letrasIa).padEnd(3, "X").slice(0, 3);
  const ref = entrada.referenciaIa.replace(/[^A-Z0-9]/gi, "").toUpperCase().padStart(3, "0").slice(0, 3);
  return { sku: proximoSkuLivre(grupo, letras, ref, entrada.skusExistentes), grupo, avisoColisao: null };
}

/** Grupo + letras + referência; na colisão sobe a referência até achar a livre. */
function proximoSkuLivre(grupo: string, letras: string, refInicial: string, skusExistentes: Set<string>): string {
  let ref = refInicial;
  let sku = `${grupo}${letras}${ref}`;
  let tentativa = Number(ref) || 1;
  while (skusExistentes.has(sku) && tentativa < 999) {
    tentativa += 1;
    ref = String(tentativa).padStart(3, "0");
    sku = `${grupo}${letras}${ref}`;
  }
  return sku;
}

/** As 3 letras do produto saídas só do nome, sem IA (padrão canônico):
 * uma palavra = 3 primeiras letras; duas = 1ª letra da primeira + 2 primeiras
 * da segunda; três ou mais = 1ª letra de cada uma das 3 primeiras. Palavras
 * de ligação (de, da, com...) não contam. */
export function letrasDoNome(nome: string): string {
  const palavras = nome
    .trim()
    .split(/\s+/)
    .map(soLetras)
    .filter((p) => p && !LIGACOES.has(p));
  if (palavras.length === 0) return "XXX";
  if (palavras.length === 1) return palavras[0].slice(0, 3).padEnd(3, "X");
  if (palavras.length === 2) return (palavras[0][0] + palavras[1].slice(0, 2)).padEnd(3, "X");
  return palavras.slice(0, 3).map((p) => p[0]).join("");
}

/** SKU refeito pelo sistema quando o grupo muda (ou o nome muda): quem cadastra
 * só escolhe o grupo, o código sai sozinho (pedido de Vinícius, 10/12/2026).
 * Fora do PRE mantém as 3 letras do SKU atual (vindas da sugestão, que já
 * diferenciam de produto parecido) e troca o prefixo; sem SKU atual válido as
 * letras saem do nome. A referência recomeça em 001 e sobe até a próxima
 * livre do grupo. PRE segue a forma própria (PRE + 6 letras, sem número). */
export function skuParaGrupo(entrada: {
  nome: string;
  grupo: string;
  skuAtual: string;
  skusExistentes: Set<string>;
}): { sku: string; avisoColisao: string | null } {
  if (entrada.grupo !== "PRE" && !GRUPOS_INSUMO.includes(entrada.grupo)) {
    return { sku: entrada.skuAtual, avisoColisao: null };
  }
  if (entrada.grupo === "PRE") {
    const sku = `PRE${letrasPre(entrada.nome)}`;
    return {
      sku,
      avisoColisao: entrada.skusExistentes.has(sku)
        ? `O SKU ${sku} já existe no cadastro. Ajuste as letras antes de salvar.`
        : null,
    };
  }
  const atual = entrada.skuAtual.trim().toUpperCase();
  const letras =
    /^[A-Z]{6}[0-9A-Z]{3}$/.test(atual) && !atual.startsWith("PRE") ? atual.slice(3, 6) : letrasDoNome(entrada.nome);
  return { sku: proximoSkuLivre(entrada.grupo, letras, "001", entrada.skusExistentes), avisoColisao: null };
}
