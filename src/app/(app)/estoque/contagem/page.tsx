import { listProdutos } from "@/lib/sheets/produtos";
import { ContagemForm } from "@/components/contagem-form";
import { getAcessoAtual, redirecionarSemEdicao } from "@/lib/acesso";
import {
  listarAndamentoBanco,
  listarModalidadesBanco,
  listarSetoresBanco,
} from "@/lib/banco/setores";
import { contagemPorSetorVale } from "@/lib/contagem/ativacao";
import { usaNavegacaoV2 } from "@/lib/navegacao/piloto";
import { listarRascunhosPendentesBanco } from "@/lib/banco/contagem-rascunhos";
import { leituraFolhaLiberada } from "@/lib/contagem/leitura-folha";
import { SETOR_SEM_SETOR } from "@/lib/contagem/rascunho";
import { dataIsoValida } from "@/lib/validacao";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "?retomar=2026-12-02&setor=sem-setor", vindo do aviso de contagem NÃO
 * enviada (04/12/2026). Valor fora do formato é ignorado. */
function lerRetomar(params: { retomar?: string | string[]; setor?: string | string[] }) {
  const dataISO = typeof params.retomar === "string" ? params.retomar : "";
  const setorChave = typeof params.setor === "string" ? params.setor.toLowerCase() : SETOR_SEM_SETOR;
  if (!dataIsoValida(dataISO)) return null;
  if (setorChave !== SETOR_SEM_SETOR && !UUID.test(setorChave)) return null;
  return { dataISO, setorChave };
}

export const dynamic = "force-dynamic";
// A leitura da folha por foto (server action desta página) espera a resposta da IA.
export const maxDuration = 120;

export default async function ContagemPage({
  searchParams,
}: {
  searchParams: Promise<{ retomar?: string | string[]; setor?: string | string[] }>;
}) {
  const acesso = await getAcessoAtual();
  redirecionarSemEdicao(acesso, "/estoque/contagem");
  // Leitura que falha sobe para o `error.tsx` do segmento: tela de erro padrão
  // (unidade, tela, data e identificador para o suporte), com o erro no log do
  // servidor. Nunca o antigo aviso de planilha/.env para o cliente.
  // Unidade com a chave "Contagem por setor" desligada (ou ainda na planilha)
  // segue no fluxo antigo, com escopo por grupo de produto, mesmo com setores
  // cadastrados (`contagemPorSetorVale`, 28/10/2026). Vão TODOS os setores, inclusive os
  // desativados: data já aberta precisa deixar o setor dela fechar.
  // Produtos e dados de setor não dependem um do outro: saem juntos.
  const comSetor = contagemPorSetorVale(acesso);
  const [produtos, dadosSetor, rascunhosPendentes, params] = await Promise.all([
    listProdutos(acesso.spreadsheetId),
    comSetor
      ? Promise.all([
          listarSetoresBanco(acesso.unidadeId),
          listarAndamentoBanco(acesso.unidadeId),
          listarModalidadesBanco(acesso.unidadeId),
        ])
      : null,
    // Contagens começadas e NÃO enviadas (04/12/2026). Falha vira lista vazia.
    listarRascunhosPendentesBanco(acesso.unidadeId, acesso.userId),
    searchParams,
  ]);
  const [setores, andamentoPorData, modalidadePorData] = dadosSetor ?? [[], new Map(), new Map()];

  return (
    <ContagemForm
      userId={acesso.userId}
      unidadeId={acesso.unidadeId}
      unidadeNome={
        // "The House Food & Fun Belo Horizonte"; quando unidade e organização
        // têm o mesmo nome (Dom Quixote), não repete.
        acesso.organizacaoNome === acesso.unidadeNome
          ? acesso.unidadeNome
          : `${acesso.organizacaoNome} ${acesso.unidadeNome}`
      }
      produtos={produtos}
      setores={setores}
      andamentoPorData={andamentoPorData}
      modalidadePorData={modalidadePorData}
      compacta={usaNavegacaoV2(acesso)}
      rascunhosPendentes={rascunhosPendentes}
      retomar={lerRetomar(params)}
      leituraFolha={leituraFolhaLiberada(acesso.organizacaoId, process.env.VERCEL_ENV)}
    />
  );
}
