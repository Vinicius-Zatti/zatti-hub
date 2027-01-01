-- Freelancers que vêm do grupo (20270101170000_freelancers_grupo.sql).
-- Prova: só o servidor recebe; desligado não grava; diária do grupo não gera título; a despesa nasce do pagamento
-- conferido, com competência no dia trabalhado e baixa na data do pagamento, Pix e dinheiro em contas diferentes; pago
-- direto pela dona, reembolso e adiantamento não geram despesa; nada antes do início; só master com segundo fator
-- confere; reenviar não dobra; correção depois de conferido só avisa; desfazer tira o título.
begin;
create extension if not exists pgtap with schema extensions;
select plan(79);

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
      {"pessoa":"p2","dia":"2027-01-08","valor":15000,"marcada_paga":false,"duvida":false},
      {"pessoa":"p3","dia":"2027-01-08","valor":null,"marcada_paga":false,"duvida":true}]'::jsonb,
    'pagamentos', '[{"chave":"g1","pessoa":"p1","dia":"2027-01-08","data":"2027-01-09","tipo":"freela","pix":0,"dinheiro":6000,"pagador":"luciane","comprovante":false,"diarias":[{"dia":"2027-01-08","meio":"dinheiro","valor":6000}]},
      {"chave":"g2","pessoa":"p1","dia":"2027-01-08","data":"2027-01-09","tipo":"freela","pix":14000,"dinheiro":0,"pagador":"scheila","comprovante":false,"diarias":[{"dia":"2027-01-08","meio":"pix","valor":14000}]},
      {"chave":"g3","pessoa":"p2","dia":"2027-01-08","data":"2027-01-09","tipo":"freela","pix":30000,"dinheiro":15000,"pagador":"luciane","comprovante":true,"diarias":[{"dia":"2027-01-04","meio":"pix","valor":15000},{"dia":"2027-01-07","meio":"pix","valor":15000},{"dia":"2027-01-08","meio":"dinheiro","valor":15000}]},
      {"chave":"g4","pessoa":"p3","dia":"2027-01-08","data":"2027-01-08","tipo":"passagem","pix":2000,"dinheiro":0,"pagador":"luciane","comprovante":true,"diarias":[]},
      {"chave":"g5","pessoa":null,"dia":"2027-01-08","data":"2027-01-08","tipo":"reembolso","pix":5830,"dinheiro":0,"pagador":"luciane","comprovante":true,"diarias":[]}]'::jsonb) || p_troca
$$;
-- A sessão não lê os pagamentos do grupo: o teste busca o id como o servidor.
create or replace function pg_temp.pag(p_chave text) returns uuid language sql security definer as $$ select id from public.freela_pagamentos where chave = p_chave $$;
create or replace function pg_temp.conferir(p_dia date) returns jsonb language sql as $$
  select public.freela_grupo_conferir_dia('org-fg-loja', p_dia, public.freela_grupo_marca_dia('org-fg-loja', p_dia)) $$;

create or replace function pg_temp.freela(p_chave text) returns uuid language sql security definer as $$ select id from public.freelancers where unidade_id = 'org-fg-loja' and grupo_chave = p_chave $$;
create or replace function pg_temp.diaria(p_chave text, p_dia date) returns uuid language sql security definer as $$ select id from public.freela_checkins where freelancer_id = pg_temp.freela(p_chave) and dia = p_dia $$;

-- ── Acesso ──
select ok(not has_function_privilege('authenticated', 'public.freela_grupo_receber(text,jsonb)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.freela_grupo_sincronizar(text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.freela_grupo_conferir_dia(text,date,text)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.freela_grupo_receber(text,jsonb)', 'EXECUTE'), 'receber e lançar: só o servidor');
select ok(not has_table_privilege('authenticated', 'public.freela_pagamentos', 'INSERT') and not has_table_privilege('authenticated', 'public.freela_pagamentos', 'UPDATE')
  and not has_table_privilege('anon', 'public.freela_pagamentos', 'SELECT') and not has_table_privilege('vini_operador', 'public.freela_pagamentos', 'UPDATE'), 'ninguém grava direto na tabela');

