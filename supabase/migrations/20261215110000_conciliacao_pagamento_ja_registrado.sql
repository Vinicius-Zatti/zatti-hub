-- Conciliação: pagamento que já está registrado casa sozinho (Vinícius, 15/12/2026, caso Betones).
--
-- Regra dele, para todos os clientes: um pagamento no extrato e um já conciliado com a mesma conta, data e
-- valor são o MESMO pagamento. Só há dois quando o extrato traz dois iguais e só um estava registrado.
-- O que acontecia: comprovante e extrato viravam duas linhas e cada uma podia gerar a sua transferência.
--
-- 1. Ação nova 'mesmo_pagamento': liga a linha ao movimento já conciliado (estado 'mesclado'), sem lançar nada.
-- 2. fin_conciliacao_casar_registrados: faz isso sozinha na importação e quando a outra linha é conciliada.
--    Dois comprovantes iguais nunca casam sozinhos (podem ser dois Pix); dois pagamentos no mesmo arquivo
--    nunca viram um só. Sem certeza de qual é qual, fica para a pessoa.
-- 3. Lançar de novo o que já está conciliado é recusado, salvo com 'pagamento_distinto'.
-- 4. fin_conciliacao_pagamentos_registrados: busca por nome, valor e data, incluindo os já ligados.
-- Não muda nenhum dado existente. As quatro funções refeitas são as em vigor mais os trechos de 15/12/2026.
begin;

alter table public.fin_conciliacao_decisoes
  add column if not exists movimento_igual_id uuid,
  add column if not exists automatica boolean not null default false;
alter table public.fin_conciliacao_decisoes
  drop constraint if exists fin_conciliacao_decisoes_acao_check,
  add constraint fin_conciliacao_decisoes_acao_check check (acao in ('baixar_parcelas', 'vincular_baixas',
    'criar_documento', 'transferencia', 'ignorar', 'mesmo_pagamento')),
  drop constraint if exists fin_conciliacao_decisoes_igual_fkey,
  add constraint fin_conciliacao_decisoes_igual_fkey foreign key (unidade_id, movimento_igual_id)
    references public.fin_movimentos_importados(unidade_id, id),
  drop constraint if exists fin_conciliacao_decisoes_igual_coerente,
  add constraint fin_conciliacao_decisoes_igual_coerente check (
    (acao = 'mesmo_pagamento' or movimento_igual_id is null)
    and (acao <> 'mesmo_pagamento' or movimento_igual_id is not null or situacao = 'desfeita'));
create index if not exists fin_conciliacao_decisoes_igual
  on public.fin_conciliacao_decisoes (movimento_igual_id) where movimento_igual_id is not null;

alter table public.fin_classificacoes drop constraint if exists fin_classificacoes_decisao_coerente;
alter table public.fin_classificacoes
  add constraint fin_classificacoes_decisao_coerente check (
    (decisao is null) = (decidido_por is null) and (decisao is null) = (decidido_em is null)
    and (decisao is null or decisao in ('baixar_parcelas', 'vincular_baixas', 'criar_documento', 'transferencia',
      'ignorar', 'mesmo_pagamento'))
    and (modo_aprendizado is null or modo_aprendizado in ('aprender', 'so_este'))
    and (categoria_final_id is null or decisao is not null)
  );

-- ── Movimentos já conciliados iguais a este e ainda não usados por outra linha do mesmo arquivo ──
-- A impressão digital fraca é conta + data + direção + valor. Com código do banco nos dois, o banco já disse
-- que são transações diferentes.
create or replace function public.fin_conciliacao_iguais_tratados(p_movimento uuid, p_automatico boolean)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id
    from public.fin_movimentos_importados m
    join public.fin_importacoes mi on mi.id = m.importacao_origem_id
    join public.fin_movimentos_importados c on c.unidade_id = m.unidade_id
      and c.conta_financeira_id = m.conta_financeira_id and c.fingerprint_fraco = m.fingerprint_fraco
      and c.importacao_origem_id <> m.importacao_origem_id
    join public.fin_importacoes ci on ci.id = c.importacao_origem_id
   where m.id = p_movimento
     and c.estado in ('conciliado', 'transferencia')
     and not (m.id_banco is not null and c.id_banco is not null)
     and not (p_automatico and mi.tipo_documento = 'comprovante' and ci.tipo_documento = 'comprovante')
     and not exists (
       select 1 from public.fin_conciliacao_decisoes d
         join public.fin_movimentos_importados o on o.id = d.movimento_id
         join public.fin_importacoes oi on oi.id = o.importacao_origem_id
        where d.movimento_igual_id = c.id and d.situacao = 'ativa' and o.id <> m.id
          and (o.importacao_origem_id = m.importacao_origem_id
            or (p_automatico and mi.tipo_documento = 'comprovante' and oi.tipo_documento = 'comprovante')))
   order by (c.fingerprint_forte = m.fingerprint_forte) desc, c.criado_em, c.id;
$$;
revoke all on function public.fin_conciliacao_iguais_tratados(uuid, boolean) from public, anon, authenticated;

-- ── Aplicar um item (20261011152000 + mesmo_pagamento e a trava do pagamento igual) ──
create or replace function public.fin_conciliacao_aplicar_item(p_unidade text, p_chave text, p_item jsonb)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_mov public.fin_movimentos_importados;
  v_acao text := p_item->>'acao';
  v_tipo text;
  v_mov_cent bigint;
  v_soma bigint := 0;
  v_dif bigint;
  v_dec uuid;
  v_doc uuid;
  v_transf uuid;
  v_el jsonb;
  v_parc record;
  v_baixa uuid;
  v_cent bigint;
  v_estado text;
  v_ajuste jsonb := p_item->'ajuste';
  v_ajuste_lanc uuid;
  v_ajuste_baixa uuid;
  v_aprender boolean := coalesce((p_item->>'aprender')::boolean, false);
  v_regra uuid;
  v_efeito text;
  v_categoria_final uuid := nullif(p_item->>'categoria_aprendida', '')::uuid;
  v_outra_conta uuid;
  v_par public.fin_movimentos_importados;
  v_igual uuid := case when p_item->>'acao' = 'mesmo_pagamento' then nullif(p_item->>'movimento_igual_id', '')::uuid end;
