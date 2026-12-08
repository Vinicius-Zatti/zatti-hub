-- Excluir nota que foi paga por engano (08/12/2026, aprovado por Vinícius às 10h36 na Agenda).
-- Caso real, The House: a nota "VALIDAR: pagamento de Cartão Carrefour 0047 ... (compras sem
-- fatura)" (R$ 8.971,45, baixada no BB em 23/11) guardava a sobra do pagamento da fatura. As
-- compras certas vão entrar na fatura e essa nota precisa sair, mas o gatilho
-- `impedir_exclusao_com_baixa` barra apagar lançamento com qualquer baixa, mesmo estornada.
--
-- Caminho escolhido (o mais seguro dos dois propostos): uma função só para Gestão/master humano
-- (o agente financeiro nunca vale como Gestão), com motivo obrigatório, que:
--   1. recusa se a nota estiver ligada à Conciliação ou à Caixa de entrada (desfazer lá primeiro);
--   2. estorna cada pagamento ainda ativo (linha nova em fin_baixas, nunca apaga dinheiro direto);
--   3. grava em logs_auditoria a foto completa (nota, lançamentos, parcelas, pagamentos) e o motivo;
--   4. só então apaga lançamentos (parcelas e pagamentos vão junto) e a nota.
-- O gatilho continua barrando qualquer outro DELETE de lançamento com pagamento: só libera dentro
-- desta função (marca da transação) e quando todo pagamento tem o seu estorno.
begin;

create or replace function public.impedir_exclusao_lancamento_com_baixa()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return old;
  end if;

  if exists (
    select 1
    from public.fin_parcelas p
    join public.fin_baixas b on b.parcela_id = p.id
    where p.lancamento_id = old.id
  ) then
    -- Exceção única (08/12/2026): dentro de fin_excluir_documento_pagamento_desfeito, com todo
    -- pagamento já estornado (saldo líquido zero), o lançamento pode sair.
    if coalesce(current_setting('zh.fin_excluir_pagamento_desfeito', true), '') = 'on'
       and not exists (
         select 1
         from public.fin_parcelas p
         join public.fin_baixas b on b.parcela_id = p.id
         where p.lancamento_id = old.id
           and b.tipo = 'baixa'
           and not exists (select 1 from public.fin_baixas e where e.estorno_de_baixa_id = b.id)
       ) then
      return old;
    end if;
    raise exception 'Lancamento com baixa registrada nao pode ser excluido - use estorno' using errcode = '23514';
  end if;

  return old;
end;
$$;

create or replace function public.fin_excluir_documento_pagamento_desfeito(
  p_unidade text,
  p_documento uuid,
  p_motivo text
)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_doc public.fin_documentos;
  v_lancs uuid[];
  v_parcelas uuid[];
  v_baixas uuid[];
  v_b record;
  v_estornos int := 0;
  v_foto jsonb;
  v_apagados int;
begin
  if auth.uid() is null
     or public.agente_financeiro_na_unidade(p_unidade)
     or not public.usuario_pode_usar_financeiro_gerencial(p_unidade, array['gestao']) then
    raise exception 'Excluir nota paga e restrito a Gestao/master' using errcode = '42501';
  end if;
  if p_motivo is null or char_length(trim(p_motivo)) not between 10 and 300 then
    raise exception 'Informe o motivo (10 a 300 caracteres)' using errcode = '23514';
  end if;

  select * into v_doc from public.fin_documentos where unidade_id = p_unidade and id = p_documento;
  if not found then
    raise exception 'Nota nao encontrada nesta unidade' using errcode = '23514';
  end if;

  select coalesce(array_agg(l.id), '{}') into v_lancs
    from public.fin_lancamentos l where l.unidade_id = p_unidade and l.documento_id = p_documento;
  select coalesce(array_agg(p.id), '{}') into v_parcelas
    from public.fin_parcelas p where p.unidade_id = p_unidade and p.lancamento_id = any(v_lancs);
  select coalesce(array_agg(b.id), '{}') into v_baixas
    from public.fin_baixas b where b.unidade_id = p_unidade and b.parcela_id = any(v_parcelas);

  if exists (select 1 from public.fin_conciliacao_decisao_vinculos v
              where v.lancamento_id = any(v_lancs) or v.parcela_id = any(v_parcelas) or v.baixa_id = any(v_baixas))
     or exists (select 1 from public.fin_conciliacao_decisoes d where d.documento_id = p_documento) then
    raise exception 'Nota ligada a Conciliacao: desfaca a conciliacao antes de excluir' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.fin_caixa_entrada c
              where c.documento_id = p_documento or c.lancamento_id = any(v_lancs)) then
    raise exception 'Nota ligada a Caixa de entrada: desfaca la antes de excluir' using errcode = 'P0001';
  end if;

  -- Foto antes de mexer: o que existia e por que saiu.
  v_foto := jsonb_build_object(
    'motivo', trim(p_motivo),
    'documento', to_jsonb(v_doc),
    'lancamentos', (select coalesce(jsonb_agg(to_jsonb(l)), '[]') from public.fin_lancamentos l where l.id = any(v_lancs)),
    'parcelas', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.fin_parcelas p where p.id = any(v_parcelas)),
    'baixas', (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from public.fin_baixas b where b.id = any(v_baixas))
  );

  -- Estorna o que ainda está pago (mesma data e conta do pagamento original, como fin_corrigir_pagamento).
  for v_b in
    select b.id, b.parcela_id, b.conta_financeira_id, b.valor, b.data
      from public.fin_baixas b
     where b.id = any(v_baixas) and b.tipo = 'baixa'
       and not exists (select 1 from public.fin_baixas e where e.estorno_de_baixa_id = b.id)
     order by b.id
  loop
    insert into public.fin_baixas (unidade_id, parcela_id, tipo, estorno_de_baixa_id, conta_financeira_id, valor, data, observacao, criado_por)
      values (p_unidade, v_b.parcela_id, 'estorno', v_b.id, v_b.conta_financeira_id, v_b.valor, v_b.data,
              left('Exclusao da nota: ' || trim(p_motivo), 300), auth.uid());
    v_estornos := v_estornos + 1;
  end loop;

  insert into public.logs_auditoria (unidade_id, user_id, acao, entidade, entidade_id, dados_antigos, dados_novos)
    values (p_unidade, auth.uid(), 'excluir_documento_pagamento_desfeito', 'fin_documentos', p_documento::text,
            v_foto, jsonb_build_object('estornos', v_estornos));

  perform set_config('zh.fin_excluir_pagamento_desfeito', 'on', true);
  delete from public.fin_lancamentos where unidade_id = p_unidade and id = any(v_lancs);
  get diagnostics v_apagados = row_count;
  if v_apagados <> cardinality(v_lancs) then
    raise exception 'Lancamento da nota nao pode ser excluido' using errcode = '42501';
  end if;
  perform set_config('zh.fin_excluir_pagamento_desfeito', 'off', true);
  delete from public.fin_documentos where unidade_id = p_unidade and id = p_documento;
  if found is not true then
    raise exception 'Nota nao pode ser excluida' using errcode = '42501';
  end if;

  return v_estornos;
end;
$$;

revoke all on function public.fin_excluir_documento_pagamento_desfeito(text, uuid, text) from public, anon;
grant execute on function public.fin_excluir_documento_pagamento_desfeito(text, uuid, text) to authenticated;

commit;
