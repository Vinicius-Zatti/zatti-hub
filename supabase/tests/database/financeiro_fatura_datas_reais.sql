-- Datas reais da fatura (01/12/2026): o fechamento gravado decide a fatura da compra. Caso Betones:
-- cartão cadastrado para fechar dia 22 e vencer dia 3; a fatura de novembro fechou 23/11 e a de
-- dezembro fecha 22/12. Fixtures isoladas.

begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000fd001', 'gestao.datas@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000fd002', 'operacional.datas@teste.local', 'x', now(), 'authenticated', 'authenticated');
insert into organizacoes (id, nome, tipo_cliente, ativo) values ('org-datas', 'Org Datas', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo, financeiro_gerencial_habilitado, financeiro_liberado_equipe) values
  ('uni-datas', 'org-datas', 'Datas', 'banco', true, true, true);
insert into vinculos (user_id, organizacao_id, unidade_id, role, status) values
  ('00000000-0000-0000-0000-0000000fd001', 'org-datas', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000fd002', 'org-datas', null, 'operacional', 'ativo');
select public.semear_categorias_financeiras('uni-datas');
insert into fin_contas_financeiras (id, unidade_id, nome, tipo, dia_fechamento, dia_vencimento) values
  ('00000000-0000-0000-0000-0000000fda01', 'uni-datas', 'Banco', 'banco', null, null),
  ('00000000-0000-0000-0000-0000000fda02', 'uni-datas', 'Cartão (fecha 22, vence 3)', 'cartao_credito', 22, 3);

create temp table cat as select (select id from fin_categorias where unidade_id = 'uni-datas' and codigo_sistema = 'cmc_compras_mercadorias') as merc;
grant select on cat to authenticated;

create function pg_temp.como(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;
create function pg_temp.compra(p_data date, p_parcelas numeric[]) returns uuid language plpgsql as $$
declare v_l uuid; v_i int;
begin
  insert into fin_lancamentos (unidade_id, tipo, categoria_id, descricao, data_competencia, conta_financeira_id, criado_por)
  values ('uni-datas', 'despesa', (select merc from cat), 'Compra', p_data, '00000000-0000-0000-0000-0000000fda02', '00000000-0000-0000-0000-0000000fd001')
  returning id into v_l;
  for v_i in 1 .. array_length(p_parcelas, 1) loop
    insert into fin_parcelas (unidade_id, lancamento_id, numero, total_parcelas, valor, data_prevista, conta_financeira_id)
    values ('uni-datas', v_l, v_i, array_length(p_parcelas, 1), p_parcelas[v_i], p_data, '00000000-0000-0000-0000-0000000fda02');
  end loop;
  return v_l;
end; $$;
create function pg_temp.vencs(p_l uuid) returns text language sql as $$
  select string_agg(data_prevista::text, ',' order by numero) from fin_parcelas where lancamento_id = p_l $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000fd001');

-- Sem data real gravada vale o dia fixo: compra de 23/11 vai para a fatura de dezembro.
create temp table a as select pg_temp.compra('2026-11-23', array[100]) as id;
select is(pg_temp.vencs((select id from a)), '2027-01-03', 'sem data gravada, compra depois do dia 22 vai para a fatura seguinte');

-- Compra paga antes da correção: não pode mudar de fatura.
create temp table p as select pg_temp.compra('2026-11-23', array[40]) as id;
insert into fin_baixas (unidade_id, parcela_id, tipo, conta_financeira_id, valor, data, criado_por)
  select 'uni-datas', pa.id, 'baixa', '00000000-0000-0000-0000-0000000fda01', 40, '2026-11-30', '00000000-0000-0000-0000-0000000fd001'
    from fin_parcelas pa where pa.lancamento_id = (select id from p);

select pg_temp.como('00000000-0000-0000-0000-0000000fd002');
select throws_ok($$ select public.fin_fatura_gravar_datas('uni-datas', '00000000-0000-0000-0000-0000000fda02', '2026-11-01', '2026-11-23', '2026-12-03') $$,
  '42501', null, 'só Gestão/master grava as datas da fatura');
select pg_temp.como('00000000-0000-0000-0000-0000000fd001');

select throws_ok($$ select public.fin_fatura_gravar_datas('uni-datas', '00000000-0000-0000-0000-0000000fda02', '2026-11-01', '2026-09-30', null) $$,
  '23514', null, 'fechamento longe do mês da fatura é recusado');
select throws_ok($$ select public.fin_fatura_gravar_datas('uni-datas', '00000000-0000-0000-0000-0000000fda02', '2026-11-01', '2026-11-23', '2026-11-20') $$,
  '23514', null, 'vencimento antes do fechamento é recusado');

-- Fatura de novembro fechou 23/11 e vence 03/12.
create temp table r as select public.fin_fatura_gravar_datas('uni-datas', '00000000-0000-0000-0000-0000000fda02',
  '2026-11-01', '2026-11-23', '2026-12-03') as res;
select is((select fechamento::text || ' ' || vencimento::text from fin_faturas_cartao
  where conta_cartao_id = '00000000-0000-0000-0000-0000000fda02' and referencia = '2026-11-01'), '2026-11-23 2026-12-03',
  'grava fechamento e vencimento reais, criando a fatura');
select is(pg_temp.vencs((select id from a)), '2026-12-03', 'compra de 23/11 em aberto passa para a fatura que fechou 23/11');
select is(pg_temp.vencs((select id from p)), '2027-01-03', 'compra já paga não muda de fatura');
select is(((select res from r)->>'reatribuidas')::int, 1, 'conta quantas parcelas mudaram de fatura');
select is(pg_temp.vencs(pg_temp.compra('2026-11-23', array[10])), '2026-12-03', 'compra nova de 23/11 já entra na fatura de novembro');
select is(pg_temp.vencs(pg_temp.compra('2026-11-24', array[10])), '2027-01-03', 'compra de 24/11 vai para dezembro');

-- Fechamento da próxima fatura: 22/12 (vencimento pela regra do cartão).
select throws_ok($$ select public.fin_fatura_gravar_datas('uni-datas', '00000000-0000-0000-0000-0000000fda02', '2026-12-01', '2026-11-23', null) $$,
  '23514', null, 'fechamento da próxima não pode ser antes do da fatura anterior');
select lives_ok($$ select public.fin_fatura_gravar_datas('uni-datas', '00000000-0000-0000-0000-0000000fda02', '2026-12-01', '2026-12-22', null) $$,
  'grava o fechamento da próxima fatura');
select is(pg_temp.vencs(pg_temp.compra('2026-12-22', array[10])), '2027-01-03', 'compra no dia do próximo fechamento entra na fatura de dezembro');
select is(pg_temp.vencs(pg_temp.compra('2026-12-23', array[10, 10])), '2027-02-03,2027-03-03',
  'compra depois do próximo fechamento vai para janeiro, parcelas seguem uma fatura por mês');

select * from finish();
rollback;
