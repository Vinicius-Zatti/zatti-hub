-- Agente financeiro da Zatti (07/12/2026, pedido de Vinícius na Agenda, 11h24): o Eliandro importa extrato,
-- concilia, dá baixa e lança no Financeiro por script, sem clicar na tela pelo Chrome.
--
-- Até aqui o Financeiro de cliente era só do titular (Vinícius, master com duas etapas, 29/09/2026). O agente
-- ganha uma exceção explícita, por unidade e revogável, sem vínculo de equipe: não aparece na Equipe do
-- cliente, não conta como gestão, não abre nenhum outro módulo e não entra no app pela tela. Ele age com a
-- própria conta (auth.uid() = agente), então RLS, gatilhos, atestado e auditoria do Financeiro valem iguais e
-- o log mostra quem fez. Nenhuma regra antiga muda para quem não é agente.
--
-- Ligar/desligar: fin_agentes.ativo (o agente inteiro) e fin_agentes_unidades (cada unidade). Só SQL do dono
-- ou service role: sem grant para a API nem para o vini_operador.

create table if not exists public.fin_agentes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nome text not null check (char_length(nome) between 2 and 80),
  ativo boolean not null default true,
  motivo text not null,
  criado_em timestamptz not null default now()
);

create table if not exists public.fin_agentes_unidades (
  user_id uuid not null references public.fin_agentes (user_id) on delete cascade,
  unidade_id text not null references public.unidades (id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (user_id, unidade_id)
);

alter table public.fin_agentes enable row level security;
alter table public.fin_agentes_unidades enable row level security;
revoke all on public.fin_agentes, public.fin_agentes_unidades from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'vini_operador') then
    revoke all on public.fin_agentes, public.fin_agentes_unidades from vini_operador;
  end if;
end $$;

