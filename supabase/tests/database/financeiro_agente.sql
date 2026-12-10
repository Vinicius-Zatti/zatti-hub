-- Agente financeiro (07/12/2026). Prova: o agente usa o Financeiro e a Conciliação só nas unidades
-- liberadas, sem vínculo de equipe e sem nenhum outro módulo; desligar o agente ou a unidade corta na hora;
-- a regra de quem não é agente continua igual; o log grava o agente como autor. Só fixtures de teste.

begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

update fin_acesso_exclusivo set ativo = true where id;

insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000ae001', 'agente@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000ae002', 'gestao.ag@teste.local', 'x', now(), 'authenticated', 'authenticated');

insert into organizacoes (id, nome, tipo_cliente, ativo) values ('org-ag', 'Org AG', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo,
  financeiro_gerencial_habilitado, conciliacao_habilitada) values
  ('uni-ag', 'org-ag', 'AG liberada', 'banco', true, true, true),
  ('uni-ag2', 'org-ag', 'AG fora', 'banco', true, true, true);
insert into vinculos (user_id, organizacao_id, unidade_id, role, status) values
  ('00000000-0000-0000-0000-0000000ae002', 'org-ag', null, 'gestao', 'ativo');

insert into fin_agentes (user_id, nome, motivo) values
  ('00000000-0000-0000-0000-0000000ae001', 'Agente teste', 'teste');
insert into fin_agentes_unidades (user_id, unidade_id) values
  ('00000000-0000-0000-0000-0000000ae001', 'uni-ag');

select public.semear_categorias_financeiras('uni-ag');
select public.semear_categorias_financeiras('uni-ag2');
insert into fin_lancamentos (id, unidade_id, tipo, categoria_id, descricao, data_competencia, criado_por)
select ('00000000-0000-0000-0000-0000000aad0' || n)::uuid, u, 'despesa', c.id, 'Fornecedor ' || u, '2026-11-01',
       '00000000-0000-0000-0000-0000000ae002'
  from (values (1, 'uni-ag'), (2, 'uni-ag2')) v(n, u)
  join fin_categorias c on c.unidade_id = v.u and c.codigo_sistema = 'cmc_compras_mercadorias';

