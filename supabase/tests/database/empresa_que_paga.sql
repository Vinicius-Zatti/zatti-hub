-- Empresa que paga (16/12/2026): a conta guarda contra qual CNPJ foi emitida. Equipe preenche o vazio, Gestão troca,
-- a leitura do documento nunca passa por cima, outra organização não vê nem mexe. Fixtures isoladas.
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000eb001', 'gestao.eq@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000eb002', 'oper.eq@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000eb003', 'fora.eq@teste.local', 'x', now(), 'authenticated', 'authenticated');
insert into organizacoes (id, nome, tipo_cliente, ativo) values ('org-eq', 'Org EQ', 'saas', true), ('org-eq2', 'Org EQ2', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo, financeiro_gerencial_habilitado, financeiro_liberado_equipe) values
  ('eqteste-um', 'org-eq', 'EQ 1', 'banco', true, true, true),
  ('eqteste-fora', 'org-eq2', 'EQ Fora', 'banco', true, true, true);
insert into vinculos (user_id, organizacao_id, unidade_id, role, status) values
  ('00000000-0000-0000-0000-0000000eb001', 'org-eq', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000eb002', 'org-eq', 'eqteste-um', 'operacional', 'ativo'),
  ('00000000-0000-0000-0000-0000000eb003', 'org-eq2', null, 'gestao', 'ativo');
select public.semear_categorias_financeiras('eqteste-um');

insert into fin_empresas (id, unidade_id, nome, cnpj, ativo) values
  ('00000000-0000-0000-0000-0000000ebe01', 'eqteste-um', 'Alfa', '11222333000181', true),
  ('00000000-0000-0000-0000-0000000ebe02', 'eqteste-um', 'Beta', '44555666000109', true),
  ('00000000-0000-0000-0000-0000000ebe03', 'eqteste-um', 'Antiga', '77888999000100', false),
  ('00000000-0000-0000-0000-0000000ebe04', 'eqteste-fora', 'Fora', '11222333000181', true);

create temp table cat as
  select (select id from fin_categorias where unidade_id = 'eqteste-um' and codigo_sistema = 'cmc_compras_mercadorias') as merc,
         (select id from fin_categorias where unidade_id = 'eqteste-um' and papel_dre = 'receita' and nivel = 'conta' order by ordem limit 1) as rec;
grant select on cat to authenticated;

-- Uma nota, uma conta avulsa, uma receita, uma recorrente simples (3 meses) e duas ocorrências com rateio.
insert into fin_recorrencias (id, unidade_id, tipo, categoria_id, descricao, valor, dia_vencimento, data_inicio, quantidade_ocorrencias, criado_por) values
  ('00000000-0000-0000-0000-0000000eba01', 'eqteste-um', 'despesa', (select merc from cat), 'Aluguel', 100, 10, '2026-12-10', 3, '00000000-0000-0000-0000-0000000eb001'),
  ('00000000-0000-0000-0000-0000000eba02', 'eqteste-um', 'despesa', (select merc from cat), 'Luz', 100, 10, '2026-12-10', 2, '00000000-0000-0000-0000-0000000eb001');
insert into fin_documentos (id, unidade_id, tipo, descricao, origem, chave_idempotencia, conteudo_digest, total, criado_por) values
  ('00000000-0000-0000-0000-0000000ebd01', 'eqteste-um', 'despesa', 'Nota', 'manual', 'eq-nota-0001', repeat('a', 64), 100, '00000000-0000-0000-0000-0000000eb001'),
  ('00000000-0000-0000-0000-0000000ebd02', 'eqteste-um', 'despesa', 'Luz', 'recorrencia', 'eq-nota-0002', repeat('b', 64), 100, '00000000-0000-0000-0000-0000000eb001'),
  ('00000000-0000-0000-0000-0000000ebd03', 'eqteste-um', 'despesa', 'Luz', 'recorrencia', 'eq-nota-0003', repeat('c', 64), 100, '00000000-0000-0000-0000-0000000eb001');
insert into fin_lancamentos (id, unidade_id, tipo, origem, recorrencia_id, documento_id, categoria_id, descricao, data_competencia, criado_por) values
  ('00000000-0000-0000-0000-0000000ebf01', 'eqteste-um', 'despesa', 'manual', null, '00000000-0000-0000-0000-0000000ebd01', (select merc from cat), 'Nota', '2026-12-01', '00000000-0000-0000-0000-0000000eb001'),
  ('00000000-0000-0000-0000-0000000ebf02', 'eqteste-um', 'despesa', 'manual', null, null, (select merc from cat), 'Avulsa', '2026-12-01', '00000000-0000-0000-0000-0000000eb001'),
  ('00000000-0000-0000-0000-0000000ebf03', 'eqteste-um', 'receita', 'manual', null, null, (select rec from cat), 'Receita', '2026-12-01', '00000000-0000-0000-0000-0000000eb001'),
  ('00000000-0000-0000-0000-0000000ebf11', 'eqteste-um', 'despesa', 'recorrencia', '00000000-0000-0000-0000-0000000eba01', null, (select merc from cat), 'Aluguel', '2026-12-01', '00000000-0000-0000-0000-0000000eb001'),
  ('00000000-0000-0000-0000-0000000ebf12', 'eqteste-um', 'despesa', 'recorrencia', '00000000-0000-0000-0000-0000000eba01', null, (select merc from cat), 'Aluguel', '2027-01-01', '00000000-0000-0000-0000-0000000eb001'),
  ('00000000-0000-0000-0000-0000000ebf13', 'eqteste-um', 'despesa', 'recorrencia', '00000000-0000-0000-0000-0000000eba01', null, (select merc from cat), 'Aluguel', '2027-02-01', '00000000-0000-0000-0000-0000000eb001'),
  ('00000000-0000-0000-0000-0000000ebf21', 'eqteste-um', 'despesa', 'recorrencia', '00000000-0000-0000-0000-0000000eba02', '00000000-0000-0000-0000-0000000ebd02', (select merc from cat), 'Luz', '2026-12-01', '00000000-0000-0000-0000-0000000eb001'),
  ('00000000-0000-0000-0000-0000000ebf22', 'eqteste-um', 'despesa', 'recorrencia', '00000000-0000-0000-0000-0000000eba02', '00000000-0000-0000-0000-0000000ebd03', (select merc from cat), 'Luz', '2027-01-01', '00000000-0000-0000-0000-0000000eb001');

create function pg_temp.como(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;
-- Atalhos: finais dos ids de nota, lançamento e empresa.
create function pg_temp.def(p_doc text, p_lanc text, p_emp text, p_vazio boolean default false, p_seg boolean default false) returns integer language sql as $$
  select public.fin_definir_empresa('eqteste-um', ('00000000-0000-0000-0000-0000000eb' || p_doc)::uuid,
    ('00000000-0000-0000-0000-0000000eb' || p_lanc)::uuid, ('00000000-0000-0000-0000-0000000eb' || p_emp)::uuid, p_vazio, p_seg);
$$;
create function pg_temp.emp(p_tabela text, p_id text) returns text language plpgsql as $$
declare v text; begin
  execute format('select right(empresa_id::text, 3) from public.%I where id = %L', p_tabela, '00000000-0000-0000-0000-0000000eb' || p_id) into v;
  return v;
end $$;

select ok(not has_table_privilege('authenticated', 'public.fin_empresas', 'INSERT')
  and not has_table_privilege('authenticated', 'public.fin_empresas', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.fin_empresas', 'DELETE'), 'cadastro de empresa não é escrito pelo app');
select ok(not has_table_privilege('anon', 'public.fin_empresas', 'SELECT')
  and not has_function_privilege('anon', 'public.fin_definir_empresa(text,uuid,uuid,uuid,boolean,boolean)', 'EXECUTE'), 'anon não lê nem muda');
select throws_ok($$ insert into fin_empresas (unidade_id, nome, cnpj) values ('eqteste-um', 'X', '11.222.333/0001-81') $$, '23514', null, 'CNPJ só com 14 dígitos');
select throws_ok($$ update fin_documentos set empresa_id = '00000000-0000-0000-0000-0000000ebe04' where id = '00000000-0000-0000-0000-0000000ebd01' $$,
  '23503', null, 'empresa de outra unidade não entra nem direto no banco');

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000eb002');
select is((select count(*)::int from fin_empresas), 3, 'equipe lê só as empresas da própria unidade');
select is(pg_temp.def('d01', null, 'e01'), 1, 'equipe preenche a nota sem empresa');
select is(pg_temp.emp('fin_documentos', 'd01'), 'e01', 'a empresa fica na nota');
select throws_ok($$ select pg_temp.def('d01', null, 'e02') $$, '42501', null, 'equipe não troca a já definida');
select throws_ok($$ select pg_temp.def('d01', null, null) $$, '42501', null, 'equipe não apaga a já definida');
select is(pg_temp.def('d01', null, 'e02', true), 0, 'leitura do documento não passa por cima');
select throws_ok($$ select pg_temp.def(null, 'f02', 'e03') $$, '23514', null, 'empresa inativa é recusada');
select throws_ok($$ select pg_temp.def(null, 'f02', 'e04') $$, '23514', null, 'empresa de outra unidade é recusada');
select throws_ok($$ select pg_temp.def(null, 'f03', 'e01') $$, '23514', null, 'receita não tem empresa que paga');
select throws_ok($$ select pg_temp.def('d01', 'f01', 'e01') $$, '23514', null, 'nota e lançamento juntos são recusados');

select pg_temp.como('00000000-0000-0000-0000-0000000eb003');
select throws_ok($$ select pg_temp.def(null, 'f02', 'e01') $$, '42501', null, 'outra organização não define');

select pg_temp.como('00000000-0000-0000-0000-0000000eb001');
select is(pg_temp.def(null, 'f01', 'e02'), 1, 'Gestão troca, e pelo lançamento da nota vale para a nota');
select is(pg_temp.emp('fin_documentos', 'd01'), 'e02', 'a nota ficou com a nova');
select is(pg_temp.def(null, 'f02', 'e01'), 1, 'conta avulsa guarda no lançamento');

-- Recorrente: janeiro já é da Beta; a partir de dezembro, só fevereiro acompanha.
select pg_temp.def(null, 'f12', 'e02');
select is(pg_temp.def(null, 'f11', 'e01', false, true), 2, 'recorrente: esta e a próxima sem empresa');
select is(pg_temp.emp('fin_lancamentos', 'f12') || pg_temp.emp('fin_lancamentos', 'f13'), 'e02e01', 'a que já tinha empresa não muda');
select is(pg_temp.def(null, 'f21', 'e01', false, true), 2, 'recorrente com rateio: esta nota e a do mês seguinte');
select is(pg_temp.emp('fin_documentos', 'd03'), 'e01', 'nota do mês seguinte preenchida');

-- Conta avulsa que virou rateio: a empresa do lançamento continua valendo até alguém trocar.
reset role;
update fin_lancamentos set documento_id = '00000000-0000-0000-0000-0000000ebd01' where id = '00000000-0000-0000-0000-0000000ebf02';
update fin_documentos set empresa_id = null where id = '00000000-0000-0000-0000-0000000ebd01';
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000eb002');
select throws_ok($$ select pg_temp.def('d01', null, 'e02') $$, '42501', null, 'a empresa do lançamento conta como já definida');
select pg_temp.como('00000000-0000-0000-0000-0000000eb001');
select is(pg_temp.def('d01', null, null), 1, 'Gestão apaga');
select ok(pg_temp.emp('fin_documentos', 'd01') is null and pg_temp.emp('fin_lancamentos', 'f02') is null, 'não sobra empresa antiga no lançamento');

reset role;
select is((select count(*)::int from fin_empresas where unidade_id = 'the-house-food-fun-belo-horizonte'),
  (select 2 * count(*)::int from unidades where id = 'the-house-food-fun-belo-horizonte'), 'The House com os dois CNPJs, quando a unidade existe');

select * from finish();
rollback;