-- O usuário da sessão é agente ativo liberado nesta unidade.
create or replace function public.agente_financeiro_na_unidade(p_unidade_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and p_unidade_id is not null
    and exists (
      select 1
        from public.fin_agentes a
        join public.fin_agentes_unidades au on au.user_id = a.user_id
       where a.user_id = auth.uid()
         and a.ativo
         and au.unidade_id = p_unidade_id
    );
$$;

revoke all on function public.agente_financeiro_na_unidade(text) from public, anon;
grant execute on function public.agente_financeiro_na_unidade(text) to authenticated;

-- ── Helpers do Financeiro: mesma regra de antes OU agente liberado na unidade ─────────────────────────

-- antes (20261025090000_permissoes_por_modulo.sql): sem o "or" do agente.
create or replace function public.usuario_pode_usar_financeiro_gerencial(
  p_unidade_id text,
  p_papeis text[] default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (
      public.usuario_tem_acesso_unidade(p_unidade_id, p_papeis)
      and exists (
        select 1 from public.unidades u
        where u.id = p_unidade_id
          and u.financeiro_gerencial_habilitado = true
          and (u.financeiro_liberado_equipe or public.usuario_e_titular_financeiro())
      )
      and public.pode_modulo('financeiro', 'ver', p_unidade_id)
    )
    or (
      -- Só onde a tela não exige papel (p_papeis nulo): o agente nunca vale como Gestão. Apagar, fechar ou
      -- reabrir mês, escapar da trava de mês fechado e ler cadastro pessoal continuam fora (revisão 07/12).
      p_papeis is null
      and public.agente_financeiro_na_unidade(p_unidade_id)
      and exists (
        select 1 from public.unidades u
        where u.id = p_unidade_id and u.ativo and u.financeiro_gerencial_habilitado = true
      )
    );
$$;

-- antes (20261025090000_permissoes_por_modulo.sql): sem as unidades do agente.
create or replace function public.unidades_financeiro_acessiveis(p_papeis text[] default null)
returns setof text
language sql
stable
security definer
set search_path = ''
rows 20
as $$
  select u.id
  from public.unidades u
  where u.id in (select public.unidades_acessiveis(p_papeis))
    and u.financeiro_gerencial_habilitado = true
    and (u.financeiro_liberado_equipe or public.usuario_e_titular_financeiro())
    and u.id not in (select public.unidades_modulo_negadas('financeiro', 'ver'))
  union
  select au.unidade_id
  from public.fin_agentes a
  join public.fin_agentes_unidades au on au.user_id = a.user_id
  join public.unidades u on u.id = au.unidade_id
  where p_papeis is null
    and a.user_id = auth.uid()
    and a.ativo
    and u.ativo
    and u.financeiro_gerencial_habilitado = true;
$$;

-- antes (20261025090000_permissoes_por_modulo.sql): sem o "or" do agente.
create or replace function public.usuario_pode_usar_conciliacao(
  p_unidade_id text,
  p_papeis text[] default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (
      public.usuario_pode_usar_financeiro_gerencial(p_unidade_id, p_papeis)
      and exists (
        select 1 from public.unidades u
        where u.id = p_unidade_id and u.conciliacao_habilitada = true
      )
      and public.pode_modulo('financeiro', 'editar', p_unidade_id)
    )
    or (
      p_papeis is null
      and public.agente_financeiro_na_unidade(p_unidade_id)
      and exists (
        select 1 from public.unidades u
        where u.id = p_unidade_id and u.ativo
          and u.financeiro_gerencial_habilitado = true
          and u.conciliacao_habilitada = true
      )
    );
$$;

-- O agente lê a linha das unidades liberadas (flags da Conciliação e regras da organização dependem dela).
-- Só leitura; escrever em unidades continua só para o master pela tela.
drop policy if exists unidades_agente_financeiro_select on public.unidades;
create policy unidades_agente_financeiro_select on public.unidades
  for select to authenticated
  using (auth.uid() is not null and public.agente_financeiro_na_unidade(id));

-- Os gatilhos de auditoria do Financeiro gravam com a sessão de quem escreve (auth.uid()). A policy antiga
-- exige vínculo na unidade; esta deixa o agente acrescentar o próprio log, só nas unidades liberadas.
drop policy if exists logs_auditoria_insert_agente_financeiro on public.logs_auditoria;
create policy logs_auditoria_insert_agente_financeiro on public.logs_auditoria
  for insert to authenticated
  with check (user_id = auth.uid() and public.agente_financeiro_na_unidade(unidade_id));

-- ── O que a porta usa e a tela restringe à Gestão: liberado de forma explícita ──────────────────────
-- Criar conta financeira (a policy antiga é só Gestão). Editar e desativar conta continuam fora.
drop policy if exists fin_contas_financeiras_insert_agente on public.fin_contas_financeiras;
create policy fin_contas_financeiras_insert_agente on public.fin_contas_financeiras
  for insert to authenticated
  with check (auth.uid() is not null and public.agente_financeiro_na_unidade(unidade_id));

-- Marca VALIDAR: só a observação do lançamento, nunca outro campo. O gatilho de mês fechado do banco vale
-- (o agente não é Gestão) e o de auditoria grava o agente.
create or replace function public.fin_agente_marcar_validar(p_unidade text, p_lancamento uuid, p_motivo text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_obs text;
  v_marca text;
  v_nova text;
begin
  if not public.agente_financeiro_na_unidade(p_unidade) then
    raise exception 'Sem acesso de agente a esta unidade' using errcode = '42501';
  end if;
  if p_motivo is null or char_length(btrim(p_motivo)) not between 3 and 300 then
    raise exception 'Motivo do VALIDAR precisa ter de 3 a 300 caracteres' using errcode = '23514';
  end if;
  select coalesce(l.observacao, '') into v_obs
    from public.fin_lancamentos l
   where l.id = p_lancamento and l.unidade_id = p_unidade
   for update;
  if not found then
    raise exception 'Lancamento nao encontrado nesta unidade' using errcode = 'P0001';
  end if;
  v_marca := 'VALIDAR: ' || btrim(p_motivo);
  if btrim(v_obs) like v_marca || '%' then
    return btrim(v_obs);
  end if;
  v_nova := left(case when btrim(v_obs) = '' then v_marca else v_marca || E'
' || btrim(v_obs) end, 2000);
  update public.fin_lancamentos set observacao = v_nova where id = p_lancamento and unidade_id = p_unidade;
  return v_nova;
end;
$$;

revoke all on function public.fin_agente_marcar_validar(text, uuid, text) from public, anon;
grant execute on function public.fin_agente_marcar_validar(text, uuid, text) to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'vini_operador') then
    revoke execute on function public.fin_agente_marcar_validar(text, uuid, text) from vini_operador;
  end if;
end $$;
