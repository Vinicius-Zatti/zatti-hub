-- Caixa de Entrada por grupo de WhatsApp (02/12/2026): a lista geral de grupos do Vini (tem grupos de todos os
-- clientes) e autorizar/remover são só do master; a Gestão da unidade vê só os grupos autorizados nela.
-- Um grupo ativo manda para uma unidade só. Fixtures isoladas.

begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000f6001', 'gestao.gw@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000f6002', 'oper.gw@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000f6003', 'gestao.outra@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000f6004', 'master.gw@teste.local', 'x', now(), 'authenticated', 'authenticated');
insert into organizacoes (id, nome, tipo_cliente, ativo) values ('org-gw', 'Org GW', 'saas', true), ('org-gw2', 'Org GW2', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo, financeiro_gerencial_habilitado, financeiro_liberado_equipe) values
  ('gwteste-loja-um', 'org-gw', 'GW 1', 'banco', true, true, true),
  ('gwteste-loja-dois', 'org-gw', 'GW 2', 'banco', true, true, true),
  ('gwteste-outra', 'org-gw2', 'GW Outra', 'banco', true, true, true);
insert into vinculos (user_id, organizacao_id, unidade_id, role, status) values
  ('00000000-0000-0000-0000-0000000f6001', 'org-gw', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000f6002', 'org-gw', 'gwteste-loja-um', 'operacional', 'ativo'),
  ('00000000-0000-0000-0000-0000000f6003', 'org-gw2', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000f6004', 'org-gw', null, 'master', 'ativo');
insert into fin_caixa_entrada_grupos_vini (grupo_id, nome) values
  ('120363000000000001-group', 'Financeiro Loja Um'),
  ('120363000000000002-group', 'Grupo de outro cliente');

create function pg_temp.como(p_user text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
$$;

select ok(not has_table_privilege('authenticated', 'public.fin_caixa_entrada_grupos', 'INSERT')
  and not has_table_privilege('authenticated', 'public.fin_caixa_entrada_grupos_vini', 'INSERT'),
  'grupo autorizado e lista do Vini não se gravam direto pela sessão');

set local role authenticated;

-- Gestão da unidade: não lê a lista geral (tem grupos de outros clientes) e não autoriza.
select pg_temp.como('00000000-0000-0000-0000-0000000f6001');
select is((select count(*)::int from fin_caixa_entrada_grupos_vini), 0, 'Gestão não lê a lista geral de grupos do Vini');
select throws_ok($$ select public.fin_caixa_entrada_configurar('gwteste-loja-um', '{"acao":"adicionar_grupo","grupo_id":"120363000000000001-group"}') $$,
  '42501', null, 'Gestão não autoriza grupo');

select pg_temp.como('00000000-0000-0000-0000-0000000f6002');
select is((select count(*)::int from fin_caixa_entrada_grupos_vini), 0, 'Operacional não lê a lista de grupos do Vini');
select throws_ok($$ select public.fin_caixa_entrada_configurar('gwteste-loja-um', '{"acao":"adicionar_grupo","grupo_id":"120363000000000001-group"}') $$,
  '42501', null, 'Operacional não autoriza grupo');

-- Master (equipe Zatti, com segundo fator) lê a lista e autoriza.
select pg_temp.como('00000000-0000-0000-0000-0000000f6004', 'aal2');
select is((select count(*)::int from fin_caixa_entrada_grupos_vini where grupo_id like '120363000000000%'), 2, 'master lê a lista de grupos do Vini');
select lives_ok($$ select public.fin_caixa_entrada_configurar('gwteste-loja-um', '{"acao":"adicionar_grupo","grupo_id":"120363000000000001-group"}') $$,
  'master autoriza grupo da lista');
select is((select nome from fin_caixa_entrada_grupos where unidade_id = 'gwteste-loja-um' and ativo), 'Financeiro Loja Um',
  'o nome vem da lista do Vini');
select throws_ok($$ select public.fin_caixa_entrada_configurar('gwteste-loja-dois', '{"acao":"adicionar_grupo","grupo_id":"120363000000000001-group"}') $$,
  '23505', null, 'grupo ativo não manda para duas unidades');
select throws_ok($$ select public.fin_caixa_entrada_configurar('gwteste-loja-dois', '{"acao":"adicionar_grupo","grupo_id":"999999999999-group"}') $$,
  '23514', null, 'grupo fora da lista do Vini é recusado');

-- Gestão da unidade vê só o grupo autorizado na própria unidade (nome), e não remove.
select pg_temp.como('00000000-0000-0000-0000-0000000f6001');
select is((select string_agg(nome, ',') from fin_caixa_entrada_grupos where unidade_id like 'gwteste-%'), 'Financeiro Loja Um',
  'Gestão vê o grupo autorizado da própria unidade');
select throws_ok($$ select public.fin_caixa_entrada_configurar('gwteste-loja-um', json_build_object('acao', 'remover_grupo',
  'id', (select id from fin_caixa_entrada_grupos where unidade_id = 'gwteste-loja-um' and ativo))::jsonb) $$,
  '42501', null, 'Gestão não remove grupo');

select pg_temp.como('00000000-0000-0000-0000-0000000f6003');
select is((select count(*)::int from fin_caixa_entrada_grupos where unidade_id like 'gwteste-loja%'), 0,
  'Gestão de outra organização não vê o grupo autorizado');

-- Master remove; o grupo fica livre para outra unidade.
select pg_temp.como('00000000-0000-0000-0000-0000000f6004', 'aal2');
select public.fin_caixa_entrada_configurar('gwteste-loja-um', json_build_object('acao', 'remover_grupo',
  'id', (select id from fin_caixa_entrada_grupos where unidade_id = 'gwteste-loja-um' and ativo))::jsonb);
select is((select count(*)::int from fin_caixa_entrada_grupos where unidade_id = 'gwteste-loja-um' and ativo), 0, 'master remove grupo');
select lives_ok($$ select public.fin_caixa_entrada_configurar('gwteste-loja-dois', '{"acao":"adicionar_grupo","grupo_id":"120363000000000001-group"}') $$,
  'grupo removido pode ir para outra unidade');

select * from finish();
rollback;
