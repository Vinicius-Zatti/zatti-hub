-- Painel diário da Agenda (Vinícius, plano aprovado em 08/12/2026 09h23 na Agenda): acaba com os HTMLs diários.
-- A sessão de Agenda grava os itens do dia pelo papel vini_operador (agenda-hub.mjs painel) e Vinícius responde
-- pela tela /agenda/painel. Cada envio vira uma linha em zh_agenda_painel_respostas, que é a fila lida pela
-- tarefa do Windows que avisa a sessão de Agenda do dia.
--   * só master, dono dos dados (criado_por = auth.uid()), mesmo recorte das outras tabelas zh_agenda_*;
--   * a tela só LÊ as tabelas; responder passa pela função responder_item_painel_agenda (security definer),
--     que confere a escolha contra as opções do item e grava item + histórico juntos;
--   * nada é apagado: item que sai do dia fica oculto (oculto = true).
-- Só acrescenta. Idempotente. Desfazer: drop function public.responder_item_painel_agenda(uuid, boolean, text, text);
-- drop table public.zh_agenda_painel_respostas; drop table public.zh_agenda_painel_itens.
begin;

create table if not exists public.zh_agenda_painel_itens (
  id uuid primary key default gen_random_uuid(),
  criado_por uuid not null references auth.users(id),
  data date not null,
  secao text not null check (secao in ('reunioes', 'prioridades', 'blocos', 'retorno', 'emails', 'prospeccao', 'afonso', 'outros')),
  chave text not null check (chave ~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$'),
  ordem smallint not null default 0 check (ordem >= 0),
  titulo text not null check (char_length(trim(titulo)) between 1 and 300),
  contexto text not null default '' check (char_length(contexto) <= 4000),
  -- https:// ou caminho do próprio Hub (/escritorio/...); nunca //host nem javascript:.
  link text check (link is null or (char_length(link) <= 1000 and link ~ '^(https://|/[A-Za-z0-9])')),
  link_rotulo text check (link_rotulo is null or char_length(link_rotulo) <= 120),
  opcoes text[] not null default '{}' check (cardinality(opcoes) <= 6),
  -- Item só informativo (sem marcar nem escolha): reunião, bloco, resumo do Afonso.
  respondivel boolean not null default true,
  oculto boolean not null default false,
  tarefa_id uuid references public.zh_agenda_tarefas(id) on delete set null,
  -- A resposta dele (último estado).
  marcado boolean not null default false,
  escolha text check (escolha is null or char_length(escolha) <= 120),
  comentario text not null default '' check (char_length(comentario) <= 4000),
  respondido_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (criado_por, data, chave)
);
create index if not exists zh_agenda_painel_itens_dia on public.zh_agenda_painel_itens (criado_por, data, secao, ordem);

drop trigger if exists tocar_atualizado_em on public.zh_agenda_painel_itens;
create trigger tocar_atualizado_em
  before update on public.zh_agenda_painel_itens
  for each row execute function public.tocar_atualizado_em();

create table if not exists public.zh_agenda_painel_respostas (
  id uuid primary key default gen_random_uuid(),
  criado_por uuid not null references auth.users(id),
  item_id uuid not null references public.zh_agenda_painel_itens(id) on delete restrict,
  data date not null,
  marcado boolean not null,
  escolha text,
  comentario text not null default '',
  enviado_em timestamptz not null default now(),
  -- Preenchido pela tarefa que avisa a sessão de Agenda (vini_operador).
  entregue_em timestamptz
);
create index if not exists zh_agenda_painel_respostas_fila on public.zh_agenda_painel_respostas (enviado_em) where entregue_em is null;
create index if not exists zh_agenda_painel_respostas_dia on public.zh_agenda_painel_respostas (criado_por, data, enviado_em);

comment on table public.zh_agenda_painel_itens is
  'Painel diário da Agenda (08/12/2026): itens gravados pela sessão de Agenda e a resposta de Vinícius a cada um.';
comment on table public.zh_agenda_painel_respostas is
  'Histórico de cada envio do painel da Agenda; entregue_em nulo = a sessão de Agenda ainda não recebeu.';

alter table public.zh_agenda_painel_itens enable row level security;
alter table public.zh_agenda_painel_respostas enable row level security;
revoke all on table public.zh_agenda_painel_itens from public, anon, authenticated;
revoke all on table public.zh_agenda_painel_respostas from public, anon, authenticated;
grant select on table public.zh_agenda_painel_itens to authenticated;
grant select on table public.zh_agenda_painel_respostas to authenticated;
grant select, insert, update, delete on table public.zh_agenda_painel_itens to service_role;
grant select, insert, update, delete on table public.zh_agenda_painel_respostas to service_role;

drop policy if exists zh_agenda_painel_itens_select on public.zh_agenda_painel_itens;
create policy zh_agenda_painel_itens_select on public.zh_agenda_painel_itens
  for select to authenticated
  using (public.usuario_e_master() and criado_por = auth.uid());

drop policy if exists zh_agenda_painel_respostas_select on public.zh_agenda_painel_respostas;
create policy zh_agenda_painel_respostas_select on public.zh_agenda_painel_respostas
  for select to authenticated
  using (public.usuario_e_master() and criado_por = auth.uid());

-- O Vini (sessão de Agenda e tarefa de entrega) grava itens e marca entrega.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'vini_operador') then
    grant select, insert, update on table public.zh_agenda_painel_itens to vini_operador;
    grant select, update on table public.zh_agenda_painel_respostas to vini_operador;
    revoke delete, truncate on table public.zh_agenda_painel_itens from vini_operador;
    revoke insert, delete, truncate on table public.zh_agenda_painel_respostas from vini_operador;
    drop policy if exists vini_operador_tudo on public.zh_agenda_painel_itens;
    create policy vini_operador_tudo on public.zh_agenda_painel_itens for all to vini_operador using (true) with check (true);
    drop policy if exists vini_operador_tudo on public.zh_agenda_painel_respostas;
    create policy vini_operador_tudo on public.zh_agenda_painel_respostas for all to vini_operador using (true) with check (true);
  end if;
  if exists (select 1 from pg_roles where rolname = 'vini_leitura') then
    grant select on table public.zh_agenda_painel_itens, public.zh_agenda_painel_respostas to vini_leitura;
    drop policy if exists vini_leitura_leitura on public.zh_agenda_painel_itens;
    create policy vini_leitura_leitura on public.zh_agenda_painel_itens for select to vini_leitura using (true);
    drop policy if exists vini_leitura_leitura on public.zh_agenda_painel_respostas;
    create policy vini_leitura_leitura on public.zh_agenda_painel_respostas for select to vini_leitura using (true);
  end if;
