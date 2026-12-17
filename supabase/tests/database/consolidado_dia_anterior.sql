-- Consolidado de Vendas: dia anterior sem lançamento pela loja (17/12/2026).
-- Datas relativas a hoje (Brasília), para o teste não vencer. Só fixtures.

begin;

create extension if not exists pgtap with schema extensions;

select plan(18);

insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-00000000da01', 'cda-master@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000da02', 'cda-gestao@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000da03', 'cda-oper@teste.local', 'x', now(), 'authenticated', 'authenticated');

insert into organizacoes (id, nome, tipo_cliente, ativo) values
  ('org-cda', 'Cliente CDA', 'saas', true),
  ('org-cda-outra', 'Outro cliente CDA', 'saas', true),
  ('org-cda-master', 'Zatti CDA', 'saas', true);

insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo, consolidado_vendas_habilitado) values
  ('cda-1', 'org-cda', 'Loja CDA 1', 'banco', true, true),
  ('cda-2', 'org-cda', 'Loja CDA 2', 'banco', true, true),
  ('cda-3', 'org-cda', 'Loja CDA 3', 'banco', true, true),
  ('cda-outra', 'org-cda-outra', 'Loja de outro', 'banco', true, true);

insert into vinculos (id, user_id, organizacao_id, unidade_id, role, status) values
  ('00000000-0000-0000-0000-0000000daa01', '00000000-0000-0000-0000-00000000da01', 'org-cda-master', null, 'master', 'ativo'),
  ('00000000-0000-0000-0000-0000000daa02', '00000000-0000-0000-0000-00000000da02', 'org-cda', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000daa03', '00000000-0000-0000-0000-00000000da03', 'org-cda', null, 'operacional', 'ativo');

-- cda-2: mês anterior fechado. cda-3: mês corrente fechado.
insert into fin_fechamentos (unidade_id, competencia, fechado, atualizado_por) values
  ('cda-2', (date_trunc('month', (now() at time zone 'America/Sao_Paulo')) - interval '1 month')::date, true, '00000000-0000-0000-0000-00000000da01'),
  ('cda-3', date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date, true, '00000000-0000-0000-0000-00000000da01');

create or replace function pg_temp.hoje() returns date language sql stable as
  $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create or replace function pg_temp.mes_anterior() returns date language sql stable as
  $$ select (date_trunc('month', pg_temp.hoje()::timestamp) - interval '1 month')::date $$;
create or replace function pg_temp.lancar(p_unidade text, p_data date) returns void language sql as
  $$ insert into public.consolidados_vendas (unidade_id, data, credito, salao, criado_por) values (p_unidade, p_data, 10, 10, auth.uid()) $$;
create or replace function pg_temp.como(p_user text, p_aal text default 'aal1')
returns void language sql as $$
  select set_config('role', 'authenticated', true);
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
$$;

-- Operação da loja.
select pg_temp.como('00000000-0000-0000-0000-00000000da03');
select lives_ok($$select pg_temp.lancar('cda-1', pg_temp.hoje())$$, 'operação lança hoje');
select lives_ok($$select pg_temp.lancar('cda-1', pg_temp.mes_anterior() + 9)$$, 'operação lança dia anterior sem lançamento');
select throws_ok($$select pg_temp.lancar('cda-1', pg_temp.mes_anterior() + 9)$$, '23505', null, 'dia já lançado continua travado');
select is_empty(
  $$update consolidados_vendas set credito = 99 where unidade_id = 'cda-1' returning id$$,
  'operação não altera dia já lançado');
select throws_ok($$select pg_temp.lancar('cda-1', pg_temp.hoje() + 1)$$, '42501', null, 'operação não lança data futura');

-- Gestão da loja.
select pg_temp.como('00000000-0000-0000-0000-00000000da02');
select lives_ok($$select pg_temp.lancar('cda-1', pg_temp.mes_anterior())$$, 'gestão lança o dia 1º do mês anterior');
select throws_ok($$select pg_temp.lancar('cda-1', pg_temp.mes_anterior() - 1)$$, '42501', null, 'antes do mês anterior, não');
select throws_ok($$select pg_temp.lancar('cda-1', pg_temp.hoje() + 1)$$, '42501', null, 'gestão não lança data futura');
select throws_ok($$select pg_temp.lancar('cda-2', pg_temp.mes_anterior() + 9)$$, '42501', null, 'mês anterior fechado não recebe lançamento');
select lives_ok($$select pg_temp.lancar('cda-2', pg_temp.hoje())$$, 'com o mês anterior fechado, hoje continua entrando');
select lives_ok($$select pg_temp.lancar('cda-3', pg_temp.hoje())$$, 'com o mês corrente fechado, hoje continua entrando');
select throws_ok($$select pg_temp.lancar('cda-3', pg_temp.mes_anterior() + 9)$$, '42501', null, 'com o mês corrente fechado, dia anterior não entra');

-- Leitura do mês fechado sem ter o Financeiro liberado.
select is(public.consolidado_mes_fechado('cda-2', pg_temp.mes_anterior()), true, 'loja sem Financeiro sabe que o mês fechou');
select is(public.consolidado_mes_fechado('cda-1', pg_temp.mes_anterior()), false, 'mês aberto responde falso');
select throws_ok($$select public.consolidado_mes_fechado('cda-outra', pg_temp.hoje())$$, '42501', null, 'unidade de outro cliente é recusada');

-- Master com segundo fator.
select pg_temp.como('00000000-0000-0000-0000-00000000da01', 'aal2');
select lives_ok($$select pg_temp.lancar('cda-2', pg_temp.mes_anterior() - 40)$$, 'master lança data antiga');
select throws_ok($$select pg_temp.lancar('cda-1', pg_temp.hoje() + 1)$$, '42501', null, 'nem o master lança data futura');
select throws_ok(
  $$update consolidados_vendas set data = pg_temp.hoje() + 1 where unidade_id = 'cda-1' and data = pg_temp.hoje()$$,
  '42501', null, 'nem o master troca para data futura');

select * from finish();
rollback;
