import { temPermissao, type AcessoAtual } from "@/lib/acesso";
import { requireFreelancers } from "@/lib/freelancers/acesso";
import { carregarConfiguracao, listarCheckins, LIMITE_CHECKINS } from "@/lib/freelancers/servidor";
import { formatarDataBr, hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";
import { formatarReais, resumoDoDia } from "@/lib/freelancers/regras";
import { totaisPorDiaEFuncao } from "@/lib/freelancers/grupo";
import { Th } from "@/components/tabela";
import { TabelaRolavel } from "@/components/tabela-rolavel";
import { ResumoFreelancers } from "@/components/freelancers/resumo";
import { TabelaCheckins } from "@/components/freelancers/tabela-checkins";
import { LancarPendentes } from "@/components/freelancers/lancar-pendentes";

const DIA = /^\d{4}-\d{2}-\d{2}$/;

async function lerPeriodo(acesso: AcessoAtual, de: string, ate: string) {
  const configuracao = await carregarConfiguracao(acesso);
  return [await listarCheckins(acesso, de, ate, Boolean(configuracao?.grupoDesde)), configuracao] as const;
}

/** Histórico: diárias de um período (padrão: do dia 1 do mês até hoje), com os totais. Pendente
 * de outro dia também se confere por aqui. */
export default async function FreelancersHistoricoPage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string; pessoa?: string; funcao?: string }> }) {
  const acesso = await requireFreelancers();
  const params = await searchParams;
  const hoje = hojeIsoBrasil();
  const ate = params.ate && DIA.test(params.ate) && params.ate <= hoje ? params.ate : hoje;
  const de = params.de && DIA.test(params.de) && params.de <= ate ? params.de : `${ate.slice(0, 8)}01`;
  const [{ checkins: doPeriodo, cortado }, configuracao] = await lerPeriodo(acesso, de, ate);
  const soTotais = Boolean(configuracao?.grupoDesde) && !acesso.titularFinanceiro;
  // Opções tiradas do próprio período; o que não existe mais é ignorado.
  // Filtro por pessoa é quase a frequência: só Vinícius.
  const pessoas = !acesso.titularFinanceiro ? [] : [...new Map(doPeriodo.map((c) => [c.freelancerId, c.origem === "grupo" && c.funcao ? `${c.nome} (${c.funcao})` : c.nome])).entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  const funcoes = [...new Set(doPeriodo.flatMap((c) => (c.funcao ? [c.funcao] : [])))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const pessoa = pessoas.some(([id]) => id === params.pessoa) ? params.pessoa : "";
  const funcao = funcoes.includes(params.funcao ?? "") ? params.funcao : "";
  const checkins = doPeriodo.filter((c) => (!pessoa || c.freelancerId === pessoa) && (!funcao || c.funcao === funcao));
  const podeEditar = temPermissao(acesso, "freelancers", "editar");
  const semTitulo = checkins.filter((c) => c.origem !== "grupo" && c.estado === "conferido" && !c.lancamentoId && !c.tituloGeradoEm).length;
  const campo = "rounded-md border border-cinza-claro bg-branco px-3 py-2 text-base sm:text-sm";

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-2xl font-bold text-azul-noite">Histórico de diárias</h1>
        <p className="text-sm text-cinza-medio">Todas as diárias do período, conferidas ou não. Uma pendente de outro dia também se confere por aqui.</p>
      </div>
      <form className="flex flex-wrap items-end gap-3" method="get">
        <label className="flex flex-col gap-1 text-sm font-semibold text-azul-noite">
          De
          <input type="date" name="de" defaultValue={de} max={hoje} className={campo} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-azul-noite">
          Até
          <input type="date" name="ate" defaultValue={ate} max={hoje} className={campo} />
        </label>
        {acesso.titularFinanceiro && (
          <label className="flex flex-col gap-1 text-sm font-semibold text-azul-noite">
            Pessoa
            <select name="pessoa" defaultValue={pessoa} className={campo}>
              <option value="">Todas</option>
              {pessoas.map(([id, nome]) => (
                <option key={id} value={id}>
                  {nome}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm font-semibold text-azul-noite">
          Função
          <select name="funcao" defaultValue={funcao} className={campo}>
            <option value="">Todas</option>
            {funcoes.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded-md bg-azul-noite px-4 py-2 text-sm font-semibold text-branco">
          Mostrar com estes filtros
        </button>
      </form>
      {/* "Pago pelo caixa" e "A pagar" são do QR; no grupo, quem diz é a tela do dia. */}
      {!configuracao?.grupoDesde && <ResumoFreelancers resumo={resumoDoDia(checkins)} periodo="periodo" />}
      {cortado && <p className="text-sm font-semibold text-ambar">O período tem mais de {LIMITE_CHECKINS} diárias. Diminua as datas para ver todas.</p>}
      {podeEditar && semTitulo > 0 && <LancarPendentes quantidade={semTitulo} />}
      {soTotais ? (
        <TabelaRolavel ariaLabel="Diárias por dia e função">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-azul-petroleo text-branco">
                <Th fixo>Dia</Th>
                <Th>Função</Th>
                <Th align="right">Freelancers</Th>
                <Th align="right">Total em diárias</Th>
              </tr>
            </thead>
            <tbody>
              {totaisPorDiaEFuncao(checkins).map((t) => (
                <tr key={`${t.dia}-${t.funcao}`} className="border-b border-cinza-claro last:border-0">
                  <td className="px-3 py-2 whitespace-nowrap text-azul-noite">{formatarDataBr(t.dia)}</td>
                  <td className="px-3 py-2">{t.funcao}</td>
                  <td className="px-3 py-2 text-right">{t.freelas}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">{formatarReais(t.custo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaRolavel>
      ) : (
        <TabelaCheckins checkins={checkins} diariaPadrao={configuracao?.diariaPadrao ?? null} podeEditar={podeEditar} mostrarDia />
      )}
    </div>
  );
}
