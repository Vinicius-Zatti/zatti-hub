-- Freelancers que vêm do grupo (20270101170000_freelancers_grupo.sql).
-- Prova: só o servidor recebe; desligado não grava; diária do grupo não gera título; a despesa nasce do pagamento
-- conferido, com competência no dia trabalhado e baixa na data do pagamento, Pix e dinheiro em contas diferentes; pago
-- direto pela dona, reembolso e adiantamento não geram despesa; nada antes do início; só master com segundo fator
-- confere; reenviar não dobra; correção depois de conferido só avisa; desfazer tira o título.
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-0000000e1001', 'gestora-fg@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000e1002', 'master-fg@teste.local', 'x', now(), 'authenticated', 'authenticated');
insert into organizacoes (id, nome, tipo_cliente, ativo) values ('org-fg', 'Grupo', 'saas', true), ('org-fg-z', 'Zatti', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo, freelancers_habilitado, financeiro_gerencial_habilitado) values
  ('org-fg-loja', 'org-fg', 'Loja do Grupo', 'banco', true, true, true);
insert into vinculos (id, user_id, organizacao_id, unidade_id, role, status) values
  ('00000000-0000-0000-0000-0000000e2001', '00000000-0000-0000-0000-0000000e1001', 'org-fg', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-0000000e2002', '00000000-0000-0000-0000-0000000e1002', 'org-fg-z', null, 'master', 'ativo');
select public.semear_categorias_financeiras('org-fg-loja');
insert into fin_contas_financeiras (id, unidade_id, nome, tipo) values
  ('00000000-0000-0000-0000-0000000e3001', 'org-fg-loja', 'Gerente - adiantamentos', 'caixa'),
  ('00000000-0000-0000-0000-0000000e3002', 'org-fg-loja', 'Caixa da loja', 'caixa');
insert into freela_configuracoes (unidade_id, slug) values ('org-fg-loja', 'loja-do-grupo');

create or replace function pg_temp.como(p_user_id uuid, p_aal text default 'aal1')
returns void language sql as $$
  select set_config('role', 'authenticated', true);
  select set_config('request.jwt.claims', json_build_object('sub', p_user_id::text, 'role', 'authenticated', 'aal', p_aal)::text, true);
$$;
create or replace function pg_temp.servidor()
returns void language sql as $$
  select set_config('role', 'postgres', true);
  select set_config('request.jwt.claims', null, true);
$$;
-- Nelson: 60 em dinheiro e 140 no Pix da dona. Cleiton: 300 no Pix e 150 em dinheiro por 3 dias, um deles antes do início.
create or replace function pg_temp.foto(p_troca jsonb default '{}'::jsonb)
returns jsonb language sql as $$
  select jsonb_build_object('desde', '2027-01-01',
    'pessoas', '[{"chave":"p1","nome":"Nelson","setor":"cozinha"},{"chave":"p2","nome":"Cleiton","setor":"salão"},{"chave":"p3","nome":"Renata","setor":null}]'::jsonb,
    'diarias', '[{"pessoa":"p1","dia":"2027-01-08","valor":20000,"marcada_paga":true,"duvida":false},
      {"pessoa":"p2","dia":"2027-01-04","valor":15000,"marcada_paga":false,"duvida":false},
      {"pessoa":"p2","dia":"2027-01-07","valor":15000,"marcada_paga":false,"duvida":false},
      {"pessoa":"p2","dia":"2027-01-08","valor":15000,"marcada_paga":true,"duvida":false},
      {"pessoa":"p3","dia":"2027-01-08","valor":null,"marcada_paga":false,"duvida":true}]'::jsonb,
    'pagamentos', '[{"chave":"g1","pessoa":"p1","dia":"2027-01-08","data":"2027-01-09","tipo":"freela","pix":0,"dinheiro":6000,"pagador":"luciane","comprovante":false,"diarias":[{"dia":"2027-01-08","meio":"dinheiro","valor":6000}]},
      {"chave":"g2","pessoa":"p1","dia":"2027-01-08","data":"2027-01-09","tipo":"freela","pix":14000,"dinheiro":0,"pagador":"scheila","comprovante":false,"diarias":[{"dia":"2027-01-08","meio":"pix","valor":14000}]},
      {"chave":"g3","pessoa":"p2","dia":"2027-01-08","data":"2027-01-09","tipo":"freela","pix":30000,"dinheiro":15000,"pagador":"luciane","comprovante":true,"diarias":[{"dia":"2027-01-04","meio":"pix","valor":15000},{"dia":"2027-01-07","meio":"pix","valor":15000},{"dia":"2027-01-08","meio":"dinheiro","valor":15000}]},
      {"chave":"g4","pessoa":"p3","dia":"2027-01-08","data":"2027-01-08","tipo":"passagem","pix":2000,"dinheiro":0,"pagador":"luciane","comprovante":true,"diarias":[]},
      {"chave":"g5","pessoa":null,"dia":"2027-01-08","data":"2027-01-08","tipo":"reembolso","pix":5830,"dinheiro":0,"pagador":"luciane","comprovante":true,"diarias":[]}]'::jsonb) || p_troca
