-- Alerta diário em grupo de WhatsApp e exclusão de conta nunca usada (Vinícius, 16/12/2026). Fixtures isoladas.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000f7001', 'gestao.ag@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000f7002', 'oper.ag@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000f7003', 'gestao.ag2@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000f7004', 'master.ag@teste.local', 'x', now(), 'authenticated', 'authenticated');
insert into organizacoes (id, nome, tipo_cliente, ativo) values ('org-ag', 'Org AG', 'saas', true), ('org-ag2', 'Org AG2', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo, financeiro_gerencial_habilitado, financeiro_liberado_equipe) values
  ('agteste-um', 'org-ag', 'AG 1', 'banco', true, true, true),
  ('agteste-dois', 'org-ag2', 'AG 2', 'banco', true, true, true);
insert into vinculos (user_id, organizacao_id, unidade_id, role, status) values
  ('00000000-0000-0000-0000-0000000f7001', 'org-ag', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000f7002', 'org-ag', 'agteste-um', 'operacional', 'ativo'),
  ('00000000-0000-0000-0000-0000000f7003', 'org-ag2', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000f7004', 'org-ag', null, 'master', 'ativo');
insert into fin_caixa_entrada_grupos_vini (grupo_id, nome) values ('120363000000000701-group', 'Financeiro AG');
insert into fin_contas_financeiras (id, unidade_id, nome, tipo, saldo_inicial, data_saldo_inicial, dia_fechamento, dia_vencimento, conta_pagadora_id) values
  ('00000000-0000-0000-0000-0000000f7a01', 'agteste-um', 'Banco AG', 'banco', 0, '2026-12-01', null, null, null),
  ('00000000-0000-0000-0000-0000000f7a02', 'agteste-um', 'Cartão em uso', 'cartao_credito', 0, '2026-12-01', 10, 20, '00000000-0000-0000-0000-0000000f7a01'),
  ('00000000-0000-0000-0000-0000000f7a03', 'agteste-um', 'Cartão errado', 'cartao_credito', 0, '2026-12-01', 10, 20, null);

create function pg_temp.como(p_user text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
$$;
set local role authenticated;

-- Alerta em grupo
select pg_temp.como('00000000-0000-0000-0000-0000000f7001');
select throws_ok($$ select public.fin_alerta_configurar('agteste-um', '{"acao":"adicionar_grupo","grupo_id":"120363000000000701-group"}') $$,
  '42501', null, 'Gestão não escolhe grupo');
select lives_ok($$ select public.fin_alerta_configurar('agteste-um', '{"acao":"adicionar","telefone":"16 99999-0701","nome":"Ana"}') $$,
  'Gestão continua cadastrando número');
select throws_ok($$ select public.fin_alerta_configurar('agteste-um', '{"acao":"adicionar","telefone":"120363000000000701-group","nome":"Grupo"}') $$,
  '23514', null, 'grupo não entra pelo campo de número');
select pg_temp.como('00000000-0000-0000-0000-0000000f7004', 'aal2');
select lives_ok($$ select public.fin_alerta_configurar('agteste-um', '{"acao":"adicionar_grupo","grupo_id":"120363000000000701-group"}') $$,
  'master escolhe grupo da lista');
select is((select nome from fin_alerta_destinatarios where telefone = '120363000000000701-group' and ativo), 'Financeiro AG', 'o nome vem da lista do Vini');
select throws_ok($$ select public.fin_alerta_configurar('agteste-um', '{"acao":"adicionar_grupo","grupo_id":"120363000000000701-group"}') $$,
  '23505', null, 'o mesmo grupo não entra duas vezes na unidade');
select throws_ok($$ select public.fin_alerta_configurar('agteste-um', '{"acao":"adicionar_grupo","grupo_id":"999999999999-group"}') $$,
  '23514', null, 'grupo fora da lista do Vini é recusado');

-- Excluir conta
select pg_temp.como('00000000-0000-0000-0000-0000000f7002');
select throws_ok($$ select public.fin_conta_financeira_excluir('agteste-um', '00000000-0000-0000-0000-0000000f7a03') $$,
  '42501', null, 'Operacional não exclui conta');
select pg_temp.como('00000000-0000-0000-0000-0000000f7003');
select throws_ok($$ select public.fin_conta_financeira_excluir('agteste-um', '00000000-0000-0000-0000-0000000f7a03') $$,
  '42501', null, 'outra organização não exclui');
select is(public.fin_conta_financeira_excluir('agteste-dois', '00000000-0000-0000-0000-0000000f7a03'), 'nao_encontrada',
  'conta de outra unidade não é encontrada');
select pg_temp.como('00000000-0000-0000-0000-0000000f7001');
select is(public.fin_conta_financeira_excluir('agteste-um', '00000000-0000-0000-0000-0000000f7a01'), 'em_uso:fin_contas_financeiras',
  'conta usada não é excluída e a resposta diz onde');
select is(public.fin_conta_financeira_excluir('agteste-um', '00000000-0000-0000-0000-0000000f7a03'), 'excluida', 'cartão nunca usado é excluído');
reset role;
select is((select count(*)::int from fin_contas_financeiras where unidade_id = 'agteste-um'), 2, 'só o cartão errado saiu');
select is((select count(*)::int from logs_auditoria where entidade_id = '00000000-0000-0000-0000-0000000f7a03' and acao ilike '%delete%' or entidade_id = '00000000-0000-0000-0000-0000000f7a03' and acao ilike '%exclu%'), 1,
  'a exclusão fica na auditoria');

select * from finish();
rollback;
