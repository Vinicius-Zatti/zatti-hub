-- Nome do agente financeiro (08/12/2026): quem usa o Financeiro de uma unidade em que o agente atua vê
-- "<primeiro nome> (agente)"; quem é de fora não vê nada; fin_agentes segue fechada. Só fixtures de teste.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000bb001', 'agente.nome@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000bb002', 'gestao.nome@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000bb003', 'fora.nome@teste.local', 'x', now(), 'authenticated', 'authenticated');
insert into organizacoes (id, nome, tipo_cliente, ativo) values
  ('org-an', 'Org AN', 'saas', true), ('org-an2', 'Org AN2', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo,
  financeiro_gerencial_habilitado, financeiro_liberado_equipe) values
  ('uni-an', 'org-an', 'AN', 'banco', true, true, true),
  ('uni-an2', 'org-an2', 'AN2', 'banco', true, true, true);
insert into vinculos (user_id, organizacao_id, unidade_id, role, status) values
  ('00000000-0000-0000-0000-0000000bb002', 'org-an', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000bb003', 'org-an2', null, 'gestao', 'ativo');
insert into fin_agentes (user_id, nome, motivo) values
  ('00000000-0000-0000-0000-0000000bb001', 'Eliandro (agente Zatti)', 'teste');
insert into fin_agentes_unidades (user_id, unidade_id) values ('00000000-0000-0000-0000-0000000bb001', 'uni-an');

create function pg_temp.como(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;

select ok(not has_function_privilege('anon', 'public.fin_nomes_agentes(uuid[])', 'EXECUTE'), 'anon não lê nome de agente');
set local role authenticated;

select pg_temp.como('00000000-0000-0000-0000-0000000bb002');
select ok(public.usuario_pode_usar_financeiro_gerencial('uni-an', null), 'gestão da unidade usa o Financeiro');
select is((select nome from public.fin_nomes_agentes(array['00000000-0000-0000-0000-0000000bb001'::uuid])),
  'Eliandro (agente)', 'quem usa o Financeiro da unidade do agente vê "Eliandro (agente)"');

select pg_temp.como('00000000-0000-0000-0000-0000000bb003');
select is((select count(*)::int from public.fin_nomes_agentes(array['00000000-0000-0000-0000-0000000bb001'::uuid])),
  0, 'quem é de outra organização não vê o agente');

select * from finish();
rollback;