$$;

-- ── Acesso ──
select ok(not has_function_privilege('authenticated', 'public.freela_grupo_receber(text,jsonb)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.freela_grupo_sincronizar(text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.freela_grupo_conferir_dia(text,date)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.freela_grupo_receber(text,jsonb)', 'EXECUTE'), 'receber e lançar: só o servidor');
select ok(not has_table_privilege('authenticated', 'public.freela_pagamentos', 'INSERT') and not has_table_privilege('authenticated', 'public.freela_pagamentos', 'UPDATE')
  and not has_table_privilege('anon', 'public.freela_pagamentos', 'SELECT') and not has_table_privilege('vini_operador', 'public.freela_pagamentos', 'UPDATE'), 'ninguém grava direto na tabela');

-- ── Recebimento ──
select is(public.freela_grupo_receber('org-fg-loja', pg_temp.foto()) ->> 'situacao', 'desligado', 'sem data de início não grava');
select is((select count(*)::int from freela_checkins where unidade_id = 'org-fg-loja'), 0, 'e nada entrou');
select throws_ok($$ update freela_configuracoes set grupo_desde = '2027-01-05' where unidade_id = 'org-fg-loja' $$, '23514', null, 'ligar exige as duas contas');
update freela_configuracoes set grupo_desde = '2027-01-05', grupo_conta_pix_id = '00000000-0000-0000-0000-0000000e3001',
  grupo_conta_dinheiro_id = '00000000-0000-0000-0000-0000000e3002' where unidade_id = 'org-fg-loja';
select is(public.freela_grupo_receber('org-fg-loja', pg_temp.foto()) ->> 'situacao', 'ligado', 'ligado recebe');
select is((select count(*)::int from freela_checkins where unidade_id = 'org-fg-loja' and origem = 'grupo' and estado = 'pendente'), 5, 'diárias entram aguardando conferência');
select is((select valor_informado from freela_checkins c join freelancers f on f.id = c.freelancer_id where f.nome = 'Nelson' and f.unidade_id = 'org-fg-loja'), 200.00, 'com o valor informado, em reais');
select is((select count(*)::int from freela_pagamentos where unidade_id = 'org-fg-loja'), 5, 'e os pagamentos');
select public.freela_grupo_receber('org-fg-loja', pg_temp.foto());
select is((select count(*)::int from freela_checkins where unidade_id = 'org-fg-loja') + (select count(*)::int from freela_pagamentos where unidade_id = 'org-fg-loja'), 10, 'reenviar a mesma foto não dobra');
select throws_ok($$ select public.freela_grupo_receber('org-fg-loja', '{"desde":"2027-01-01"}'::jsonb) $$, '22023', 'parametro_invalido', 'foto incompleta é recusada inteira');
select public.freela_grupo_sincronizar('org-fg-loja');
select is((select count(*)::int from fin_lancamentos where unidade_id = 'org-fg-loja'), 0, 'sem conferência não há despesa');

