-- Datas reais da fatura do cartão (Vinícius, 01/12/2026). O banco muda o dia do fechamento de um mês
-- para o outro (Betones: cadastro fecha dia 22, a fatura de novembro fechou 23/11 e a próxima fecha
-- 22/12). Antes, a fatura de cada compra era decidida só pelo dia fixo do cartão.
--
-- 1. `fin_referencia_fatura_cartao`: a compra cai na fatura cuja janela a contém, usando o fechamento
--    REAL gravado em `fin_faturas_cartao` quando existe e o dia fixo do cartão quando não existe.
-- 2. O gatilho `atribuir_fatura_cartao` passa a usar essa função. Parcela N continua N-1 faturas adiante.
-- 3. `fin_fatura_gravar_datas` (Gestão/master): grava fechamento e vencimento reais de uma fatura
--    (cria a fatura se ainda não existe) e reatribui as parcelas em aberto, sem pagamento, que mudam
--    de fatura. Parcela paga nunca muda; a que um gatilho barrar fica como está e é contada.

begin;

-- Fechamento efetivo da fatura da referência: o gravado ou o do dia fixo do cartão.
create or replace function public.fin_fechamento_efetivo(p_cartao uuid, p_referencia date, p_dia_fechamento int)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select f.fechamento from public.fin_faturas_cartao f where f.conta_cartao_id = p_cartao and f.referencia = p_referencia),
    public.fin_dia_no_mes(p_referencia, p_dia_fechamento));
$$;
revoke all on function public.fin_fechamento_efetivo(uuid, date, int) from public, anon, authenticated;

-- Referência da fatura onde cai uma compra feita em p_compra neste cartão: a primeira cujo fechamento
-- efetivo é igual ou posterior à compra, começando no mês anterior ao da compra (um fechamento real
-- pode cair no mês seguinte ao da referência).
create or replace function public.fin_referencia_fatura_cartao(p_cartao uuid, p_compra date, p_dia_fechamento int)
returns date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ref date := (date_trunc('month', p_compra) - interval '1 month')::date;
  v_i int;
begin
  for v_i in 1 .. 4 loop
    if public.fin_fechamento_efetivo(p_cartao, v_ref, p_dia_fechamento) >= p_compra then
      return v_ref;
    end if;
    v_ref := (v_ref + interval '1 month')::date;
  end loop;
  return public.fin_referencia_fatura(p_compra, p_dia_fechamento);
end;
$$;
revoke all on function public.fin_referencia_fatura_cartao(uuid, date, int) from public, anon, authenticated;

-- Mesmo gatilho de 20261011154000, trocando só a função que escolhe a referência.
create or replace function public.atribuir_fatura_cartao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tipo_conta text;
  v_fechamento int;
  v_compra date;
  v_tipo_lanc text;
  v_fatura public.fin_faturas_cartao;
begin
  select tipo, dia_fechamento into v_tipo_conta, v_fechamento
    from public.fin_contas_financeiras where unidade_id = new.unidade_id and id = new.conta_financeira_id;
  if new.conta_financeira_id is null or v_tipo_conta is distinct from 'cartao_credito' then
    new.fatura_id := null;
    return new;
  end if;
  select data_competencia, tipo into v_compra, v_tipo_lanc
    from public.fin_lancamentos where unidade_id = new.unidade_id and id = new.lancamento_id;
  if v_tipo_lanc is distinct from 'despesa' then
    raise exception 'Cartao de credito so recebe despesa' using errcode = '23514';
  end if;
  v_fatura := public.fin_fatura_obter(new.unidade_id, new.conta_financeira_id,
    (public.fin_referencia_fatura_cartao(new.conta_financeira_id, v_compra, v_fechamento)
      + make_interval(months => coalesce(new.vencimento_documento, new.numero) - 1))::date);
  if tg_op = 'INSERT' or new.fatura_id is distinct from v_fatura.id then
    new.data_prevista := v_fatura.vencimento;
  end if;
  new.fatura_id := v_fatura.id;
  return new;
end;
$$;

