-- Excluir nota paga por engano (08/12/2026): fin_excluir_documento_pagamento_desfeito.
-- Fixtures isoladas, sem dado real. Rodar: npx supabase db test

begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

update fin_acesso_exclusivo set ativo = true where id;

insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000ed001', 'gestao.ex@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000ed002', 'oper.ex@teste.local', 'x', now(), 'authenticated', 'authenticated');
insert into organizacoes (id, nome, tipo_cliente, ativo) values ('org-ex', 'Org EX', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo, financeiro_gerencial_habilitado, financeiro_liberado_equipe)
  values ('uni-ex', 'org-ex', 'EX', 'banco', true, true, true);
insert into vinculos (user_id, organizacao_id, unidade_id, role, status) values
  ('00000000-0000-0000-0000-0000000ed001', 'org-ex', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000ed002', 'org-ex', 'uni-ex', 'operacional', 'ativo');
select public.semear_categorias_financeiras('uni-ex');
insert into fin_contas_financeiras (id, unidade_id, nome, tipo) values
  ('00000000-0000-0000-0000-0000000edc01', 'uni-ex', 'Banco A', 'banco');

-- Duas notas pagas: A (a que sai) e B (outra, para provar que o DELETE comum segue barrado).
insert into fin_documentos (id, unidade_id, tipo, descricao, chave_idempotencia, conteudo_digest, total, criado_por) values
  ('00000000-0000-0000-0000-0000000edd01', 'uni-ex', 'despesa', 'Sobra da fatura', 'teste-ex-doc-a', repeat('a', 64), 500, '00000000-0000-0000-0000-0000000ed001'),
  ('00000000-0000-0000-0000-0000000edd02', 'uni-ex', 'despesa', 'Outra nota', 'teste-ex-doc-b', repeat('b', 64), 100, '00000000-0000-0000-0000-0000000ed001');
insert into fin_lancamentos (id, unidade_id, tipo, categoria_id, descricao, data_competencia, criado_por, documento_id) values
  ('00000000-0000-0000-0000-0000000eda01', 'uni-ex', 'despesa',
   (select id from fin_categorias where unidade_id = 'uni-ex' and codigo_sistema = 'cmc_compras_mercadorias'),
   'Sobra da fatura', '2026-11-23', '00000000-0000-0000-0000-0000000ed001', '00000000-0000-0000-0000-0000000edd01'),
  ('00000000-0000-0000-0000-0000000eda02', 'uni-ex', 'despesa',
   (select id from fin_categorias where unidade_id = 'uni-ex' and codigo_sistema = 'cmc_compras_mercadorias'),
   'Outra nota', '2026-11-23', '00000000-0000-0000-0000-0000000ed001', '00000000-0000-0000-0000-0000000edd02');
insert into fin_parcelas (id, unidade_id, lancamento_id, numero, total_parcelas, valor, data_prevista) values
  ('00000000-0000-0000-0000-0000000edb01', 'uni-ex', '00000000-0000-0000-0000-0000000eda01', 1, 1, 500, '2026-11-23'),
  ('00000000-0000-0000-0000-0000000edb02', 'uni-ex', '00000000-0000-0000-0000-0000000eda02', 1, 1, 100, '2026-11-23');

create function pg_temp.como(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000ed001');
insert into fin_baixas (id, unidade_id, parcela_id, conta_financeira_id, valor, data, criado_por) values
  ('00000000-0000-0000-0000-0000000ede01', 'uni-ex', '00000000-0000-0000-0000-0000000edb01', '00000000-0000-0000-0000-0000000edc01', 500, '2026-11-23', '00000000-0000-0000-0000-0000000ed001'),
  ('00000000-0000-0000-0000-0000000ede02', 'uni-ex', '00000000-0000-0000-0000-0000000edb02', '00000000-0000-0000-0000-0000000edc01', 100, '2026-11-23', '00000000-0000-0000-0000-0000000ed001');

select pg_temp.como('00000000-0000-0000-0000-0000000ed002');
select throws_ok($$ select public.fin_excluir_documento_pagamento_desfeito('uni-ex', '00000000-0000-0000-0000-0000000edd01', 'Sobra da fatura paga a mais') $$,
  '42501', null, 'Operacional não exclui nota paga');

select pg_temp.como('00000000-0000-0000-0000-0000000ed001');
select throws_ok($$ select public.fin_excluir_documento_pagamento_desfeito('uni-ex', '00000000-0000-0000-0000-0000000edd01', 'curto') $$,
  '23514', null, 'motivo é obrigatório');
select throws_ok($$ select public.fin_excluir_documento_pagamento_desfeito('uni-ex', gen_random_uuid(), 'Sobra da fatura paga a mais') $$,
  '23514', null, 'nota de fora da unidade é recusada');
select throws_ok($$ delete from fin_lancamentos where id = '00000000-0000-0000-0000-0000000eda02' $$,
  '23514', null, 'DELETE comum de lançamento pago continua barrado');
select set_config('zh.fin_excluir_pagamento_desfeito', 'on', true);
select throws_ok($$ delete from fin_lancamentos where id = '00000000-0000-0000-0000-0000000eda02' $$,
  '23514', null, 'marca sozinha não libera: pagamento sem estorno continua barrado');

select is(public.fin_excluir_documento_pagamento_desfeito('uni-ex', '00000000-0000-0000-0000-0000000edd01', 'Sobra da fatura paga a mais, compras entram na fatura'), 1,
  'estorna o pagamento e exclui');
select is((select count(*)::int from fin_documentos where id = '00000000-0000-0000-0000-0000000edd01'), 0, 'nota saiu');
select is((select count(*)::int from fin_lancamentos where id = '00000000-0000-0000-0000-0000000eda01'), 0, 'lançamento saiu');
select is((select count(*)::int from fin_parcelas where id = '00000000-0000-0000-0000-0000000edb01'), 0, 'parcela saiu');
select is((select count(*)::int from fin_documentos where id = '00000000-0000-0000-0000-0000000edd02'), 1, 'a outra nota fica');
select is(public.saldo_baixado_parcela('00000000-0000-0000-0000-0000000edb02'), 100::numeric, 'pagamento da outra nota intacto');
select is(current_setting('zh.fin_excluir_pagamento_desfeito', true), 'off', 'marca desligada ao sair da função');

reset role;
select is((select count(*)::int from logs_auditoria where acao = 'excluir_documento_pagamento_desfeito'
            and entidade_id = '00000000-0000-0000-0000-0000000edd01'
            and dados_antigos -> 'baixas' -> 0 ->> 'valor' = '500.00'), 1, 'auditoria guarda a foto e o motivo');

select * from finish();
rollback;
