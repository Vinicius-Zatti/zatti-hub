import type { ItemExtraido } from "./extracao";

// Plano de Contas dos itens de nota de COMPRA (Vinícius, 03/12/2026: "tudo errado"). A IA, só com o nome
// das contas, mandou batata "CX 12KG" para embalagem, barriga suína para mercadorias e o frete da nota para
// "Descontos em entregas e frete grátis". Regra: alimento vai para mercadorias; carne, frango, porco, peixe e
// embutidos vão para proteínas (quando a unidade tem a conta); bebida para bebidas; embalagem só quando o item
// É embalagem. Nota de compra de mercadoria nunca vai para Deduções nem para custo de venda. Frete, seguro e
// outras despesas cobrados pelo fornecedor são custo do produto (mesma lógica do IPI e do ICMS ST).
// Funções puras: o reconhecimento pelo nome do item manda; a IA decide só o que o nome não resolve.
// Material de consumo (Vinícius, 07/12/2026: "guardanapo não é embalagem... é material de consumo, em custos
// operacionais"): embalagem é só o que vai junto com o produto vendido (caixa, sacola, pote, copo, tampa,
// talher e canudo de delivery). O que se gasta no salão e na operação (guardanapo, papel toalha, papel
// higiênico, touca, luva descartável, palito) vai para "Material de consumo" (Custos de Ocupação).
// Copo (Vinícius, 16/12/2026): de vidro ou acrílico é reposição de quebra, em "Utensílios e equipamentos"
// (Custos de Ocupação); descartável segue em embalagem. Nota que só diz "copo", sem o material, fica sem
// conta para a pessoa conferir: nem a regra nem a IA adivinham.
// Uniformes e EPIs (Vinícius, 16/12/2026): custo de mão de obra. Roupa de trabalho e proteção que se reusa. Luva
// e avental seguem a regra do copo: descartável é material de consumo; sem indicação, a pessoa confere.

export type TipoItemCompra = "proteina" | "bebida" | "mercadoria" | "embalagem" | "limpeza" | "consumo" | "utensilio" | "uniforme";

export type ContaClassificavel = { id: string; nome: string; caminho: string; papelDre: string; codigoSistema: string | null };

/** Papéis que nunca recebem item de nota de compra de mercadoria (NF-e/NFC-e). */
const PAPEIS_FORA_DA_COMPRA = new Set(["deducao_receita", "custo_venda_variavel", "custo_venda_fixo", "receita"]);