-- Grava as datas reais de uma fatura. p_vencimento nulo mantém o vencimento atual (ou o da regra do
-- cartão, se a fatura ainda não existe). Devolve { fatura_id, reatribuidas, travadas }.
create or replace function public.fin_fatura_gravar_datas(
  p_unidade text, p_cartao uuid, p_referencia date, p_fechamento date, p_vencimento date default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_conta public.fin_contas_financeiras;
  v_fatura public.fin_faturas_cartao;
  v_vizinho date;
  v_vencimento date;
  v_ids uuid[];
  v_id uuid;
  v_antes uuid;
  v_depois uuid;
  v_reatribuidas int := 0;
  v_travadas int := 0;
begin
  if not public.usuario_pode_usar_financeiro_gerencial(p_unidade, array['gestao']) then
    raise exception 'Alterar as datas da fatura é restrito a Gestão/master' using errcode = '42501';
  end if;
  select * into v_conta from public.fin_contas_financeiras where unidade_id = p_unidade and id = p_cartao;
  if not found or v_conta.tipo <> 'cartao_credito' then
    raise exception 'Cartão inválido' using errcode = '23514';
  end if;
  if p_referencia is null or extract(day from p_referencia) <> 1 or p_fechamento is null then
    raise exception 'Informe o mês da fatura e a data de fechamento' using errcode = '23514';
  end if;
  -- O fechamento real fica perto do mês da fatura (do dia 15 do mês anterior ao dia 15 do seguinte).
  if p_fechamento < (p_referencia - interval '1 month' + interval '14 days')::date
     or p_fechamento > (p_referencia + interval '1 month' + interval '14 days')::date then
    raise exception 'Fechamento fora do mês da fatura %', to_char(p_referencia, 'MM/YYYY') using errcode = '23514';
  end if;
  if p_vencimento is not null and p_vencimento <= p_fechamento then
    raise exception 'O vencimento precisa ser depois do fechamento' using errcode = '23514';
  end if;
  -- As faturas vizinhas já gravadas não podem ficar fora de ordem.
  select f.fechamento into v_vizinho from public.fin_faturas_cartao f
   where f.conta_cartao_id = p_cartao and f.referencia = (p_referencia - interval '1 month')::date;
  if v_vizinho is not null and v_vizinho >= p_fechamento then
    raise exception 'O fechamento precisa ser depois do fechamento da fatura anterior (%)', to_char(v_vizinho, 'DD/MM/YYYY')
      using errcode = '23514';
  end if;
  select f.fechamento into v_vizinho from public.fin_faturas_cartao f
   where f.conta_cartao_id = p_cartao and f.referencia = (p_referencia + interval '1 month')::date;
  if v_vizinho is not null and v_vizinho <= p_fechamento then
    raise exception 'O fechamento precisa ser antes do fechamento da fatura seguinte (%)', to_char(v_vizinho, 'DD/MM/YYYY')
      using errcode = '23514';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('fin_fatura_datas:' || p_cartao::text, 0));
  v_fatura := public.fin_fatura_obter(p_unidade, p_cartao, p_referencia);
  v_vencimento := coalesce(p_vencimento, v_fatura.vencimento);
  if v_vencimento <= p_fechamento then
    raise exception 'O vencimento precisa ser depois do fechamento' using errcode = '23514';
  end if;
  update public.fin_faturas_cartao set fechamento = p_fechamento, vencimento = v_vencimento
   where unidade_id = p_unidade and id = v_fatura.id;
  if v_vencimento is distinct from v_fatura.vencimento then
    update public.fin_parcelas set data_prevista = v_vencimento
     where unidade_id = p_unidade and fatura_id = v_fatura.id and status <> 'cancelado';
  end if;

  -- Parcelas em aberto de compras perto do fechamento, cuja compra não tem nenhum pagamento (mover
  -- só parte de uma compra parcelada deixaria as parcelas fora de sequência): recalcula a fatura.
  -- O gatilho decide; atribuir fatura_id a ela mesma basta para ele rodar.
  select array_agg(pa.id order by pa.id) into v_ids
    from public.fin_parcelas pa
    join public.fin_lancamentos l on l.unidade_id = pa.unidade_id and l.id = pa.lancamento_id
   where pa.unidade_id = p_unidade and pa.conta_financeira_id = p_cartao and pa.status = 'aberto'
     and l.data_competencia between (p_fechamento - 45) and (p_fechamento + 45)
     and not exists (
       select 1 from public.fin_parcelas p2 join public.fin_baixas b on b.parcela_id = p2.id
        where p2.unidade_id = l.unidade_id and p2.lancamento_id = l.id);
  foreach v_id in array coalesce(v_ids, '{}') loop
    select fatura_id into v_antes from public.fin_parcelas where id = v_id;
    begin
      update public.fin_parcelas set fatura_id = fatura_id where id = v_id returning fatura_id into v_depois;
      if v_depois is distinct from v_antes then v_reatribuidas := v_reatribuidas + 1; end if;
    exception when others then
      v_travadas := v_travadas + 1;
    end;
  end loop;

  return jsonb_build_object('fatura_id', v_fatura.id, 'reatribuidas', v_reatribuidas, 'travadas', v_travadas);
end;
$$;
revoke all on function public.fin_fatura_gravar_datas(text, uuid, date, date, date) from public, anon;
grant execute on function public.fin_fatura_gravar_datas(text, uuid, date, date, date) to authenticated;

commit;
