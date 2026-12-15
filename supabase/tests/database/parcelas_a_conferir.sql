-- Parcelas a conferir (15/12/2026): chave por unidade, desligada de nascença, que só o master muda. A equipe da
-- unidade lê a própria chave; outra organização não vê. Fixtures isoladas.

begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000fa001', 'gestao.ac@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000fa002', 'oper.ac@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000fa003', 'fora.ac@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000fa004', 'master.ac@teste.local', 'x', now(), 'authenticated', 'authenticated');
insert into organizacoes (id, nome, tipo_cliente, ativo) values ('org-ac', 'Org AC', 'saas', true), ('org-ac2', 'Org AC2', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo, financeiro_gerencial_habilitado, financeiro_liberado_equipe) values
  ('acteste-um', 'org-ac', 'AC 1', 'banco', true, true, true),
  ('acteste-fora', 'org-ac2', 'AC Fora', 'banco', true, true, true);
insert into vinculos (user_id, organizacao_id, unidade_id, role, status) values
  ('00000000-0000-0000-0000-0000000fa001', 'org-ac', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000fa002', 'org-ac', 'acteste-um', 'operacional', 'ativo'),
  ('00000000-0000-0000-0000-0000000fa003', 'org-ac2', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000fa004', 'org-ac', null, 'master', 'ativo');

create function pg_temp.como(p_user text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
$$;

select ok(not has_table_privilege('authenticated', 'public.fin_parcelas_a_conferir_config', 'INSERT')
  and not has_table_privilege('authenticated', 'public.fin_parcelas_a_conferir_config', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.fin_parcelas_a_conferir_config', 'DELETE'), 'a chave só muda pela função');
select ok(not has_table_privilege('anon', 'public.fin_parcelas_a_conferir_config', 'SELECT')
  and not has_function_privilege('anon', 'public.fin_parcelas_a_conferir_ligar(text,boolean)', 'EXECUTE'), 'anon não lê nem muda');
select is((select count(*)::int from fin_parcelas_a_conferir_config where ligado), 0, 'nasce desligada para todos');

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000fa001');
select throws_ok($$ select public.fin_parcelas_a_conferir_ligar('acteste-um', true) $$, '42501', null, 'Gestão não liga');
select pg_temp.como('00000000-0000-0000-0000-0000000fa002');
select throws_ok($$ select public.fin_parcelas_a_conferir_ligar('acteste-um', true) $$, '42501', null, 'Operacional não liga');

select pg_temp.como('00000000-0000-0000-0000-0000000fa004', 'aal2');
select lives_ok($$ select public.fin_parcelas_a_conferir_ligar('acteste-um', true) $$, 'master liga');
select throws_ok($$ select public.fin_parcelas_a_conferir_ligar('acteste-um', null) $$, '23514', null, 'valor vazio é recusado');

select pg_temp.como('00000000-0000-0000-0000-0000000fa002');
select is((select ligado from fin_parcelas_a_conferir_config where unidade_id = 'acteste-um'), true, 'Operacional da unidade lê a chave');
select pg_temp.como('00000000-0000-0000-0000-0000000fa003');
select is((select count(*)::int from fin_parcelas_a_conferir_config where unidade_id = 'acteste-um'), 0, 'outra organização não vê');

select pg_temp.como('00000000-0000-0000-0000-0000000fa004', 'aal2');
select lives_ok($$ select public.fin_parcelas_a_conferir_ligar('acteste-um', false) $$, 'master desliga');
select is((select ligado from fin_parcelas_a_conferir_config where unidade_id = 'acteste-um'), false, 'fica desligada');

reset role;
select is((select count(*)::int from logs_auditoria where unidade_id = 'acteste-um' and acao = 'parcelas_a_conferir_ligar'), 2, 'cada mudança fica na auditoria');
select is((select count(*)::int from fin_parcelas where unidade_id = 'acteste-um'), 0, 'ligar a chave não cria parcela nenhuma');

select * from finish();
rollback;
