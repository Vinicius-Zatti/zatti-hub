-- Empresa que paga (Vinícius, 16/12/2026): a The House tem dois CNPJs (Bros e Starks) e cada um paga por uma
-- conta. A conta a pagar passa a guardar contra qual CNPJ a nota ou o boleto foi emitido. Nota: a empresa mora
-- no documento; conta avulsa ou recorrente: mora no lançamento. Só rótulo: não muda valor, data, baixa nem DRE.
-- A tela só mostra o campo na unidade com duas ou mais empresas ativas; nas outras nada muda.
begin;

create table if not exists public.fin_empresas (
  id uuid primary key default gen_random_uuid(),
  unidade_id text not null references public.unidades(id),
  nome text not null check (char_length(trim(nome)) between 1 and 40),
  razao_social text check (razao_social is null or char_length(trim(razao_social)) between 1 and 160),
  cnpj text not null check (cnpj ~ '^[0-9]{14}$'),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (unidade_id, id),
  unique (unidade_id, cnpj)
);
alter table public.fin_empresas enable row level security;
revoke all on table public.fin_empresas from public, anon, authenticated;
grant select on table public.fin_empresas to authenticated;
drop policy if exists "fin_empresas_select" on public.fin_empresas;
create policy "fin_empresas_select" on public.fin_empresas
  for select to authenticated using (public.usuario_pode_usar_financeiro_gerencial(unidade_id, null));

do $$
declare
  v_papel text;
begin
  foreach v_papel in array array['vini_operador', 'vini_leitura'] loop
    if exists (select 1 from pg_roles where rolname = v_papel) then
      execute format('revoke insert, update, delete, truncate on table public.fin_empresas from %I', v_papel);
      execute format('grant select on table public.fin_empresas to %I', v_papel);
      execute format('drop policy if exists %I on public.fin_empresas', v_papel || '_leitura');
      execute format('create policy %I on public.fin_empresas for select to %I using (true)', v_papel || '_leitura', v_papel);
    end if;
  end loop;
end $$;

alter table public.fin_documentos add column if not exists empresa_id uuid;
alter table public.fin_lancamentos add column if not exists empresa_id uuid;
alter table public.fin_documentos
  drop constraint if exists fin_documentos_empresa_fkey,
  add constraint fin_documentos_empresa_fkey foreign key (unidade_id, empresa_id) references public.fin_empresas(unidade_id, id);
alter table public.fin_lancamentos
  drop constraint if exists fin_lancamentos_empresa_fkey,
  add constraint fin_lancamentos_empresa_fkey foreign key (unidade_id, empresa_id) references public.fin_empresas(unidade_id, id);
create index if not exists fin_documentos_empresa on public.fin_documentos (unidade_id, empresa_id) where empresa_id is not null;
create index if not exists fin_lancamentos_empresa on public.fin_lancamentos (unidade_id, empresa_id) where empresa_id is not null;

-- Define a empresa de uma nota (p_documento) ou de um lançamento (p_lancamento; se ele é de nota, vale para a
-- nota). Quem usa o Financeiro preenche o que está vazio; trocar ou apagar o que já foi definido é da Gestão.
-- p_so_vazio: usado pela leitura do documento, nunca passa por cima do que já foi definido.
-- p_seguintes: conta recorrente, vale também para as próximas da mesma recorrência que estão sem empresa.
create or replace function public.fin_definir_empresa(
  p_unidade text,
  p_documento uuid,
  p_lancamento uuid,
  p_empresa uuid,
  p_so_vazio boolean default false,
  p_seguintes boolean default false
)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_documento uuid := p_documento;
  v_tipo text;
  v_atual uuid;
  v_recorrencia uuid;
  v_competencia date;
  v_qtd integer := 0;
  v_mais integer := 0;
