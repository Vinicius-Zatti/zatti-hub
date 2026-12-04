-- Rascunho da contagem no servidor (04/12/2026, caso do X-Tudo).
-- Prova: a pessoa grava, atualiza, lê e apaga o próprio rascunho; outro operacional não lê nem altera;
-- a gestão da unidade lê o da equipe mas não altera; a gestão de outra organização não vê; Estoque
-- "sem acesso" tira leitura e escrita; ninguém grava em nome de outro; a mesma data e setor não duplicam;
-- anon não vê nada; master (aal2) lê. Só fixtures de teste.

begin;

create extension if not exists pgtap with schema extensions;

select plan(19);

insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000ec001', 'rasc-oper-a@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000ec002', 'rasc-oper-b@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000ec003', 'rasc-gestao@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000ec004', 'rasc-outra@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000ec005', 'rasc-sem-estoque@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000ec006', 'rasc-master@teste.local', 'x', now(), 'authenticated', 'authenticated');

insert into organizacoes (id, nome, tipo_cliente, ativo) values
  ('org-rasc', 'Cliente Rascunho', 'saas', true),
  ('org-rasc-outra', 'Outro Cliente Rascunho', 'saas', true);

insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, spreadsheet_id, ativo) values
  ('uni-rasc', 'org-rasc', 'Rascunho A', 'banco', null, true),
  ('uni-rasc-outra', 'org-rasc-outra', 'Rascunho B', 'banco', null, true);

insert into vinculos (id, user_id, organizacao_id, unidade_id, role, status) values
  ('00000000-0000-0000-0000-0000000eca01', '00000000-0000-0000-0000-0000000ec001', 'org-rasc', 'uni-rasc', 'operacional', 'ativo'),
  ('00000000-0000-0000-0000-0000000eca02', '00000000-0000-0000-0000-0000000ec002', 'org-rasc', 'uni-rasc', 'operacional', 'ativo'),
  ('00000000-0000-0000-0000-0000000eca03', '00000000-0000-0000-0000-0000000ec003', 'org-rasc', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000eca04', '00000000-0000-0000-0000-0000000ec004', 'org-rasc-outra', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000eca05', '00000000-0000-0000-0000-0000000ec005', 'org-rasc', 'uni-rasc', 'operacional', 'ativo'),
  ('00000000-0000-0000-0000-0000000eca06', '00000000-0000-0000-0000-0000000ec006', 'org-rasc-outra', null, 'master', 'ativo');

insert into permissoes_modulo (vinculo_id, modulo, nivel) values
  ('00000000-0000-0000-0000-0000000eca05', 'estoque', 'sem_acesso');

set local role authenticated;

-- ── Operacional A grava, atualiza e lê o próprio ─────────────────────────
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000ec001","role":"authenticated","aal":"aal1"}';

select lives_ok(
  $$insert into contagem_rascunhos (unidade_id, user_id, autor_nome, data, setor_chave, dados, itens_preenchidos, itens_confirmados, total_itens)
    values ('uni-rasc', '00000000-0000-0000-0000-0000000ec001', 'Regi', date '2026-12-02', 'sem-setor',
            '{"valores":{"A1":"2"},"confirmados":{"A1":2}}', 1, 1, 149)$$,
  'operacional grava o próprio rascunho'
);
select lives_ok(
  $$insert into contagem_rascunhos (unidade_id, user_id, data, setor_chave, dados, itens_confirmados, total_itens)
    values ('uni-rasc', '00000000-0000-0000-0000-0000000ec001', date '2026-12-02', 'sem-setor', '{"confirmados":{"A1":2,"A2":3}}', 2, 149)
    on conflict (unidade_id, user_id, data, setor_chave)
    do update set dados = excluded.dados, itens_confirmados = excluded.itens_confirmados, atualizado_em = now()$$,
  'a mesma data e setor atualizam a mesma linha'
);
select is((select count(*)::int from contagem_rascunhos), 1, 'não duplica: uma linha por pessoa, data e setor');
select is((select itens_confirmados from contagem_rascunhos), 2, 'lê o próprio rascunho atualizado');
select throws_ok(
  $$insert into contagem_rascunhos (unidade_id, user_id, data, setor_chave, dados)
    values ('uni-rasc', '00000000-0000-0000-0000-0000000ec002', date '2026-12-02', 'sem-setor', '{}')$$,
  '42501', null, 'não grava rascunho em nome de outra pessoa'
);
select throws_ok(
  $$insert into contagem_rascunhos (unidade_id, user_id, data, setor_chave, dados)
    values ('uni-rasc', '00000000-0000-0000-0000-0000000ec001', date '2026-12-03', 'x; drop', '{}')$$,
  '23514', null, 'setor fora do formato é recusado'
);

