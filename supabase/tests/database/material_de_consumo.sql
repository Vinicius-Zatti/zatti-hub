-- Conta padrão "Material de consumo" em Custos de Ocupação (Vinícius, 07/12/2026: guardanapo não é
-- embalagem). Garante: unidade nova nasce com a conta, no lugar certo e sem duplicar ao semear de novo.
-- Fixtures isoladas, sem dado real.

begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into organizacoes (id, nome, tipo_cliente, ativo) values ('org-mc', 'Org MC', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo, financeiro_gerencial_habilitado, financeiro_liberado_equipe) values
  ('uni-mc', 'org-mc', 'MC', 'banco', true, true, true);

select is(
  (select c.nome from fin_categorias c where c.unidade_id = 'uni-mc' and c.codigo_sistema = 'co_material_consumo'),
  'Material de consumo',
  'unidade nova nasce com a conta Material de consumo');

select is(
  (select p.codigo_sistema from fin_categorias c join fin_categorias p on p.id = c.parent_id
    where c.unidade_id = 'uni-mc' and c.codigo_sistema = 'co_material_consumo'),
  'custos_ocupacao',
  'a conta fica em Custos Operacionais > Custos de Ocupação');

select is(
  (select papel_dre || '/' || padrao::text || '/' || nivel from fin_categorias
    where unidade_id = 'uni-mc' and codigo_sistema = 'co_material_consumo'),
  'custo_ocupacao/true/conta',
  'conta padrão com papel de custo de ocupação na DRE');

select is(
  (select ordem from fin_categorias where unidade_id = 'uni-mc' and codigo_sistema = 'co_outros'),
  15,
  '"Outros custos de ocupação" continua sendo a última conta do subgrupo');

select public.semear_categorias_financeiras('uni-mc');
select is(
  (select count(*)::int from fin_categorias where unidade_id = 'uni-mc' and nome = 'Material de consumo'),
  1,
  'semear de novo não duplica a conta');

select * from finish();
rollback;
