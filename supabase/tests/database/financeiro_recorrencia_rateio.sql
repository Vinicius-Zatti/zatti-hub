-- Conta recorrente com rateio em vários Plano de Contas (01/12/2026): fin_recorrencia_ocorrencias_gravar.
-- Fixtures isoladas, sem dado real. Rodar: npx supabase db test

begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

update fin_acesso_exclusivo set ativo = true where id;

insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000aa001', 'gestao.rr@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000aa002', 'oper.rr@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000aa003', 'intruso.rr@teste.local', 'x', now(), 'authenticated', 'authenticated');

insert into organizacoes (id, nome, tipo_cliente, ativo) values
  ('org-rr', 'Org RR', 'saas', true), ('org-rr-outra', 'Outra RR', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo, financeiro_gerencial_habilitado, financeiro_liberado_equipe) values
  ('uni-rr', 'org-rr', 'RR', 'banco', true, true, true),
  ('uni-rr-outra', 'org-rr-outra', 'Outra RR', 'banco', true, true, true);
insert into vinculos (user_id, organizacao_id, unidade_id, role, status) values
  ('00000000-0000-0000-0000-0000000aa001', 'org-rr', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000aa002', 'org-rr', 'uni-rr', 'operacional', 'ativo'),
  ('00000000-0000-0000-0000-0000000aa003', 'org-rr-outra', null, 'gestao', 'ativo');

select public.semear_categorias_financeiras('uni-rr');
select public.semear_categorias_financeiras('uni-rr-outra');
insert into fin_contas_financeiras (id, unidade_id, nome, tipo) values
  ('00000000-0000-0000-0000-0000000aac01', 'uni-rr', 'Banco RR', 'banco');

create temp table cat as
  select (select id from fin_categorias where unidade_id = 'uni-rr' and codigo_sistema = 'cmc_compras_mercadorias') as merc,
         (select id from fin_categorias where unidade_id = 'uni-rr' and codigo_sistema = 'cmc_compras_embalagens') as emb,
         (select id from fin_categorias where unidade_id = 'uni-rr-outra' and codigo_sistema = 'cmc_compras_mercadorias') as outra;
grant select on cat to authenticated;

create function pg_temp.como(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;

create function pg_temp.oc(p_lancs jsonb, p_comp text, p_venc text, p_a bigint, p_b bigint) returns jsonb language sql as $$
  select jsonb_build_object('lancamentos', p_lancs, 'competencia', p_comp, 'data_prevista', p_venc,
    'linhas', case when p_b is null
      then jsonb_build_array(jsonb_build_object('categoria_id', (select merc from cat), 'valor', p_a))
      else jsonb_build_array(jsonb_build_object('categoria_id', (select merc from cat), 'valor', p_a),
                             jsonb_build_object('categoria_id', (select emb from cat), 'valor', p_b)) end);
$$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000aa001');

insert into fin_recorrencias (id, unidade_id, tipo, categoria_id, descricao, valor, dia_vencimento, data_inicio,
  quantidade_ocorrencias, criado_por, rateio)
values ('00000000-0000-0000-0000-0000000aae01', 'uni-rr', 'despesa', (select merc from cat), 'Aluguel', 1000, 25, '2026-12-25', 2,
  '00000000-0000-0000-0000-0000000aa001',
  jsonb_build_array(jsonb_build_object('categoria_id', (select merc from cat), 'percentual', 35),
                    jsonb_build_object('categoria_id', (select emb from cat), 'percentual', 65)));

create function pg_temp.gravar(p_ocs jsonb) returns jsonb language sql as $$
  select public.fin_recorrencia_ocorrencias_gravar(jsonb_build_object('unidade', 'uni-rr',
    'recorrencia_id', '00000000-0000-0000-0000-0000000aae01', 'descricao', 'Aluguel', 'conta_financeira_id', null, 'ocorrencias', p_ocs));
$$;

-- Duas ocorrências com rateio 35/65 de R$ 1.000.
select lives_ok($$ select pg_temp.gravar(jsonb_build_array(
  pg_temp.oc('[]', '2026-12-01', '2026-12-25', 35000, 65000),
  pg_temp.oc('[]', '2027-01-01', '2027-01-25', 35000, 65000))) $$, 'cria as ocorrências com rateio');
select is((select count(*)::int from fin_documentos where unidade_id = 'uni-rr' and origem = 'recorrencia' and total = 1000), 2,
  'cada ocorrência é um documento de R$ 1.000 (uma conta só para pagar)');
select is((select count(*)::int from fin_lancamentos where recorrencia_id = '00000000-0000-0000-0000-0000000aae01'
           and origem = 'recorrencia' and documento_id is not null), 4, 'um lançamento por Plano de Contas, ligados à recorrência');
select is((select string_agg(pa.valor::text, ',' order by pa.valor) from fin_parcelas pa join fin_lancamentos l on l.id = pa.lancamento_id
           where l.data_competencia = '2026-12-01' and l.recorrencia_id = '00000000-0000-0000-0000-0000000aae01'), '350.00,650.00',
  'parcelas com o valor de cada linha');

create temp table dez as select array_agg(id order by criado_em, id) as ids from fin_lancamentos
  where recorrencia_id = '00000000-0000-0000-0000-0000000aae01' and data_competencia = '2026-12-01';
create temp table jan as select array_agg(id order by criado_em, id) as ids from fin_lancamentos
  where recorrencia_id = '00000000-0000-0000-0000-0000000aae01' and data_competencia = '2027-01-01';
grant select on dez, jan to authenticated;

-- Quem não é Gestão não regrava ocorrência existente; outra organização não mexe em nada.
select pg_temp.como('00000000-0000-0000-0000-0000000aa002');
select throws_ok($$ select pg_temp.gravar(jsonb_build_array(pg_temp.oc(to_jsonb((select ids from jan)), '2027-01-01', '2027-01-25', 40000, 60000))) $$,
  '42501', null, 'Operacional não edita ocorrência gravada');
select pg_temp.como('00000000-0000-0000-0000-0000000aa003');
select throws_ok($$ select pg_temp.gravar(jsonb_build_array(pg_temp.oc('[]', '2027-02-01', '2027-02-25', 35000, 65000))) $$,
  '42501', null, 'Gestão de outra organização não grava');

select pg_temp.como('00000000-0000-0000-0000-0000000aa001');
select throws_ok($$ select public.fin_recorrencia_ocorrencias_gravar(jsonb_build_object('unidade', 'uni-rr',
    'recorrencia_id', '00000000-0000-0000-0000-0000000aae01', 'descricao', 'Aluguel', 'ocorrencias', jsonb_build_array(
      jsonb_build_object('lancamentos', '[]'::jsonb, 'competencia', '2027-02-01', 'data_prevista', '2027-02-25',
        'linhas', jsonb_build_array(jsonb_build_object('categoria_id', (select outra from cat), 'valor', 100)))))) $$,
  '23514', null, 'Plano de Contas de outra unidade é recusado');

-- Regravar janeiro com 1 linha só: o lançamento a mais sai, o documento fica.
select lives_ok($$ select pg_temp.gravar(jsonb_build_array(pg_temp.oc(to_jsonb((select ids from jan)), '2027-01-01', '2027-01-25', 120000, null))) $$,
  'gestão regrava a ocorrência sem pagamento');
select is((select count(*)::int from fin_lancamentos where id in (select unnest(ids) from jan)), 1, 'linha retirada sai');
select is((select total from fin_documentos where id = (select documento_id from fin_lancamentos where id = (select ids[1] from jan))), 1200.00::numeric,
  'total do documento acompanha o valor novo');

-- Dezembro pago: não muda.
select public.fin_documento_baixar(jsonb_build_object('unidade', 'uni-rr',
  'documento_id', (select documento_id from fin_lancamentos where id = (select ids[1] from dez)), 'vencimento', 1,
  'conta_financeira_id', '00000000-0000-0000-0000-0000000aac01', 'data', '2026-12-25', 'valor', 100000, 'chave', 'baixa-rr-0001'));
select throws_ok($$ select pg_temp.gravar(jsonb_build_array(pg_temp.oc(to_jsonb((select ids from dez)), '2026-12-01', '2026-12-25', 50000, 50000))) $$,
  'P0001', null, 'ocorrência paga não muda');

-- Recorrente antiga (1 lançamento sem documento) vira rateio pelo Editar.
insert into fin_lancamentos (id, unidade_id, tipo, origem, recorrencia_id, categoria_id, descricao, data_competencia, criado_por)
values ('00000000-0000-0000-0000-0000000aaf01', 'uni-rr', 'despesa', 'recorrencia', '00000000-0000-0000-0000-0000000aae01',
  (select merc from cat), 'Aluguel', '2027-02-01', '00000000-0000-0000-0000-0000000aa001');
insert into fin_parcelas (unidade_id, lancamento_id, numero, total_parcelas, valor, data_prevista)
values ('uni-rr', '00000000-0000-0000-0000-0000000aaf01', 1, 1, 1000, '2027-02-25');
select lives_ok($$ select pg_temp.gravar(jsonb_build_array(pg_temp.oc('["00000000-0000-0000-0000-0000000aaf01"]', '2027-02-01', '2027-02-25', 35000, 65000))) $$,
  'ocorrência antiga de 1 Plano de Contas vira rateio');
select is((select count(*)::int from fin_lancamentos where documento_id =
             (select documento_id from fin_lancamentos where id = '00000000-0000-0000-0000-0000000aaf01')), 2,
  'o lançamento antigo é reaproveitado e ganha a 2ª linha no mesmo documento');

-- Editar a nota de uma ocorrência (Editar apenas este) mantém o vínculo com a recorrência.
select lives_ok($$ select public.fin_documento_editar(jsonb_build_object('unidade', 'uni-rr',
    'documento_id', (select documento_id from fin_lancamentos where id = '00000000-0000-0000-0000-0000000aaf01'),
    'descricao', 'Aluguel fevereiro', 'data_competencia', '2027-02-01', 'vencimentos', jsonb_build_array('2027-02-26'),
    'linhas', jsonb_build_array(
      jsonb_build_object('categoria_id', (select merc from cat), 'valor', 40000, 'celulas', jsonb_build_array(40000)),
      jsonb_build_object('categoria_id', (select emb from cat), 'valor', 60000, 'celulas', jsonb_build_array(60000))))) $$,
  'editar a nota de uma ocorrência funciona');
select is((select origem || '|' || recorrencia_id::text from fin_lancamentos where id = '00000000-0000-0000-0000-0000000aaf01'),
  'recorrencia|00000000-0000-0000-0000-0000000aae01', 'lançamento continua ligado à recorrência');

select * from finish();
rollback;