begin
  select * into v_mov from public.fin_movimentos_importados
    where unidade_id = p_unidade and id = (p_item->>'movimento_id')::uuid
    for update;
  if not found then
    raise exception 'Movimento invalido' using errcode = '42501';
  end if;
  if v_mov.estado not in ('pendente', 'revisar') then
    raise exception 'Movimento ja tratado' using errcode = 'P0001';
  end if;
  -- 15/12/2026: movimento igual a outro já conciliado (mesma conta, data, direção e valor, vindo de outro
  -- arquivo) não lança de novo sem a pessoa dizer que são dois pagamentos de verdade.
  if (v_acao in ('baixar_parcelas', 'criar_documento') or (v_acao = 'transferencia' and not (p_item ? 'transferencia_id')))
     and not coalesce((p_item->>'pagamento_distinto')::boolean, false)
     and exists (select 1 from public.fin_conciliacao_iguais_tratados(v_mov.id, false)) then
    raise exception 'Pagamento igual ja conciliado' using errcode = 'P0001';
  end if;
  v_tipo := case when v_mov.direcao = 'entrada' then 'receita' else 'despesa' end;
  v_mov_cent := round(v_mov.valor * 100)::bigint;

  insert into public.fin_conciliacao_decisoes (unidade_id, movimento_id, acao, motivo, modo_aprendizado,
    transferencia_id, movimento_igual_id, chave_requisicao, decidido_por)
  values (p_unidade, v_mov.id, v_acao, nullif(trim(p_item->>'motivo'), ''),
    case when v_aprender then 'aprender' else 'so_este' end,
    null, v_igual, p_chave, auth.uid())
  returning id into v_dec;

  if v_acao = 'baixar_parcelas' then
    for v_el in select * from jsonb_array_elements(p_item->'parcelas') loop
      v_cent := (v_el->>'valor')::bigint;
      if v_cent is null or v_cent <= 0 then
        raise exception 'Valor de parcela invalido' using errcode = '23514';
      end if;
      select pa.id, pa.valor, pa.status, l.tipo into v_parc
        from public.fin_parcelas pa
        join public.fin_lancamentos l on l.unidade_id = pa.unidade_id and l.id = pa.lancamento_id
        where pa.unidade_id = p_unidade and pa.id = (v_el->>'parcela_id')::uuid
        for update of pa;
      if not found then
        raise exception 'Parcela invalida' using errcode = '42501';
      end if;
      if v_parc.tipo <> v_tipo then
        raise exception 'Parcela de % nao concilia movimento de %', v_parc.tipo, v_mov.direcao using errcode = '23514';
      end if;
      insert into public.fin_baixas (unidade_id, parcela_id, tipo, conta_financeira_id, valor, data, observacao, criado_por)
      values (p_unidade, v_parc.id, 'baixa', v_mov.conta_financeira_id, v_cent / 100.0, v_mov.data, 'Conciliação', auth.uid())
      returning id into v_baixa;
      insert into public.fin_conciliacao_decisao_vinculos (unidade_id, decisao_id, papel, baixa_id, parcela_id)
      values (p_unidade, v_dec, 'principal', v_baixa, v_parc.id);
      v_soma := v_soma + v_cent;

      -- Quitar o restante como desconto obtido (só Gestão: o gatilho da parcela exige).
      if coalesce((v_el->>'quitar_restante')::boolean, false) then
        insert into public.fin_conciliacao_decisao_vinculos (unidade_id, decisao_id, papel, parcela_id, valor_anterior)
        values (p_unidade, v_dec, 'desconto', v_parc.id, v_parc.valor);
        update public.fin_parcelas set valor = public.saldo_baixado_parcela(v_parc.id) where id = v_parc.id;
      end if;
    end loop;
    if v_soma = 0 then
      raise exception 'Escolha pelo menos uma parcela' using errcode = '23514';
    end if;

    v_dif := v_mov_cent - v_soma;
    if v_dif <> 0 then
      if v_ajuste is null or (v_ajuste->>'valor')::bigint <> abs(v_dif) then
        raise exception 'Diferenca de % centavos sem ajuste correspondente', v_dif using errcode = '23514';
      end if;
      if v_mov.direcao = 'saida' and v_dif < 0 then
        raise exception 'Pagamento menor que as parcelas: use baixa parcial ou quite o restante como desconto' using errcode = '23514';
      end if;
      select a.lancamento_id, a.baixa_id into v_ajuste_lanc, v_ajuste_baixa
        from public.fin_conciliacao_lancar_ajuste(p_unidade, v_mov,
          case when v_mov.direcao = 'entrada' and v_dif > 0 then 'receita' else 'despesa' end,
          (v_ajuste->>'categoria_id')::uuid, abs(v_dif)) a;
      insert into public.fin_conciliacao_decisao_vinculos (unidade_id, decisao_id, papel, baixa_id, lancamento_id)
      values (p_unidade, v_dec, 'ajuste', v_ajuste_baixa, v_ajuste_lanc);
    elsif v_ajuste is not null then
      raise exception 'Ajuste informado sem diferenca' using errcode = '23514';
    end if;
    v_estado := 'conciliado';

  elsif v_acao = 'vincular_baixas' then
    for v_el in select * from jsonb_array_elements(p_item->'baixas') loop
      select b.id, b.valor, b.conta_financeira_id, b.tipo, l.tipo as tipo_lanc into v_parc
        from public.fin_baixas b
        join public.fin_parcelas pa on pa.id = b.parcela_id
        join public.fin_lancamentos l on l.unidade_id = pa.unidade_id and l.id = pa.lancamento_id
        where b.unidade_id = p_unidade and b.id = (v_el#>>'{}')::uuid
        for update of b;
      if not found or v_parc.tipo <> 'baixa' then
        raise exception 'Baixa invalida' using errcode = '42501';
      end if;
      if exists (select 1 from public.fin_baixas e where e.estorno_de_baixa_id = v_parc.id) then
        raise exception 'Baixa ja estornada' using errcode = '23514';
      end if;
      if v_parc.conta_financeira_id <> v_mov.conta_financeira_id or v_parc.tipo_lanc <> v_tipo then
        raise exception 'Baixa de outra conta ou de outro tipo' using errcode = '23514';
      end if;
      insert into public.fin_conciliacao_decisao_vinculos (unidade_id, decisao_id, papel, baixa_id)
      values (p_unidade, v_dec, 'vinculada', v_parc.id);
      v_soma := v_soma + round(v_parc.valor * 100)::bigint;
    end loop;
    if v_soma <> v_mov_cent then
      raise exception 'As baixas somam % centavos e o movimento %', v_soma, v_mov_cent using errcode = '23514';
    end if;
    v_estado := 'conciliado';

  elsif v_acao = 'criar_documento' then
    if (p_item->'documento'->>'tipo') is distinct from v_tipo then
      raise exception 'Documento de tipo diferente do movimento' using errcode = '23514';
    end if;
    v_doc := public.fin_documento_criar((p_item->'documento') || jsonb_build_object(
      'unidade', p_unidade, 'origem', 'conciliacao', 'conta_financeira_id', v_mov.conta_financeira_id,
      'vencimentos', jsonb_build_array(v_mov.data)));
    if (select round(total * 100)::bigint from public.fin_documentos where id = v_doc) <> v_mov_cent then
      raise exception 'Documento com total diferente do movimento' using errcode = '23514';
    end if;
    perform public.fin_documento_baixar(jsonb_build_object('unidade', p_unidade, 'documento_id', v_doc,
      'vencimento', 1, 'conta_financeira_id', v_mov.conta_financeira_id, 'data', v_mov.data,
      'valor', v_mov_cent, 'observacao', 'Conciliação', 'chave', 'conc-' || v_dec::text));
    insert into public.fin_conciliacao_decisao_vinculos (unidade_id, decisao_id, papel, baixa_id, parcela_id)
    select p_unidade, v_dec, 'principal', b.id, b.parcela_id
      from public.fin_baixas b
      join public.fin_parcelas pa on pa.id = b.parcela_id
      join public.fin_lancamentos l on l.unidade_id = pa.unidade_id and l.id = pa.lancamento_id
     where l.documento_id = v_doc and b.tipo = 'baixa';
    update public.fin_conciliacao_decisoes set documento_id = v_doc where id = v_dec;
    v_estado := 'conciliado';

  elsif v_acao = 'transferencia' then
    if p_item ? 'transferencia_id' then
      -- Segunda ponta de uma transferência que já existe.
      select id into v_transf from public.fin_transferencias t
        where t.unidade_id = p_unidade and t.id = (p_item->>'transferencia_id')::uuid and t.cancelada_em is null
          and round(t.valor * 100)::bigint = v_mov_cent
          and ((v_mov.direcao = 'saida' and t.conta_origem_id = v_mov.conta_financeira_id and t.movimento_origem_id is null)
            or (v_mov.direcao = 'entrada' and t.conta_destino_id = v_mov.conta_financeira_id and t.movimento_destino_id is null))
        for update;
      if not found then
        raise exception 'Transferencia nao corresponde a este movimento' using errcode = '23514';
      end if;
      update public.fin_transferencias set
        movimento_origem_id = case when v_mov.direcao = 'saida' then v_mov.id else movimento_origem_id end,
        movimento_destino_id = case when v_mov.direcao = 'entrada' then v_mov.id else movimento_destino_id end
        where id = v_transf;
    else
      v_outra_conta := (p_item->>'conta_contraparte_id')::uuid;
      if not exists (select 1 from public.fin_contas_financeiras c
                     where c.unidade_id = p_unidade and c.id = v_outra_conta and c.id <> v_mov.conta_financeira_id
                       and c.tipo <> 'cartao_credito') then
        raise exception 'Conta da outra ponta invalida' using errcode = '23514';
      end if;
      insert into public.fin_transferencias (unidade_id, conta_origem_id, conta_destino_id, valor, data, descricao,
        origem, movimento_origem_id, movimento_destino_id, criado_por)
      values (p_unidade,
        case when v_mov.direcao = 'saida' then v_mov.conta_financeira_id else v_outra_conta end,
        case when v_mov.direcao = 'saida' then v_outra_conta else v_mov.conta_financeira_id end,
        v_mov.valor, v_mov.data, left(v_mov.descricao_original, 200), 'conciliacao',
        case when v_mov.direcao = 'saida' then v_mov.id end,
        case when v_mov.direcao = 'entrada' then v_mov.id end,
        auth.uid())
      returning id into v_transf;
    end if;
    update public.fin_conciliacao_decisoes set transferencia_id = v_transf where id = v_dec;
    v_estado := 'transferencia';
    v_aprender := false;

  elsif v_acao = 'mesmo_pagamento' then
    -- O outro movimento já sustenta o lançamento: este só fica ligado a ele, sem lançar nada.
    select * into v_par from public.fin_movimentos_importados
      where unidade_id = p_unidade and id = v_igual for update;
    if not found or v_par.estado not in ('conciliado', 'transferencia')
       or v_par.conta_financeira_id <> v_mov.conta_financeira_id
       or v_par.direcao <> v_mov.direcao or v_par.valor <> v_mov.valor then
      raise exception 'Pagamento escolhido nao corresponde' using errcode = '23514';
    end if;
    if v_par.importacao_origem_id = v_mov.importacao_origem_id then
      raise exception 'Pagamento do mesmo arquivo' using errcode = '23514';
    end if;
    if exists (select 1 from public.fin_conciliacao_decisoes d
                 join public.fin_movimentos_importados o on o.id = d.movimento_id
                where d.movimento_igual_id = v_par.id and d.situacao = 'ativa' and d.id <> v_dec
                  and o.importacao_origem_id = v_mov.importacao_origem_id) then
      raise exception 'Pagamento ja usado por outra linha' using errcode = '23514';
    end if;
    v_estado := 'mesclado';
    v_aprender := false;

  elsif v_acao = 'ignorar' then
    if char_length(coalesce(trim(p_item->>'motivo'), '')) < 3 then
      raise exception 'Informe o motivo para ignorar' using errcode = '23514';
    end if;
    v_estado := 'ignorado';
    v_aprender := false;
  else
    raise exception 'Acao invalida' using errcode = '23514';
  end if;

  update public.fin_movimentos_importados set estado = v_estado, motivo_revisao = null where id = v_mov.id;

  if v_aprender and v_categoria_final is not null and char_length(coalesce(p_item->>'padrao', '')) >= 3 then
    select a.regra_id, a.efeito into v_regra, v_efeito
      from public.fin_conciliacao_aprender(p_unidade, p_item->>'padrao', v_mov.direcao, v_categoria_final,
        coalesce((p_item->>'versao_normalizacao')::int, 1)) a;
    update public.fin_conciliacao_decisoes set regra_id = v_regra, regra_efeito = v_efeito where id = v_dec;
  end if;

  update public.fin_classificacoes
    set decisao = v_acao, categoria_final_id = v_categoria_final,
        modo_aprendizado = case when v_aprender then 'aprender' else 'so_este' end,
        decidido_por = auth.uid(), decidido_em = now()
    where movimento_id = v_mov.id and situacao = 'vigente';

  return v_dec;
end;
$$;
revoke all on function public.fin_conciliacao_aplicar_item(text, text, jsonb) from public, anon, authenticated;

-- ── Casar sozinho ─────────────────────────────────────────────────────────
-- Na importação (p_fraco nulo) olha todas as linhas do arquivo e também as baixas lançadas à mão. Depois de
-- uma decisão, só as linhas daquela conta, data e valor. Linha que alguém já desfez nunca é casada de novo.
create or replace function public.fin_conciliacao_casar_registrados(p_importacao uuid, p_fraco text default null)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_mov record;
  v_igual uuid;
  v_passo integer;
  v_linhas integer;
  v_nomes integer;
  v_livres uuid[];
  v_dec uuid;
  v_total integer := 0;
  v_fracos text[] := '{}';
  v_unidade text;
begin
  select unidade_id into v_unidade from public.fin_importacoes where id = p_importacao;

  -- Passo 1: descrição igual. Passo 2: só conta, data e valor. Passo 3: baixa lançada à mão (só na importação).
  for v_passo in 1 .. (case when p_fraco is null then 3 else 2 end) loop
    for v_mov in
      select m.id, m.unidade_id, m.conta_financeira_id, m.data, m.direcao, m.valor, m.fingerprint_forte, m.fingerprint_fraco
        from public.fin_movimentos_importados m
       where m.importacao_origem_id = p_importacao
         and (m.estado = 'pendente' or (m.estado = 'revisar' and m.motivo_revisao in ('possivel_duplicidade', 'pagamento_igual_no_dia')))
         and (p_fraco is null or m.fingerprint_fraco = p_fraco)
         and not exists (select 1 from public.fin_conciliacao_decisoes d where d.movimento_id = m.id)
       order by m.data, m.id
    loop
      select count(*), count(distinct m.descricao_normalizada) into v_linhas, v_nomes
        from public.fin_movimentos_importados m
       where m.importacao_origem_id = p_importacao and m.fingerprint_fraco = v_mov.fingerprint_fraco
         and m.estado in ('pendente', 'revisar');
      select coalesce(array_agg(i), '{}') into v_livres
        from public.fin_conciliacao_iguais_tratados(v_mov.id, true) i;

      if v_passo in (1, 2) then
        if cardinality(v_livres) = 0 then continue; end if;
        if v_passo = 1 then
          select c.id into v_igual from public.fin_movimentos_importados c
            where c.id = any (v_livres) and c.fingerprint_forte = v_mov.fingerprint_forte
            order by c.criado_em, c.id limit 1;
          if v_igual is null then continue; end if;
        else
          -- Mais linhas do que registrados e com nomes diferentes: não dá para saber qual é. Fica para a pessoa.
          if v_linhas > cardinality(v_livres) and v_nomes > 1 then continue; end if;
          select c.id into v_igual from public.fin_movimentos_importados c
            where c.id = any (v_livres) order by c.criado_em, c.id limit 1;
        end if;
        v_dec := public.fin_conciliacao_aplicar_item(v_mov.unidade_id, 'auto-' || p_importacao::text,
          jsonb_build_object('movimento_id', v_mov.id, 'acao', 'mesmo_pagamento', 'movimento_igual_id', v_igual));
      else
        if cardinality(v_livres) > 0 then continue; end if;
        select coalesce(array_agg(b.id order by b.criado_em, b.id), '{}') into v_livres
          from public.fin_baixas b
          join public.fin_parcelas pa on pa.id = b.parcela_id
          join public.fin_lancamentos l on l.unidade_id = pa.unidade_id and l.id = pa.lancamento_id
         where b.unidade_id = v_mov.unidade_id and b.conta_financeira_id = v_mov.conta_financeira_id
           and b.tipo = 'baixa' and b.data = v_mov.data and b.valor = v_mov.valor
           and l.tipo = case when v_mov.direcao = 'entrada' then 'receita' else 'despesa' end
           and not exists (select 1 from public.fin_baixas e where e.estorno_de_baixa_id = b.id)
           and not exists (select 1 from public.fin_conciliacao_decisao_vinculos vi where vi.baixa_id = b.id and vi.ativo);
        if cardinality(v_livres) = 0 or v_linhas < cardinality(v_livres)
           or (v_linhas > cardinality(v_livres) and v_nomes > 1) then
          continue;
        end if;
        v_dec := public.fin_conciliacao_aplicar_item(v_mov.unidade_id, 'auto-' || p_importacao::text,
          jsonb_build_object('movimento_id', v_mov.id, 'acao', 'vincular_baixas', 'baixas', jsonb_build_array(v_livres[1])));
      end if;
      update public.fin_conciliacao_decisoes set automatica = true where id = v_dec;
      v_fracos := v_fracos || v_mov.fingerprint_fraco;
      v_total := v_total + 1;
    end loop;
  end loop;

  if v_total > 0 then
    -- O extrato trouxe mais um igual além do que já estava registrado: aparece como Revisar.
    update public.fin_movimentos_importados m
       set estado = 'revisar', motivo_revisao = 'pagamento_igual_no_dia'
     where m.importacao_origem_id = p_importacao and m.estado = 'pendente' and m.fingerprint_fraco = any (v_fracos)
       and not exists (select 1 from public.fin_conciliacao_decisoes d where d.movimento_id = m.id);
    perform public.fin_conciliacao_auditar(v_unidade, 'conciliacao_casada_sozinha', p_importacao,
      jsonb_build_object('quantidade', v_total));
  end if;
  return v_total;
end;
$$;
revoke all on function public.fin_conciliacao_casar_registrados(uuid, text) from public, anon, authenticated;

-- ── Decidir (20261011152000 + trava por conta e casamento da outra linha) ─
create or replace function public.fin_conciliacao_decidir(p_envelope text, p_atestado text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_env jsonb;
  v_unidade text;
  v_chave text;
  v_digest text;
  v_existente public.fin_conciliacao_requisicoes;
  v_itens jsonb;
  v_i int;
  v_ids uuid[] := '{}';
  v_resultado jsonb;
  v_conta uuid;
  v_par record;
begin
  v_env := public.fin_conciliacao_conferir_atestado(p_envelope, p_atestado, 'decidir');
  v_unidade := v_env->>'unidade';
  v_chave := v_env->>'chave';
  v_itens := v_env->'itens';
  if not public.usuario_pode_usar_conciliacao(v_unidade, null) then
    raise exception 'Sem acesso a Conciliacao desta unidade' using errcode = '42501';
  end if;
  if jsonb_typeof(v_itens) <> 'array' or jsonb_array_length(v_itens) < 1 or jsonb_array_length(v_itens) > 200 then
    raise exception 'Lote precisa ter de 1 a 200 itens' using errcode = '23514';
  end if;
  if v_chave is null or char_length(v_chave) < 8 then
    raise exception 'Chave da requisicao invalida' using errcode = '23514';
  end if;

  v_digest := encode(extensions.digest(convert_to(v_itens::text, 'UTF8'), 'sha256'), 'hex');
  perform pg_advisory_xact_lock(hashtextextended('fin_conc_req:' || v_unidade || ':' || v_chave, 0));
  select * into v_existente from public.fin_conciliacao_requisicoes where unidade_id = v_unidade and chave = v_chave;
  if found then
    if v_existente.digest <> v_digest then
      raise exception 'Chave da requisicao reutilizada com outro conteudo' using errcode = '23505';
    end if;
    return v_existente.resultado;
  end if;

  -- Uma conta de cada vez (mesma trava da importação): duas pessoas não lançam as duas linhas do mesmo pagamento.
  for v_conta in
    select distinct m.conta_financeira_id from public.fin_movimentos_importados m
     where m.unidade_id = v_unidade
       and m.id in (select (e->>'movimento_id')::uuid from jsonb_array_elements(v_itens) e)
     order by 1
  loop
    perform pg_advisory_xact_lock(hashtextextended('fin_conc_conta:' || v_conta::text, 0));
  end loop;

  -- Ordem estável de lock: movimentos por id.
  perform 1 from public.fin_movimentos_importados m
    where m.unidade_id = v_unidade
      and m.id in (select (e->>'movimento_id')::uuid from jsonb_array_elements(v_itens) e)
    order by m.id for update;

  for v_i in 0 .. jsonb_array_length(v_itens) - 1 loop
    begin
      v_ids := v_ids || public.fin_conciliacao_aplicar_item(v_unidade, v_chave, v_itens->v_i);
    exception when others then
      raise exception 'Item %: %', v_i + 1, sqlerrm using errcode = sqlstate;
    end;
  end loop;

  -- A outra linha do mesmo pagamento, ainda na fila e vinda de outro arquivo, casa com o que acabou de ser conciliado.
  for v_par in
    select distinct o.importacao_origem_id as importacao, o.fingerprint_fraco as fraco
      from public.fin_conciliacao_decisoes d
      join public.fin_movimentos_importados m on m.id = d.movimento_id and m.estado in ('conciliado', 'transferencia')
      join public.fin_movimentos_importados o on o.unidade_id = m.unidade_id
        and o.conta_financeira_id = m.conta_financeira_id and o.fingerprint_fraco = m.fingerprint_fraco
        and o.importacao_origem_id <> m.importacao_origem_id and o.estado in ('pendente', 'revisar')
     where d.id = any (v_ids)
     order by 1, 2
  loop
    perform public.fin_conciliacao_casar_registrados(v_par.importacao, v_par.fraco);
  end loop;

  v_resultado := jsonb_build_object('decisoes', to_jsonb(v_ids));
  insert into public.fin_conciliacao_requisicoes (unidade_id, chave, digest, resultado, criado_por)
  values (v_unidade, v_chave, v_digest, v_resultado, auth.uid());
  perform public.fin_conciliacao_auditar(v_unidade, 'conciliacao_decidida', v_ids[1],
    jsonb_build_object('chave', v_chave, 'itens', jsonb_array_length(v_itens)));
  return v_resultado;
end;
$$;
revoke all on function public.fin_conciliacao_decidir(text, text) from public, anon;
grant execute on function public.fin_conciliacao_decidir(text, text) to authenticated;

-- ── Registrar resultado (20260930090500 + casar sozinho no fim) ───────────
create or replace function public.fin_conciliacao_registrar_resultado(p_envelope text, p_atestado text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_env jsonb;
  v_imp public.fin_importacoes;
  v_digest text;
  v_linha jsonb;
  v_sug jsonb;
  v_pos integer;
  v_tipo text;
  v_data date;
  v_direcao text;
  v_valor numeric(14,2);
  v_desc_norm text;
  v_id_banco text;
  v_forte text;
  v_fraco text;
  v_existente record;
  v_candidato uuid;
  v_mov uuid;
  v_usados uuid[] := '{}';
  v_versao_identidade integer := 1;
  v_categoria record;
  v_erros jsonb := '[]'::jsonb;
  v_lidas integer := 0;
  v_novos integer := 0;
  v_mesmo integer := 0;
  v_dup integer := 0;
  v_conflito integer := 0;
  v_saldo integer := 0;
  v_erro integer := 0;
  v_sem_conf integer := 0;
  v_casados integer := 0;
  v_situacao text;
  v_motivo text;
  v_resultado jsonb;
begin
  v_env := public.fin_conciliacao_conferir_atestado(p_envelope, p_atestado, 'registrar_resultado');
  v_digest := encode(extensions.digest(convert_to(p_envelope, 'UTF8'), 'sha256'), 'hex');
  v_imp := public.fin_conciliacao_travar_tentativa(v_env);

  -- Repetição da mesma chamada depois de concluída devolve o mesmo resultado;
  -- qualquer outra coisa fora da tentativa corrente é recusada.
  if v_imp.situacao in ('concluida', 'parcial', 'falhou') and v_imp.resultado_digest = v_digest then
    return jsonb_build_object('situacao', v_imp.situacao, 'repetido', true,
      'movimentos_novos', v_imp.movimentos_novos, 'possiveis_duplicidades', v_imp.possiveis_duplicidades,
      'mesmo_identificador', v_imp.mesmo_identificador, 'conflitos_identificador', v_imp.conflitos_identificador,
      'linhas_com_erro', v_imp.linhas_com_erro, 'linhas_saldo', v_imp.linhas_saldo);
  end if;
  if v_imp.situacao <> 'processando'
     or v_imp.tentativa is distinct from (v_env->>'tentativa')::integer
     or v_imp.processamento_nonce is distinct from (v_env->>'nonce')::uuid then
    raise exception 'Tentativa expirada ou invalida' using errcode = 'P0001';
  end if;
  if jsonb_typeof(v_env->'linhas') is distinct from 'array' or jsonb_array_length(v_env->'linhas') > 5000 then
    raise exception 'Linhas invalidas' using errcode = '23514';
  end if;

  if nullif(v_env->>'erro_global', '') is not null then
    update public.fin_importacoes
      set situacao = 'falhou', motivo_codigo = v_env->>'erro_global', resultado_digest = v_digest,
          processamento_nonce = null, processado_em = now(), versao_parser = v_env->>'versao_parser',
          fonte_extracao = nullif(v_env->>'fonte_extracao', '')
      where id = v_imp.id;
    perform public.fin_conciliacao_auditar(v_imp.unidade_id, 'conciliacao_resultado_registrado', v_imp.id,
      jsonb_build_object('situacao', 'falhou', 'motivo', v_env->>'erro_global', 'tentativa', v_imp.tentativa));
    return jsonb_build_object('situacao', 'falhou', 'motivo', v_env->>'erro_global');
  end if;

  -- Uma ingestão por conta de cada vez (identidade e candidatos estáveis).
  perform pg_advisory_xact_lock(hashtextextended('fin_conc_conta:' || v_imp.conta_financeira_id::text, 0));

  for v_linha in
    select value from jsonb_array_elements(v_env->'linhas') order by (value->>'posicao')::integer
  loop
    v_lidas := v_lidas + 1;
    v_pos := (v_linha->>'posicao')::integer;
    v_tipo := v_linha->>'tipo';

    if v_tipo = 'saldo' then
      insert into public.fin_importacao_linhas (unidade_id, conta_financeira_id, importacao_id, posicao, resultado)
      values (v_imp.unidade_id, v_imp.conta_financeira_id, v_imp.id, v_pos, 'saldo');
      v_saldo := v_saldo + 1;
      continue;
    elsif v_tipo = 'erro' then
      insert into public.fin_importacao_linhas (unidade_id, conta_financeira_id, importacao_id, posicao, resultado, codigo_erro)
      values (v_imp.unidade_id, v_imp.conta_financeira_id, v_imp.id, v_pos, 'erro', v_linha->>'codigo_erro');
      v_erro := v_erro + 1;
      if jsonb_array_length(v_erros) < 500 then
        v_erros := v_erros || jsonb_build_object('posicao', v_pos, 'codigo', v_linha->>'codigo_erro');
      end if;
      continue;
    elsif v_tipo is distinct from 'movimento' then
      raise exception 'Tipo de linha invalido' using errcode = '23514';
    end if;

    v_data := (v_linha->>'data')::date;
    v_direcao := v_linha->>'direcao';
    if v_data < date '2000-01-01' or v_data > date '2100-12-31' then
      raise exception 'Data fora da faixa' using errcode = '23514';
    end if;
    if coalesce(v_linha->>'valor_centavos', '') !~ '^[1-9][0-9]{0,13}$' then
      raise exception 'Valor invalido' using errcode = '23514';
    end if;
    v_valor := ((v_linha->>'valor_centavos')::numeric / 100)::numeric(14,2);
    v_desc_norm := v_linha->>'descricao_normalizada';
    v_id_banco := nullif(v_linha->>'id_banco', '');
    v_forte := encode(extensions.digest(convert_to(concat_ws(chr(31), 'v1', v_imp.conta_financeira_id::text,
      v_data::text, v_direcao, v_valor::text, v_desc_norm), 'UTF8'), 'sha256'), 'hex');
    v_fraco := encode(extensions.digest(convert_to(concat_ws(chr(31), 'v1', v_imp.conta_financeira_id::text,
      v_data::text, v_direcao, v_valor::text), 'UTF8'), 'sha256'), 'hex');
    if not coalesce((v_linha->>'conferido')::boolean, false) then
      v_sem_conf := v_sem_conf + 1;
    end if;

    -- Identificador do banco confiável: mesma transação já conhecida.
    if v_id_banco is not null then
      select m.id, m.data, m.direcao, m.valor, m.estado into v_existente
        from public.fin_movimentos_importados m
        where m.unidade_id = v_imp.unidade_id and m.conta_financeira_id = v_imp.conta_financeira_id
          and m.id_banco = v_id_banco;
      if found then
        if v_existente.data = v_data and v_existente.direcao = v_direcao and v_existente.valor = v_valor then
          insert into public.fin_importacao_linhas (unidade_id, conta_financeira_id, importacao_id, posicao, resultado, movimento_id)
          values (v_imp.unidade_id, v_imp.conta_financeira_id, v_imp.id, v_pos, 'mesmo_identificador', v_existente.id);
          v_mesmo := v_mesmo + 1;
        else
          insert into public.fin_importacao_linhas (unidade_id, conta_financeira_id, importacao_id, posicao, resultado,
            movimento_id, dados_conflito)
          values (v_imp.unidade_id, v_imp.conta_financeira_id, v_imp.id, v_pos, 'conflito_identificador', v_existente.id,
            jsonb_build_object('data', v_data, 'direcao', v_direcao, 'valor', v_valor,
              'descricao_original', left(v_linha->>'descricao_original', 300)));
          if v_existente.estado = 'pendente' then
            update public.fin_movimentos_importados
              set estado = 'revisar', motivo_revisao = 'conflito_identificador'
              where id = v_existente.id;
          end if;
          v_conflito := v_conflito + 1;
        end if;
        continue;
      end if;
    end if;

    -- Sem identificador confiável (A1): nunca descarta. Semelhante vindo de
    -- outra importação vira movimento em revisão apontando o candidato.
    select m.id into v_candidato
      from public.fin_movimentos_importados m
      where m.unidade_id = v_imp.unidade_id and m.conta_financeira_id = v_imp.conta_financeira_id
        and m.importacao_origem_id <> v_imp.id
        and not (m.id = any (v_usados))
        and m.estado <> 'mesclado'
        and not (m.id_banco is not null and v_id_banco is not null)
        and (m.fingerprint_forte = v_forte or m.fingerprint_fraco = v_fraco)
      order by (m.fingerprint_forte = v_forte) desc, m.data, m.criado_em, m.id
      limit 1;

    insert into public.fin_movimentos_importados (
      unidade_id, conta_financeira_id, importacao_origem_id, data, direcao, valor,
      descricao_original, descricao_normalizada, favorecido_normalizado, id_banco,
      fingerprint_forte, fingerprint_fraco, versao_identidade, conteudo_digest, natureza,
      fonte_extracao, versao_parser, estado, motivo_revisao, duplicidade_candidata_id, criado_por
    ) values (
      v_imp.unidade_id, v_imp.conta_financeira_id, v_imp.id, v_data, v_direcao, v_valor,
      v_linha->>'descricao_original', v_desc_norm, nullif(v_linha->>'favorecido_normalizado', ''), v_id_banco,
      v_forte, v_fraco, v_versao_identidade,
      encode(extensions.digest(convert_to(concat_ws(chr(31), v_data::text, v_direcao, v_valor::text,
        v_linha->>'descricao_original', coalesce(v_id_banco, '')), 'UTF8'), 'sha256'), 'hex'),
      v_linha->>'natureza', v_env->>'fonte_extracao', v_env->>'versao_parser',
      case when v_candidato is null then 'pendente' else 'revisar' end,
      case when v_candidato is null then null else 'possivel_duplicidade' end,
      v_candidato, auth.uid()
    ) returning id into v_mov;

    if v_candidato is null then
      insert into public.fin_importacao_linhas (unidade_id, conta_financeira_id, importacao_id, posicao, resultado, movimento_id)
      values (v_imp.unidade_id, v_imp.conta_financeira_id, v_imp.id, v_pos, 'movimento_novo', v_mov);
      v_novos := v_novos + 1;
    else
      v_usados := v_usados || v_candidato;
      insert into public.fin_importacao_linhas (unidade_id, conta_financeira_id, importacao_id, posicao, resultado, movimento_id)
      values (v_imp.unidade_id, v_imp.conta_financeira_id, v_imp.id, v_pos, 'possivel_duplicidade', v_mov);
      v_dup := v_dup + 1;
    end if;

    -- Sugestão: a categoria é revalidada aqui, não confiada ao servidor.
    v_sug := v_linha->'sugestao';
    if v_sug is null or jsonb_typeof(v_sug) <> 'object' then
      raise exception 'Sugestao obrigatoria' using errcode = '23514';
    end if;
    if nullif(v_sug->>'categoria_id', '') is not null then
      if v_linha->>'natureza' not in ('entrada', 'saida') then
        raise exception 'Natureza sem categoria' using errcode = '23514';
      end if;
      select c.nivel, c.papel_dre, c.arquivado into v_categoria
        from public.fin_categorias c
        where c.unidade_id = v_imp.unidade_id and c.id = (v_sug->>'categoria_id')::uuid;
      if not found or v_categoria.nivel <> 'conta' or v_categoria.arquivado
         or public.papel_dre_somente_provisao(v_categoria.papel_dre)
         or (v_direcao = 'entrada' and v_categoria.papel_dre is distinct from 'receita')
         or (v_direcao = 'saida' and v_categoria.papel_dre = 'receita') then
        raise exception 'Categoria incompativel com o movimento' using errcode = '23514';
      end if;
    end if;
    insert into public.fin_classificacoes (
      unidade_id, movimento_id, categoria_sugerida_id, confianca, fonte, motivo_codigo, evidencias,
      regra_id, regra_versao, versao_motor, modelo_ia, versao_prompt
    ) values (
      v_imp.unidade_id, v_mov, nullif(v_sug->>'categoria_id', '')::uuid, v_sug->>'confianca', v_sug->>'fonte',
      v_sug->>'motivo_codigo', coalesce(v_sug->'evidencias', '{}'::jsonb),
      nullif(v_sug->>'regra_id', '')::uuid, nullif(v_sug->>'regra_versao', '')::integer,
      v_env->>'versao_motor', nullif(v_sug->>'modelo_ia', ''), nullif(v_sug->>'versao_prompt', '')
    );
  end loop;

  -- 15/12/2026: o que já estava registrado com a mesma conta, data e valor casa sozinho.
  v_casados := public.fin_conciliacao_casar_registrados(v_imp.id);

  if v_novos + v_dup + v_mesmo + v_conflito = 0 and v_erro > 0 then
    v_situacao := 'falhou';
    v_motivo := 'nenhuma_linha_valida';
  elsif v_erro > 0 or v_conflito > 0 or v_env->>'conferencia_aritmetica' = 'divergente' then
    v_situacao := 'parcial';
    v_motivo := case
      when v_env->>'conferencia_aritmetica' = 'divergente' then 'saldo_divergente'
      when v_conflito > 0 then 'conflito_identificador'
      else 'linhas_com_erro' end;
  else
    v_situacao := 'concluida';
    v_motivo := null;
  end if;

  update public.fin_importacoes set
    situacao = v_situacao, motivo_codigo = v_motivo, resultado_digest = v_digest,
    processamento_nonce = null, processado_em = now(),
    versao_parser = v_env->>'versao_parser', fonte_extracao = v_env->>'fonte_extracao',
    conferencia_aritmetica = nullif(v_env->>'conferencia_aritmetica', ''),
    periodo_inicio = nullif(v_env->>'periodo_inicio', '')::date,
    periodo_fim = nullif(v_env->>'periodo_fim', '')::date,
    linhas_lidas = v_lidas, movimentos_novos = v_novos, mesmo_identificador = v_mesmo,
    possiveis_duplicidades = v_dup, conflitos_identificador = v_conflito, linhas_saldo = v_saldo,
    linhas_com_erro = v_erro, movimentos_sem_conferencia = v_sem_conf, erros = v_erros
  where id = v_imp.id;

  v_resultado := jsonb_build_object('situacao', v_situacao, 'motivo', v_motivo, 'linhas_lidas', v_lidas,
    'movimentos_novos', v_novos, 'possiveis_duplicidades', v_dup, 'mesmo_identificador', v_mesmo,
    'conflitos_identificador', v_conflito, 'linhas_saldo', v_saldo, 'linhas_com_erro', v_erro,
    'casados', v_casados, 'tentativa', v_imp.tentativa);
  perform public.fin_conciliacao_auditar(v_imp.unidade_id, 'conciliacao_resultado_registrado', v_imp.id, v_resultado);
  return v_resultado;
end;
$$;
revoke all on function public.fin_conciliacao_registrar_resultado(text, text) from public, anon;
grant execute on function public.fin_conciliacao_registrar_resultado(text, text) to authenticated;

-- ── Descartar (20261214110000 + linha que só repetia um pagamento sai junto) ──
create or replace function public.fin_conciliacao_descartar_importacao(p_envelope text, p_atestado text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_env jsonb;
  v_imp public.fin_importacoes;
  v_motivo text;
  v_movs uuid[];
  v_removidos integer;
begin
  v_env := public.fin_conciliacao_conferir_atestado(p_envelope, p_atestado, 'descartar_importacao');
  v_imp := public.fin_conciliacao_travar_tentativa(v_env);
  v_motivo := v_env->>'motivo';
  if v_motivo is null or v_motivo not in ('arquivo_repetido', 'conta_errada', 'arquivo_errado', 'outro') then
    raise exception 'Motivo de descarte invalido' using errcode = '23514';
  end if;
  if v_imp.situacao = 'descartada' then
    raise exception 'Importacao ja descartada' using errcode = 'P0001';
  end if;
  if v_imp.situacao = 'processando' and v_imp.processamento_iniciado_em >= now() - interval '10 minutes' then
    raise exception 'Importacao ainda sendo lida' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('fin_conc_conta:' || v_imp.conta_financeira_id::text, 0));
  select coalesce(array_agg(m.id), '{}') into v_movs
    from public.fin_movimentos_importados m where m.importacao_origem_id = v_imp.id;

  if exists (select 1 from public.fin_movimentos_importados m
             where m.id = any(v_movs) and m.estado not in ('pendente', 'revisar', 'mesclado')) then
    raise exception 'Importacao com movimento ja tratado' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.fin_conciliacao_decisoes d
             where d.movimento_igual_id = any(v_movs) and d.situacao = 'ativa' and not (d.movimento_id = any(v_movs))) then
    raise exception 'Outra importacao usa movimentos desta' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.fin_importacao_linhas l
             where l.movimento_id = any(v_movs) and l.importacao_id <> v_imp.id) then
    raise exception 'Outra importacao usa movimentos desta' using errcode = 'P0001';
  end if;

  -- Movimentos de outros arquivos que apontavam para estes como possível
  -- duplicidade perdem o par; se esse era o único motivo da revisão, voltam a pendente.
  update public.fin_movimentos_importados
    set duplicidade_candidata_id = null,
        estado = case when estado = 'revisar' and motivo_revisao = 'possivel_duplicidade' then 'pendente' else estado end,
        motivo_revisao = case when estado = 'revisar' and motivo_revisao = 'possivel_duplicidade' then null else motivo_revisao end
    where duplicidade_candidata_id = any(v_movs) and not (id = any(v_movs));

  -- "Mesmo pagamento" não lançou nada: sai junto com a linha repetida. O histórico fica na auditoria.
  update public.fin_conciliacao_decisoes set movimento_igual_id = null
    where movimento_igual_id = any(v_movs) and situacao = 'desfeita';
  delete from public.fin_conciliacao_decisoes where movimento_id = any(v_movs) and acao = 'mesmo_pagamento';
  delete from public.fin_classificacoes where movimento_id = any(v_movs);
  delete from public.fin_importacao_linhas where importacao_id = v_imp.id;
  delete from public.fin_movimentos_importados where id = any(v_movs);
  get diagnostics v_removidos = row_count;

  update public.fin_importacoes
    set situacao = 'descartada', descartada_por = auth.uid(), descartada_em = now(), descarte_motivo = v_motivo,
        processamento_nonce = null
    where id = v_imp.id;
  perform public.fin_conciliacao_auditar(v_imp.unidade_id, 'conciliacao_importacao_descartada', v_imp.id,
    jsonb_build_object('motivo', v_motivo, 'situacao_anterior', v_imp.situacao, 'movimentos_removidos', v_removidos));
  return jsonb_build_object('descartada', true, 'movimentos_removidos', v_removidos);
end;
$$;
revoke all on function public.fin_conciliacao_descartar_importacao(text, text) from public, anon;
grant execute on function public.fin_conciliacao_descartar_importacao(text, text) to authenticated;

-- ── Pagamentos já registrados, com busca ──────────────────────────────────
-- Sem filtro: 5 dias antes ou depois, como era. Com qualquer filtro, sem limite de data (a não ser a pedida).
-- tipo 'baixa' = registrada e ainda sem extrato; 'movimento' = já ligada a um comprovante ou extrato.
-- bloqueio diz por que aquele item aparece mas não pode ser escolhido.
create or replace function public.fin_conciliacao_pagamentos_registrados(
  p_movimento uuid, p_busca text default null, p_valor numeric default null, p_de date default null, p_ate date default null
)
returns table (tipo text, id uuid, descricao text, detalhe text, data date, valor numeric, origem text, igual boolean, bloqueio text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_mov public.fin_movimentos_importados;
  v_busca text := lower(extensions.unaccent(trim(coalesce(p_busca, ''))));
  v_filtro boolean;
  v_de date;
  v_ate date;
begin
  select * into v_mov from public.fin_movimentos_importados m where m.id = p_movimento;
  if not found or not public.usuario_pode_usar_conciliacao(v_mov.unidade_id, null) then
    raise exception 'Movimento invalido' using errcode = '42501';
  end if;
  v_filtro := v_busca <> '' or p_valor is not null or p_de is not null or p_ate is not null;
  v_de := coalesce(p_de, case when v_filtro then date '2000-01-01' else v_mov.data - 5 end);
  v_ate := coalesce(p_ate, case when v_filtro then date '2100-12-31' else v_mov.data + 5 end);
  return query
  with livres as (
    select 'baixa'::text as tipo, b.id, l.descricao::text as descricao, cp.nome::text as detalhe, b.data, b.valor,
           'manual'::text as origem, false as igual,
           case when b.valor > v_mov.valor then 'valor_maior' end as bloqueio
      from public.fin_baixas b
      join public.fin_parcelas pa on pa.id = b.parcela_id
      join public.fin_lancamentos l on l.unidade_id = pa.unidade_id and l.id = pa.lancamento_id
      left join public.fin_contrapartes cp on cp.unidade_id = l.unidade_id and cp.id = l.contraparte_id
     where b.unidade_id = v_mov.unidade_id and b.conta_financeira_id = v_mov.conta_financeira_id and b.tipo = 'baixa'
       and l.tipo = case when v_mov.direcao = 'entrada' then 'receita' else 'despesa' end
       and b.data between v_de and v_ate
       and (v_filtro or b.valor <= v_mov.valor)
       and not exists (select 1 from public.fin_baixas e where e.estorno_de_baixa_id = b.id)
       and not exists (select 1 from public.fin_conciliacao_decisao_vinculos vi where vi.baixa_id = b.id and vi.ativo)
  ), ligados as (
    select 'movimento'::text as tipo, m.id, m.descricao_original::text as descricao,
           coalesce(
             (select string_agg(distinct coalesce(cp.nome || ' · ', '') || l.descricao, ' | ')
                from public.fin_conciliacao_decisao_vinculos vi
                join public.fin_baixas b on b.id = vi.baixa_id
                join public.fin_parcelas pa on pa.id = b.parcela_id
                join public.fin_lancamentos l on l.unidade_id = pa.unidade_id and l.id = pa.lancamento_id
                left join public.fin_contrapartes cp on cp.unidade_id = l.unidade_id and cp.id = l.contraparte_id
               where vi.decisao_id = d.id and vi.ativo),
             (select 'Transferência de ' || o.nome || ' para ' || x.nome
                from public.fin_transferencias t
                join public.fin_contas_financeiras o on o.unidade_id = t.unidade_id and o.id = t.conta_origem_id
                join public.fin_contas_financeiras x on x.unidade_id = t.unidade_id and x.id = t.conta_destino_id
               where t.id = d.transferencia_id)) as detalhe,
           m.data, m.valor, i.tipo_documento::text as origem,
           m.id in (select public.fin_conciliacao_iguais_tratados(v_mov.id, false)) as igual,
           case when m.valor <> v_mov.valor then 'valor_diferente'
                when m.importacao_origem_id = v_mov.importacao_origem_id then 'mesmo_arquivo'
                when exists (select 1 from public.fin_conciliacao_decisoes u
                               join public.fin_movimentos_importados o on o.id = u.movimento_id
                              where u.movimento_igual_id = m.id and u.situacao = 'ativa'
                                and o.importacao_origem_id = v_mov.importacao_origem_id) then 'ja_usado' end as bloqueio
      from public.fin_movimentos_importados m
      join public.fin_conciliacao_decisoes d on d.movimento_id = m.id and d.situacao = 'ativa'
      join public.fin_importacoes i on i.id = m.importacao_origem_id
     where m.unidade_id = v_mov.unidade_id and m.conta_financeira_id = v_mov.conta_financeira_id
       and m.direcao = v_mov.direcao and m.estado in ('conciliado', 'transferencia') and m.id <> v_mov.id
       and m.data between v_de and v_ate
       and (v_filtro or m.valor = v_mov.valor)
  )
  select r.tipo, r.id, r.descricao, r.detalhe, r.data, r.valor, r.origem, r.igual, r.bloqueio
    from (select * from livres union all select * from ligados) r
   where (p_valor is null or r.valor = p_valor)
     and (v_busca = '' or position(v_busca in lower(extensions.unaccent(r.descricao || ' ' || coalesce(r.detalhe, '')))) > 0)
   order by r.igual desc, (r.bloqueio is null) desc, abs(r.valor - v_mov.valor), abs(r.data - v_mov.data), r.id
   limit 50;
end;
$$;
revoke all on function public.fin_conciliacao_pagamentos_registrados(uuid, text, numeric, date, date) from public, anon;
grant execute on function public.fin_conciliacao_pagamentos_registrados(uuid, text, numeric, date, date) to authenticated;

notify pgrst, 'reload schema';
commit;
