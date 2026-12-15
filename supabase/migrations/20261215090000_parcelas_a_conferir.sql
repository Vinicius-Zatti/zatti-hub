-- Parcelas a conferir (Vinícius, 15/12/2026 08h10, Visconde): a nota da Sefaz com duplicata, ainda não
-- lançada, aparece em Contas a pagar como parcela "a conferir". A parcela NÃO é gravada em fin_parcelas: a tela
-- lê a duplicata da própria nota na Caixa de Entrada, então não entra na DRE, no saldo nem no fluxo, e some
-- sozinha quando a nota é lançada, anexada ou descartada. Aqui só mora a chave liga e desliga por unidade.
-- Nasce desligada para todos; só o master (equipe Zatti) liga.
begin;

create table if not exists public.fin_parcelas_a_conferir_config (
  unidade_id text primary key references public.unidades(id),
  ligado boolean not null default false,
  atualizado_por uuid references auth.users(id),
  atualizado_em timestamptz not null default now()
);
alter table public.fin_parcelas_a_conferir_config enable row level security;
revoke all on table public.fin_parcelas_a_conferir_config from public, anon, authenticated;
grant select on table public.fin_parcelas_a_conferir_config to authenticated;
drop policy if exists "fin_parcelas_a_conferir_config_select" on public.fin_parcelas_a_conferir_config;
create policy "fin_parcelas_a_conferir_config_select" on public.fin_parcelas_a_conferir_config
  for select to authenticated using (public.usuario_pode_usar_financeiro_gerencial(unidade_id, null));

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'vini_operador') then
    revoke insert, update, delete, truncate on table public.fin_parcelas_a_conferir_config from vini_operador;
    grant select on table public.fin_parcelas_a_conferir_config to vini_operador;
    drop policy if exists vini_operador_leitura on public.fin_parcelas_a_conferir_config;
    create policy vini_operador_leitura on public.fin_parcelas_a_conferir_config for select to vini_operador using (true);
  end if;
end $$;

create or replace function public.fin_parcelas_a_conferir_ligar(p_unidade text, p_ligado boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_antes boolean;
begin
  if auth.uid() is null
     or not public.usuario_e_master()
     or not public.usuario_pode_usar_financeiro_gerencial(p_unidade, array['gestao']) then
    raise exception 'Ligar parcelas a conferir e restrito ao master' using errcode = '42501';
  end if;
  if p_ligado is null then
    raise exception 'Informe ligado ou desligado' using errcode = '23514';
  end if;
  select c.ligado into v_antes from public.fin_parcelas_a_conferir_config c where c.unidade_id = p_unidade for update;
  insert into public.fin_parcelas_a_conferir_config (unidade_id, ligado, atualizado_por)
    values (p_unidade, p_ligado, auth.uid())
    on conflict (unidade_id) do update
      set ligado = excluded.ligado, atualizado_por = excluded.atualizado_por, atualizado_em = now();
  insert into public.logs_auditoria (unidade_id, user_id, acao, entidade, entidade_id, dados_antigos, dados_novos)
    values (p_unidade, auth.uid(), 'parcelas_a_conferir_ligar', 'fin_parcelas_a_conferir_config', p_unidade,
            jsonb_build_object('ligado', coalesce(v_antes, false)), jsonb_build_object('ligado', p_ligado));
end;
$$;
revoke all on function public.fin_parcelas_a_conferir_ligar(text, boolean) from public, anon;
grant execute on function public.fin_parcelas_a_conferir_ligar(text, boolean) to authenticated;

commit;