const RAIZES: [TipoItemCompra, RegExp][] = [
  [
    "proteina",
    /^(CARNES?|BOVIN\w*|BOV|FRANGOS?|FGO|FRGO|GALINHA|COXAS?|SOBRECOXAS?|ASAS?|COXINHA DA ASA|FILEZINHO|FILES?|ALCATRA|PICANHA|MAMINHA|FRALDINHA|CONTRAFILES?|ACEM|PATINHO|COXAO|COSTELAS?|CUPIM|MUSCULO|BARRIGA|BACON|LINGUICAS?|CALABRESA|SALSICHAS?|HAMBURGUER(ES)?|HAMBURGUINHO|BLEND|PEIXES?|TILAPIA|SALMAO|ATUM|BACALHAU|CAMARAO|CAMAROES|LOMBO|PERNIL|SUIN\w*|PORCO|PANCETA|TOUCINHO|TORRESMO|PRESUNTO|SALAME|PEPPERONI|MORTADELA|PERU|CHESTER|CORACAO|CORACOES|CORDEIRO|KAFTA|CARNE MOIDA|MOIDA|ANCHO|CHORIZO|PRIME RIB|BISTECA|COPA LOMBO)$/,
  ],
  [
    "bebida",
    /^(REFRIGERANTES?|REFRIG|REFRI|CERV|COCA|PEPSI|GUARANA|FANTA|SPRITE|KUAT|SCHWEPPES|TONICA|SUCOS?|NECTAR|CERVEJAS?|CHOPP?|AGUA|AGUAS|H2O|ENERGETICOS?|REDBULL|RED BULL|MONSTER|HEINEKEN|BRAHMA|SKOL|BUDWEISER|STELLA|CORONA|ITAIPAVA|AMSTEL|SPATEN|PETRA|VINHOS?|ESPUMANTE|VODKA|WHISKY|GIN|CACHACA|RUM|TEQUILA|LICOR|ISOTONICO|GATORADE|POWERADE|CHA GELADO|ICE TEA|MATE)$/,
  ],
  [
    "limpeza",
    /^(SODA CAUSTICA|DETERGENTES?|DESINFETANTES?|DESENGORDURANTE|SANITARIA|AGUA SANITARIA|ALVEJANTE|CLORO|SABAO|SABONETE|ESPONJAS?|LIMPADOR|MULTIUSO|ALCOOL|LUSTRA|SACO DE LIXO|SACOS DE LIXO|SACO LIXO|SACO P LIXO|SACO PARA LIXO|ROLO PERFEX|PERFEX|PANO|PANOS|FLANELA|VASSOURA|RODO)$/,
  ],
  [
    "consumo",
    /^(GUARDANAPOS?|PAPEL GUARDANAPO|PAPEL HIGIENICO|PAPEL TOALHA|PAPEL TO|TOALHA DE PAPEL|TOALHA INTERFOLHA|PAPEL INTERFOLHA|INTERFOLHA|PAPEL TOALHA INTERFOLHA|TOUCAS?|MASCARAS?|PROPE|PALITOS?|PALITO DE DENTE)$/,
  ],
  [
    "uniforme",
    /^(UNIFORMES?|CAMISETAS?|CAMISAS?|CALCAS?|DOLMAS?|JALECOS?|BORDADOS?|BOTAS?|BOTINAS?|SAPATOS?|OCULOS|PROTETOR AURICULAR|PROTETORES AURICULARES)$/,
  ],
  [
    "embalagem",
    /^(SAC CAMISETA|EMBALAGENS?|EMB|CAIXAS?|SACOLAS?|SACOS?|SAQUINHOS?|POTES?|TAMPAS?|FILME|PAPEL FILME|BANDEJAS?|MARMITEX|MARMITAS?|CANUDOS?|LACRES?|ETIQUETAS?|BOBINA|BOBINAS|PAPEL ACOPLADO|PAPEL MANTEIGA|PAPEL ALUMINIO|FORMA ALUMINIO|ISOPOR|TALHER|TALHERES|GARFOS?|FACAS?|COLHER|COLHERES|HAMBURGUEIRA|PIZZAIOLA|ENVELOPES?)$/,
  ],
  [
    "mercadoria",
    /^(BATATAS?|FRITAS|POLENTA|MANDIOCA|AIPIM|QUEIJOS?|MUSSARELA|MUCARELA|MOZZARELLA|CHEDDAR|PROVOLONE|PARMESAO|CATUPIRY|REQUEIJAO|GORGONZOLA|COALHO|QJO|MUSS|CREAM|PAO|PAES|BRIOCHE|BAGUETE|TORTILHA|FARINHA|TRIGO|FUBA|AMIDO|ARROZ|FEIJAO|OLEO|AZEITE|GORDURA|MAIONESE|KETCHUP|MOSTARDA|BARBECUE|MOLHO|MOLHOS|CATCHUP|TOMATE|TOMATES|ALFACE|RUCULA|AGRIAO|CEBOLA|CEBOLAS|ALHO|PIMENTA|PIMENTAO|PEPINO|PICLES|CENOURA|BETERRABA|REPOLHO|MILHO|ERVILHA|PALMITO|AZEITONA|AZEITONAS|COGUMELO|CHAMPIGNON|LIMAO|LIMOES|LARANJA|BANANA|MORANGO|ABACAXI|UVA|MANGA|MARACUJA|ABACATE|FRUTAS?|VERDURAS?|LEGUMES?|SAL|ACUCAR|ADOCANTE|LEITE|MANTEIGA|MARGARINA|CREME|NATA|IOGURTE|OVO|OVOS|CHOCOLATE|CACAU|NUTELLA|DOCE|SORVETE|ACAI|GRANOLA|MASSA|MASSAS|MACARRAO|LASANHA|TEMPERO|TEMPEROS|OREGANO|COLORAU|PAPRICA|CHIMICHURRI|VINAGRE|SHOYU|EMPANADO|EMPANADOS|NUGGETS|ONION|ANEIS|CAFE|GELO|FERMENTO|GERGELIM)$/,
  ],
];

