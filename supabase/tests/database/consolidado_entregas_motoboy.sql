-- Consolidado de Vendas: entregas e valor pago aos motoboys (17/12/2026). Só fixtures.

begin;

create extension if not exists pgtap with schema extensions;

select plan(12);

insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-00000000eb02', 'ent-gestao@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000eb03', 'ent-oper@teste.local', 'x', now(), 'authenticated', 'authenticated');
insert into organizacoes (id, nome, tipo_cliente, ativo) values ('org-ent', 'Cliente Entregas', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo, consolidado_vendas_habilitado) values
  ('ent-1', 'org-ent', 'Loja Entregas', 'banco', true, true);
insert into vinculos (id, user_id, organizacao_id, unidade_id, role, status) values
  ('00000000-0000-0000-0000-0000000eba02', '00000000-0000-0000-0000-00000000eb02', 'org-ent', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000eba03', '00000000-0000-0000-0000-00000000eb03', 'org-ent', null, 'operacional', 'ativo');

create or replace function pg_temp.hoje() returns date language sql stable as
  $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create or replace function pg_temp.mes_anterior() returns date language sql stable as
  $$ select (date_trunc('month', pg_temp.hoje()::timestamp) - interval '1 month')::date $$;
create or replace function pg_temp.como(p_user text) returns void language sql as $$
  select set_config('role', 'authenticated', true);
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;

select is((select consolidado_entregas_habilitado from unidades where id = 'ent-1'), false,
  'unidade nasce com o quadro desligado');

-- Operação da loja.
select pg_temp.como('00000000-0000-0000-0000-00000000eb03');
select lives_ok(
  $$insert into consolidados_vendas (unidade_id, data, credito, salao, criado_por, entregas_quantidade, entregas_valor_pago)
    values ('ent-1', pg_temp.hoje(), 100, 100, auth.uid(), 12, 96.5)$$, 'operação lança as entregas do dia');
select ok(
  (select faturamento_total = 100 and total_formas_pagamento = 100 and diferenca = 0 and status = 'conferido'
     from consolidados_vendas where unidade_id = 'ent-1' and data = pg_temp.hoje()),
  'valor pago não mexe no faturamento nem na conferência');
select lives_ok(
  $$insert into consolidados_vendas (unidade_id, data, credito, salao, criado_por)
    values ('ent-1', pg_temp.mes_anterior() + 9, 10, 10, auth.uid())$$, 'dia anterior entra sem entregas');
select ok(
  (select entregas_quantidade is null and entregas_valor_pago is null
     from consolidados_vendas where unidade_id = 'ent-1' and data = pg_temp.mes_anterior() + 9),
  'não informado fica nulo, nunca zero');
select lives_ok(
  $$insert into consolidados_vendas (unidade_id, data, credito, salao, criado_por, entregas_quantidade, entregas_valor_pago)
    values ('ent-1', pg_temp.mes_anterior() + 10, 10, 10, auth.uid(), 0, 0)$$, 'dia anterior aceita entregas, inclusive zero');
select throws_ok(
  $$insert into consolidados_vendas (unidade_id, data, credito, salao, criado_por, entregas_quantidade)
    values ('ent-1', pg_temp.mes_anterior() + 11, 10, 10, auth.uid(), -1)$$, '23514', null, 'quantidade negativa é recusada');
select throws_ok(
  $$insert into consolidados_vendas (unidade_id, data, credito, salao, criado_por, entregas_valor_pago)
    values ('ent-1', pg_temp.mes_anterior() + 11, 10, 10, auth.uid(), -1)$$, '23514', null, 'valor negativo é recusado');
select is_empty(
  $$update consolidados_vendas set entregas_quantidade = 99 where unidade_id = 'ent-1' returning id$$,
  'operação não altera as entregas de dia já lançado');

-- Gestão da loja.
select pg_temp.como('00000000-0000-0000-0000-00000000eb02');
select lives_ok(
  $$update consolidados_vendas set entregas_quantidade = 7, entregas_valor_pago = 60
     where unidade_id = 'ent-1' and data = pg_temp.mes_anterior() + 9$$,
  'gestão completa as entregas de um dia já lançado');
select is(
  (select entregas_quantidade from consolidados_vendas where unidade_id = 'ent-1' and data = pg_temp.mes_anterior() + 9), 7,
  'a edição ficou gravada');

-- Sem permissão de escrita em unidades, o update é recusado ou não alcança linha.
do $$
begin
  update public.unidades set consolidado_entregas_habilitado = true where id = 'ent-1';
exception when insufficient_privilege then null;
end;
$$;
select is((select consolidado_entregas_habilitado from unidades where id = 'ent-1'), false,
  'a loja não liga o quadro sozinha');

select * from finish();
rollback;