-- ── Recebimento ──
select is(public.freela_grupo_receber('org-fg-loja', pg_temp.foto()) ->> 'situacao', 'desligado', 'sem data de início não grava');
select is((select count(*)::int from freela_checkins where unidade_id = 'org-fg-loja'), 0, 'e nada entrou');
select throws_ok($$ update freela_configuracoes set grupo_desde = '2027-01-05' where unidade_id = 'org-fg-loja' $$, '23514', null, 'ligar exige as duas contas');
select throws_ok($$ update freela_configuracoes set grupo_desde = '2027-01-05', grupo_conta_pix_id = '00000000-0000-0000-0000-0000000e3001', grupo_conta_dinheiro_id = '00000000-0000-0000-0000-0000000e3002' where unidade_id = 'org-fg-loja' $$, '23514', null, 'e o QR desligado');
update freela_configuracoes set ativa = false, grupo_desde = '2027-01-05', grupo_conta_pix_id = '00000000-0000-0000-0000-0000000e3001',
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
select is((select count(*)::int from freela_pagamentos), 0, 'a gestão não lê os pagamentos direto do banco');
select throws_ok($$ select public.freela_recusar((select pg_temp.diaria('p1', '2027-01-08')), 'não veio') $$, '42501', 'sem_permissao', 'nem muda diária do grupo pela função do QR');
select throws_ok($$ select public.freela_adicionar_manual('org-fg-loja', pg_temp.freela('p1'), public.freela_hoje()) $$, '23514', 'usa_grupo', 'nem lança diária à mão');
select throws_ok($$ select public.freela_grupo_conferir_dia('org-fg-loja', '2027-01-08', null) $$, '42501', 'sem_permissao', 'mas não confere');
select pg_temp.como('00000000-0000-0000-0000-0000000e1002');
select throws_ok($$ select public.freela_grupo_conferir_dia('org-fg-loja', '2027-01-08', null) $$, '42501', 'sem_permissao', 'master sem segundo fator não confere');
select pg_temp.como('00000000-0000-0000-0000-0000000e1002', 'aal2');
select is(pg_temp.conferir('2027-01-04') ->> 'codigo', 'antes_do_inicio', 'dia de antes do início é só registro');
select is(public.freela_grupo_conferir_dia('org-fg-loja', '2027-01-08', 'velha') ->> 'codigo', 'mudou_na_tela', 'valor que mudou depois de abrir a tela não é conferido');
select is(pg_temp.conferir('2027-01-08'), '{"codigo":"ok","diarias":2,"pagamentos":4}'::jsonb, 'confere o dia, menos a dúvida e o reembolso');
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
select is((select string_agg(distinct descricao, ' | ' order by descricao) from fin_lancamentos where unidade_id = 'org-fg-loja'),
  'Diária freelancer, cozinha, 08/01/2027 | Diária freelancer, salão, 07/01/2027 | Diária freelancer, salão, 08/01/2027 | Passagem de freelancer, 08/01/2027', 'a despesa não leva o nome');
select is((select count(*)::int from fin_lancamentos l where l.unidade_id = 'org-fg-loja' and (l.contraparte_id is not null or concat_ws(' ', l.descricao, l.observacao) ~* 'nelson|cleiton|renata')
  or l.unidade_id = 'org-fg-loja' and not exists (select 1 from freela_pagamento_titulos t where t.lancamento_id = l.id)), 0, 'nem na contraparte ou na observação, e a ligação com o pagamento fica guardada');
select is((select count(*)::int from fin_lancamentos l join fin_categorias c on c.id = l.categoria_id where l.unidade_id = 'org-fg-loja' and c.codigo_sistema = 'cmo_vale_transporte'), 1, 'passagem em Vale transporte');
select is((select count(*)::int from freela_pagamento_titulos t join freela_pagamentos p on p.id = t.pagamento_id where p.chave = 'g2'), 0, 'pago direto pela dona não vira despesa');

