import { redirect } from "next/navigation";
import { requireFreelancers } from "@/lib/freelancers/acesso";
import { carregarConfiguracao, listarCheckins } from "@/lib/freelancers/servidor";
import { listarPagamentosGrupo } from "@/lib/freelancers/grupo-servidor";
import { dobrosEmAberto, faltaDaDiaria, naoPagosDeVariosDias, nomeComSetor, pagoDaDiaria, pagoSemDizerOsDias, ROTULO_TIPO, saiuSemLancar, situacaoPagamento, totaisDoDia, totaisPorDiaEFuncao, totalPagamento, valorDaDiaria } from "@/lib/freelancers/grupo";
import { formatarReais } from "@/lib/freelancers/regras";
import { createClient } from "@/lib/supabase/server";
import { listarContasFinanceirasComSaldos } from "@/lib/banco/financeiro-gerencial";
import { formatarDataBr, hojeIsoBrasil } from "@/lib/financeiro-gerencial/datas";
import { EscolherDia, TotaisPorFuncao } from "@/components/freelancers/totais-grupo";
import { DiaGrupo } from "@/components/freelancers/dia-grupo";
import { DobrosEmAberto, NaoPagos, RegistrarDireto } from "@/components/freelancers/zatti-grupo";
import { DicaCalculo } from "@/components/dica-calculo";

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const ontem = (hoje: string) => new Date(Date.parse(`${hoje}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

const textoDias = (dias: string[], comDatas: boolean) => (comDatas ? dias.map((d) => formatarDataBr(d).slice(0, 5)).join(", ") : dias.length ? `${dias.length} ${dias.length === 1 ? "dia" : "dias"}` : "");

/** Dia do grupo: quem trabalhou, o que foi pago e o que falta, lido do WhatsApp. Só a Zatti confere. */
export default async function FreelancersGrupoPage({ searchParams }: { searchParams: Promise<{ dia?: string }> }) {
  const acesso = await requireFreelancers();
  const configuracao = await carregarConfiguracao(acesso);
  if (!configuracao?.grupoDesde) redirect("/freelancers");
  const hoje = hojeIsoBrasil();
  const params = await searchParams;
  const dia = params.dia && DIA.test(params.dia) && params.dia <= hoje ? params.dia : ontem(hoje);
  const ehZatti = acesso.role === "master";
  // A marca vem antes da leitura: se o grupo mudar no meio, a conferência é recusada em vez de passar valor não visto.
  const marca = ehZatti ? ((await (await createClient()).rpc("freela_grupo_marca_dia", { p_unidade_id: acesso.unidadeId, p_dia: dia })).data as string | null) : null;
  // Quem decide se o dia mostra nomes é o banco (freela_grupo_dia_com_nomes); na falha, não mostra.
  const comNomes = (await (await createClient()).rpc("freela_grupo_dia_com_nomes", { p_unidade_id: acesso.unidadeId, p_dia: dia })).data === true;
  if (!comNomes) {
    const { checkins: doTotal } = await listarCheckins(acesso, dia, dia, true);
    return (
      <div className="flex flex-col gap-5">
        <EscolherDia dia={dia} hoje={hoje} />
        <p className="text-sm text-cinza-medio">Os nomes aparecem nos últimos dias e nos dias com pendência. Neste, fica o total por função.</p>
        <TotaisPorFuncao totais={totaisPorDiaEFuncao(doTotal)} />
      </div>
    );
  }
  // As diárias vêm pela sessão da pessoa: a trava é repetida na leitura.
  const [{ checkins }, pagamentos] = await Promise.all([listarCheckins(acesso, dia, dia), listarPagamentosGrupo(acesso, configuracao.grupoDesde)]);
  // Saldo é do Financeiro: só para a Zatti, e a falta de acesso não derruba a tela.
  const contas = ehZatti ? await listarContasFinanceirasComSaldos(acesso.unidadeId).catch(() => []) : [];
  const conta = contas.find((c) => c.id === configuracao.grupoContaPixId);

  const doDia = checkins.filter((c) => c.origem === "grupo");
  const diarias = doDia.map((c) => ({
    id: c.id,
    nome: c.nome,
    funcao: c.funcao,
    valor: valorDaDiaria(c),
    pago: pagoDaDiaria(c, pagamentos),
    ...faltaDaDiaria(c, pagamentos),
    situacao: c.estado === "recusado" ? "Recusada" : c.grupoDuvida ? "Esperando resposta no grupo" : c.estado === "conferido" ? "Conferida" : "Aguardando conferência",
    mudou: c.grupoMudou,
  }));
  const pagosNoDia = pagamentos.filter((p) => p.dia === dia).map((p) => ({
    id: p.id,
    nome: p.nome ?? p.favorecido,
    tipo: ROTULO_TIPO[p.tipo],
    // As datas de cada pessoa contam a frequência dela: fora da Zatti, só a quantidade.
    dias: textoDias([...new Set(p.diarias.map((d) => d.dia))].sort(), ehZatti),
    pix: p.pix,
    dinheiro: p.dinheiro,
    total: totalPagamento(p),
    aDescontar: p.aDescontar,
    situacao: situacaoPagamento(p, ehZatti),
    mudou: p.mudou,
    desfaz: p.estado === "conferido",
    semDespesa: p.chave.startsWith("h"),
  }));
  const aguardando = doDia.filter((c) => c.estado === "pendente" && !c.grupoDuvida && c.valorInformado !== null).length + pagamentos.filter((p) => p.dia === dia && !p.mudou && situacaoPagamento(p) === "Aguardando conferência").length;
  // Diárias em aberto: só para a Zatti registrar o que o grupo não mostra.
  const todas = ehZatti ? (await listarCheckins(acesso, configuracao.grupoDesde, hoje, true)).checkins : [];
  const semDias = pagoSemDizerOsDias(todas, pagamentos);
  const abertas = todas.flatMap((c) => {
    // "PG" na lista já foi pago e fica de fora. O que pode estar pago entra com aviso.
    const falta = c.marcadaPaga ? 0 : Math.round(((valorDaDiaria(c) ?? 0) - pagoDaDiaria(c, pagamentos)) * 100) / 100;
    return falta > 0 ? [{ freelancerId: c.freelancerId, nome: nomeComSetor(c), dia: c.dia, falta, semDias: semDias.get(c.freelancerId) ?? 0 }] : [];
  });

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-2xl font-bold text-azul-noite">Freelancers de {formatarDataBr(dia)}</h1>
        <p className="text-sm text-cinza-medio">Lido do grupo de freelancers no WhatsApp. O dia de trabalho vira às 5h: a lista mandada de madrugada é do dia anterior.</p>
      </div>
      <EscolherDia dia={dia} hoje={hoje} />
      {ehZatti && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-cinza-claro bg-branco p-3">
            <p className="text-xs text-cinza-medio">Saldo em {conta?.nome ?? "conta de quem paga"}</p>
            <p className="mt-1 font-display text-xl font-bold text-azul-noite">{conta ? formatarReais(conta.saldoAtual) : "-"}</p>
            {conta && conta.saldoInicial === 0 && (
              <p className="mt-1 text-xs text-ambar">Saldo desde {formatarDataBr(configuracao.grupoDesde)}, sem o valor que já estava com ela.</p>
            )}
          </div>
          <div className="rounded-lg border border-cinza-claro bg-branco p-3">
            <p className="flex items-center gap-1 text-xs text-cinza-medio">
              Saiu e ainda não foi lançado
              <DicaCalculo
                rotulo="Saiu e ainda não foi lançado"
                texto={`Tudo que a gerente pagou desde ${formatarDataBr(configuracao.grupoDesde)}, em Pix e em dinheiro, menos o que já virou despesa. Entram reembolso, adiantamento, dúvidas e o que falta conferir.`}
              />
            </p>
            <p className="mt-1 font-display text-xl font-bold text-azul-noite">{formatarReais(saiuSemLancar(pagamentos))}</p>
          </div>
        </div>
      )}
      {ehZatti && <DobrosEmAberto dobros={dobrosEmAberto(pagamentos)} />}
      {ehZatti && <NaoPagos lista={naoPagosDeVariosDias(todas)} />}
      <DiaGrupo dia={dia} passado={dia < ontem(hoje)} desde={configuracao.grupoDesde} marca={marca} diarias={diarias} totais={totaisDoDia(dia, doDia, pagamentos)} pagamentos={pagosNoDia} aguardando={aguardando} podeConferir={ehZatti} />
      {ehZatti && <RegistrarDireto abertas={abertas} desde={configuracao.grupoDesde} hoje={hoje} />}
    </div>
  );
}
