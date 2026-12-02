-- Prazo e forma de pagamento do fornecedor (01/12/2026). Fixtures isoladas. Rodar: npx supabase db test
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

update fin_acesso_exclusivo set ativo = true where id;

insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000fd001', 'gestao.pz@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000fd002', 'oper.pz@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000fd003', 'intruso.pz@teste.local', 'x', now(), 'authenticated', 'authenticated');
insert into organizacoes (id, nome, tipo_cliente, ativo) values
  ('org-pz', 'Org PZ', 'saas', true), ('org-pz-outra', 'Outra PZ', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo, financeiro_gerencial_habilitado, financeiro_liberado_equipe) values
  ('uni-pz', 'org-pz', 'PZ', 'banco', true, true, true),
  ('uni-pz-outra', 'org-pz-outra', 'Outra PZ', 'banco', true, true, true);
insert into vinculos (user_id, organizacao_id, unidade_id, role, status) values
  ('00000000-0000-0000-0000-0000000fd001', 'org-pz', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000fd002', 'org-pz', 'uni-pz', 'operacional', 'ativo'),
  ('00000000-0000-0000-0000-0000000fd003', 'org-pz-outra', null, 'gestao', 'ativo');
insert into fin_contrapartes (id, unidade_id, nome, documento, tipo) values
  ('00000000-0000-0000-0000-0000000fdf01', 'uni-pz', 'BRF S.A.', '01838723000127', 'fornecedor');

select has_column('public', 'fin_contrapartes', 'prazo_dias', 'coluna prazo_dias existe');
select has_column('public', 'fin_contrapartes', 'forma_pagamento', 'coluna forma_pagamento existe');
select throws_ok($$ update fin_contrapartes set prazo_dias = 181 where id = '00000000-0000-0000-0000-0000000fdf01' $$,
  '23514', null, 'prazo acima de 180 dias é recusado');
select throws_ok($$ update fin_contrapartes set forma_pagamento = 'cheque' where id = '00000000-0000-0000-0000-0000000fdf01' $$,
  '23514', null, 'forma fora da lista é recusada');

create function pg_temp.como(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;
set local role authenticated;

select pg_temp.como('00000000-0000-0000-0000-0000000fd002');
update fin_contrapartes set prazo_dias = 30 where id = '00000000-0000-0000-0000-0000000fdf01';
select pg_temp.como('00000000-0000-0000-0000-0000000fd003');
update fin_contrapartes set prazo_dias = 45 where id = '00000000-0000-0000-0000-0000000fdf01';
select pg_temp.como('00000000-0000-0000-0000-0000000fd001');
select is((select prazo_dias from fin_contrapartes where id = '00000000-0000-0000-0000-0000000fdf01'), null::smallint,
  'operacional e gestão de outra organização não alteram o prazo');

update fin_contrapartes set prazo_dias = 7, forma_pagamento = 'boleto' where id = '00000000-0000-0000-0000-0000000fdf01';
select is((select prazo_dias from fin_contrapartes where id = '00000000-0000-0000-0000-0000000fdf01'), 7::smallint, 'gestão grava o prazo');
select is((select forma_pagamento from fin_contrapartes where id = '00000000-0000-0000-0000-0000000fdf01'), 'boleto', 'gestão grava a forma');
update fin_contrapartes set prazo_dias = null, forma_pagamento = null where id = '00000000-0000-0000-0000-0000000fdf01';
select is((select prazo_dias from fin_contrapartes where id = '00000000-0000-0000-0000-0000000fdf01'), null::smallint, 'prazo pode ser apagado');

select * from finish();
rollback;