-- ── Correção no grupo depois da conferência ──
select public.freela_grupo_receber('org-fg-loja', pg_temp.foto(jsonb_build_object('pagamentos', '[{"chave":"g1","pessoa":"p1","dia":"2027-01-08","data":"2027-01-09","tipo":"freela","pix":0,"dinheiro":7000,"pagador":"luciane","comprovante":false,"diarias":[{"dia":"2027-01-08","meio":"dinheiro","valor":7000}]}]'::jsonb)));
select is((select dinheiro from freela_pagamentos where chave = 'g1'), 60.00, 'pagamento conferido não muda sozinho');
select ok((select mudou from freela_pagamentos where chave = 'g1') and (select mudou from freela_pagamentos where chave = 'g3'), 'mas avisa que o grupo mudou ou tirou');
select is((select count(*)::int from freela_pagamentos where chave = 'g5'), 0, 'o pendente que sumiu do grupo sai');

-- ── Desfazer ──
select pg_temp.como('00000000-0000-0000-0000-0000000e1002', 'aal2');
select is(public.freela_grupo_desfazer_pagamento(pg_temp.pag('g3')), 'ok', 'master desfaz');
select pg_temp.servidor();
select public.freela_grupo_sincronizar('org-fg-loja');
select is((select sum(p.valor) from fin_parcelas p where p.unidade_id = 'org-fg-loja'), 80.00, 'os dois títulos do Cleiton saíram');
select is((select estado from freela_pagamentos where chave = 'g3'), 'pendente', 'e o pagamento volta a aguardar');
insert into fin_fechamentos (unidade_id, competencia, fechado, atualizado_por) values ('org-fg-loja', '2027-01-01', true, '00000000-0000-0000-0000-0000000e1002');
select pg_temp.como('00000000-0000-0000-0000-0000000e1002', 'aal2');
select is(public.freela_grupo_desfazer_pagamento(pg_temp.pag('g1')), 'ok', 'em mês fechado o pedido é aceito, mas não tira a despesa');
select pg_temp.servidor();
select public.freela_grupo_sincronizar('org-fg-loja');
select is((select estado || ' ' || aviso from freela_pagamentos where chave = 'g1'), 'conferido mes_fechado', 'mês fechado não desfaz');
select is((select sum(p.valor) from fin_parcelas p where p.unidade_id = 'org-fg-loja'), 80.00, 'e a despesa fica');
select is((select count(*)::int from freelancers where unidade_id = 'org-fg-loja' and whatsapp is null and situacao = 'ativo'), 3, 'quem vem do grupo entra sem WhatsApp');


-- ── Conciliação: desfazer um não trava os outros ──
delete from fin_fechamentos where unidade_id = 'org-fg-loja';
create table public.fg_prende (baixa_id uuid references public.fin_baixas(id));
insert into public.fg_prende select b.id from fin_baixas b join fin_parcelas pa on pa.id = b.parcela_id join freela_pagamento_titulos t on t.lancamento_id = pa.lancamento_id where t.pagamento_id = pg_temp.pag('g1');
select pg_temp.como('00000000-0000-0000-0000-0000000e1002', 'aal2');
select public.freela_grupo_desfazer_pagamento(pg_temp.pag('g1')) as r \gset
select public.freela_grupo_desfazer_pagamento(pg_temp.pag('g4')) as r \gset
select pg_temp.servidor();
select lives_ok($$ select public.freela_grupo_sincronizar('org-fg-loja') $$, 'título preso a outro registro não derruba o lote');
select is((select string_agg(chave || ' ' || estado || ' ' || coalesce(aviso, '-'), ', ' order by chave) from freela_pagamentos where chave in ('g1', 'g4')), 'g1 conferido conciliado, g4 pendente -', 'o preso fica, o outro desfaz');

