import { EstruturaAplicativo } from "@/components/estrutura-aplicativo";
import { EstruturaAplicativoV2 } from "@/components/estrutura-aplicativo-v2";
import { usaNavegacaoV2 } from "@/lib/navegacao/piloto";
import { escolherAtalhos } from "@/lib/navegacao/atalhos";
import { aplicarPermissoesMenu } from "@/lib/permissoes/menu";
import { acoesDisponiveis } from "@/lib/navegacao/acoes";
import { montarEntradasBusca } from "@/lib/navegacao/busca";
import {
  escolherAtalhosAreaInterna,
  montarMenuAreaInterna,
  SINONIMOS_AREA_INTERNA,
} from "@/lib/navegacao/menu-area-interna";
import {
  montarMenuRestaurante,
  montarMenuRestaurantePiloto,
  contextoMenuRestaurante,
} from "@/lib/navegacao/menu-restaurante";
import { UnidadeSuporteProvider } from "@/components/contexto-suporte";
import { GuardaContagemProvider } from "@/components/guarda-contagem";
import { GuardaEdicaoProvider } from "@/components/guarda-edicao";
import { SincronizadorCotacao } from "@/components/use-sincronizar-cotacao";
import { getAcessoAtual } from "@/lib/acesso";
import { lerFlagsConciliacao } from "@/lib/banco/conciliacao";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CABECALHO_CAMINHO, ehCaminhoRestaurante } from "@/lib/area-interna/caminhos";
import { FaixaAssinatura } from "@/components/assinatura/faixa-assinatura";
import { FaixaContagemNaoEnviada } from "@/components/contagem/faixa-contagem-nao-enviada";
import { getAssinaturaAtual } from "@/lib/assinatura/app";
import { faixaAssinatura } from "@/lib/assinatura/regras";
import { lerToursVistos } from "@/lib/tour/banco";
import { ConviteInstalarApp } from "@/components/convite-instalar-app";
import { lerAvaliacoesHabilitado } from "@/lib/avaliacoes/servidor";
import { lerFreelancersHabilitado } from "@/lib/freelancers/servidor";
import { lerEntregasHabilitado } from "@/lib/consolidado-vendas";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const acesso = await getAcessoAtual();
  // Zatti HUB (área do Vinícius) não tem tela de restaurante: link antigo ou
  // favorito de /painel, /estoque... volta para o Início dela.
  if (acesso.areaInterna && ehCaminhoRestaurante((await headers()).get(CABECALHO_CAMINHO) ?? "")) {
    redirect("/inicio");
  }
  const podeGerir = acesso.role !== "operacional";
  // Vigência anual (15/10/2026): depois da carência o cliente trava, sem perder dado. O master
  // nunca trava (vê a faixa para saber a situação do cliente).
  const navegacaoV2 = usaNavegacaoV2(acesso);
  const [assinatura, conciliacaoHabilitada, toursVistos, avaliacoesHabilitado, freelancersVisivel, comEntregas] = await Promise.all([
    acesso.areaInterna ? null : getAssinaturaAtual(acesso.organizacaoId),
    acesso.financeiroGerencialHabilitado && !acesso.areaInterna
      ? lerFlagsConciliacao(acesso.unidadeId).then((f) => f.habilitada)
      : false,
    // Tour do primeiro acesso (fase 4): só o piloto lê; falha vira null e o tour não abre.
    navegacaoV2 ? lerToursVistos(acesso.userId) : null,
    // Avaliações (12/11/2026): chave lida à parte, só para quem poderia ver o módulo.
    !acesso.areaInterna && podeGerir && acesso.permissoes.avaliacoes !== "sem_acesso"
      ? lerAvaliacoesHabilitado(acesso.unidadeId)
      : false,
    // Freelancers (22/11/2026): gestão, master ou a operação que o dono liberou.
    !acesso.areaInterna && acesso.permissoes.freelancers !== "sem_acesso"
      ? lerFreelancersHabilitado(acesso.unidadeId)
      : false,
    // Quadro de entregas (17/12/2026): só troca o vídeo de ajuda; falha aqui não derruba o app.
    !acesso.areaInterna && acesso.consolidadoVendasHabilitado
      ? lerEntregasHabilitado(acesso.unidadeId).catch(() => false)
      : false,
  ]);
  if (assinatura?.situacao.tipo === "bloqueada" && acesso.role !== "master") redirect("/assinatura-vencida");
  const faixa = assinatura ? faixaAssinatura(assinatura.situacao, podeGerir, assinatura.teste) : null;
  const nomeUnidadeSuporte =
    acesso.organizacaoNome && acesso.organizacaoNome !== acesso.unidadeNome
      ? `${acesso.organizacaoNome} - ${acesso.unidadeNome}`
      : acesso.unidadeNome;

  // Área de trabalho do Vinícius (organização "Zatti HUB", 15/10/2026): menu
  // próprio, sem módulos de restaurante (`lib/navegacao/menu-area-interna.ts`).
  // Desde 08/12/2026 usa a mesma estrutura da Navegação V2 dos clientes.
  const itensAreaInterna = montarMenuAreaInterna();

  // Menu do restaurante: mesmas regras de papel e flags nos dois menus
  // (`lib/navegacao/menu-restaurante.ts`). A unidade piloto da Navegação V2
  // (`lib/navegacao/piloto.ts`) vê o menu em sanfona; as demais, o atual.
  const contextoMenu = { ...contextoMenuRestaurante(acesso, conciliacaoHabilitada), avaliacoesHabilitado, freelancersVisivel };
  const itensRestaurante = navegacaoV2
    ? aplicarPermissoesMenu(montarMenuRestaurantePiloto(contextoMenu), acesso.permissoes)
    : montarMenuRestaurante(contextoMenu);
  const propsEstrutura = {
    items: acesso.areaInterna ? itensAreaInterna : itensRestaurante,
    organizacaoAtual: acesso.organizacaoId,
    organizacaoNome: acesso.organizacaoNome,
    organizacoes: acesso.organizacoesDisponiveis,
    usuarioEmail: acesso.usuarioEmail,
    usuarioNome: acesso.usuarioNome,
  };
  const conteudo = (
    <>
      {faixa ? <FaixaAssinatura faixa={faixa} link={assinatura?.link ?? null} /> : null}
      {/* Contagem começada e NÃO enviada (04/12/2026): aviso em toda tela, qualquer aparelho. */}
      {!acesso.areaInterna && acesso.permissoes.estoque !== "sem_acesso" ? <FaixaContagemNaoEnviada /> : null}
      {children}
      {/* Convite para instalar como app: só celular, fora do app instalado, depois do tour. */}
      <ConviteInstalarApp comBarraInferior={navegacaoV2 || acesso.areaInterna} />
    </>
  );

  return (
    // Nome da unidade para a mensagem de suporte: cartão de erro e o item
    // "Falar com o suporte (WhatsApp)" do Menu, por isso envolve o shell.
    <UnidadeSuporteProvider unidade={nomeUnidadeSuporte}>
      <GuardaContagemProvider>
        <GuardaEdicaoProvider>
          {/* Pendência de sincronização da cotação: fica viva entre telas. */}
          <SincronizadorCotacao />
          {acesso.areaInterna ? (
            // Área do Vinícius (08/12/2026): mesma estrutura dos clientes, com busca por sinônimo e sem tour.
            <EstruturaAplicativoV2
              {...propsEstrutura}
              atalhos={escolherAtalhosAreaInterna(itensAreaInterna)}
              entradasBusca={montarEntradasBusca(itensAreaInterna, [], SINONIMOS_AREA_INTERNA)}
              unidadeNome={acesso.organizacaoNome}
              toursVistos={null}
              inicioHref="/inicio"
              compacto
            >
              {conteudo}
            </EstruturaAplicativoV2>
          ) : navegacaoV2 ? (
            // Barra inferior do celular e abas dos módulos: tirados do mesmo menu (papel e flags iguais).
            <EstruturaAplicativoV2
              {...propsEstrutura}
              atalhos={escolherAtalhos(itensRestaurante)}
              entradasBusca={montarEntradasBusca(itensRestaurante, acoesDisponiveis(itensRestaurante, podeGerir))}
              unidadeNome={acesso.unidadeNome}
              toursVistos={toursVistos}
              comEntregas={comEntregas}
            >
              {conteudo}
            </EstruturaAplicativoV2>
          ) : (
            <EstruturaAplicativo {...propsEstrutura}>{conteudo}</EstruturaAplicativo>
          )}
        </GuardaEdicaoProvider>
      </GuardaContagemProvider>
    </UnidadeSuporteProvider>
  );
}
