-- Pagamento que já está registrado casa sozinho (Vinícius, 15/12/2026, caso Betones).
-- Comprovante + extrato do mesmo Pix = um lançamento só; dois iguais no extrato com um registrado = um casa e
-- o outro fica para revisar; dois pagamentos de verdade continuam possíveis. Fixtures isoladas, sem dado real.
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

-- ── Fixture ────────────────────────────────────────────────────────────────
-- Esta suíte testa a matriz por papel (Gestão/Operacional/master). A restrição
-- "Financeiro só para Vinícius" (20260930092000) fica desligada aqui e tem a
-- sua própria suíte em `financeiro_acesso_exclusivo.sql`.
update fin_acesso_exclusivo set ativo = false where id;
insert into auth.users (id, email, encrypted_password, email_confirmed_at, aud, role) values
  ('00000000-0000-0000-0000-00000000c0a1', 'gestor.a@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000c0b1', 'oper.b@teste.local', 'x', now(), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000c0f1', 'master@teste.local', 'x', now(), 'authenticated', 'authenticated');

insert into organizacoes (id, nome, tipo_cliente, ativo) values
  ('org-conc-a', 'Org A', 'saas', true), ('org-conc-b', 'Org B', 'saas', true);
insert into unidades (id, organizacao_id, nome, fonte_dados_estoque, ativo,
  financeiro_gerencial_habilitado, conciliacao_habilitada) values
  ('uni-conc-a', 'org-conc-a', 'A', 'banco', true, true, true),
  ('uni-conc-b', 'org-conc-b', 'B', 'banco', true, true, true),
  ('uni-conc-c', 'org-conc-a', 'C sem flag', 'banco', true, true, false);
insert into vinculos (user_id, organizacao_id, unidade_id, role, status) values
  ('00000000-0000-0000-0000-00000000c0a1', 'org-conc-a', null, 'gestao', 'ativo'),
  ('00000000-0000-0000-0000-00000000c0b1', 'org-conc-b', 'uni-conc-b', 'operacional', 'ativo'),
  ('00000000-0000-0000-0000-00000000c0f1', 'org-conc-a', null, 'master', 'ativo');

select public.semear_categorias_financeiras('uni-conc-a');
insert into fin_contas_financeiras (id, unidade_id, nome, tipo) values
  ('00000000-0000-0000-0000-0000000ca001', 'uni-conc-a', 'Banco A1', 'banco'),
  ('00000000-0000-0000-0000-0000000ca002', 'uni-conc-a', 'Banco A2', 'banco'),
  ('00000000-0000-0000-0000-0000000cb001', 'uni-conc-b', 'Banco B1', 'banco'),
  ('00000000-0000-0000-0000-0000000cc001', 'uni-conc-c', 'Banco C1', 'banco');
insert into fin_conciliacao_segredos (chave, versao, valor) values
  ('atestado_ingestao', 1, 'segredo-de-teste-0123456789abcdef0123456789abcdef'),
  ('relatorio_ia', 1, encode(extensions.digest('token-do-relatorio-0123456789abcdef', 'sha256'), 'hex'));

-- Bemdita Carnes: despesa com parcela de R$ 2.000 em 29/09 (adendo).
insert into fin_lancamentos (id, unidade_id, tipo, categoria_id, descricao, data_competencia, criado_por)
select '00000000-0000-0000-0000-0000000cd001', 'uni-conc-a', 'despesa', c.id, 'Bemdita Carnes', '2026-09-01',
       '00000000-0000-0000-0000-00000000c0a1'
from fin_categorias c where c.unidade_id = 'uni-conc-a' and c.codigo_sistema = 'cmc_compras_mercadorias';
insert into fin_parcelas (id, unidade_id, lancamento_id, numero, total_parcelas, valor, data_prevista) values
  ('00000000-0000-0000-0000-0000000cd101', 'uni-conc-a', '00000000-0000-0000-0000-0000000cd001', 1, 1, 2000, '2026-09-29');

create function pg_temp.assinar(p text) returns text language sql as $$
  select encode(extensions.hmac(convert_to(p, 'UTF8'),
    convert_to('segredo-de-teste-0123456789abcdef0123456789abcdef', 'UTF8'), 'sha256'), 'hex')
$$;
create function pg_temp.como(p_user text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
$$;
create function pg_temp.env_criar(p_sha text, p_conta text default '00000000-0000-0000-0000-0000000ca001',
  p_unidade text default 'uni-conc-a', p_user text default '00000000-0000-0000-0000-00000000c0a1',
  p_nonce uuid default null) returns text
language sql as $$
  select jsonb_build_object('op', 'criar_importacao', 'kv', 1, 'usuario', p_user, 'unidade', p_unidade,
    'conta', p_conta, 'tipo_documento', 'extrato', 'formato', 'ofx', 'nome', 'extrato.ofx', 'tamanho', 100,
    'sha256', p_sha, 'mime', 'application/x-ofx', 'quarentena_motivo', null,
    'nonce', coalesce(p_nonce, md5(p_sha || p_conta || p_unidade || p_user)::uuid))::text
$$;
-- Monta uma linha de movimento do payload.
create function pg_temp.mov(p_pos int, p_data text, p_dir text, p_cent text, p_desc text,
  p_id text default null, p_cat uuid default null) returns jsonb language sql as $$
  select jsonb_build_object('posicao', p_pos, 'tipo', 'movimento', 'data', p_data, 'direcao', p_dir,
    'valor_centavos', p_cent, 'descricao_original', p_desc, 'descricao_normalizada', lower(p_desc),
    'favorecido_normalizado', null, 'id_banco', p_id, 'natureza', p_dir, 'conferido', false,
    'sugestao', jsonb_build_object('categoria_id', p_cat,
      'confianca', case when p_cat is null then 'nenhuma' else 'baixa' end,
      'fonte', case when p_cat is null then 'sem_evidencia' else 'descricao' end,
      'motivo_codigo', 'teste', 'evidencias', '{}'::jsonb))
$$;
create function pg_temp.env_resultado(p_imp uuid, p_tent int, p_nonce uuid, p_linhas jsonb,
  p_user text default '00000000-0000-0000-0000-00000000c0a1') returns text language sql as $$
  select jsonb_build_object('op', 'registrar_resultado', 'kv', 1, 'usuario', p_user, 'importacao', p_imp,
    'tentativa', p_tent, 'nonce', p_nonce, 'versao_parser', 'ofx-1', 'versao_motor', 'motor-1',
    'fonte_extracao', 'deterministica', 'conferencia_aritmetica', 'nao_verificavel',
    'periodo_inicio', null, 'periodo_fim', null, 'erro_global', null, 'linhas', p_linhas)::text
$$;
-- Cria importação, simula o upload no caminho exato e inicia o processamento.
create function pg_temp.preparar(p_sha text, p_conta text default '00000000-0000-0000-0000-0000000ca001')
returns jsonb language plpgsql as $$
declare v_env text; v_cri jsonb; v_ini jsonb; v_env2 text;
begin
  v_env := pg_temp.env_criar(p_sha, p_conta);
  v_cri := public.fin_conciliacao_criar_importacao(v_env, pg_temp.assinar(v_env));
  insert into storage.objects (bucket_id, name) values ('fin-conciliacao', v_cri->>'caminho');
  v_env2 := jsonb_build_object('op', 'iniciar_processamento', 'kv', 1,
    'usuario', '00000000-0000-0000-0000-00000000c0a1', 'importacao', v_cri->>'id', 'sha256', p_sha)::text;
  v_ini := public.fin_conciliacao_iniciar_processamento(v_env2, pg_temp.assinar(v_env2));
  return v_cri || v_ini;
end $$;
create table pg_temp.ctx (chave text primary key, valor jsonb);
grant all on pg_temp.ctx to authenticated;


-- Linha de extrato ou comprovante: um arquivo com N saídas. p_nomes: uma descrição por linha.
create function pg_temp.arquivo(p_sha text, p_tipo text, p_data text, p_cent text, p_nomes text[]) returns jsonb
language plpgsql as $$
declare v_env text; v_cri jsonb; v_ini jsonb; v_l jsonb := '[]'; i int;
begin
  v_env := (pg_temp.env_criar(p_sha)::jsonb || jsonb_build_object('tipo_documento', p_tipo))::text;
  v_cri := public.fin_conciliacao_criar_importacao(v_env, pg_temp.assinar(v_env));
  insert into storage.objects (bucket_id, name) values ('fin-conciliacao', v_cri->>'caminho');
  v_env := jsonb_build_object('op', 'iniciar_processamento', 'kv', 1, 'usuario', '00000000-0000-0000-0000-00000000c0a1',
    'importacao', v_cri->>'id', 'sha256', p_sha)::text;
  v_ini := public.fin_conciliacao_iniciar_processamento(v_env, pg_temp.assinar(v_env));
  for i in 1 .. cardinality(p_nomes) loop
    v_l := v_l || pg_temp.mov(i - 1, p_data, 'saida', p_cent, p_nomes[i]);
  end loop;
  v_env := pg_temp.env_resultado((v_cri->>'id')::uuid, (v_ini->>'tentativa')::int, (v_ini->>'nonce')::uuid, v_l);
  return public.fin_conciliacao_registrar_resultado(v_env, pg_temp.assinar(v_env)) || jsonb_build_object('id', v_cri->>'id');
end $$;
create function pg_temp.op(p_op text, p_corpo jsonb) returns jsonb language plpgsql as $$
declare v_env text := (p_corpo || jsonb_build_object('op', p_op, 'kv', 1, 'usuario', '00000000-0000-0000-0000-00000000c0a1',
  'unidade', 'uni-conc-a'))::text;
begin
  if p_op = 'decidir' then return public.fin_conciliacao_decidir(v_env, pg_temp.assinar(v_env)); end if;
  if p_op = 'desfazer' then return public.fin_conciliacao_desfazer(v_env, pg_temp.assinar(v_env)); end if;
  return public.fin_conciliacao_descartar_importacao(v_env, pg_temp.assinar(v_env));
end $$;
create function pg_temp.transferir(p_mov uuid, p_extra jsonb default '{}') returns jsonb language sql as $$
  select pg_temp.op('decidir', jsonb_build_object('chave', 'req-' || gen_random_uuid(), 'itens', jsonb_build_array(
    jsonb_build_object('movimento_id', p_mov, 'acao', 'transferencia', 'conta_contraparte_id', '00000000-0000-0000-0000-0000000ca002') || p_extra)))
$$;
create function pg_temp.linha(p_nome text, p_cent int default null) returns uuid language sql as $$
  select id from fin_movimentos_importados where descricao_original = p_nome and unidade_id = 'uni-conc-a'
    and (p_cent is null or valor = p_cent / 100.0) order by criado_em, id limit 1
$$;
create function pg_temp.estados(p_imp jsonb) returns text language sql as $$
  select string_agg(estado || coalesce(':' || motivo_revisao, ''), ',' order by estado, motivo_revisao)
    from fin_movimentos_importados where importacao_origem_id = (p_imp->>'id')::uuid
$$;
create function pg_temp.transferencias(p_valor numeric) returns int language sql as $$
  select count(*)::int from fin_transferencias where unidade_id = 'uni-conc-a' and valor = p_valor and cancelada_em is null
$$;
-- Pagamento de R$ 333,00 lançado à mão em 10/12, sem extrato.
insert into fin_lancamentos (id, unidade_id, tipo, categoria_id, descricao, data_competencia, criado_por)
select '00000000-0000-0000-0000-0000000cd009', 'uni-conc-a', 'despesa', c.id, 'Gás da Esquina', '2026-12-10',
       '00000000-0000-0000-0000-00000000c0a1'
from fin_categorias c where c.unidade_id = 'uni-conc-a' and c.codigo_sistema = 'cmc_compras_mercadorias';
insert into fin_parcelas (id, unidade_id, lancamento_id, numero, total_parcelas, valor, data_prevista) values
  ('00000000-0000-0000-0000-0000000cd109', 'uni-conc-a', '00000000-0000-0000-0000-0000000cd009', 1, 1, 333, '2026-12-10');
insert into fin_baixas (id, unidade_id, parcela_id, tipo, conta_financeira_id, valor, data, criado_por) values
  ('00000000-0000-0000-0000-0000000cd209', 'uni-conc-a', '00000000-0000-0000-0000-0000000cd109', 'baixa',
   '00000000-0000-0000-0000-0000000ca001', 333, '2026-12-10', '00000000-0000-0000-0000-00000000c0a1');

select ok(not has_function_privilege('authenticated', 'public.fin_conciliacao_casar_registrados(uuid,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.fin_conciliacao_iguais_tratados(uuid,boolean)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.fin_conciliacao_pagamentos_registrados(uuid,text,numeric,date,date)', 'EXECUTE'),
  'funções internas não são chamáveis pela API');

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-00000000c0a1');

-- 1. Comprovante conciliado, depois chega o extrato: casa sozinho, uma transferência só.
insert into ctx values ('r1', pg_temp.arquivo(repeat('a1', 32), 'comprovante', '2026-12-10', '170000', array['Comprovante Pix Inter']));
select pg_temp.transferir(pg_temp.linha('Comprovante Pix Inter'));
insert into ctx values ('e1', pg_temp.arquivo(repeat('a2', 32), 'extrato', '2026-12-10', '170000', array['Pix enviado Inter']));
select is((select valor->>'casados' from ctx where chave = 'e1'), '1', 'a importação diz que casou 1');
select is(pg_temp.estados((select valor from ctx where chave = 'e1')), 'mesclado', 'linha do extrato fica ligada ao comprovante');
select is(pg_temp.transferencias(1700), 1, 'comprovante e extrato do mesmo Pix = uma transferência');
select ok((select automatica and acao = 'mesmo_pagamento' and movimento_igual_id = pg_temp.linha('Comprovante Pix Inter')
  from fin_conciliacao_decisoes where movimento_id = pg_temp.linha('Pix enviado Inter')), 'decisão automática aponta o pagamento certo');

-- 2. Desfeito por uma pessoa: não casa de novo sozinho, e lançar de novo exige dizer que são dois.
select pg_temp.op('desfazer', jsonb_build_object('motivo', 'teste', 'decisao_id',
  (select id from fin_conciliacao_decisoes where movimento_id = pg_temp.linha('Pix enviado Inter'))));
select throws_ok($$select pg_temp.transferir(pg_temp.linha('Pix enviado Inter'))$$, 'P0001',
  'Item 1: Pagamento igual ja conciliado', 'segunda transferência igual é recusada');
select is(pg_temp.transferencias(1700), 1, 'nada foi criado na recusa');
select ok((select igual and bloqueio is null and tipo = 'movimento' and detalhe like 'Transferência de Banco A1 para Banco A2'
  from fin_conciliacao_pagamentos_registrados(pg_temp.linha('Pix enviado Inter')) limit 1), 'aba mostra o já ligado, primeiro da lista');
select lives_ok($$select pg_temp.op('decidir', jsonb_build_object('chave', 'req-mesmo-01', 'itens', jsonb_build_array(jsonb_build_object(
  'movimento_id', pg_temp.linha('Pix enviado Inter'), 'acao', 'mesmo_pagamento', 'movimento_igual_id', pg_temp.linha('Comprovante Pix Inter')))))$$,
  'pessoa marca que é o mesmo pagamento');
select is(pg_temp.transferencias(1700), 1, 'segue uma transferência');

-- 3. Extrato com dois iguais e só um registrado: um casa, o outro fica para revisar e vira pagamento próprio.
insert into ctx values ('r3', pg_temp.arquivo(repeat('b1', 32), 'comprovante', '2026-12-11', '50000', array['Comprovante 500']));
select pg_temp.transferir(pg_temp.linha('Comprovante 500'));
insert into ctx values ('e3', pg_temp.arquivo(repeat('b2', 32), 'extrato', '2026-12-11', '50000', array['Pix 500', 'Pix 500']));
-- Qual das duas linhas casa depende do id sorteado; por isso o motivo da que sobra pode ser um ou outro.
select matches(pg_temp.estados((select valor from ctx where chave = 'e3')), '^mesclado,revisar:(pagamento_igual_no_dia|possivel_duplicidade)$',
  'um casa e o outro fica para revisar');
select lives_ok($$select pg_temp.transferir((select id from fin_movimentos_importados where descricao_original = 'Pix 500' and estado = 'revisar'))$$,
  'o segundo, que o banco mostrou a mais, é lançado sem trava');
select is(pg_temp.transferencias(500), 2, 'dois pagamentos de verdade = duas transferências');

-- 4. Os dois arquivos na fila: conciliar um casa o outro.
insert into ctx values ('e4', pg_temp.arquivo(repeat('c1', 32), 'extrato', '2026-12-12', '70000', array['Pix 700']));
insert into ctx values ('r4', pg_temp.arquivo(repeat('c2', 32), 'comprovante', '2026-12-12', '70000', array['Comprovante 700']));
select is(pg_temp.estados((select valor from ctx where chave = 'r4')), 'revisar:possivel_duplicidade', 'com nada conciliado, nada casa sozinho');
select throws_ok($$select pg_temp.op('decidir', jsonb_build_object('chave', 'req-lote-0001', 'itens', (select jsonb_agg(jsonb_build_object(
  'movimento_id', id, 'acao', 'transferencia', 'conta_contraparte_id', '00000000-0000-0000-0000-0000000ca002'))
  from fin_movimentos_importados where valor = 700 and unidade_id = 'uni-conc-a')))$$, 'P0001', 'Item 2: Pagamento igual ja conciliado',
  'as duas linhas no mesmo lote não viram duas transferências');
select pg_temp.transferir(pg_temp.linha('Comprovante 700'));
select is(pg_temp.estados((select valor from ctx where chave = 'e4')), 'mesclado', 'a linha do extrato casa quando o comprovante é conciliado');
select is(pg_temp.transferencias(700), 1, 'uma transferência só');

-- 5. Dois comprovantes iguais podem ser dois Pix: nunca casam sozinhos; a pessoa diz que são dois.
insert into ctx values ('r5a', pg_temp.arquivo(repeat('d1', 32), 'comprovante', '2026-12-13', '90000', array['Comprovante 900 A']));
select pg_temp.transferir(pg_temp.linha('Comprovante 900 A'));
insert into ctx values ('r5b', pg_temp.arquivo(repeat('d2', 32), 'comprovante', '2026-12-13', '90000', array['Comprovante 900 B']));
select is(pg_temp.estados((select valor from ctx where chave = 'r5b')), 'revisar:possivel_duplicidade', 'segundo comprovante fica para a pessoa');
select lives_ok($$select pg_temp.transferir(pg_temp.linha('Comprovante 900 B'), '{"pagamento_distinto": true}')$$,
  'dizendo que são dois pagamentos, lança');
insert into ctx values ('e5', pg_temp.arquivo(repeat('d3', 32), 'extrato', '2026-12-13', '90000', array['Pix 900', 'Pix 900']));
select is(pg_temp.estados((select valor from ctx where chave = 'e5')), 'mesclado,mesclado', 'o extrato com os dois casa os dois');
select is((select count(distinct movimento_igual_id)::int from fin_conciliacao_decisoes d join fin_movimentos_importados m on m.id = d.movimento_id
  where m.descricao_original = 'Pix 900' and d.situacao = 'ativa'), 2, 'cada linha com um pagamento diferente');
select is(pg_temp.transferencias(900), 2, 'continuam duas transferências');

-- 6. Nomes diferentes e só um registrado: não adivinha.
insert into ctx values ('r6', pg_temp.arquivo(repeat('e1', 32), 'comprovante', '2026-12-14', '25000', array['Comprovante João']));
select pg_temp.transferir(pg_temp.linha('Comprovante João'));
insert into ctx values ('e6', pg_temp.arquivo(repeat('e2', 32), 'extrato', '2026-12-14', '25000', array['Pix Maria', 'Pix João']));
select is((select valor->>'casados' from ctx where chave = 'e6'), '0', 'sem saber qual das duas é, fica para a pessoa');

-- 7. Pagamento lançado à mão com tudo igual casa sozinho; busca encontra fora dos 5 dias.
insert into ctx values ('e7a', pg_temp.arquivo(repeat('f3', 32), 'extrato', '2026-12-28', '33300', array['Boleto outro dia']));
select is((select count(*)::int from fin_conciliacao_pagamentos_registrados(pg_temp.linha('Boleto outro dia'))), 0, 'sem busca, só até 5 dias');
select is((select string_agg(descricao, ',') from fin_conciliacao_pagamentos_registrados(pg_temp.linha('Boleto outro dia'), 'gas da')),
  'Gás da Esquina', 'busca por nome acha fora dos 5 dias e ignora acento');
select is((select string_agg(descricao, ',') from fin_conciliacao_pagamentos_registrados(pg_temp.linha('Boleto outro dia'), null, 333, '2026-12-10', '2026-12-10')),
  'Gás da Esquina', 'busca por valor e data');
insert into ctx values ('e7', pg_temp.arquivo(repeat('f1', 32), 'extrato', '2026-12-10', '33300', array['Boleto gás']));
select is((select acao || ':' || automatica from fin_conciliacao_decisoes where movimento_id = pg_temp.linha('Boleto gás')),
  'vincular_baixas:true', 'extrato liga sozinho à baixa lançada à mão');
select is((select count(*)::int from fin_baixas where valor = 333), 1, 'nenhuma baixa nova');

-- 8. Arquivo repetido que só casou pode ser descartado; o pagamento conciliado fica.
insert into ctx values ('e8', pg_temp.arquivo(repeat('f2', 32), 'extrato', '2026-12-12', '70000', array['Pix 700']));
select is(pg_temp.estados((select valor from ctx where chave = 'e8')), 'mesclado', 'extrato repetido casa com o mesmo pagamento');
select lives_ok($$select pg_temp.op('descartar_importacao', jsonb_build_object('importacao', (select valor->>'id' from ctx where chave = 'e8'),
  'motivo', 'arquivo_repetido'))$$, 'arquivo repetido continua descartável');
select is(pg_temp.transferencias(700), 1, 'descartar não mexe na transferência');

-- 9. Escolha errada é recusada e outra unidade não lê nada.
select throws_ok($$select pg_temp.op('decidir', jsonb_build_object('chave', 'req-mesmo-02', 'itens', jsonb_build_array(jsonb_build_object(
  'movimento_id', pg_temp.linha('Boleto outro dia'), 'acao', 'mesmo_pagamento', 'movimento_igual_id', pg_temp.linha('Comprovante 700')))))$$,
  '23514', 'Item 1: Pagamento escolhido nao corresponde', 'valor diferente é recusado');
insert into ctx values ('alvo', to_jsonb(pg_temp.linha('Boleto outro dia')));
select pg_temp.como('00000000-0000-0000-0000-00000000c0b1');
select throws_ok($$select * from fin_conciliacao_pagamentos_registrados((select (valor #>> '{}')::uuid from ctx where chave = 'alvo'))$$,
  '42501', null, 'outra unidade não busca pagamentos');

select * from finish();
rollback;