begin
  if auth.uid() is null or not public.usuario_pode_usar_financeiro_gerencial(p_unidade, null) then
    raise exception 'Sem acesso ao Financeiro desta unidade' using errcode = '42501';
  end if;
  if num_nonnulls(p_documento, p_lancamento) <> 1 then
    raise exception 'Informe a nota ou o lancamento' using errcode = '23514';
  end if;
  if p_empresa is not null and not exists (
    select 1 from public.fin_empresas where unidade_id = p_unidade and id = p_empresa and ativo
  ) then
    raise exception 'Empresa invalida' using errcode = '23514';
  end if;

  if p_lancamento is not null then
    select l.documento_id, l.tipo, l.empresa_id, l.recorrencia_id, l.data_competencia
      into v_documento, v_tipo, v_atual, v_recorrencia, v_competencia
      from public.fin_lancamentos l where l.unidade_id = p_unidade and l.id = p_lancamento for update;
    if not found then
      raise exception 'Lancamento invalido' using errcode = '23514';
    end if;
  end if;
  if v_documento is not null then
    -- Conta avulsa que virou rateio: a empresa ainda está no lançamento.
    select d.tipo, coalesce(d.empresa_id, (select l.empresa_id from public.fin_lancamentos l
             where l.unidade_id = p_unidade and l.documento_id = d.id and l.empresa_id is not null limit 1))
      into v_tipo, v_atual
      from public.fin_documentos d where d.unidade_id = p_unidade and d.id = v_documento for update;
    if not found then
      raise exception 'Nota invalida' using errcode = '23514';
    end if;
  end if;
  if v_tipo <> 'despesa' then
    raise exception 'Empresa que paga so vale para despesa' using errcode = '23514';
  end if;

  if v_atual is distinct from p_empresa and not (p_so_vazio and v_atual is not null) then
    if v_atual is not null and not public.usuario_pode_usar_financeiro_gerencial(p_unidade, array['gestao']) then
      raise exception 'Trocar a empresa que paga e restrito a Gestao/master' using errcode = '42501';
    end if;
    if v_documento is not null then
      update public.fin_lancamentos set empresa_id = null
       where unidade_id = p_unidade and documento_id = v_documento and empresa_id is not null;
      update public.fin_documentos set empresa_id = p_empresa where unidade_id = p_unidade and id = v_documento;
    else
      update public.fin_lancamentos set empresa_id = p_empresa where unidade_id = p_unidade and id = p_lancamento;
    end if;
    v_qtd := 1;
  end if;

  if p_seguintes and p_empresa is not null and v_recorrencia is not null then
    update public.fin_lancamentos
       set empresa_id = p_empresa
     where unidade_id = p_unidade and recorrencia_id = v_recorrencia and id <> p_lancamento
       and data_competencia >= v_competencia and empresa_id is null and documento_id is null;
    get diagnostics v_mais = row_count;
    v_qtd := v_qtd + v_mais;
    -- Recorrente com rateio: cada ocorrência é uma nota (origem recorrencia).
    update public.fin_documentos d
       set empresa_id = p_empresa
     where d.unidade_id = p_unidade and d.empresa_id is null and d.id is distinct from v_documento and d.origem = 'recorrencia'
       and exists (select 1 from public.fin_lancamentos l where l.unidade_id = p_unidade and l.documento_id = d.id
                     and l.recorrencia_id = v_recorrencia and l.data_competencia >= v_competencia)
       and not exists (select 1 from public.fin_lancamentos l where l.unidade_id = p_unidade and l.documento_id = d.id
                         and l.empresa_id is not null);
    get diagnostics v_mais = row_count;
    v_qtd := v_qtd + v_mais;
  end if;
  return v_qtd;
end;
$$;
revoke all on function public.fin_definir_empresa(text, uuid, uuid, uuid, boolean, boolean) from public, anon;
grant execute on function public.fin_definir_empresa(text, uuid, uuid, uuid, boolean, boolean) to authenticated;

-- The House: os dois CNPJs do cadastro financeiro do cliente (levantado em 05/10/2026 pelos extratos e
-- documentos que a Scheila enviou).
insert into public.fin_empresas (unidade_id, nome, razao_social, cnpj)
select u.id, e.nome, e.razao, e.cnpj
  from public.unidades u
 cross join (values
    ('Bros', 'Bros Restaurante e Entretenimento LTDA-EPP', '22985699000129'),
    ('Starks', 'STARKS R.SD LTDA', '46907155000107')) as e(nome, razao, cnpj)
 where u.id = 'the-house-food-fun-belo-horizonte'
on conflict (unidade_id, cnpj) do nothing;

commit;
