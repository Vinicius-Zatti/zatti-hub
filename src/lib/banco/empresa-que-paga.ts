import "server-only";
import { createClient } from "@/lib/supabase/server";
import { ErroPublico } from "@/lib/erros";
import { buscarTudo } from "@/lib/banco/paginacao";
import { erroDeNegocio } from "@/lib/banco/financeiro-gerencial";
import { comEmpresa, empresaDoDocumento, usaEmpresaQuePaga, type Empresa } from "@/lib/financeiro-gerencial/empresa-que-paga";

// Empresa que paga (16/12/2026). Leituras pela sessão (RLS); a gravação é a RPC `fin_definir_empresa`.

/** Empresas ativas da unidade, só quando há duas ou mais. Falha na leitura (ou banco ainda sem a tabela)
 * devolve lista vazia: o recurso fica desligado e as telas seguem como sempre. */
export async function listarEmpresasQuePagam(unidadeId: string): Promise<Empresa[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("fin_empresas").select("id, nome, cnpj").eq("unidade_id", unidadeId).eq("ativo", true).order("nome");
  if (error) return [];
  const empresas = (data ?? []) as Empresa[];
  return usaEmpresaQuePaga(empresas) ? empresas : [];
}

/** Empresa definida em cada nota e em cada lançamento avulso da unidade, aplicada aos títulos. */
export async function titulosComEmpresa<T extends { documentoId: string | null; lancamentoId: string }>(
  unidadeId: string,
  titulos: T[],
): Promise<(T & { empresaId: string | null })[]> {
  const supabase = await createClient();
  const ler = (tabela: "fin_documentos" | "fin_lancamentos") =>
    buscarTudo<{ id: string; empresa_id: string }>((de, ate) =>
      supabase.from(tabela).select("id, empresa_id").eq("unidade_id", unidadeId).not("empresa_id", "is", null).order("id").range(de, ate),
    );
  const [documentos, lancamentos] = await Promise.all([ler("fin_documentos"), ler("fin_lancamentos")]);
  return comEmpresa(titulos, new Map(documentos.map((d) => [d.id, d.empresa_id])), new Map(lancamentos.map((l) => [l.id, l.empresa_id])));
}

export async function empresaDaNota(unidadeId: string, documentoId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("fin_documentos").select("empresa_id").eq("unidade_id", unidadeId).eq("id", documentoId).maybeSingle();
  return (data as { empresa_id: string | null } | null)?.empresa_id ?? null;
}

export async function definirEmpresa(params: {
  unidadeId: string;
  alvo: { documentoId: string } | { lancamentoId: string };
  empresaId: string | null;
  soVazio?: boolean;
  seguintes?: boolean;
}): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fin_definir_empresa", {
    p_unidade: params.unidadeId,
    p_documento: "documentoId" in params.alvo ? params.alvo.documentoId : null,
    p_lancamento: "lancamentoId" in params.alvo ? params.alvo.lancamentoId : null,
    p_empresa: params.empresaId,
    p_so_vazio: params.soVazio ?? false,
    p_seguintes: params.seguintes ?? false,
  });
  if (error) {
    if (error.code === "42501" && error.message.includes("Trocar a empresa")) {
      throw new ErroPublico("Só quem é da Gestão troca a empresa que paga depois de definida.");
    }
    throw erroDeNegocio(error);
  }
  return (data as number | null) ?? 0;
}

/** Nota já gravada: guarda a empresa escolhida no formulário. `undefined` = a tela não mostrou o campo. A nota
 * já está salva nesta hora, então a falha diz exatamente o que faltou. */
export async function gravarEmpresaDaNota(unidadeId: string, documentoId: string, empresaId: string | null | undefined): Promise<void> {
  if (empresaId === undefined) return;
  try {
    await definirEmpresa({ unidadeId, alvo: { documentoId }, empresaId });
  } catch (erro) {
    console.error("empresa_que_paga_nota_falhou", { mensagem: erro instanceof Error ? erro.message.slice(0, 80) : "desconhecido" });
    throw new ErroPublico("A nota foi salva, mas a empresa que paga não. Não lance de novo: abra a conta em Contas a pagar e receber e escolha a empresa.");
  }
}

/** Documento anexado a uma conta que já existe: se ele diz o CNPJ de quem paga e a conta está sem empresa,
 * completa. Nunca passa por cima e nunca derruba o anexo, que já foi feito. */
export async function completarEmpresaPeloAnexo(unidadeId: string, entradaId: string, lancamentoId: string, seguintes = false): Promise<void> {
  try {
    const empresas = await listarEmpresasQuePagam(unidadeId);
    if (empresas.length === 0) return;
    const supabase = await createClient();
    const { data } = await supabase
      .from("fin_caixa_entrada")
      .select("extracao->>pagadorDocumento")
      .eq("unidade_id", unidadeId)
      .eq("id", entradaId)
      .maybeSingle();
    const empresa = empresaDoDocumento(empresas, (data as { pagadorDocumento: string | null } | null)?.pagadorDocumento);
    if (empresa) await definirEmpresa({ unidadeId, alvo: { lancamentoId }, empresaId: empresa.id, soVazio: true, seguintes });
  } catch (erro) {
    console.error("empresa_que_paga_anexo_falhou", { mensagem: erro instanceof Error ? erro.message.slice(0, 80) : "desconhecido" });
  }
}