// Itens em que o material decide a conta. Descartável manda ("COPO ACRILICO DESCARTAVEL"); sem indicação no
// nome, fica sem conta para a pessoa conferir.
const PELO_MATERIAL: { item: RegExp; descartavel: RegExp; tipoDescartavel: TipoItemCompra; duravel: RegExp; tipoDuravel: TipoItemCompra }[] = [
  {
    item: /^COPOS?$/,
    descartavel: /^(DESC|DESCART\w*|PLAST\w*|PAPEL|KRAFT|ISOPOR|EPS|PP|PS|PET|BIODEGRADAVE(L|IS))$/,
    tipoDescartavel: "embalagem",
    duravel: /^(VIDROS?|VIDR|VD|ACRILIC\w*|ACRIL)$/,
    tipoDuravel: "utensilio",
  },
  {
    item: /^LUVAS?$/,
    descartavel: /^(DESC|DESCART\w*|VINIL|PROCEDIMENTOS?|CIRURGICAS?)$/,
    tipoDescartavel: "consumo",
    duravel: /^(MALHA|ACO|TERMICAS?|SEGURANCA|ANTICORTE|CORTE|RASPA|KEVLAR|PIGMENTADAS?|REUTILIZAVE(L|IS))$/,
    tipoDuravel: "uniforme",
  },
  {
    item: /^AVENTA(L|IS)$/,
    descartavel: /^(DESC|DESCART\w*|TNT)$/,
    tipoDescartavel: "consumo",
    duravel: /^(NAPA|TECIDO|BRIM|PVC|LONA|COURO|OXFORD|ALGODAO|SARJA|JEANS|FORRADO|IMPERMEAVE(L|IS)|LAVAVE(L|IS)|BORDAD\w*)$/,
    tipoDuravel: "uniforme",
  },
];

type Reconhecido = { tipo: TipoItemCompra | null; semMaterial: boolean };

/** Primeira palavra conhecida do nome. Até 3 palavras seguidas casam com uma raiz (ex.: "AGUA SANITARIA" antes de "AGUA"). */
function reconhecer(palavras: string[]): Reconhecido {
  for (let i = 0; i < palavras.length; i++) {
    const m = PELO_MATERIAL.find((x) => x.item.test(palavras[i]));
    if (m) {
      if (palavras.some((p) => m.descartavel.test(p))) return { tipo: m.tipoDescartavel, semMaterial: false };
      if (palavras.some((p) => m.duravel.test(p))) return { tipo: m.tipoDuravel, semMaterial: false };
      return { tipo: null, semMaterial: true };
    }
    for (const tamanho of [3, 2, 1]) {
      if (palavras.length - i < tamanho) continue;
      const trecho = palavras.slice(i, i + tamanho).join(" ");
      const achado = RAIZES.find(([, re]) => re.test(trecho));
      if (achado) return { tipo: achado[0], semMaterial: false };
    }
  }
  return { tipo: null, semMaterial: false };
}

export function normalizarDescricao(descricao: string): string[] {
  return descricao
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((p) => p && !/^\d/.test(p));
}

/** O que o item é, pela primeira palavra conhecida do nome (o produto vem antes da embalagem: "BATATA ... CX
 * 12KG" é batata; "CAIXA PIZZA" é caixa). Nome sem palavra conhecida -> null (a IA decide). */
export function tipoDoItemDeCompra(descricao: string): TipoItemCompra | null {
  return reconhecer(normalizarDescricao(descricao)).tipo;
}

/** Copo, luva ou avental sem o material no nome: ninguém adivinha, a pessoa escolhe. */
export function ehItemSemMaterial(descricao: string): boolean {
  return reconhecer(normalizarDescricao(descricao)).semMaterial;
}

/** "Frete", "Seguro", "Outras despesas": custo acessório que o fornecedor cobra na nota. */
export function ehDespesaAcessoria(descricao: string): boolean {
  const p = normalizarDescricao(descricao).join(" ");
  return /^(FRETE|SEGURO|OUTRAS DESPESAS|DESPESAS ACESSORIAS|TAXA DE ENTREGA)\b/.test(p);
}

const CODIGO_POR_TIPO: Record<TipoItemCompra, string[]> = {
  proteina: ["cmc_proteinas", "cmc_compras_mercadorias"],
  bebida: ["cmc_bebidas", "cmc_compras_mercadorias"],
  mercadoria: ["cmc_compras_mercadorias"],
  embalagem: ["cmc_compras_embalagens"],
  limpeza: ["co_limpeza"],
  consumo: ["co_material_consumo"],
  utensilio: ["co_utensilios_equipamentos"],
  uniforme: ["cmo_uniformes_epis"],
};

