import type { EntradaCaixa } from "@/lib/banco/caixa-entrada";
import { normalizarBusca } from "@/lib/busca";
import { documentoNasDuasFormas, moeda } from "@/lib/financeiro-gerencial/busca-lancamentos";
import { formatarDataHoraBr, rotuloTipoDocumento, totalLido } from "@/lib/financeiro-gerencial/caixa-entrada-tela";
import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";

// Busca da Caixa de Entrada (Vinícius, 16/12/2026): achar nota com leitura errada sem procurar no olho.
// Olha tudo que foi lido, inclusive cada item com o Plano de Contas sugerido ("copo", "embalagens").

export const SEM_PLANO = "Sem Plano de Contas";

const reais = (centavos: number) => moeda(centavos / 100);

/** "COPO VIDRO 300ML - Compras de embalagens - R$ 12,90" de cada item lido. */
export function itensPesquisaveis(e: EntradaCaixa, nomePlano: (id: string) => string | null): string[] {
  return (e.extracao?.itens ?? []).map((i) => {
    const plano = i.bonificado ? "Bonificação" : ((i.planoContasCodigo && nomePlano(i.planoContasCodigo)) || SEM_PLANO);
    return `${i.descricao} - ${plano} - R$ ${reais(i.valorCentavos)}`;
  });
}

/** Todo o texto pesquisável de um documento. `rotulos`: canal e situação como aparecem na tela. */
export function textoBuscaEntrada(e: EntradaCaixa, rotulos: string[], itens: string[]): string {
  const ex = e.extracao;
  const partes: (string | false | null | undefined)[] = [e.nomeArquivo, e.remetente, ...rotulos, formatarDataHoraBr(e.recebidoEm), e.descarteMotivo];
  if (ex) {
    partes.push(
      rotuloTipoDocumento(ex.tipoDocumento),
      ex.numero,
      ex.dataEmissao && formatarDataBr(ex.dataEmissao),
      ex.contraparteNome,
      documentoNasDuasFormas(ex.contraparteDocumento),
      ex.chaveAcesso,
      ex.naturezaOperacao,
      ex.observacao,
      ex.avisoBonificacao,
      ex.bonificacao && "Bonificação",
      moeda(totalLido(ex)),
      reais(ex.valorTotalCentavos),
      ...ex.vencimentos.flatMap((v) => [formatarDataBr(v.data), reais(v.valorCentavos)]),
      ...(ex.fatura?.linhas ?? []).flatMap((l) => [l.descricao, reais(l.valorCentavos)]),
    );
  }
  return normalizarBusca([...partes, ...itens].filter(Boolean).join(" | "));
}

/** Itens que explicam o resultado: os que têm o maior número de palavras digitadas (nenhuma = lista vazia). */
export function itensAchados(itens: string[], termo: string): string[] {
  const palavras = normalizarBusca(termo).split(/\s+/).filter((p) => p.length >= 3);
  const notas = itens.map((i) => {
    const texto = normalizarBusca(i);
    return palavras.filter((p) => texto.includes(p)).length;
  });
  const melhor = Math.max(0, ...notas);
  return melhor === 0 ? [] : itens.filter((_, n) => notas[n] === melhor);
}
