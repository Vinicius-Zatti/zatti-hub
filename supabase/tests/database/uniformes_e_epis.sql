-- Conta padrão "Uniformes e EPIs" no CMO (Vinícius, 16/12/2026).
-- Garante: unidade nova nasce com a conta, no lugar certo e sem duplicar ao semear de novo.
-- Fixtures isoladas, sem dado real.

begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

insert into organizacoes (id, nome, tipo_cliente, ativo) values ('org-un', 'Org UN', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo, financeiro_gerencial_habilitado, financeiro_liberado_equipe) values
  ('uni-un', 'org-un', 'UN', 'banco', true, true, true);

select is(
  (select c.nome || '/' || p.codigo_sistema || '/' || c.papel_dre || '/' || c.padrao::text
    from fin_categorias c join fin_categorias p on p.id = c.parent_id
    where c.unidade_id = 'uni-un' and c.codigo_sistema = 'cmo_uniformes_epis'),
  'Uniformes e EPIs/cmo/cmo/true',
  'unidade nova nasce com a conta padrão no CMO');

select is(
  (select string_agg(c.codigo_sistema, ',' order by c.ordem) from fin_categorias c
    join fin_categorias p on p.id = c.parent_id
    where c.unidade_id = 'uni-un' and p.codigo_sistema = 'cmo' and c.ordem >= 14),
  'cmo_taxa_sindical,cmo_uniformes_epis,cmo_vale_combustivel,cmo_vale_transporte,cmo_decimo_terceiro,cmo_multa_fgts',
  'fica depois de Taxa sindical, sem duas contas na mesma posição');

select public.semear_categorias_financeiras('uni-un');
select is(
  (select count(*)::int from fin_categorias where unidade_id = 'uni-un' and nome ilike 'uniforme%'),
  1,
  'semear de novo não duplica a conta');

select * from finish();
rollback;