/** Conta da unidade para o tipo: pela conta padrão do sistema e, no plano personalizado, pelo papel na DRE. */
export function contaDoTipo(contas: ContaClassificavel[], tipo: TipoItemCompra): ContaClassificavel | null {
  for (const codigo of CODIGO_POR_TIPO[tipo]) {
    const c = contas.find((x) => x.codigoSistema === codigo);
    if (c) return c;
  }
  if (tipo === "embalagem") return contas.find((x) => x.papelDre === "cmc_embalagens") ?? null;
  if (tipo === "limpeza") return null;
  if (tipo === "consumo") return contas.find((x) => /material de consumo/i.test(x.nome)) ?? null;
  if (tipo === "utensilio") return contas.find((x) => x.papelDre === "custo_ocupacao" && /utens[ií]lio/i.test(x.nome)) ?? null;
  if (tipo === "uniforme") return contas.find((x) => x.papelDre === "cmo" && /uniforme/i.test(x.nome)) ?? null;
  // Plano personalizado: a conta de CMV pelo nome; a geral é a que não é de bebida nem de proteína.
  const cmv = contas.filter((x) => x.papelDre === "cmc_mercadorias");
  const nomeado = (re: RegExp) => cmv.find((x) => re.test(x.nome.normalize("NFD").replace(/\p{M}/gu, "")));
  if (tipo === "proteina" && nomeado(/proteina|carne/i)) return nomeado(/proteina|carne/i) ?? null;
  if (tipo === "bebida" && nomeado(/bebida/i)) return nomeado(/bebida/i) ?? null;
  return cmv.find((x) => !/bebida|proteina|carne/i.test(x.nome.normalize("NFD").replace(/\p{M}/gu, ""))) ?? cmv[0] ?? null;
}

/** Contas que podem receber item de nota de compra de mercadoria. */
export function contasDeCompra<T extends { papelDre: string }>(contas: T[]): T[] {
  return contas.filter((c) => !PAPEIS_FORA_DA_COMPRA.has(c.papelDre));
}

const DESCRICAO_POR_CODIGO: Record<string, string> = {
  cmc_compras_mercadorias: "alimento e insumo de cozinha que não é proteína nem bebida: batata, pão, queijo, molho, óleo, hortifruti, farinha, laticínio, ovo, tempero",
  cmc_proteinas: "carne bovina, frango, porco (barriga, lombo, pernil, costela), bacon, linguiça, calabresa, embutido, peixe, frutos do mar, hambúrguer/blend",
  cmc_bebidas: "bebida pronta para revenda: refrigerante, água, suco, cerveja, energético, destilado",
  cmc_compras_embalagens: "só o que vai junto com o produto vendido: caixa de pizza/hambúrguer, sacola, saco, pote, copo descartável, tampa, talher e canudo descartáveis, filme, bandeja, etiqueta. Copo de vidro ou acrílico NÃO é embalagem. Guardanapo NÃO é embalagem (é material de consumo). Alimento vendido em caixa ou pacote NÃO é embalagem",
  co_material_consumo: "material de consumo do salão e da operação, que não vai junto com o produto vendido: guardanapo, papel toalha, papel higiênico, touca, luva, máscara e avental descartáveis, palito de dente. Uniforme e EPI reutilizável NÃO entram aqui",
  cmo_uniformes_epis: "roupa de trabalho e proteção da equipe, que se reusa: uniforme, camiseta, calça, dólmã, jaleco, avental de tecido ou napa, bordado de uniforme, bota e sapato de segurança, luva de segurança (malha de aço, térmica), óculos, protetor auricular. Descartável NÃO entra aqui (é material de consumo)",
  co_utensilios_equipamentos: "utensílio e equipamento pequeno do dia a dia, comprado para repor o que quebrou ou gastou: copo de vidro ou de acrílico. Copo descartável NÃO entra aqui (é embalagem)",
  co_limpeza: "produto de limpeza: detergente, desinfetante, água sanitária, álcool, esponja, saco de lixo",
  co_gas: "gás de cozinha (GLP)",
  ca_material_escritorio: "papel sulfite, caneta, bobina de impressora fiscal",
  sno_equipamentos_investimentos: "compra grande, de investimento: máquina, equipamento de valor alto, móvel. Reposição de utensílio NÃO entra aqui",
};

const DESCRICAO_POR_PAPEL: Record<string, string> = {
  cmc_mercadorias: "custo da mercadoria comprada (CMV)",
  cmc_embalagens: "embalagem e descartável (CMV)",
  deducao_receita: "dedução da receita de vendas; nunca item de nota de compra",
  custo_venda_variavel: "custo da venda ao cliente final (taxa de app, entrega ao cliente); nunca item de nota de compra",
  custo_venda_fixo: "custo fixo de venda; nunca item de nota de compra",
};

