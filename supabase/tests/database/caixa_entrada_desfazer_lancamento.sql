-- Desfazer vínculo da Caixa de entrada (08/12/2026): fin_caixa_entrada_desfazer_lancamento.
-- Fixtures isoladas, sem dado real.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

update fin_acesso_exclusivo set ativo = true where id;

insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000cd001', 'gestao.cd@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000cd002', 'oper.cd@teste.local', 'x', now(), 'authenticated', 'authenticated');
insert into organizacoes (id, nome, tipo_cliente, ativo) values ('org-cd', 'Org CD', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo, financeiro_gerencial_habilitado, financeiro_liberado_equipe)
  values ('uni-cd', 'org-cd', 'CD', 'banco', true, true, true);
insert into vinculos (user_id, organizacao_id, unidade_id, role, status) values
  ('00000000-0000-0000-0000-0000000cd001', 'org-cd', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000cd002', 'org-cd', 'uni-cd', 'operacional', 'ativo');
select public.semear_categorias_financeiras('uni-cd');
insert into fin_contas_financeiras (id, unidade_id, nome, tipo) values
  ('00000000-0000-0000-0000-0000000cdc01', 'uni-cd', 'Banco A', 'banco');

-- A = nota em dobro (sai), com entrada lançada e entrada anexada; B = a conta real (fica).
insert into fin_documentos (id, unidade_id, tipo, descricao, chave_idempotencia, conteudo_digest, total, criado_por) values
  ('00000000-0000-0000-0000-0000000cdd01', 'uni-cd', 'despesa', 'Conta em dobro', 'teste-cd-doc-a', repeat('c', 64), 300, '00000000-0000-0000-0000-0000000cd001'),
  ('00000000-0000-0000-0000-0000000cdd02', 'uni-cd', 'despesa', 'Conta real', 'teste-cd-doc-b', repeat('d', 64), 300, '00000000-0000-0000-0000-0000000cd001');
insert into fin_lancamentos (id, unidade_id, tipo, categoria_id, descricao, data_competencia, criado_por, documento_id)
select v.id::uuid, 'uni-cd', 'despesa', c.id, v.descr, '2026-10-19', '00000000-0000-0000-0000-0000000cd001', v.doc::uuid
  from (values ('00000000-0000-0000-0000-0000000cda01', 'Dobro parte 1', '00000000-0000-0000-0000-0000000cdd01'),
               ('00000000-0000-0000-0000-0000000cda02', 'Dobro parte 2', '00000000-0000-0000-0000-0000000cdd01'),
               ('00000000-0000-0000-0000-0000000cda03', 'Conta real', '00000000-0000-0000-0000-0000000cdd02')) v(id, descr, doc)
  join fin_categorias c on c.unidade_id = 'uni-cd' and c.codigo_sistema = 'cmc_compras_mercadorias';
insert into fin_parcelas (id, unidade_id, lancamento_id, numero, total_parcelas, valor, data_prevista) values
  ('00000000-0000-0000-0000-0000000cdb01', 'uni-cd', '00000000-0000-0000-0000-0000000cda01', 1, 1, 100, '2026-10-19'),
  ('00000000-0000-0000-0000-0000000cdb02', 'uni-cd', '00000000-0000-0000-0000-0000000cda02', 1, 1, 200, '2026-10-19');
insert into fin_caixa_entrada (id, unidade_id, canal, nome_arquivo, mime, tamanho_bytes, sha256, caminho_arquivo, situacao, documento_id, lancamento_id) values
  ('00000000-0000-0000-0000-0000000cde01', 'uni-cd', 'drive', 'comprovante.jpeg', 'image/jpeg', 10, repeat('1', 64), 'x/1', 'lancado', '00000000-0000-0000-0000-0000000cdd01', null),
  ('00000000-0000-0000-0000-0000000cde02', 'uni-cd', 'upload', 'outro.pdf', 'application/pdf', 10, repeat('2', 64), 'x/2', 'anexado', null, '00000000-0000-0000-0000-0000000cda02');

create function pg_temp.como(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;

select ok(not has_function_privilege('anon', 'public.fin_caixa_entrada_desfazer_lancamento(text, uuid, text, uuid)', 'EXECUTE'),
  'anon não executa');
set local role authenticated;

select pg_temp.como('00000000-0000-0000-0000-0000000cd001');
insert into fin_baixas (id, unidade_id, parcela_id, conta_financeira_id, valor, data, criado_por) values
  ('00000000-0000-0000-0000-0000000cdf01', 'uni-cd', '00000000-0000-0000-0000-0000000cdb01', '00000000-0000-0000-0000-0000000cdc01', 100, '2026-11-23', '00000000-0000-0000-0000-0000000cd001');

select pg_temp.como('00000000-0000-0000-0000-0000000cd002');
select throws_ok($$ select public.fin_caixa_entrada_desfazer_lancamento('uni-cd', '00000000-0000-0000-0000-0000000cdd01', 'Conta lançada em dobro') $$,
  '42501', null, 'Operacional não desfaz');

select pg_temp.como('00000000-0000-0000-0000-0000000cd001');
select throws_ok($$ select public.fin_caixa_entrada_desfazer_lancamento('uni-cd', '00000000-0000-0000-0000-0000000cdd01', 'curto') $$,
  '23514', null, 'motivo é obrigatório');
select throws_ok($$ select public.fin_caixa_entrada_desfazer_lancamento('uni-cd', '00000000-0000-0000-0000-0000000cdd01', 'Conta lançada em dobro',
  '00000000-0000-0000-0000-0000000cda01') $$, '23514', null, 'destino não pode ser lançamento da própria nota');
select throws_ok($$ select public.fin_excluir_documento_pagamento_desfeito('uni-cd', '00000000-0000-0000-0000-0000000cdd01', 'Conta lançada em dobro') $$,
  'P0001', null, 'antes de desfazer, excluir segue recusado');

select is(public.fin_caixa_entrada_desfazer_lancamento('uni-cd', '00000000-0000-0000-0000-0000000cdd01', 'Conta lançada em dobro',
  '00000000-0000-0000-0000-0000000cda03'), 2, 'as duas entradas da nota mudaram');
select results_eq($$ select situacao, lancamento_id, documento_id from fin_caixa_entrada where unidade_id = 'uni-cd' order by id $$,
  $$ values ('anexado'::text, '00000000-0000-0000-0000-0000000cda03'::uuid, null::uuid),
            ('anexado'::text, '00000000-0000-0000-0000-0000000cda03'::uuid, null::uuid) $$,
  'com destino: comprovantes anexados ao lançamento que fica');
reset role;
select is((select count(*)::int from logs_auditoria where acao = 'desfazer_caixa_entrada_da_nota'
  and entidade_id = '00000000-0000-0000-0000-0000000cdd01'
  and dados_antigos->'entradas' is not null), 1, 'log com a foto');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000cd001');
select is(public.fin_caixa_entrada_desfazer_lancamento('uni-cd', '00000000-0000-0000-0000-0000000cdd01', 'Conta lançada em dobro'),
  0, 'rodar de novo não muda nada');

select is(public.fin_excluir_documento_pagamento_desfeito('uni-cd', '00000000-0000-0000-0000-0000000cdd01', 'Conta lançada em dobro'),
  1, 'depois de desfazer, a nota sai (1 pagamento estornado)');
select is((select count(*)::int from fin_documentos where id = '00000000-0000-0000-0000-0000000cdd01'), 0, 'nota em dobro saiu');

-- Sem destino: descarta com o motivo.
reset role;
insert into fin_documentos (id, unidade_id, tipo, descricao, chave_idempotencia, conteudo_digest, total, criado_por) values
  ('00000000-0000-0000-0000-0000000cdd03', 'uni-cd', 'despesa', 'Outra', 'teste-cd-doc-c', repeat('e', 64), 10, '00000000-0000-0000-0000-0000000cd001');
insert into fin_caixa_entrada (id, unidade_id, canal, nome_arquivo, mime, tamanho_bytes, sha256, caminho_arquivo, situacao, documento_id) values
  ('00000000-0000-0000-0000-0000000cde03', 'uni-cd', 'drive', 'c.jpeg', 'image/jpeg', 10, repeat('3', 64), 'x/3', 'lancado', '00000000-0000-0000-0000-0000000cdd03');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000cd001');
select public.fin_caixa_entrada_desfazer_lancamento('uni-cd', '00000000-0000-0000-0000-0000000cdd03', 'Sem lançamento que fique');
select results_eq($$ select situacao, descarte_motivo from fin_caixa_entrada where id = '00000000-0000-0000-0000-0000000cde03' $$,
  $$ values ('descartado'::text, 'Sem lançamento que fique'::text) $$, 'sem destino: descartada com o motivo');

select * from finish();
rollback;
