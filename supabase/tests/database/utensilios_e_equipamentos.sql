-- Conta padrão "Utensílios e equipamentos" em Custos de Ocupação (Vinícius, 16/12/2026).
-- Garante: unidade nova nasce com a conta, no lugar certo e sem duplicar ao semear de novo.
-- Fixtures isoladas, sem dado real.

begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into organizacoes (id, nome, tipo_cliente, ativo) values ('org-ue', 'Org UE', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo, financeiro_gerencial_habilitado, financeiro_liberado_equipe) values
  ('uni-ue', 'org-ue', 'UE', 'banco', true, true, true);

select is(
  (select c.nome from fin_categorias c where c.unidade_id = 'uni-ue' and c.codigo_sistema = 'co_utensilios_equipamentos'),
  'Utensílios e equipamentos',
  'unidade nova nasce com a conta Utensílios e equipamentos');

select is(
  (select p.codigo_sistema || '/' || c.papel_dre || '/' || c.padrao::text || '/' || c.nivel
    from fin_categorias c join fin_categorias p on p.id = c.parent_id
    where c.unidade_id = 'uni-ue' and c.codigo_sistema = 'co_utensilios_equipamentos'),
  'custos_ocupacao/custo_ocupacao/true/conta',
  'conta padrão em Custos de Ocupação, com papel de custo de ocupação na DRE');

select is(
  (select string_agg(codigo_sistema, ',' order by ordem) from fin_categorias
    where unidade_id = 'uni-ue' and codigo_sistema in ('co_material_consumo', 'co_utensilios_equipamentos', 'co_outros')),
  'co_material_consumo,co_utensilios_equipamentos,co_outros',
  'fica depois de Material de consumo e antes de Outros custos de ocupação');

select is(
  (select count(*)::int from fin_categorias where unidade_id = 'uni-ue' and codigo_sistema = 'sno_equipamentos_investimentos'),
  1,
  'a conta de compra grande de equipamentos continua existindo');

select public.semear_categorias_financeiras('uni-ue');
select is(
  (select count(*)::int from fin_categorias where unidade_id = 'uni-ue' and nome = 'Utensílios e equipamentos'),
  1,
  'semear de novo não duplica a conta');

select * from finish();
rollback;