-- ── Operacional B não lê nem altera o de A ───────────────────────────────
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000ec002","role":"authenticated","aal":"aal1"}';
select is((select count(*)::int from contagem_rascunhos), 0, 'outro operacional não lê o rascunho de A');
update contagem_rascunhos set itens_confirmados = 0;
delete from contagem_rascunhos;

-- ── Gestão da unidade lê o da equipe, sem alterar ────────────────────────
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000ec003","role":"authenticated","aal":"aal1"}';
select is((select autor_nome from contagem_rascunhos), 'Regi', 'gestão da unidade lê o rascunho da equipe');
update contagem_rascunhos set itens_confirmados = 0;
delete from contagem_rascunhos;

-- ── Gestão de outra organização e Estoque "sem acesso" não veem ──────────
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000ec004","role":"authenticated","aal":"aal1"}';
select is((select count(*)::int from contagem_rascunhos), 0, 'gestão de outra organização não vê');

set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000ec005","role":"authenticated","aal":"aal1"}';
select is((select count(*)::int from contagem_rascunhos), 0, 'Estoque sem acesso não vê');
select throws_ok(
  $$insert into contagem_rascunhos (unidade_id, user_id, data, setor_chave, dados)
    values ('uni-rasc', '00000000-0000-0000-0000-0000000ec005', date '2026-12-02', 'sem-setor', '{}')$$,
  '42501', null, 'Estoque sem acesso não grava'
);

-- ── Master com aal2 lê ───────────────────────────────────────────────────
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000ec006","role":"authenticated","aal":"aal2"}';
select is((select count(*)::int from contagem_rascunhos), 1, 'master lê o rascunho da unidade');

-- ── Envio de B apaga o rascunho de todos daquela data e setor ────────────
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000ec002","role":"authenticated","aal":"aal1"}';
select lives_ok(
  $$insert into contagem_rascunhos (unidade_id, user_id, data, setor_chave, dados)
    values ('uni-rasc', '00000000-0000-0000-0000-0000000ec002', date '2026-12-05', 'sem-setor', '{}')$$,
  'B grava rascunho de outra data'
);
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000ec005","role":"authenticated","aal":"aal1"}';
select throws_ok(
  $$select apagar_rascunhos_contagem_enviada('uni-rasc', date '2026-12-05', 'sem-setor')$$,
  '42501', null, 'Estoque sem acesso não apaga rascunho de ninguém'
);
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000ec001","role":"authenticated","aal":"aal1"}';
select is(
  apagar_rascunhos_contagem_enviada('uni-rasc', date '2026-12-05', 'sem-setor'),
  1,
  'envio de A na data 05/12 apaga o rascunho de B da mesma data e setor'
);

-- ── B e a gestão não alteraram nada; A apaga o próprio ───────────────────
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000ec001","role":"authenticated","aal":"aal1"}';
select is((select itens_confirmados from contagem_rascunhos), 2, 'outro operacional e a gestão não alteraram o rascunho');
delete from contagem_rascunhos where data = date '2026-12-02';
select is((select count(*)::int from contagem_rascunhos), 0, 'a pessoa apaga o próprio rascunho (envio feito)');

-- ── anon não vê nada ─────────────────────────────────────────────────────
reset role;
set local role anon;
select throws_ok($$select count(*) from contagem_rascunhos$$, '42501', null, 'anon não lê rascunho');

reset role;
select ok(
  not has_table_privilege('authenticated', 'public.contagem_rascunhos', 'TRUNCATE'),
  'app não esvazia a tabela'
);

select * from finish();
rollback;