create function pg_temp.como(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;

-- ── Estrutura ─────────────────────────────────────────────────────────────────────────────────────────
select ok(not has_table_privilege('authenticated', 'public.fin_agentes', 'SELECT'), 'agentes não são legíveis pela API');
select ok(not has_table_privilege('authenticated', 'public.fin_agentes_unidades', 'INSERT'),
  'ninguém se libera como agente pela API');
select ok(not has_function_privilege('anon', 'public.agente_financeiro_na_unidade(text)', 'EXECUTE'),
  'anon não executa o helper do agente');

set local role authenticated;

-- ── Agente na unidade liberada ────────────────────────────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000ae001');
select ok(public.usuario_pode_usar_financeiro_gerencial('uni-ag', null), 'agente usa o Financeiro da unidade liberada');
select ok(not public.usuario_pode_usar_financeiro_gerencial('uni-ag', array['gestao']), 'agente nunca vale como Gestão');
select ok(public.usuario_pode_usar_conciliacao('uni-ag', null), 'agente usa a Conciliação da unidade liberada');
select is(array(select public.unidades_conciliacao_do_usuario()), array['uni-ag'], 'lista da Conciliação (RLS por unidade, 10/12) traz só a unidade liberada');
select is((select count(*)::int from fin_lancamentos), 1, 'agente vê só os lançamentos da unidade liberada');
select lives_ok($$insert into fin_contas_financeiras (id, unidade_id, nome, tipo)
  values ('00000000-0000-0000-0000-0000000aac01', 'uni-ag', 'Banco AG', 'banco')$$, 'agente cria conta financeira na unidade liberada');
select is((select count(*)::int from unidades), 1, 'agente lê só a linha da unidade liberada');

-- ── Fora do alcance ───────────────────────────────────────────────────────────────────────────────────
select ok(not public.usuario_pode_usar_financeiro_gerencial('uni-ag2', null), 'agente não usa o Financeiro de outra unidade');
select throws_ok($$insert into fin_contas_financeiras (unidade_id, nome, tipo) values ('uni-ag2', 'Outra', 'banco')$$,
  '42501', null, 'agente não cria conta em outra unidade');
select ok(not public.usuario_tem_acesso_unidade('uni-ag', null), 'agente não ganha a unidade nos outros módulos');
select ok(not public.usuario_e_titular_financeiro(), 'agente não vira titular do Financeiro');
select throws_ok($$insert into logs_auditoria (unidade_id, user_id, acao, entidade) values ('uni-ag2', '00000000-0000-0000-0000-0000000ae001', 'x', 'x')$$,
  '42501', null, 'agente não escreve log em unidade fora do alcance');

-- ── Sem poder de Gestão (revisão 07/12) ───────────────────────────────────────────────────────────────
delete from fin_lancamentos where unidade_id = 'uni-ag';
select is((select count(*)::int from fin_lancamentos), 1, 'agente não apaga lançamento');
select throws_ok($$insert into fin_fechamentos (unidade_id, competencia, fechado, atualizado_por)
  values ('uni-ag', '2026-11-01', true, '00000000-0000-0000-0000-0000000ae001')$$, '42501', null, 'agente não fecha nem reabre mês');
update fin_lancamentos set descricao = 'trocada' where unidade_id = 'uni-ag';
select is((select descricao from fin_lancamentos), 'Fornecedor uni-ag', 'agente não edita lançamento pela API');
select is(public.fin_agente_marcar_validar('uni-ag', '00000000-0000-0000-0000-0000000aad01', 'quem é o fornecedor?'),
  'VALIDAR: quem é o fornecedor?', 'agente marca VALIDAR na observação');
select is(public.fin_agente_marcar_validar('uni-ag', '00000000-0000-0000-0000-0000000aad01', 'quem é o fornecedor?'),
  'VALIDAR: quem é o fornecedor?', 'VALIDAR repetido não duplica');
select throws_ok($$select public.fin_agente_marcar_validar('uni-ag2', '00000000-0000-0000-0000-0000000aad02', 'fora do alcance')$$,
  '42501', null, 'VALIDAR só em unidade liberada');

-- ── Regra de quem não é agente continua igual ─────────────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000ae002');
select ok(not public.usuario_pode_usar_financeiro_gerencial('uni-ag', null), 'Gestão continua sem o Financeiro');
select is((select count(*)::int from fin_lancamentos), 0, 'Gestão continua sem ver lançamentos');

-- ── Desligar corta na hora ────────────────────────────────────────────────────────────────────────────
reset role;
update unidades set conciliacao_habilitada = false where id = 'uni-ag';
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000ae001');
select ok(not public.usuario_pode_usar_conciliacao('uni-ag', null), 'Conciliação desligada na unidade corta o agente');
select is((select count(*)::int from public.unidades_conciliacao_do_usuario()), 0, 'Conciliação desligada some da lista usada pelo RLS');
select ok(public.usuario_pode_usar_financeiro_gerencial('uni-ag', null), 'Financeiro segue com a Conciliação desligada');

reset role;
update fin_agentes set ativo = false where user_id = '00000000-0000-0000-0000-0000000ae001';
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000ae001');
select ok(not public.usuario_pode_usar_financeiro_gerencial('uni-ag', null), 'agente desligado perde o Financeiro');
select is((select count(*)::int from fin_lancamentos), 0, 'agente desligado não vê lançamentos');

-- ── Trilha ────────────────────────────────────────────────────────────────────────────────────────────
reset role;
select ok(exists (select 1 from logs_auditoria where user_id = '00000000-0000-0000-0000-0000000ae001'
                    and unidade_id = 'uni-ag'), 'auditoria grava o agente como autor');
select ok(exists (select 1 from pg_policies where tablename = 'unidades' and policyname = 'unidades_agente_financeiro_select'
                    and cmd = 'SELECT'), 'agente só lê unidades, nunca escreve');

select ok(not exists (select 1 from pg_policies where tablename in ('fin_movimentos_importados', 'fin_classificacoes',
  'fin_importacoes', 'fin_importacao_linhas', 'fin_conciliacao_decisoes', 'fin_conciliacao_decisao_vinculos')
  and qual like '%usuario_pode_usar_conciliacao%'), 'RLS da Conciliação não roda a regra linha a linha (caso DQ 10/12)');

select * from finish();
rollback;
