-- Rascunho da contagem também no servidor (Vinícius, 04/12/2026, caso do X-Tudo em 02/12: o inventário
-- digitado ficou só no aparelho e nada chegou ao Hub). Até aqui o rascunho vivia só no navegador
-- (localStorage): trocar de aparelho, limpar o navegador ou clicar em "Sair" perdia tudo, e ninguém via que
-- a contagem não tinha sido enviada.
--
-- Uma linha por pessoa, unidade, data e setor ('sem-setor' no fluxo antigo), igual à chave do rascunho do
-- navegador. Não é contagem: nada aqui entra em estoque, CMV ou pedido. Some quando a contagem é enviada.
--   * a pessoa grava e retoma o próprio rascunho em qualquer aparelho;
--   * Gestão/master da unidade lê os rascunhos da equipe (aviso "contagem NÃO enviada"), sem alterar;
--   * Estoque "sem acesso" tira a leitura; gravar exige "editar" no Estoque;
--   * vini_operador e vini_leitura só leem (o Vini vê contagem parada sem envio).
--   * contagem enviada apaga o rascunho de TODOS da mesma unidade, data e setor
--     (apagar_rascunhos_contagem_enviada), para o aviso não acusar o que já foi enviado.
-- Só acrescenta. Idempotente. Desfazer: drop function public.apagar_rascunhos_contagem_enviada(text, date, text);
-- drop table public.contagem_rascunhos.
begin;

create table if not exists public.contagem_rascunhos (
  id uuid primary key default gen_random_uuid(),
  unidade_id text not null references public.unidades(id),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  autor_nome text check (autor_nome is null or char_length(autor_nome) <= 120),
  data date not null,
  setor_chave text not null check (setor_chave ~ '^(sem-setor|[0-9a-f-]{36})$'),
  setor_nome text check (setor_nome is null or char_length(setor_nome) <= 120),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and pg_column_size(dados) <= 524288),
  itens_preenchidos integer not null default 0 check (itens_preenchidos between 0 and 20000),
  itens_confirmados integer not null default 0 check (itens_confirmados between 0 and 20000),
  total_itens integer not null default 0 check (total_itens between 0 and 20000),
  -- Sobe a cada gravação: o aparelho só grava por cima da versão que leu (dois aparelhos abertos não
  -- se sobrescrevem em silêncio).
  versao integer not null default 1 check (versao >= 1),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (unidade_id, user_id, data, setor_chave)
);
create index if not exists contagem_rascunhos_unidade on public.contagem_rascunhos (unidade_id, atualizado_em desc);

comment on table public.contagem_rascunhos is
  'Rascunho da contagem ainda NÃO enviada (04/12/2026). Não é contagem: só guarda o digitado para retomar em qualquer aparelho e avisar que falta enviar.';

alter table public.contagem_rascunhos enable row level security;
revoke all on table public.contagem_rascunhos from public, anon, authenticated;
grant select, insert, update, delete on table public.contagem_rascunhos to authenticated;
grant select, insert, update, delete on table public.contagem_rascunhos to service_role;

drop policy if exists contagem_rascunhos_select on public.contagem_rascunhos;
create policy contagem_rascunhos_select on public.contagem_rascunhos
  for select to authenticated
  using (
    public.pode_modulo('estoque', 'ver', unidade_id)
    and (
      (user_id = auth.uid() and public.usuario_tem_acesso_unidade(unidade_id, null))
      or public.usuario_tem_acesso_unidade(unidade_id, array['gestao'])
    )
  );

drop policy if exists contagem_rascunhos_insert on public.contagem_rascunhos;
create policy contagem_rascunhos_insert on public.contagem_rascunhos
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.usuario_tem_acesso_unidade(unidade_id, null)
    and public.pode_modulo('estoque', 'editar', unidade_id)
  );

drop policy if exists contagem_rascunhos_update on public.contagem_rascunhos;
create policy contagem_rascunhos_update on public.contagem_rascunhos
  for update to authenticated
  using (user_id = auth.uid() and public.usuario_tem_acesso_unidade(unidade_id, null))
  with check (
    user_id = auth.uid()
    and public.usuario_tem_acesso_unidade(unidade_id, null)
    and public.pode_modulo('estoque', 'editar', unidade_id)
  );

drop policy if exists contagem_rascunhos_delete on public.contagem_rascunhos;
create policy contagem_rascunhos_delete on public.contagem_rascunhos
  for delete to authenticated
  using (user_id = auth.uid() and public.usuario_tem_acesso_unidade(unidade_id, null));

do $$
declare
  papel text;
begin
  foreach papel in array array['vini_operador', 'vini_leitura'] loop
    if exists (select 1 from pg_roles where rolname = papel) then
      execute format('revoke insert, update, delete, truncate on table public.contagem_rascunhos from %I', papel);
      execute format('grant select on table public.contagem_rascunhos to %I', papel);
      execute format('drop policy if exists %I on public.contagem_rascunhos', papel || '_leitura');
      execute format('create policy %I on public.contagem_rascunhos for select to %I using (true)', papel || '_leitura', papel);
    end if;
  end loop;
end $$;

-- Chamada depois de a contagem ser gravada: quem enviou tem Estoque "editar" na unidade e apaga o rascunho
-- de todos daquela data e setor (o de outra pessoa a RLS não deixaria apagar).
create or replace function public.apagar_rascunhos_contagem_enviada(p_unidade text, p_data date, p_setor_chave text)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_apagados integer;
begin
  if not public.usuario_tem_acesso_unidade(p_unidade, null) or not public.pode_modulo('estoque', 'editar', p_unidade) then
    raise exception 'Sem permissao para editar o estoque desta unidade' using errcode = '42501';
  end if;
  delete from public.contagem_rascunhos r
   where r.unidade_id = p_unidade and r.data = p_data and r.setor_chave = p_setor_chave;
  get diagnostics v_apagados = row_count;
  return v_apagados;
end;
$$;

revoke all on function public.apagar_rascunhos_contagem_enviada(text, date, text) from public, anon;
grant execute on function public.apagar_rascunhos_contagem_enviada(text, date, text) to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'vini_operador') then
    revoke execute on function public.apagar_rascunhos_contagem_enviada(text, date, text) from vini_operador;
  end if;
end $$;

commit;