/** Linha da lista de Plano de Contas mandada à IA: código, caminho e para que a conta serve. */
export function linhaDoPlano(codigo: string, c: ContaClassificavel): string {
  const desc = (c.codigoSistema && DESCRICAO_POR_CODIGO[c.codigoSistema]) ?? DESCRICAO_POR_PAPEL[c.papelDre];
  return desc ? `${codigo}: ${c.caminho} (${desc})` : `${codigo}: ${c.caminho}`;
}

/**
 * Corrige o Plano de Contas dos itens de nota fiscal (ids já resolvidos). O nome do item manda quando é
 * reconhecido. Em nota de compra de mercadoria (NF-e/NFC-e), despesa acessória vai para a conta principal de
 * mercadorias e conta de Deduções ou de custo de venda nunca fica: sem regra, vira null para a pessoa decidir.
 */
export function aplicarRegrasDeCompra(itens: ItemExtraido[], contas: ContaClassificavel[], notaDeCompra: boolean): ItemExtraido[] {
  const porId = new Map(contas.map((c) => [c.id, c]));
  const principal = contaDoTipo(contas, "mercadoria");
  return itens.map((item) => {
    // Bonificado não vai para conta nenhuma: fora do CMV (Vinícius, 23/11 e 15/12/2026).
    if (item.bonificado) return { ...item, planoContasCodigo: null };
    if (item.valorCentavos <= 0) return item;
    if (notaDeCompra && ehDespesaAcessoria(item.descricao)) return { ...item, planoContasCodigo: principal?.id ?? null };
    if (ehItemSemMaterial(item.descricao)) return { ...item, planoContasCodigo: null };
    const tipo = tipoDoItemDeCompra(item.descricao);
    const conta = tipo ? contaDoTipo(contas, tipo) : null;
    if (conta) return { ...item, planoContasCodigo: conta.id };
    // Unidade sem a conta: a pessoa escolhe, em vez de a IA mandar para outra.
    if (tipo === "utensilio" || tipo === "uniforme") return { ...item, planoContasCodigo: null };
    const atual = item.planoContasCodigo ? porId.get(item.planoContasCodigo) : undefined;
    if (notaDeCompra && atual && PAPEIS_FORA_DA_COMPRA.has(atual.papelDre)) return { ...item, planoContasCodigo: null };
    return item;
  });
}

/**
 * Frete, seguro e outras despesas lidos como item numa nota de compra entram no custo dos outros itens,
 * rateados pelo valor líquido (a sobra de centavos vai ao maior item). A soma não muda. Sem outro item
 * positivo, a nota fica como veio.
 */
export function embutirDespesasAcessorias(itens: ItemExtraido[]): ItemExtraido[] {
  const acessorias = itens.filter((i) => i.valorCentavos > 0 && !i.bonificado && ehDespesaAcessoria(i.descricao));
  const produtos = itens.filter((i) => i.valorCentavos > 0 && !i.bonificado && !ehDespesaAcessoria(i.descricao));
  const extra = acessorias.reduce((a, i) => a + i.valorCentavos, 0);
  if (extra <= 0 || produtos.length === 0) return itens;
  const valores = ratear(produtos.map((p) => p.valorCentavos), extra);
  const novo = new Map(produtos.map((p, n) => [p, valores[n]]));
  return itens.filter((i) => !acessorias.includes(i)).map((i) => (novo.has(i) ? { ...i, valorCentavos: novo.get(i) as number } : i));
}

/** Soma `extra` aos valores, proporcional a cada um; a sobra de centavos vai ao maior. */
export function ratear(valores: number[], extra: number): number[] {
  const base = valores.reduce((a, v) => a + Math.max(0, v), 0);
  const saida = [...valores];
  if (extra <= 0 || base <= 0) return saida;
  let distribuido = 0;
  valores.forEach((v, n) => {
    const parte = Math.floor((extra * Math.max(0, v)) / base);
    saida[n] += parte;
    distribuido += parte;
  });
  const maior = valores.reduce((m, v, n) => (v > valores[m] ? n : m), 0);
  saida[maior] += extra - distribuido;
  return saida;
}

/** NF-e (55) ou NFC-e (65) pela chave de acesso: nota de compra de mercadoria. */
export function chaveDeNotaDeMercadoria(chave: string | null | undefined): boolean {
  return !!chave && /^\d{44}$/.test(chave) && ["55", "65"].includes(chave.slice(20, 22));
}
