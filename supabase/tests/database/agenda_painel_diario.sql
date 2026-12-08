-- Painel diário da Agenda (08/12/2026).
-- Prova: o master lê só os próprios itens; a tela não grava direto na tabela; responder passa pela função,
-- que aceita só escolha das opções do item, grava o histórico (fila da Agenda) e leva a situação à tarefa
-- ligada; outro master e quem não é master não respondem item alheio; item informativo não aceita
-- resposta; link só https ou caminho do Hub; anon não vê nada. Só fixtures de teste.

begin;

create extension if not exists pgtap with schema extensions;

select plan(18);

insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000ba001', 'painel.master1@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000ba002', 'painel.master2@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000ba003', 'painel.gestao@teste.local', 'x', now(), 'authenticated', 'authenticated');

insert into organizacoes (id, nome, tipo_cliente, ativo) values ('org-painel', 'Organização do Painel', 'saas', true);

insert into vinculos (user_id, organizacao_id, unidade_id, role, status) values
  ('00000000-0000-0000-0000-0000000ba001', 'org-painel', null, 'master', 'ativo'),
  ('00000000-0000-0000-0000-0000000ba002', 'org-painel', null, 'master', 'ativo'),
  ('00000000-0000-0000-0000-0000000ba003', 'org-painel', null, 'gestao', 'ativo');

insert into zh_agenda_tarefas (id, criado_por, data, titulo, prioridade, prioridade_posicao)
values ('00000000-0000-0000-0000-0000000bb001', '00000000-0000-0000-0000-0000000ba001', '2026-12-08', 'Painel no ar', true, 1);

insert into zh_agenda_painel_itens (id, criado_por, data, secao, chave, titulo, opcoes, respondivel, tarefa_id) values
  ('00000000-0000-0000-0000-0000000bc001', '00000000-0000-0000-0000-0000000ba001', '2026-12-08', 'prioridades', 'P1',
   'Painel no ar', array['Vou fazer', 'Não vou fazer'], true, '00000000-0000-0000-0000-0000000bb001'),
  ('00000000-0000-0000-0000-0000000bc002', '00000000-0000-0000-0000-0000000ba001', '2026-12-08', 'reunioes', 'R1',
   'Almoço', '{}', false, null),
  ('00000000-0000-0000-0000-0000000bc003', '00000000-0000-0000-0000-0000000ba002', '2026-12-08', 'retorno', 'X1',
   'Item do outro master', array['Ok'], true, null);

select throws_ok(
  $$insert into zh_agenda_painel_itens (criado_por, data, secao, chave, titulo, link)
    values ('00000000-0000-0000-0000-0000000ba001', '2026-12-08', 'outros', 'L1', 'x', 'javascript:alert(1)')$$,
  '23514', null, 'link que não é https nem caminho do Hub é recusado'
);
select throws_ok(
  $$insert into zh_agenda_painel_itens (criado_por, data, secao, chave, titulo, link)
    values ('00000000-0000-0000-0000-0000000ba001', '2026-12-08', 'outros', 'L2', 'x', '//site.ruim')$$,
  '23514', null, 'link //host é recusado'
);
select lives_ok(
  $$insert into zh_agenda_painel_itens (criado_por, data, secao, chave, titulo, link)
    values ('00000000-0000-0000-0000-0000000ba001', '2026-12-08', 'prospeccao', 'PR1', 'Prospecção', '/escritorio/comercial/prospeccao-fria')$$,
  'link para tela do Hub é aceito'
);

set local role authenticated;

-- ── Master 1 (aal2) ──────────────────────────────────────────────────────
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000ba001","role":"authenticated","aal":"aal2"}';

select is((select count(*)::int from zh_agenda_painel_itens), 3, 'master lê só os próprios itens');
select throws_ok(
  $$update zh_agenda_painel_itens set escolha = 'Vou fazer' where chave = 'P1'$$,
  '42501', null, 'a tela não grava direto na tabela'
);
select throws_ok(
  $$select responder_item_painel_agenda('00000000-0000-0000-0000-0000000bc001', false, 'Talvez', '')$$,
  '22023', null, 'escolha fora das opções é recusada'
);
select throws_ok(
  $$select responder_item_painel_agenda('00000000-0000-0000-0000-0000000bc002', true, null, '')$$,
  '22023', null, 'item só informativo não aceita resposta'
);
select throws_ok(
  $$select responder_item_painel_agenda('00000000-0000-0000-0000-0000000bc003', true, 'Ok', '')$$,
  'P0002', null, 'não responde item de outro master'
);
select lives_ok(
  $$select responder_item_painel_agenda('00000000-0000-0000-0000-0000000bc001', false, 'Não vou fazer', ' sem tempo ')$$,
  'responde com escolha válida e comentário'
);
select is(
  (select escolha || '|' || comentario from zh_agenda_painel_itens where chave = 'P1'),
  'Não vou fazer|sem tempo', 'o item guarda a escolha e o comentário'
);
select is((select situacao from zh_agenda_tarefas where id = '00000000-0000-0000-0000-0000000bb001'), 'nao_feita',
  '"Não vou fazer" leva a tarefa ligada a nao_feita');
select lives_ok(
  $$select responder_item_painel_agenda('00000000-0000-0000-0000-0000000bc001', true, 'Vou fazer', '')$$,
  'responde de novo'
);
select is((select situacao from zh_agenda_tarefas where id = '00000000-0000-0000-0000-0000000bb001'), 'feita',
  'marcado leva a tarefa ligada a feita');
select is((select count(*)::int from zh_agenda_painel_respostas where entregue_em is null), 2,
  'cada envio vira uma linha na fila da Agenda');

-- ── Gestão (não master) ──────────────────────────────────────────────────
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000ba003","role":"authenticated","aal":"aal2"}';
select is((select count(*)::int from zh_agenda_painel_itens), 0, 'quem não é master não lê o painel');
select throws_ok(
  $$select responder_item_painel_agenda('00000000-0000-0000-0000-0000000bc001', true, 'Vou fazer', '')$$,
  '42501', null, 'quem não é master não responde'
);

-- ── anon ─────────────────────────────────────────────────────────────────
reset role;
set local role anon;
select throws_ok($$select count(*) from zh_agenda_painel_itens$$, '42501', null, 'anon não lê o painel');

reset role;
select ok(
  not has_table_privilege('authenticated', 'public.zh_agenda_painel_respostas', 'INSERT'),
  'o app não insere no histórico sem passar pela função'
);

select * from finish();

rollback;
