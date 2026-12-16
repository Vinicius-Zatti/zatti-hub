-- Transferência manual (16/12/2026): o limite conhece a chave e quem é da unidade grava; outra organização não.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000fa001', 'gestao.tm@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000fa002', 'fora.tm@teste.local', 'x', now(), 'authenticated', 'authenticated');
insert into organizacoes (id, nome, tipo_cliente, ativo) values ('org-tm', 'Org TM', 'saas', true), ('org-tm2', 'Org TM2', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo, financeiro_gerencial_habilitado, financeiro_liberado_equipe) values
  ('tmteste-um', 'org-tm', 'TM 1', 'banco', true, true, true),
  ('tmteste-fora', 'org-tm2', 'TM Fora', 'banco', true, true, true);
insert into vinculos (user_id, organizacao_id, unidade_id, role, status) values
  ('00000000-0000-0000-0000-0000000fa001', 'org-tm', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000fa002', 'org-tm2', null, 'gestao', 'ativo');
insert into fin_contas_financeiras (id, unidade_id, nome, tipo, saldo_inicial, data_saldo_inicial) values
  ('00000000-0000-0000-0000-0000000fac01', 'tmteste-um', 'Banco A', 'banco', 1000, '2026-12-01'),
  ('00000000-0000-0000-0000-0000000fac02', 'tmteste-um', 'Banco B', 'banco', 0, '2026-12-01');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000fa001","role":"authenticated"}', true);
select ok(public.consumir_limite_requisicao('fin_transferencia_criar'), 'o limite conhece a transferência manual');
select ok(public.consumir_limite_requisicao('fin_lancamento_criar'), 'chave antiga continua valendo');
select throws_ok($$select public.consumir_limite_requisicao('chave_inventada')$$, '22023', null, 'chave desconhecida continua recusada');
select lives_ok($$insert into fin_transferencias (unidade_id, conta_origem_id, conta_destino_id, valor, data, descricao, origem, criado_por)
  values ('tmteste-um', '00000000-0000-0000-0000-0000000fac01', '00000000-0000-0000-0000-0000000fac02', 150, '2026-12-16', 'Teste', 'manual', '00000000-0000-0000-0000-0000000fa001')$$, 'gestão grava a transferência');
select is((select count(*)::int from fin_transferencias where unidade_id = 'tmteste-um'), 1, 'a transferência aparece para a unidade');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000fa002","role":"authenticated"}', true);
select throws_ok($$insert into fin_transferencias (unidade_id, conta_origem_id, conta_destino_id, valor, data, descricao, origem, criado_por)
  values ('tmteste-um', '00000000-0000-0000-0000-0000000fac01', '00000000-0000-0000-0000-0000000fac02', 10, '2026-12-16', 'Fora', 'manual', '00000000-0000-0000-0000-0000000fa002')$$, '42501', null, 'outra organização não grava');

select * from finish();
rollback;
