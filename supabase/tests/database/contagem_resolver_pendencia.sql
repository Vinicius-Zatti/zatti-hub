-- Pendências da Contagem (10/12/2026): renomear, juntar num produto cadastrado e excluir o
-- item avulso (SKU PENDENTE-). Sem dado real - fixtures isoladas.

begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role)
values
  ('00000000-0000-0000-0000-0000000d1001', 'gestao.pendencia@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000d1002', 'operacional.pendencia@teste.local', 'x', now(), 'authenticated', 'authenticated');
insert into organizacoes (id, nome, tipo_cliente, ativo)
values ('org-pendencia', 'Organização da pendência', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo)
values ('uni-pendencia', 'org-pendencia', 'Unidade da pendência', 'banco', true);
update unidades set contagem_por_setor_habilitada = true where id = 'uni-pendencia';
insert into vinculos (user_id, organizacao_id, unidade_id, role, status)
values
  ('00000000-0000-0000-0000-0000000d1001', 'org-pendencia', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000d1002', 'org-pendencia', null, 'operacional', 'ativo');

insert into produtos (unidade_id, sku, grupo, nome, unidade_base, preco_unitario, ativo)
values
  ('uni-pendencia', 'PROOVO001', 'PRO', 'ovo', 'UN', 1, true),
  ('uni-pendencia', 'HORTOM001', 'HOR', 'tomate', 'KG', 8, true);

insert into setores (id, unidade_id, nome, ordem, ativo)
values ('00000000-0000-0000-0000-0000000d2001', 'uni-pendencia', 'Cozinha', 0, true);

insert into contagens (id, unidade_id, data, mes, modalidade, snapshot_criado_em)
values
  ('00000000-0000-0000-0000-0000000d3001', 'uni-pendencia', '2026-12-01', 'dezembro', 'legada', null),
  ('00000000-0000-0000-0000-0000000d3002', 'uni-pendencia', '2026-12-08', 'dezembro', 'setor', now());

insert into contagem_escopo (contagem_id, setor_id, sku, nome, grupo, unidade_base)
values ('00000000-0000-0000-0000-0000000d3002', '00000000-0000-0000-0000-0000000d2001', 'PROOVO001', 'ovo', 'PRO', 'UN');

insert into contagem_itens (contagem_id, setor_id, sku, grupo, nome, unidade_base, quantidade, preco_unitario, total, avulso)
values
  -- legada: só o avulso "ovvo"
  ('00000000-0000-0000-0000-0000000d3001', null, 'PENDENTE-ovvo-1', '', 'ovvo', 'UN', 5, null, null, true),
  -- setor: "ovo" já contado e o avulso "Ovvo " no mesmo setor
  ('00000000-0000-0000-0000-0000000d3002', '00000000-0000-0000-0000-0000000d2001', 'PROOVO001', 'PRO', 'ovo', 'UN', 10, 1, 10, false),
  ('00000000-0000-0000-0000-0000000d3002', '00000000-0000-0000-0000-0000000d2001', 'PENDENTE-ovvo-2', '', 'Ovvo ', 'UN', 3, null, null, true),
  -- avulso de outra unidade de medida e um lançado por engano
  ('00000000-0000-0000-0000-0000000d3001', null, 'PENDENTE-tomat-1', '', 'tomat', 'UN', 2, null, null, true),
  ('00000000-0000-0000-0000-0000000d3001', null, 'PENDENTE-xyz-1', '', 'xyz', 'UN', 1, null, null, true);

-- Operacional não resolve pendência.
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"00000000-0000-0000-0000-0000000d1002","role":"authenticated","aal":"aal2"}';
select throws_ok(
  $$select resolver_pendencia_contagem('uni-pendencia', 'xyz', 'excluir')$$,
  '42501', NULL, 'operacional não resolve pendência da contagem');

set local request.jwt.claims to
  '{"sub":"00000000-0000-0000-0000-0000000d1001","role":"authenticated","aal":"aal2"}';

select throws_ok(
  $$select resolver_pendencia_contagem('uni-pendencia', 'tomat', 'juntar', 'HORTOM001')$$,
  'P0001', NULL, 'unidade de medida diferente é recusada no juntar');

select is(resolver_pendencia_contagem('uni-pendencia', 'ovvo', 'juntar', 'PROOVO001'), 2,
  'juntar resolve as duas linhas de "ovvo" (maiúscula e espaço não importam)');

reset role;
select results_eq(
  $$select sku, nome, quantidade, total, avulso from contagem_itens
    where contagem_id = '00000000-0000-0000-0000-0000000d3001' and nome = 'ovo'$$,
  $$values ('PROOVO001'::text, 'ovo'::text, 5::numeric, 5::numeric, false)$$,
  'na legada a linha avulsa vira do produto, com o preço do cadastro');
select results_eq(
  $$select quantidade, total from contagem_itens
    where contagem_id = '00000000-0000-0000-0000-0000000d3002' and sku = 'PROOVO001'$$,
  $$values (13::numeric, 13::numeric)$$,
  'no setor em que o produto já foi contado a quantidade soma na linha dele');
select is(
  (select count(*)::int from contagem_itens where sku like 'PENDENTE-ovvo%'), 0,
  'nenhuma linha avulsa de "ovvo" sobra');
select is(
  (select count(*)::int from contagem_escopo where contagem_id = '00000000-0000-0000-0000-0000000d3002'), 1,
  'escopo do setor não duplica o produto que já estava nele');

set local role authenticated;
set local request.jwt.claims to
  '{"sub":"00000000-0000-0000-0000-0000000d1001","role":"authenticated","aal":"aal2"}';

select is(resolver_pendencia_contagem('uni-pendencia', 'tomat', 'renomear', null, 'tomate cereja'), 1,
  'renomear troca o nome da linha avulsa');
select is(resolver_pendencia_contagem('uni-pendencia', 'xyz', 'excluir'), 1,
  'excluir apaga a linha avulsa lançada por engano');
select throws_ok(
  $$select resolver_pendencia_contagem('uni-pendencia', 'tomate cereja', 'renomear', null, '  ')$$,
  'P0001', NULL, 'nome novo vazio é recusado');
select throws_ok(
  $$select resolver_pendencia_contagem('uni-outra', 'tomate cereja', 'excluir')$$,
  '42501', NULL, 'unidade sem acesso é recusada');

reset role;
select results_eq(
  $$select sku, nome, avulso from contagem_itens where contagem_id = '00000000-0000-0000-0000-0000000d3001' and sku like 'PENDENTE-%'$$,
  $$values ('PENDENTE-tomat-1'::text, 'tomate cereja'::text, true)$$,
  'renomear mantém o SKU PENDENTE- e a marca de avulso');
select is(
  (select count(*)::int from contagem_itens where sku = 'HORTOM001'), 0,
  'o juntar recusado não mexeu no tomate');

select * from finish();
rollback;