-- ── Conferência ──
select pg_temp.como('00000000-0000-0000-0000-0000000e1001');
select is((select count(*)::int from freela_pagamentos), 5, 'a gestão da unidade vê');
select throws_ok($$ select public.freela_grupo_conferir_dia('org-fg-loja', '2027-01-08') $$, '42501', 'sem_permissao', 'mas não confere');
select pg_temp.como('00000000-0000-0000-0000-0000000e1002');
select throws_ok($$ select public.freela_grupo_conferir_dia('org-fg-loja', '2027-01-08') $$, '42501', 'sem_permissao', 'master sem segundo fator não confere');
select pg_temp.como('00000000-0000-0000-0000-0000000e1002', 'aal2');
select is(public.freela_grupo_conferir_dia('org-fg-loja', '2027-01-04') ->> 'codigo', 'antes_do_inicio', 'dia de antes do início é só registro');
select is(public.freela_grupo_conferir_dia('org-fg-loja', '2027-01-08'), '{"codigo":"ok","diarias":2,"pagamentos":4}'::jsonb, 'confere o dia, menos a dúvida e o reembolso');
select pg_temp.servidor();
select public.freela_sincronizar_titulos('org-fg-loja');
select is((select count(*)::int from fin_lancamentos where unidade_id = 'org-fg-loja'), 0, 'a diária do grupo não gera título pela regra do QR');
select public.freela_grupo_sincronizar('org-fg-loja');
select public.freela_grupo_sincronizar('org-fg-loja');
select is((select sum(p.valor) from fin_parcelas p where p.unidade_id = 'org-fg-loja'), 380.00, 'despesa: 60 do Nelson, 300 do Cleiton e 20 de passagem');
select is((select sum(b.valor) from fin_baixas b where b.conta_financeira_id = '00000000-0000-0000-0000-0000000e3001'), 170.00, 'Pix sai da conta da gerente');
select is((select sum(b.valor) from fin_baixas b where b.conta_financeira_id = '00000000-0000-0000-0000-0000000e3002'), 210.00, 'dinheiro sai do caixa da loja');
select is((select count(*)::int from fin_lancamentos where unidade_id = 'org-fg-loja' and data_competencia < '2027-01-05'), 0, 'nada antes do início');
select is((select count(*)::int from fin_parcelas where unidade_id = 'org-fg-loja' and status <> 'quitado'), 0, 'títulos nascem quitados');
select ok((select bool_and(b.data = '2027-01-09') from fin_baixas b join fin_parcelas p on p.id = b.parcela_id join fin_lancamentos l on l.id = p.lancamento_id
  where l.unidade_id = 'org-fg-loja' and l.descricao like 'Diária%'), 'baixa na data do pagamento');
select is((select count(*)::int from fin_lancamentos l join fin_categorias c on c.id = l.categoria_id where l.unidade_id = 'org-fg-loja' and c.codigo_sistema = 'cmo_vale_transporte'), 1, 'passagem em Vale transporte');
select is((select count(*)::int from freela_pagamento_titulos t join freela_pagamentos p on p.id = t.pagamento_id where p.chave = 'g2'), 0, 'pago direto pela dona não vira despesa');

-- ── Correção no grupo depois da conferência ──
select public.freela_grupo_receber('org-fg-loja', pg_temp.foto(jsonb_build_object('pagamentos', '[{"chave":"g1","pessoa":"p1","dia":"2027-01-08","data":"2027-01-09","tipo":"freela","pix":0,"dinheiro":7000,"pagador":"luciane","comprovante":false,"diarias":[{"dia":"2027-01-08","meio":"dinheiro","valor":7000}]}]'::jsonb)));
select is((select dinheiro from freela_pagamentos where chave = 'g1'), 60.00, 'pagamento conferido não muda sozinho');
select ok((select mudou from freela_pagamentos where chave = 'g1') and (select mudou from freela_pagamentos where chave = 'g3'), 'mas avisa que o grupo mudou ou tirou');
select is((select count(*)::int from freela_pagamentos where chave = 'g5'), 0, 'o pendente que sumiu do grupo sai');

-- ── Desfazer ──
select pg_temp.como('00000000-0000-0000-0000-0000000e1002', 'aal2');
select is(public.freela_grupo_desfazer_pagamento((select id from freela_pagamentos where chave = 'g3')), 'ok', 'master desfaz');
select pg_temp.servidor();
select public.freela_grupo_sincronizar('org-fg-loja');
select is((select sum(p.valor) from fin_parcelas p where p.unidade_id = 'org-fg-loja'), 80.00, 'os dois títulos do Cleiton saíram');
select is((select estado from freela_pagamentos where chave = 'g3'), 'pendente', 'e o pagamento volta a aguardar');
insert into fin_fechamentos (unidade_id, competencia, fechado, atualizado_por) values ('org-fg-loja', '2027-01-01', true, '00000000-0000-0000-0000-0000000e1002');
select pg_temp.como('00000000-0000-0000-0000-0000000e1002', 'aal2');
select is(public.freela_grupo_desfazer_pagamento((select id from freela_pagamentos where chave = 'g1')), 'ok', 'em mês fechado o pedido é aceito, mas não tira a despesa');
select pg_temp.servidor();
select public.freela_grupo_sincronizar('org-fg-loja');
select is((select estado || ' ' || aviso from freela_pagamentos where chave = 'g1'), 'conferido mes_fechado', 'mês fechado não desfaz');
select is((select sum(p.valor) from fin_parcelas p where p.unidade_id = 'org-fg-loja'), 80.00, 'e a despesa fica');
select is((select count(*)::int from freelancers where unidade_id = 'org-fg-loja' and whatsapp is null and situacao = 'ativo'), 3, 'quem vem do grupo entra sem WhatsApp');

select * from finish();
rollback;
