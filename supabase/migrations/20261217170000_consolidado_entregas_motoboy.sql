-- Consolidado de Vendas: quantidade de entregas e valor pago aos motoboys no
-- fechamento do dia (pedido do Vinícius, 17/12/2026 14h54, reunião com a Dom Quixote).
--
-- Duas colunas no dia (o app exige o preenchimento; no banco, nulo = dia sem a informação) e uma chave por unidade, que nasce desligada.
-- Só a Dom Quixote sai ligada; nas outras lojas a tela não muda.
--   nulo = não informado (nunca zero); zero = a loja informou que não houve.
-- É só acompanhamento: não entra no faturamento, na conferência do caixa, na DRE
-- nem em contas a pagar, porque o gasto já entra pelo extrato do banco. Por isso
-- `proteger_escrita_consolidado` não muda. Quem lança e quem edita segue as regras
-- que o Consolidado já tem. Nenhum lançamento existente é alterado.
--
-- Desfazer (apaga o que já tiver sido informado): drop das colunas
-- `consolidados_vendas.entregas_quantidade`, `consolidados_vendas.entregas_valor_pago`
-- e `unidades.consolidado_entregas_habilitado`.

begin;

alter table public.consolidados_vendas
  add column if not exists entregas_quantidade integer,
  add column if not exists entregas_valor_pago numeric(10,2);

alter table public.consolidados_vendas
  drop constraint if exists consolidados_vendas_entregas_quantidade_check,
  drop constraint if exists consolidados_vendas_entregas_valor_pago_check;
alter table public.consolidados_vendas
  add constraint consolidados_vendas_entregas_quantidade_check check (entregas_quantidade >= 0),
  add constraint consolidados_vendas_entregas_valor_pago_check check (entregas_valor_pago >= 0);

comment on column public.consolidados_vendas.entregas_quantidade is
  'Entregas feitas pelos motoboys no dia. Nulo = não informado.';
comment on column public.consolidados_vendas.entregas_valor_pago is
  'Valor pago aos motoboys no dia, só acompanhamento (o gasto entra pelo extrato). Nulo = não informado.';

alter table public.unidades
  add column if not exists consolidado_entregas_habilitado boolean not null default false;

comment on column public.unidades.consolidado_entregas_habilitado is
  'Mostra o quadro Entregas do dia no Consolidado de Vendas desta unidade.';

update public.unidades set consolidado_entregas_habilitado = true where id = 'dom-quixote';

commit;

notify pgrst, 'reload schema';