end $$;

-- Responder um item: grava o último estado no item e uma linha no histórico (a fila da Agenda).
-- Escolha precisa ser uma das opções do item (ou nula). Item ligado a uma tarefa da Agenda leva junto a situação:
-- marcado = feita; "Não vou fazer" = nao_feita; desmarcado sem essa escolha = pendente.
create or replace function public.responder_item_painel_agenda(
  p_item uuid, p_marcado boolean, p_escolha text, p_comentario text
)
returns timestamptz
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_item public.zh_agenda_painel_itens;
  v_escolha text := nullif(trim(coalesce(p_escolha, '')), '');
  v_comentario text := trim(coalesce(p_comentario, ''));
  v_agora timestamptz := now();
begin
  if not public.usuario_e_master() then
    raise exception 'Sem permissao' using errcode = '42501';
  end if;
  select * into v_item from public.zh_agenda_painel_itens i
   where i.id = p_item and i.criado_por = auth.uid() for update;
  if not found then
    raise exception 'Item nao encontrado' using errcode = 'P0002';
  end if;
  if not v_item.respondivel then
    raise exception 'Item so informativo' using errcode = '22023';
  end if;
  if v_escolha is not null and not (v_escolha = any (v_item.opcoes)) then
    raise exception 'Escolha fora das opcoes do item' using errcode = '22023';
  end if;
  if char_length(v_comentario) > 4000 then
    raise exception 'Comentario longo demais' using errcode = '22001';
  end if;

  update public.zh_agenda_painel_itens
     set marcado = coalesce(p_marcado, false), escolha = v_escolha, comentario = v_comentario, respondido_em = v_agora
   where id = v_item.id;

  insert into public.zh_agenda_painel_respostas (criado_por, item_id, data, marcado, escolha, comentario, enviado_em)
  values (v_item.criado_por, v_item.id, v_item.data, coalesce(p_marcado, false), v_escolha, v_comentario, v_agora);

  if v_item.tarefa_id is not null then
    update public.zh_agenda_tarefas t
       set situacao = case
         when coalesce(p_marcado, false) then 'feita'
         when v_escolha ilike 'n_o vou fazer' then 'nao_feita'
         else 'pendente' end
     where t.id = v_item.tarefa_id and t.criado_por = v_item.criado_por and t.situacao <> 'adiada';
  end if;

  return v_agora;
end;
$$;

revoke all on function public.responder_item_painel_agenda(uuid, boolean, text, text) from public, anon;
grant execute on function public.responder_item_painel_agenda(uuid, boolean, text, text) to authenticated;

commit;
