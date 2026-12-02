-- Caixa de Entrada por grupo de WhatsApp (Vinícius, 02/12/2026 11h16: "alguns clientes mandam via grupo do
-- wpp"). O Vini informa os grupos em que está (fin_caixa_entrada_grupos_vini, gravado só pelo serviço) e a
-- Gestão/master autoriza um grupo para a unidade (fin_caixa_entrada_grupos). Arquivo vindo de grupo autorizado
-- entra pelo canal 'whatsapp' (sem mudar o check do canal); texto do grupo nunca vai ao Hub.
-- Um grupo ativo manda para uma unidade só, como o número no WhatsApp privado.
begin;

create table if not exists public.fin_caixa_entrada_grupos_vini (
  grupo_id text primary key check (grupo_id ~ '^[0-9A-Za-z@._-]{6,120}$'),
  nome text not null check (char_length(trim(nome)) between 1 and 120),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.fin_caixa_entrada_grupos (
  id uuid primary key default gen_random_uuid(),
  unidade_id text not null references public.unidades(id),
  grupo_id text not null check (grupo_id ~ '^[0-9A-Za-z@._-]{6,120}$'),
  nome text not null check (char_length(trim(nome)) between 1 and 120),
  ativo boolean not null default true,
  criado_por uuid references auth.users(id),
  criado_em timestamptz not null default now()
);
create unique index if not exists fin_caixa_entrada_grupo_unico
  on public.fin_caixa_entrada_grupos (grupo_id) where ativo;

alter table public.fin_caixa_entrada_grupos_vini enable row level security;
alter table public.fin_caixa_entrada_grupos enable row level security;
revoke all on table public.fin_caixa_entrada_grupos_vini, public.fin_caixa_entrada_grupos from public, anon, authenticated;
grant select on table public.fin_caixa_entrada_grupos_vini, public.fin_caixa_entrada_grupos to authenticated;

-- Lista de grupos do Vini: tem nome de grupo de TODOS os clientes, então só o master (equipe Zatti) lê. A Gestão
-- da unidade vê apenas os grupos já autorizados nela (política abaixo), nunca a lista geral.
drop policy if exists "fin_caixa_entrada_grupos_vini_select" on public.fin_caixa_entrada_grupos_vini;
create policy "fin_caixa_entrada_grupos_vini_select" on public.fin_caixa_entrada_grupos_vini
  for select to authenticated using (public.usuario_e_master());
drop policy if exists "fin_caixa_entrada_grupos_select" on public.fin_caixa_entrada_grupos;
create policy "fin_caixa_entrada_grupos_select" on public.fin_caixa_entrada_grupos
  for select to authenticated using (public.usuario_pode_usar_financeiro_gerencial(unidade_id, array['gestao']));
grant select, insert, update, delete on table public.fin_caixa_entrada_grupos_vini to service_role;
grant select, insert, update on table public.fin_caixa_entrada_grupos to service_role;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'vini_operador') then
    revoke insert, update, delete, truncate on table public.fin_caixa_entrada_grupos_vini,
      public.fin_caixa_entrada_grupos from vini_operador;
    grant select on table public.fin_caixa_entrada_grupos_vini, public.fin_caixa_entrada_grupos to vini_operador;
    drop policy if exists vini_operador_leitura on public.fin_caixa_entrada_grupos_vini;
    create policy vini_operador_leitura on public.fin_caixa_entrada_grupos_vini for select to vini_operador using (true);
    drop policy if exists vini_operador_leitura on public.fin_caixa_entrada_grupos;
    create policy vini_operador_leitura on public.fin_caixa_entrada_grupos for select to vini_operador using (true);
  end if;
end $$;

-- ── Configuração (Gestão/master): definição vigente de 20261123160000 + grupos ──
create or replace function public.fin_caixa_entrada_configurar(p_unidade text, p_config jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_tel text;
  v_email text;
  v_apelido text;
  v_grupo public.fin_caixa_entrada_grupos_vini;
begin
  if not public.usuario_pode_usar_financeiro_gerencial(p_unidade, array['gestao']) then
    raise exception 'Configuracao da Caixa de Entrada e restrita a Gestao/master' using errcode = '42501';
  end if;
  if p_config->>'acao' = 'adicionar_remetente' then
    v_tel := regexp_replace(coalesce(p_config->>'telefone', ''), '\D', '', 'g');
    if char_length(v_tel) in (10, 11) then v_tel := '55' || v_tel; end if;
    if exists (select 1 from public.fin_caixa_entrada_remetentes r where r.telefone = v_tel and r.ativo) then
      raise exception 'Numero ja cadastrado em uma unidade' using errcode = '23505';
    end if;
    insert into public.fin_caixa_entrada_remetentes (unidade_id, telefone, nome, criado_por)
    values (p_unidade, v_tel, trim(p_config->>'nome'), auth.uid());
  elsif p_config->>'acao' = 'remover_remetente' then
    update public.fin_caixa_entrada_remetentes set ativo = false
      where unidade_id = p_unidade and id = (p_config->>'id')::uuid;
  elsif p_config->>'acao' = 'adicionar_email' then
    v_email := lower(trim(coalesce(p_config->>'email', '')));
    if exists (select 1 from public.fin_caixa_entrada_emails e where e.unidade_id = p_unidade and e.email = v_email and e.ativo) then
      raise exception 'E-mail ja autorizado nesta unidade' using errcode = '23505';
    end if;
    insert into public.fin_caixa_entrada_emails (unidade_id, email, nome, criado_por)
    values (p_unidade, v_email, trim(p_config->>'nome'), auth.uid());
    if not exists (select 1 from public.fin_caixa_entrada_enderecos d where d.unidade_id = p_unidade) then
      v_apelido := regexp_replace(lower(split_part(p_unidade, '-', 1)), '[^a-z0-9]', '', 'g');
      if v_apelido = '' or exists (select 1 from public.fin_caixa_entrada_enderecos d where d.apelido = v_apelido) then
        v_apelido := left(regexp_replace(regexp_replace(lower(p_unidade), '[^a-z0-9-]', '', 'g'), '^-+', ''), 80);
      end if;
      insert into public.fin_caixa_entrada_enderecos (unidade_id, apelido) values (p_unidade, left(v_apelido, 80))
        on conflict (unidade_id) do nothing;
    end if;
  elsif p_config->>'acao' = 'remover_email' then
    update public.fin_caixa_entrada_emails set ativo = false
      where unidade_id = p_unidade and id = (p_config->>'id')::uuid;
  elsif p_config->>'acao' = 'adicionar_grupo' then
    -- Só o master autoriza (a lista de grupos tem outros clientes) e só grupo em que o Vini está; o nome vem de lá.
    if not public.usuario_e_master() then
      raise exception 'Autorizar grupo de WhatsApp e restrito ao master' using errcode = '42501';
    end if;
    select * into v_grupo from public.fin_caixa_entrada_grupos_vini g where g.grupo_id = p_config->>'grupo_id';
    if not found then
      raise exception 'Grupo nao encontrado na lista do Vini' using errcode = '23514';
    end if;
    if exists (select 1 from public.fin_caixa_entrada_grupos g where g.grupo_id = v_grupo.grupo_id and g.ativo) then
      raise exception 'Grupo ja autorizado em uma unidade' using errcode = '23505';
    end if;
    insert into public.fin_caixa_entrada_grupos (unidade_id, grupo_id, nome, criado_por)
    values (p_unidade, v_grupo.grupo_id, v_grupo.nome, auth.uid());
  elsif p_config->>'acao' = 'remover_grupo' then
    if not public.usuario_e_master() then
      raise exception 'Remover grupo de WhatsApp e restrito ao master' using errcode = '42501';
    end if;
    update public.fin_caixa_entrada_grupos set ativo = false
      where unidade_id = p_unidade and id = (p_config->>'id')::uuid;
  elsif p_config->>'acao' = 'solicitar_pasta' then
    insert into public.fin_caixa_entrada_pastas (unidade_id, situacao, email_compartilhar, solicitada_por)
    values (p_unidade, 'solicitada', nullif(trim(p_config->>'email'), ''), auth.uid())
    on conflict (unidade_id) do update
      set email_compartilhar = excluded.email_compartilhar, solicitada_por = excluded.solicitada_por,
          situacao = case when public.fin_caixa_entrada_pastas.pasta_id is null then 'solicitada' else 'ativa' end,
          atualizado_em = now();
  elsif p_config->>'acao' = 'desligar_pasta' then
    update public.fin_caixa_entrada_pastas set situacao = 'desligada', atualizado_em = now() where unidade_id = p_unidade;
  else
    raise exception 'Acao invalida' using errcode = '23514';
  end if;
end;
$$;
revoke all on function public.fin_caixa_entrada_configurar(text, jsonb) from public, anon;
grant execute on function public.fin_caixa_entrada_configurar(text, jsonb) to authenticated;

commit;
