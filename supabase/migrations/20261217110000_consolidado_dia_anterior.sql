-- Consolidado de Vendas: a loja lança um dia anterior que ficou sem lançamento
-- (pedido do Vinícius, 17/12/2026, PED-057).
--
-- O app passa a deixar a loja escolher a data. Até aqui o limite só existia na
-- tela: o insert nunca conferiu a data. Agora o gatilho confere:
--   1. data futura (dia de Brasília) é recusada para qualquer pessoa logada,
--      tanto ao lançar quanto quando o master troca a data;
--   2. loja (gestão e operação) lança do dia 1º do mês anterior até hoje;
--   3. mês fechado no Fechamento mensal do Financeiro não recebe lançamento de
--      dia anterior da loja. O dia de hoje continua entrando, como antes;
--   4. master com segundo fator lança qualquer data passada, como antes.
-- Dia já lançado continua protegido: UNIQUE (unidade_id, data) no insert, e
-- `data` só muda pelo master no update. Gravação sem usuário logado (SQL Editor,
-- service_role) não passa por estas regras, como antes.
--
-- Vale para todas as unidades com o Consolidado ligado. Não altera nenhum dado.
-- Corpo idêntico ao de 20261106120000, mais a conferência da data.
--
-- Desfazer: rodar de novo o `create or replace` de 20261106120000 e
-- `drop function public.consolidado_mes_fechado(text, date)`.

begin;

-- Mês fechado para quem usa o Consolidado. `periodo_financeiro_fechado` recusa quem
-- não tem o Financeiro liberado (20260930092000), que é o caso das lojas; esta responde
-- só sim ou não, e só a quem usa o Consolidado daquela unidade.
create or replace function public.consolidado_mes_fechado(p_unidade_id text, p_data date)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.usuario_pode_usar_consolidado(p_unidade_id, null) then
    raise exception 'Consolidado nao habilitado para esta unidade' using errcode = '42501';
  end if;
  return exists (
    select 1 from public.fin_fechamentos f
     where f.unidade_id = p_unidade_id
       and f.competencia = date_trunc('month', p_data::timestamp)::date
       and f.fechado
  );
end;
$$;

revoke all on function public.consolidado_mes_fechado(text, date) from public, anon, vini_operador;
grant execute on function public.consolidado_mes_fechado(text, date) to authenticated;

create or replace function public.proteger_escrita_consolidado()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      if not public.usuario_pode_usar_consolidado(new.unidade_id, null) then
        raise exception 'Consolidado nao habilitado para esta unidade' using errcode = '42501';
      end if;
      if new.data > v_hoje then
        raise exception 'Data futura nao pode ser lancada' using errcode = '42501';
      end if;
      if new.data < v_hoje and not public.usuario_e_master() then
        if new.data < (date_trunc('month', v_hoje::timestamp) - interval '1 month')::date then
          raise exception 'Data antiga demais para este acesso' using errcode = '42501';
        end if;
        -- Mês corrente fechado também fecha o anterior para a loja (igual ao app).
        if public.consolidado_mes_fechado(new.unidade_id, new.data)
           or public.consolidado_mes_fechado(new.unidade_id, v_hoje) then
          raise exception 'Mes fechado: a loja nao lanca dia anterior' using errcode = '42501';
        end if;
      end if;
      new.criado_por := auth.uid();
      new.criado_em := now();
      new.atualizado_por := null;
      new.atualizado_em := now();
    else
      if not public.usuario_pode_usar_consolidado(old.unidade_id, array['gestao']) then
        raise exception 'Operacao nao autorizada para este consolidado' using errcode = '42501';
      end if;
      if new.id is distinct from old.id
         or new.unidade_id is distinct from old.unidade_id
         or (new.data is distinct from old.data
             and (not public.usuario_e_master() or new.data > v_hoje))
         or new.criado_por is distinct from old.criado_por
         or new.criado_em is distinct from old.criado_em then
        raise exception 'Campos imutaveis do consolidado nao podem ser alterados' using errcode = '42501';
      end if;
      new.atualizado_por := auth.uid();
      new.atualizado_em := now();
    end if;
  end if;

  new.total_formas_pagamento :=
    new.credito + new.debito + new.pix + new.dinheiro + new.vale_alimentacao;
  new.total_canais := new.salao + new.delivery_proprio;
  new.total_marketplaces := new.ifood + new.food99;
  new.faturamento_total := new.total_canais + new.total_marketplaces;
  new.diferenca := abs(new.total_formas_pagamento - new.total_canais);
  new.status := case when new.diferenca = 0 then 'conferido' else 'divergente' end;

  return new;
end;
$$;

revoke all on function public.proteger_escrita_consolidado() from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';