-- ── Correção do grupo, possível dobro e valor a descontar ──
select ok((select mudou from freela_pagamentos where chave = 'g3'), 'desfeito com correção pendente continua avisado');
select public.freela_grupo_receber('org-fg-loja', pg_temp.foto(jsonb_build_object('pagamentos', '[
  {"chave":"g1","pessoa":"p1","dia":"2027-01-08","data":"2027-01-09","tipo":"freela","pix":0,"dinheiro":7000,"pagador":"luciane","comprovante":false,"diarias":[{"dia":"2027-01-08","meio":"dinheiro","valor":7000}]},
  {"chave":"g6","pessoa":"p2","dia":"2027-01-07","data":"2027-01-07","tipo":"freela","pix":17000,"dinheiro":0,"pagador":"luciane","comprovante":true,"a_descontar":2000,"alerta_com":"g7","diarias":[{"dia":"2027-01-07","meio":"pix","valor":15000},{"dia":"2027-01-08","meio":"dinheiro","valor":0}]},
  {"chave":"g7","pessoa":"p2","dia":"2027-01-08","data":"2027-01-08","tipo":"freela","pix":17000,"dinheiro":0,"pagador":"forcepay","comprovante":false,"a_descontar":0,"alerta_com":"g6","diarias":[]}]'::jsonb)));
select pg_temp.como('00000000-0000-0000-0000-0000000e1002', 'aal2');
select is(pg_temp.conferir('2027-01-07') ->> 'pagamentos', '0', 'possível dobro em aberto não é conferido');
select is(public.freela_grupo_resolver_alerta(pg_temp.pag('g7')), 'ok', 'a Zatti resolve');
select is(pg_temp.conferir('2027-01-07') ->> 'pagamentos', '1', 'e aí confere, com os 20 a descontar de fora');
select pg_temp.servidor();
select public.freela_grupo_sincronizar('org-fg-loja');
select is((select sum(t.valor) from freela_pagamento_titulos t where t.pagamento_id = pg_temp.pag('g6')), 150.00, 'a despesa é só a diária, sem o que foi pago a mais');

-- ── Pago direto registrado pela Zatti ──
select pg_temp.como('00000000-0000-0000-0000-0000000e1001');
select throws_ok($$ select public.freela_grupo_registrar_direto('org-fg-loja', pg_temp.freela('p2'), public.freela_hoje(), 300, 'forcepay', '[]'::jsonb) $$, '42501', 'sem_permissao', 'a gestão não registra');
select pg_temp.como('00000000-0000-0000-0000-0000000e1002', 'aal2');
select is(public.freela_grupo_registrar_direto('org-fg-loja', pg_temp.freela('p2'), '2027-01-01', 300, 'forcepay', '[]'::jsonb), 'dia_invalido', 'nada antes do início');
select pg_temp.servidor();
-- A data do extrato não pode ser futura: o início volta para o teste valer em qualquer dia.
update freela_configuracoes set grupo_desde = '2026-12-01' where unidade_id = 'org-fg-loja';
select pg_temp.como('00000000-0000-0000-0000-0000000e1002', 'aal2');
select is(public.freela_grupo_registrar_direto('org-fg-loja', pg_temp.freela('p2'), '2026-12-31', 100, 'forcepay', '[{"dia":"2027-01-08","valor":150}]'::jsonb), 'dias_invalidos', 'diárias não passam do valor pago');
select is(public.freela_grupo_registrar_direto('org-fg-loja', pg_temp.freela('p2'), '2026-12-31', 150, 'forcepay', '[{"dia":"2027-01-08","valor":150}]'::jsonb), 'ok', 'registra e fecha a diária');
select is(public.freela_grupo_registrar_direto('org-fg-loja', pg_temp.freela('p2'), '2026-12-31', 150, 'forcepay', '[]'::jsonb), 'ja_registrado', 'duas vezes, não');
select pg_temp.servidor();
select public.freela_grupo_sincronizar('org-fg-loja');
select is((select count(*)::int from freela_pagamento_titulos where pagamento_id = pg_temp.pag('h1')), 0, 'sem despesa: já vem do extrato');
create temp table fg_volta as select public.freela_grupo_receber('org-fg-loja', pg_temp.foto()) as r;
select is((select r -> 'diretos' -> 0 ->> 'valor' from fg_volta), '15000', 'e volta para o Vini, em centavos');
select is((select r -> 'resolvidos' from fg_volta), '[["g6", "g7"]]'::jsonb, 'com os alertas resolvidos que ainda existem, par a par');
select ok(not (select mudou from freela_pagamentos where chave = 'h1'), 'a foto do grupo não mexe no que a Zatti registrou');

-- ── Dobro com o registro direto, diária corrigida e nomes por dia ──
select is((select r -> 'pagamentos' from fg_volta), '5'::jsonb, 'a foto volta ao normal');
select pg_temp.como('00000000-0000-0000-0000-0000000e1002', 'aal2');
select is(public.freela_grupo_registrar_direto('org-fg-loja', pg_temp.freela('p3'), '2026-12-30', 50, 'forcepay', '[]'::jsonb), 'ok', 'registro sem saber os dias');
select pg_temp.servidor();
select is((select jsonb_array_length(diarias) from freela_pagamentos where chave = 'h2'), 0, 'e nada é abatido');
insert into freela_pagamentos (unidade_id, chave, freelancer_id, dia, data, tipo, pix, pagador) select 'org-fg-loja', 'g8', pg_temp.freela('p3'), '2026-12-31', '2026-12-31', 'freela', 70, 'luciane';
select pg_temp.como('00000000-0000-0000-0000-0000000e1002', 'aal2');
select public.freela_grupo_registrar_direto('org-fg-loja', pg_temp.freela('p3'), '2026-12-30', 70, 'forcepay', '[]'::jsonb) as r \gset
select pg_temp.servidor();
select is((select alerta_com from freela_pagamentos where chave = 'g8' and alerta_aberto), 'h3', 'mesmo valor em até 3 dias acende o alerta na hora');
select public.freela_grupo_receber('org-fg-loja', pg_temp.foto(jsonb_build_object('desde', '2026-12-01', 'pagamentos', '[{"chave":"g8","pessoa":"p3","dia":"2026-12-31","data":"2026-12-31","tipo":"freela","pix":7000,"dinheiro":0,"pagador":"luciane","comprovante":false,"alerta_com":null,"diarias":[]}]'::jsonb)));
select is((select alerta_com from freela_pagamentos where chave = 'g8'), 'h3', 'e a foto de quem ainda não sabe não apaga');
select pg_temp.como('00000000-0000-0000-0000-0000000e1002', 'aal2');
select public.freela_grupo_resolver_alerta(pg_temp.pag('g8')) as r \gset
select pg_temp.servidor();
update freela_pagamentos set alerta_com = 'h2' where chave = 'g8';
select ok((select alerta_aberto from freela_pagamentos where chave = 'g8'), 'resolver um par não esconde o dobro com outro pagamento');
select pg_temp.como('00000000-0000-0000-0000-0000000e1002', 'aal2');
select public.freela_grupo_desfazer_pagamento(pg_temp.pag('h2')) as r \gset
select pg_temp.servidor();
select ok((select alerta_com is null from freela_pagamentos where chave = 'g8') and not exists (select 1 from freela_pagamentos where chave = 'h2'), 'tirar o registro tira o alerta dele');
select pg_temp.como('00000000-0000-0000-0000-0000000e1002', 'aal2');
select public.freela_grupo_desfazer_pagamento(pg_temp.pag('h3')) as r \gset
select public.freela_grupo_registrar_direto('org-fg-loja', pg_temp.freela('p3'), '2026-12-30', 70, 'forcepay', '[]'::jsonb) as r \gset
select public.freela_grupo_resolver_alerta(pg_temp.pag('g8')) as r \gset
select public.freela_grupo_desfazer_pagamento(pg_temp.pag('h2')) as r \gset
select public.freela_grupo_registrar_direto('org-fg-loja', pg_temp.freela('p3'), '2026-12-30', 70, 'forcepay', '[]'::jsonb) as r \gset
select pg_temp.servidor();
select ok((select alerta_aberto from freela_pagamentos where chave = 'g8'), 'registro novo com número reaproveitado não herda o resolvido');
select is((select count(*)::int from logs_auditoria where acao = 'freela_grupo_desfazer' and dados_antigos ->> 'chave' = 'h2' and (dados_antigos ->> 'pix')::numeric = 50 and user_id = '00000000-0000-0000-0000-0000000e1002'), 1, 'e a auditoria guarda quem tirou e o valor de antes');

select is((select estado from freela_checkins where id = pg_temp.diaria('p1', '2027-01-08')), 'conferido', 'diária do Nelson conferida');
select public.freela_grupo_receber('org-fg-loja', pg_temp.foto(jsonb_build_object('diarias', '[{"pessoa":"p1","dia":"2027-01-08","valor":22000,"marcada_paga":true,"duvida":false}]'::jsonb)));
select is((select estado || ' ' || valor_informado || ' ' || grupo_mudou from freela_checkins where id = pg_temp.diaria('p1', '2027-01-08')), 'pendente 220.00 true', 'corrigida no grupo volta para conferir com o valor novo');
select public.freela_grupo_receber('org-fg-loja', pg_temp.foto(jsonb_build_object('diarias', '[{"pessoa":"p1","dia":"2027-01-08","valor":22000,"marcada_paga":true,"sem_prova":16000,"talvez_paga":false,"duvida":true}]'::jsonb)));
select is((select sem_prova || ' ' || talvez_paga from freela_checkins where id = pg_temp.diaria('p1', '2027-01-08')), '160.00 false', 'PG sem comprovante guarda quanto falta dizer o meio');
select pg_temp.como('00000000-0000-0000-0000-0000000e1002', 'aal2');
select is(public.freela_grupo_registrar_direto('org-fg-loja', pg_temp.freela('p1'), '2026-12-31', 20, 'forcepay', '[{"dia":"2027-01-08","valor":20}]'::jsonb), 'dias_invalidos', 'e não aceita pagamento direto por cima');
select pg_temp.servidor();
select is((select estado || ' ' || motivo_recusa from freela_checkins where id = pg_temp.diaria('p2', '2027-01-08')), 'recusado tirada no grupo', 'e a que o grupo tirou sai da conta');
select public.freela_grupo_receber('org-fg-loja', pg_temp.foto());
select is((select estado from freela_checkins where id = pg_temp.diaria('p2', '2027-01-08')), 'pendente', 'se voltar, volta para conferir');

select public.freela_grupo_receber('org-fg-loja', pg_temp.foto(jsonb_build_object('juntadas', '[{"de":"p3","para":"p1"}]'::jsonb)));
select is((select freelancer_id from freela_pagamentos where chave = 'h2'), pg_temp.freela('p1'), 'o registro direto acompanha a pessoa certa');

-- Datas longe de hoje, para valer em qualquer dia: 90 dias atrás, quitado e conferido, e ontem.
insert into freela_checkins (unidade_id, freelancer_id, dia, entrada_em, origem, valor_informado, estado, valor, conferido_por, conferido_em)
  select 'org-fg-loja', pg_temp.freela('p1'), public.freela_hoje() - n, now(), 'grupo', 100, 'conferido', 100, '00000000-0000-0000-0000-0000000e1002', now() from unnest(array[90, 91, 1]) n;
insert into freela_pagamentos (unidade_id, chave, freelancer_id, dia, data, tipo, pix, pagador, estado, conferido_por, conferido_em, diarias)
  select 'org-fg-loja', 'g99', pg_temp.freela('p1'), public.freela_hoje() - 90, public.freela_hoje() - 90, 'freela', 100, 'luciane', 'conferido', '00000000-0000-0000-0000-0000000e1002', now(),
    jsonb_build_array(jsonb_build_object('dia', public.freela_hoje() - 90, 'meio', 'pix', 'valor', 100));
select pg_temp.como('00000000-0000-0000-0000-0000000e1001');
select is((select array_agg(public.freela_hoje() - dia order by dia desc) from freela_checkins where dia in (public.freela_hoje() - 90, public.freela_hoje() - 91, public.freela_hoje() - 1)), array[1, 91], 'a gestão lê os últimos dias e o antigo com diária em aberto, não o quitado');
select ok(not public.freela_grupo_dia_com_nomes('org-fg-loja', public.freela_hoje() - 90), 'e a tela daquele dia não mostra nomes');
select is((select count(*)::int from freela_pagamentos), 0, 'pagamentos, nunca direto');
select pg_temp.como('00000000-0000-0000-0000-0000000e1002', 'aal2');
select ok(not public.freela_grupo_dia_com_nomes('org-fg-loja', public.freela_hoje() - 90), 'outro master também não vê o dia quitado');
select pg_temp.servidor();
insert into fin_acesso_titulares (user_id) values ('00000000-0000-0000-0000-0000000e1002');
select pg_temp.como('00000000-0000-0000-0000-0000000e1002', 'aal2');
select ok(public.freela_grupo_dia_com_nomes('org-fg-loja', public.freela_hoje() - 90) and (select count(*) > 0 from freela_pagamentos), 'Vinícius vê tudo');
select pg_temp.servidor();

select * from finish();
rollback;
