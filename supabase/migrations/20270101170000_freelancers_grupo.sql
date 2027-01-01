-- Freelancers que vêm do grupo do WhatsApp (Vinícius, 01/01/2027, regra da Nara). Primeira unidade: The House.
-- O Vini lê o grupo e manda a foto das diárias e dos pagamentos. Aqui:
-- - Diária do grupo entra aguardando conferência, com o valor informado. Ela sozinha NÃO gera título.
-- - A despesa nasce do PAGAMENTO conferido: competência no dia trabalhado, baixa na data do pagamento. Pix sai da conta
--   de quem paga ("Luciane - adiantamentos"), dinheiro sai do caixa da loja. O Pix da dona para quem paga é
--   transferência entre contas, lançada no Financeiro: nada dobra com o extrato.
-- - Pago direto (Pix da Scheila ou do Sérgio, ou agendado na ForcePay): registrado, sem despesa. Já entra pelo extrato
--   da conta que pagou, e não mexe no saldo da gerente.
-- - Passagem e combustível vão para Vale transporte e Vale combustível. Reembolso, adiantamento, outro e dúvida não são
--   lançados: aparecem somados como "saiu e ainda não foi lançado".
-- - Nada antes de `grupo_desde`. Só a Zatti (master com segundo fator) confere.
-- Chave Pix, CPF e telefone nunca chegam aqui.
begin;

-- ══ 1. Estrutura ═════════════════════════════════════════════════════════
alter table public.freela_configuracoes
  add column if not exists grupo_desde date,
  add column if not exists grupo_conta_pix_id uuid,
  add column if not exists grupo_conta_dinheiro_id uuid;
-- Quantos dias para trás a tela mostra nomes a quem não é Vinícius (Nara, 01/01/2027). Mudar: update nesta coluna.
alter table public.freela_configuracoes
  add column if not exists grupo_dias_com_nome smallint not null default 7 check (grupo_dias_com_nome between 0 and 60);
alter table public.freela_configuracoes
  add constraint freela_configuracoes_grupo_contas_check
    check (grupo_desde is null or (grupo_conta_pix_id is not null and grupo_conta_dinheiro_id is not null)),
  -- Grupo e QR nunca juntos: a mesma diária entraria pelos dois caminhos e a despesa dobraria.
  add constraint freela_configuracoes_grupo_sem_qr_check check (grupo_desde is null or not ativa),
  add constraint freela_configuracoes_grupo_pix_fk
    foreign key (unidade_id, grupo_conta_pix_id) references public.fin_contas_financeiras(unidade_id, id),
  add constraint freela_configuracoes_grupo_dinheiro_fk
    foreign key (unidade_id, grupo_conta_dinheiro_id) references public.fin_contas_financeiras(unidade_id, id);

-- Quem vem do grupo não tem WhatsApp cadastrado; a identidade é a chave do registro do Vini.
alter table public.freelancers alter column whatsapp drop not null;
alter table public.freelancers add column if not exists grupo_chave text
  check (grupo_chave is null or grupo_chave ~ '^p[0-9]{1,9}$');
alter table public.freelancers
  add constraint freelancers_identidade_check check (whatsapp is not null or grupo_chave is not null),
  add constraint freelancers_grupo_chave_unica unique (unidade_id, grupo_chave);

alter table public.freela_checkins drop constraint if exists freela_checkins_origem_check;
alter table public.freela_checkins add constraint freela_checkins_origem_check check (origem in ('qr', 'manual', 'grupo'));
alter table public.freela_checkins
  add column if not exists valor_informado numeric(10,2) check (valor_informado is null or valor_informado between 1 and 10000),
  add column if not exists marcada_paga boolean not null default false,
  -- "PG" na lista sem comprovante: quanto falta dizer o meio, igual ao resumo do grupo (conta os outros dias do mesmo PG).
  add column if not exists sem_prova numeric(10,2) not null default 0 check (sem_prova >= 0),
  -- Há pagamento da pessoa que cobre esta diária e ainda não diz de quais dias é: não é dívida.
  add column if not exists talvez_paga boolean not null default false,
  add column if not exists grupo_duvida boolean not null default false,
  add column if not exists grupo_mudou boolean not null default false;
grant select (valor_informado, marcada_paga, sem_prova, talvez_paga, grupo_duvida, grupo_mudou) on public.freela_checkins to authenticated;

create table if not exists public.freela_pagamentos (
  id uuid primary key default gen_random_uuid(),
  unidade_id text not null references public.unidades(id) on delete restrict,
  -- g = lido do grupo; h = pago direto registrado pela Zatti, que o grupo não mostra (extrato da ForcePay).
  chave text not null check (chave ~ '^[gh][0-9]{1,9}$'),
  freelancer_id uuid,
  -- Dia de trabalho em que foi pago (vira às 5h) e data de verdade do pagamento, que é a da baixa.
  dia date not null,
  data date not null,
  tipo text not null check (tipo in ('freela', 'passagem', 'combustivel', 'reembolso', 'adiantamento', 'outro', 'duvida')),
  pix numeric(10,2) not null default 0 check (pix >= 0),
  dinheiro numeric(10,2) not null default 0 check (dinheiro >= 0),
  pagador text not null check (pagador in ('luciane', 'scheila', 'sergio', 'forcepay', 'outro')),
  comprovante boolean not null default false,
  -- Pago a mais, para descontar depois: sai do caixa, mas não é despesa destas diárias.
  a_descontar numeric(10,2) not null default 0 check (a_descontar >= 0),
  -- Possível pagamento em dobro (chave do outro). Aberto: não confere nem lança. Só a Zatti vê e resolve.
  alerta_com text,
  -- Par a par: resolver um não esconde um dobro novo com outro pagamento.
  alertas_resolvidos text[] not null default '{}',
  alerta_aberto boolean generated always as (alerta_com is not null and not (alerta_com = any (alertas_resolvidos))) stored,
  -- Nome lido de quem não é freela cadastrado (folga vendida, favorecido sem dono).
  favorecido text check (favorecido is null or char_length(favorecido) between 2 and 80),
  -- Como o valor se reparte pelas diárias: [{"dia":"2027-01-08","meio":"pix","valor":120}].
  diarias jsonb not null default '[]'::jsonb check (jsonb_typeof(diarias) = 'array'),
  estado text not null default 'pendente' check (estado in ('pendente', 'conferido', 'desfazendo')),
  conferido_por uuid references auth.users(id) on delete restrict,
  conferido_em timestamptz,
  titulo_gerado_em timestamptz,
  aviso text check (aviso is null or aviso in ('financeiro_desligado', 'sem_conta_plano', 'mes_fechado', 'sem_conta_caixa', 'titulo_editado', 'conciliado')),
  -- O grupo corrigiu depois da conferência: mostra para conferir de novo, nunca muda sozinho.
  mudou boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (unidade_id, chave),
  unique (unidade_id, id),
  foreign key (unidade_id, freelancer_id) references public.freelancers(unidade_id, id) on delete restrict,
  check (pix + dinheiro > 0),
  check ((estado = 'pendente') = (conferido_por is null and conferido_em is null)),
  check (titulo_gerado_em is null or estado <> 'pendente')
);
create index if not exists freela_pagamentos_dia on public.freela_pagamentos (unidade_id, dia desc);

-- Um título por dia trabalhado que o pagamento cobre. lancamento_id nulo = apagado no Financeiro.
create table if not exists public.freela_pagamento_titulos (
  pagamento_id uuid not null,
  unidade_id text not null,
  dia date not null,
  valor numeric(10,2) not null check (valor > 0),
  lancamento_id uuid references public.fin_lancamentos(id) on delete set null,
  primary key (pagamento_id, dia),
  foreign key (unidade_id, pagamento_id) references public.freela_pagamentos(unidade_id, id) on delete cascade
);
create index if not exists freela_pagamento_titulos_lancamento on public.freela_pagamento_titulos (lancamento_id) where lancamento_id is not null;

drop trigger if exists tocar_atualizado_em on public.freela_pagamentos;
create trigger tocar_atualizado_em before update on public.freela_pagamentos
  for each row execute function public.tocar_atualizado_em();

-- ══ 2. RLS e privilégios ═════════════════════════════════════════════════
-- Frequência por pessoa: só Vinícius. Master e titular: se a exclusividade do Financeiro for desligada, cliente não passa.
create or replace function public.freela_grupo_ve_tudo()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.usuario_e_master() and public.usuario_e_titular_financeiro()
$$;
revoke all on function public.freela_grupo_ve_tudo() from public, anon;
grant execute on function public.freela_grupo_ve_tudo() to authenticated;

-- Dia que mostra nomes: os últimos da configuração e os mais antigos com pendência (dúvida ou diária sem pagar; para a
-- Zatti, também o que falta conferir ou resolver). Nos outros, só o total por função.
create or replace function public.freela_grupo_dia_com_nomes(p_unidade_id text, p_dia date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.freela_grupo_ve_tudo() or (
    public.usuario_pode_usar_freelancers(p_unidade_id, 'ver') and (
      p_dia >= public.freela_hoje() - (select c.grupo_dias_com_nome from public.freela_configuracoes c where c.unidade_id = p_unidade_id)
      or exists (
        select 1 from public.freela_checkins c
         where c.unidade_id = p_unidade_id and c.dia = p_dia and c.origem = 'grupo' and c.estado <> 'recusado'
           and (c.grupo_duvida or (c.estado = 'pendente' and public.usuario_e_master())
                or coalesce(c.valor, c.valor_informado, 0) > (
                  select coalesce(sum((d ->> 'valor')::numeric), 0) from public.freela_pagamentos p, jsonb_array_elements(p.diarias) d
                   where p.unidade_id = p_unidade_id and p.freelancer_id = c.freelancer_id and p.tipo = 'freela' and (d ->> 'dia')::date = p_dia)))
      or exists (
        select 1 from public.freela_pagamentos p
         where p.unidade_id = p_unidade_id and p.dia = p_dia
           and (p.tipo = 'duvida' or (public.usuario_e_master() and (p.alerta_aberto or p.mudou or p.aviso is not null
                or (p.estado = 'pendente' and p.tipo in ('freela', 'passagem', 'combustivel'))))))))
$$;
revoke all on function public.freela_grupo_dia_com_nomes(text, date) from public, anon;
grant execute on function public.freela_grupo_dia_com_nomes(text, date) to authenticated;

alter table public.freela_pagamentos enable row level security;
alter table public.freela_pagamento_titulos enable row level security;
revoke all on table public.freela_pagamentos, public.freela_pagamento_titulos from public, anon, authenticated;
grant select on table public.freela_pagamentos, public.freela_pagamento_titulos to authenticated;
grant select, insert, update, delete on table public.freela_pagamentos, public.freela_pagamento_titulos to service_role;
revoke insert, update, delete, truncate on table public.freela_pagamentos, public.freela_pagamento_titulos from vini_operador;
grant select on table public.freela_pagamentos, public.freela_pagamento_titulos to vini_operador;
do $$
declare
  t text;
begin
  foreach t in array array['freela_pagamentos', 'freela_pagamento_titulos'] loop
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.usuario_pode_usar_freelancers(unidade_id, ''ver'') and public.freela_grupo_ve_tudo())', t || '_select', t);
    execute format('drop policy if exists vini_operador_leitura on public.%I', t);
    execute format('create policy vini_operador_leitura on public.%I for select to vini_operador using (true)', t);
  end loop;
end $$;

-- Frequência por pessoa é só de Vinícius: quem usa o módulo só lê com nome os dias liberados acima. Pagamentos,
-- que guardam o alerta de dobro, só ele lê direto; a tela recebe do servidor o dia liberado ou os totais.
drop policy if exists freela_checkins_select on public.freela_checkins;
create policy freela_checkins_select on public.freela_checkins for select to authenticated
  using (public.usuario_pode_usar_freelancers(unidade_id, 'ver') and (origem <> 'grupo' or public.freela_grupo_dia_com_nomes(unidade_id, dia)));

-- Unidade do grupo não recebe diária pelo QR nem à mão, e diária do grupo só muda de estado pela mão da Zatti.
create or replace function public.freela_grupo_guarda()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.origem = 'grupo' then
    if tg_op = 'UPDATE' and auth.uid() is not null and new.estado is distinct from old.estado
       and not (public.usuario_e_master() and public.usuario_pode_usar_freelancers(new.unidade_id, 'editar')) then
      raise exception 'sem_permissao' using errcode = '42501';
    end if;
  elsif (tg_op = 'INSERT' or (auth.uid() is not null and new.estado = 'conferido' and old.estado <> 'conferido'))
    and exists (select 1 from public.freela_configuracoes c where c.unidade_id = new.unidade_id and (c.grupo_desde <= new.dia or (tg_op = 'INSERT' and c.grupo_desde is not null))) then
    raise exception 'usa_grupo' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.freela_grupo_guarda() from public, anon, authenticated;
drop trigger if exists freela_grupo_guarda on public.freela_checkins;
create trigger freela_grupo_guarda before insert or update on public.freela_checkins
  for each row execute function public.freela_grupo_guarda();

-- ══ 3. Títulos do QR: a diária do grupo fica de fora ═════════════════════
create or replace function public.freela_sincronizar_titulos(p_unidade_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c record;
  v_fin boolean;
  v_categoria uuid;
  v_caixa uuid;
  v_lancamento uuid;
  v_parcela uuid;
  v_aviso text;
  v_criados integer := 0;
  v_apagados integer := 0;
  v_pendentes integer := 0;
begin
  if p_unidade_id is null then
    raise exception 'parametro_invalido' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('freela_titulos:' || p_unidade_id, 0));

  -- 1. Títulos de conferências desfeitas. Só apaga título sem pagamento, de mês aberto e que
  -- ninguém mexeu no Financeiro. Senão o título fica e a diária volta a "conferida" ligada a ele,
  -- com o motivo (a conferência fica bloqueada enquanto há título saindo, então ela está pendente).
  for v_c in
    select c.id, c.titulo_a_remover, l.id as lancamento, l.criado_por, l.data_competencia,
           (l.atualizado_em is distinct from l.criado_em
              or exists (select 1 from public.fin_parcelas p where p.lancamento_id = l.id and p.atualizado_em is distinct from p.criado_em)) as editado,
           (select sum(p.valor) from public.fin_parcelas p where p.lancamento_id = l.id) as valor
      from public.freela_checkins c
      left join public.fin_lancamentos l on l.id = c.titulo_a_remover and l.unidade_id = p_unidade_id and l.origem = 'freelancer'
     where c.unidade_id = p_unidade_id and c.titulo_a_remover is not null
     for update of c
  loop
    if v_c.lancamento is null then
      -- Já não existe (apagado no Financeiro): nada a fazer.
      update public.freela_checkins set titulo_a_remover = null where id = v_c.id;
      continue;
    end if;
    v_aviso := case
      when exists (select 1 from public.fin_parcelas p join public.fin_baixas b on b.parcela_id = p.id
                    where p.lancamento_id = v_c.lancamento) then 'titulo_ja_pago'
      when exists (select 1 from public.fin_fechamentos fe
                    where fe.unidade_id = p_unidade_id and fe.competencia = date_trunc('month', v_c.data_competencia)::date and fe.fechado)
        then 'mes_fechado'
      when v_c.editado then 'titulo_editado'
    end;
    if v_aviso is not null then
      update public.freela_checkins
         set estado = 'conferido', valor = least(greatest(coalesce(v_c.valor, 1), 1), 10000), pago_no_caixa = false,
             motivo_recusa = null, conferido_por = v_c.criado_por, conferido_em = now(),
             lancamento_id = v_c.lancamento, titulo_gerado_em = now(), titulo_a_remover = null, titulo_aviso = v_aviso
       where id = v_c.id;
      insert into public.logs_auditoria (unidade_id, user_id, acao, entidade, entidade_id, dados_novos)
      values (p_unidade_id, v_c.criado_por, 'freela_manter_titulo', 'fin_lancamento', v_c.lancamento::text,
              jsonb_build_object('checkinId', v_c.id, 'motivo', v_aviso));
    else
      delete from public.fin_lancamentos where id = v_c.lancamento;
      update public.freela_checkins set titulo_a_remover = null where id = v_c.id;
      insert into public.logs_auditoria (unidade_id, user_id, acao, entidade, entidade_id, dados_antigos)
      values (p_unidade_id, v_c.criado_por, 'freela_apagar_titulo', 'fin_lancamento', v_c.lancamento::text,
              jsonb_build_object('checkinId', v_c.id, 'valor', v_c.valor, 'dataCompetencia', v_c.data_competencia));
      v_apagados := v_apagados + 1;
    end if;
  end loop;

  -- 2. Diárias conferidas sem título.
  select financeiro_gerencial_habilitado into v_fin from public.unidades where id = p_unidade_id;
  select id into v_categoria from public.fin_categorias
   where unidade_id = p_unidade_id and codigo_sistema = 'cmo_freelancers' and nivel = 'conta' and not arquivado;
  v_caixa := public.freela_conta_caixa(p_unidade_id);

  for v_c in
    select c.id, c.dia, c.valor, c.pago_no_caixa, c.conferido_por, c.titulo_aviso, f.nome, f.funcao
      from public.freela_checkins c join public.freelancers f on f.id = c.freelancer_id
     where c.unidade_id = p_unidade_id and c.estado = 'conferido' and c.titulo_gerado_em is null
       and c.origem <> 'grupo' -- a despesa do grupo nasce do pagamento, em freela_grupo_sincronizar
     order by c.dia, c.id
     for update of c
  loop
    v_aviso := case
      when not coalesce(v_fin, false) then 'financeiro_desligado'
      when v_categoria is null then 'sem_conta_freelancers'
      when exists (select 1 from public.fin_fechamentos fe
                    where fe.unidade_id = p_unidade_id and fe.competencia = date_trunc('month', v_c.dia)::date and fe.fechado)
        then 'mes_fechado'
      when v_c.pago_no_caixa and v_caixa is null then 'sem_conta_caixa'
    end;
    if v_aviso is not null then
      if v_aviso is distinct from v_c.titulo_aviso then
        update public.freela_checkins set titulo_aviso = v_aviso where id = v_c.id;
      end if;
      v_pendentes := v_pendentes + 1;
      continue;
    end if;

    insert into public.fin_lancamentos (unidade_id, tipo, categoria_id, descricao, data_competencia,
                                        conta_financeira_id, observacao, origem, criado_por)
    values (p_unidade_id, 'despesa', v_categoria,
            left('Diária freelancer - ' || v_c.nome || coalesce(' (' || v_c.funcao || ')', '') || ' - '
                 || to_char(v_c.dia, 'DD/MM/YYYY'), 200),
            v_c.dia, case when v_c.pago_no_caixa then v_caixa end,
            'Gerado pelo módulo Freelancers na conferência do gerente.', 'freelancer', v_c.conferido_por)
    returning id into v_lancamento;
    insert into public.fin_parcelas (unidade_id, lancamento_id, numero, total_parcelas, valor, data_prevista, conta_financeira_id)
    values (p_unidade_id, v_lancamento, 1, 1, v_c.valor, v_c.dia, case when v_c.pago_no_caixa then v_caixa end)
    returning id into v_parcela;
    if v_c.pago_no_caixa then
      insert into public.fin_baixas (unidade_id, parcela_id, tipo, conta_financeira_id, valor, data, observacao, criado_por)
      values (p_unidade_id, v_parcela, 'baixa', v_caixa, v_c.valor, v_c.dia, 'Pago pelo caixa (Freelancers).', v_c.conferido_por);
    end if;
    -- Sem sessão o gatilho da parcela não recalcula o status: recalcula aqui.
    update public.fin_parcelas
       set status = public.status_por_saldo_parcela(valor, public.saldo_baixado_parcela(id))
     where id = v_parcela;
    update public.freela_checkins
       set lancamento_id = v_lancamento, titulo_gerado_em = now(), titulo_aviso = null
     where id = v_c.id;
    insert into public.logs_auditoria (unidade_id, user_id, acao, entidade, entidade_id, dados_novos)
    values (p_unidade_id, v_c.conferido_por, 'freela_gerar_titulo', 'fin_lancamento', v_lancamento::text,
            jsonb_build_object('checkinId', v_c.id, 'dia', v_c.dia, 'valor', v_c.valor, 'pagoNoCaixa', v_c.pago_no_caixa));
    v_criados := v_criados + 1;
  end loop;

  return jsonb_build_object('criados', v_criados, 'apagados', v_apagados, 'pendentes', v_pendentes);
end;
$$;

-- ══ 4. Recebe a foto do Vini (só o servidor) ═════════════════════════════
-- Grava por chave de `desde` em diante. O que sumiu e não foi conferido sai; o que já foi conferido nunca muda aqui.
create or replace function public.freela_grupo_receber(p_unidade_id text, p_dados jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_desde date := (p_dados ->> 'desde')::date;
  v_x jsonb;
  v_pessoa uuid;
  v_valor numeric;
  v_repartido jsonb;
begin
  if p_unidade_id is null or v_desde is null or jsonb_typeof(p_dados -> 'pessoas') is distinct from 'array'
     or jsonb_typeof(p_dados -> 'diarias') is distinct from 'array' or jsonb_typeof(p_dados -> 'pagamentos') is distinct from 'array' then
    raise exception 'parametro_invalido' using errcode = '22023';
  end if;
  if not exists (select 1 from public.freela_configuracoes c join public.unidades u on u.id = c.unidade_id
                  where c.unidade_id = p_unidade_id and c.grupo_desde is not null and u.freelancers_habilitado) then
    return jsonb_build_object('situacao', 'desligado');
  end if;
  -- Mesma trava dos títulos: a foto não troca um pagamento enquanto ele está sendo lançado.
  perform pg_advisory_xact_lock(hashtextextended('freela_titulos:' || p_unidade_id, 0));

  for v_x in select * from jsonb_array_elements(p_dados -> 'pessoas') loop
    insert into public.freelancers (unidade_id, nome, funcao, grupo_chave, situacao)
    values (p_unidade_id, v_x ->> 'nome', v_x ->> 'setor', v_x ->> 'chave', 'ativo')
    on conflict (unidade_id, grupo_chave) do update
      set nome = excluded.nome, funcao = coalesce(excluded.funcao, public.freelancers.funcao)
      where public.freelancers.nome is distinct from excluded.nome
         or public.freelancers.funcao is distinct from coalesce(excluded.funcao, public.freelancers.funcao);
  end loop;

  -- A pessoa provisória virou outra: o pagamento direto registrado nela acompanha.
  for v_x in select * from jsonb_array_elements(coalesce(p_dados -> 'juntadas', '[]'::jsonb)) loop
    update public.freela_pagamentos p set freelancer_id = para.id from public.freelancers de, public.freelancers para
     where de.unidade_id = p_unidade_id and de.grupo_chave = v_x ->> 'de' and para.unidade_id = p_unidade_id and para.grupo_chave = v_x ->> 'para'
       and p.unidade_id = p_unidade_id and p.freelancer_id = de.id and p.chave like 'h%';
  end loop;

  for v_x in select * from jsonb_array_elements(p_dados -> 'diarias') loop
    select id into v_pessoa from public.freelancers where unidade_id = p_unidade_id and grupo_chave = v_x ->> 'pessoa';
    if v_pessoa is null or (v_x ->> 'dia')::date < v_desde then
      raise exception 'parametro_invalido' using errcode = '22023';
    end if;
    v_valor := round((v_x ->> 'valor')::numeric / 100, 2);
    if v_valor not between 1 and 10000 then
      v_valor := null;
    end if;
    insert into public.freela_checkins as c (unidade_id, freelancer_id, dia, entrada_em, origem, valor_informado, marcada_paga, sem_prova, talvez_paga, grupo_duvida)
    values (p_unidade_id, v_pessoa, (v_x ->> 'dia')::date, ((v_x ->> 'dia') || ' 12:00-03')::timestamptz, 'grupo', v_valor,
            (v_x ->> 'marcada_paga')::boolean, coalesce(round((v_x ->> 'sem_prova')::numeric / 100, 2), 0), coalesce((v_x ->> 'talvez_paga')::boolean, false), (v_x ->> 'duvida')::boolean)
    on conflict (freelancer_id, dia) do update
      set valor_informado = excluded.valor_informado, marcada_paga = excluded.marcada_paga, sem_prova = excluded.sem_prova, talvez_paga = excluded.talvez_paga, grupo_duvida = excluded.grupo_duvida,
          -- Corrigida depois da conferência: volta para conferir com o valor novo (a despesa nasce do pagamento, não daqui).
          grupo_mudou = c.grupo_mudou or (c.estado = 'conferido' and c.valor is distinct from excluded.valor_informado) or c.motivo_recusa is not distinct from 'tirada no grupo',
          estado = case when (c.estado = 'conferido' and c.valor is distinct from excluded.valor_informado) or c.motivo_recusa is not distinct from 'tirada no grupo' then 'pendente' else c.estado end,
          valor = case when c.estado = 'conferido' and c.valor is not distinct from excluded.valor_informado then c.valor end,
          motivo_recusa = nullif(c.motivo_recusa, 'tirada no grupo'),
          conferido_por = case when (c.estado = 'conferido' and c.valor is distinct from excluded.valor_informado) or c.motivo_recusa is not distinct from 'tirada no grupo' then null else c.conferido_por end,
          conferido_em = case when (c.estado = 'conferido' and c.valor is distinct from excluded.valor_informado) or c.motivo_recusa is not distinct from 'tirada no grupo' then null else c.conferido_em end
      where c.origem = 'grupo';
  end loop;
  delete from public.freela_checkins c using public.freelancers f
   where f.id = c.freelancer_id and c.unidade_id = p_unidade_id and c.origem = 'grupo' and c.dia >= v_desde and c.estado = 'pendente'
     and not exists (select 1 from jsonb_array_elements(p_dados -> 'diarias') d
                      where d ->> 'pessoa' = f.grupo_chave and (d ->> 'dia')::date = c.dia);
  -- Conferida que o grupo tirou ("não trabalhou") sai da conta, mas fica o registro de quem tinha conferido.
  update public.freela_checkins c set grupo_mudou = true, estado = 'recusado', valor = null, motivo_recusa = 'tirada no grupo' from public.freelancers f
   where f.id = c.freelancer_id and c.unidade_id = p_unidade_id and c.origem = 'grupo' and c.dia >= v_desde and c.estado = 'conferido'
     and not exists (select 1 from jsonb_array_elements(p_dados -> 'diarias') d
                      where d ->> 'pessoa' = f.grupo_chave and (d ->> 'dia')::date = c.dia);

  for v_x in select * from jsonb_array_elements(p_dados -> 'pagamentos') loop
    v_pessoa := null;
    if v_x ->> 'pessoa' is not null then
      select id into v_pessoa from public.freelancers where unidade_id = p_unidade_id and grupo_chave = v_x ->> 'pessoa';
    end if;
    if (v_x ->> 'pessoa' is not null and v_pessoa is null) or (v_x ->> 'dia')::date < v_desde then
      raise exception 'parametro_invalido' using errcode = '22023';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('dia', d ->> 'dia', 'meio', d ->> 'meio', 'valor', round((d ->> 'valor')::numeric / 100, 2)) order by d ->> 'dia', d ->> 'meio'), '[]'::jsonb)
      into v_repartido from jsonb_array_elements(v_x -> 'diarias') d where (d ->> 'valor')::numeric > 0;
    insert into public.freela_pagamentos as p (unidade_id, chave, freelancer_id, dia, data, tipo, pix, dinheiro, pagador, comprovante, a_descontar, alerta_com, favorecido, diarias)
    values (p_unidade_id, v_x ->> 'chave', v_pessoa, (v_x ->> 'dia')::date, (v_x ->> 'data')::date, v_x ->> 'tipo',
            round((v_x ->> 'pix')::numeric / 100, 2), round((v_x ->> 'dinheiro')::numeric / 100, 2), v_x ->> 'pagador',
            (v_x ->> 'comprovante')::boolean, coalesce(round((v_x ->> 'a_descontar')::numeric / 100, 2), 0), v_x ->> 'alerta_com', v_x ->> 'favorecido', v_repartido)
    on conflict (unidade_id, chave) do update
      set freelancer_id = case when p.estado = 'pendente' then excluded.freelancer_id else p.freelancer_id end,
          dia = case when p.estado = 'pendente' then excluded.dia else p.dia end,
          data = case when p.estado = 'pendente' then excluded.data else p.data end,
          tipo = case when p.estado = 'pendente' then excluded.tipo else p.tipo end,
          pix = case when p.estado = 'pendente' then excluded.pix else p.pix end,
          dinheiro = case when p.estado = 'pendente' then excluded.dinheiro else p.dinheiro end,
          pagador = case when p.estado = 'pendente' then excluded.pagador else p.pagador end,
          comprovante = excluded.comprovante, favorecido = excluded.favorecido,
          -- O alerta que nasceu do registro direto fica até o Vini saber dele (ele recebe o registro na resposta desta foto).
          alerta_com = coalesce(excluded.alerta_com, case when p.alerta_com like 'h%' and exists (
            select 1 from public.freela_pagamentos h where h.unidade_id = p_unidade_id and h.chave = p.alerta_com) then p.alerta_com end),
          a_descontar = case when p.estado = 'pendente' then excluded.a_descontar else p.a_descontar end,
          diarias = case when p.estado = 'pendente' then excluded.diarias else p.diarias end,
          mudou = p.estado <> 'pendente' and (p.freelancer_id, p.data, p.tipo, p.pix, p.dinheiro, p.pagador, p.a_descontar, p.diarias)
            is distinct from (excluded.freelancer_id, excluded.data, excluded.tipo, excluded.pix, excluded.dinheiro, excluded.pagador, excluded.a_descontar, excluded.diarias);
  end loop;
  delete from public.freela_pagamentos p
   where p.unidade_id = p_unidade_id and p.dia >= v_desde and p.estado = 'pendente'
     and not exists (select 1 from jsonb_array_elements(p_dados -> 'pagamentos') d where d ->> 'chave' = p.chave);
  update public.freela_pagamentos p set mudou = true
   where p.unidade_id = p_unidade_id and p.dia >= v_desde and p.estado <> 'pendente' and not p.mudou and p.chave like 'g%'
     and not exists (select 1 from jsonb_array_elements(p_dados -> 'pagamentos') d where d ->> 'chave' = p.chave);

  -- Cadastro provisório que virou outra pessoa depois da resposta no grupo.
  delete from public.freelancers f
   where f.unidade_id = p_unidade_id and f.grupo_chave is not null and f.whatsapp is null
     and not exists (select 1 from public.freela_checkins c where c.freelancer_id = f.id)
     and not exists (select 1 from public.freela_pagamentos p where p.freelancer_id = f.id);
  -- De volta ao Vini: o que a Zatti resolveu e registrou aqui, para ele não perguntar no grupo o que já está certo.
  return jsonb_build_object('situacao', 'ligado',
    'resolvidos', (select coalesce(jsonb_agg(jsonb_build_array(p.chave, r) order by p.chave, r), '[]'::jsonb) from public.freela_pagamentos p, unnest(p.alertas_resolvidos) r where p.unidade_id = p_unidade_id),
    'diretos', (select coalesce(jsonb_agg(jsonb_build_object('chave', p.chave, 'pessoa', f.grupo_chave, 'data', p.data, 'valor', (p.pix * 100)::integer, 'pagador', p.pagador,
        'diarias', (select coalesce(jsonb_agg(jsonb_build_object('dia', d ->> 'dia', 'valor', ((d ->> 'valor')::numeric * 100)::integer)), '[]'::jsonb) from jsonb_array_elements(p.diarias) d)) order by p.chave), '[]'::jsonb)
      from public.freela_pagamentos p join public.freelancers f on f.id = p.freelancer_id where p.unidade_id = p_unidade_id and p.chave like 'h%'),
    'diarias', jsonb_array_length(p_dados -> 'diarias'), 'pagamentos', jsonb_array_length(p_dados -> 'pagamentos'));
end;
$$;
revoke all on function public.freela_grupo_receber(text, jsonb) from public, anon, authenticated;
grant execute on function public.freela_grupo_receber(text, jsonb) to service_role;

-- ══ 5. Conferência (só a Zatti) ══════════════════════════════════════════
create or replace function public.freela_grupo_pode_conferir(p_unidade_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.usuario_e_master() and public.usuario_pode_usar_freelancers(p_unidade_id, 'editar')
$$;
revoke all on function public.freela_grupo_pode_conferir(text) from public, anon;
grant execute on function public.freela_grupo_pode_conferir(text) to authenticated;

-- Marca do que está na tela: se o grupo mudar um valor entre abrir e conferir, a conferência não passa.
create or replace function public.freela_grupo_marca_dia(p_unidade_id text, p_dia date)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.freela_grupo_pode_conferir(p_unidade_id) then
    raise exception 'sem_permissao' using errcode = '42501';
  end if;
  return (select md5(coalesce(string_agg(x, ';' order by x), '')) from (
    select concat_ws('|', c.id, c.valor_informado, c.marcada_paga, c.sem_prova, c.talvez_paga, c.grupo_duvida, c.estado) as x from public.freela_checkins c
     where c.unidade_id = p_unidade_id and c.dia = p_dia and c.origem = 'grupo'
    union all
    select concat_ws('|', p.id, p.freelancer_id, p.data, p.tipo, p.pix, p.dinheiro, p.a_descontar, p.pagador, p.diarias, p.estado, p.alerta_com, p.alerta_aberto, p.mudou)
      from public.freela_pagamentos p where p.unidade_id = p_unidade_id and p.dia = p_dia) q);
end;
$$;
revoke all on function public.freela_grupo_marca_dia(text, date) from public, anon;
grant execute on function public.freela_grupo_marca_dia(text, date) to authenticated;

-- Confere o dia inteiro: as diárias com valor e sem dúvida, e os pagamentos do dia que já têm destino certo.
create or replace function public.freela_grupo_conferir_dia(p_unidade_id text, p_dia date, p_marca text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_desde date;
  v_diarias integer;
  v_pagamentos integer;
begin
  if not public.freela_grupo_pode_conferir(p_unidade_id) then
    raise exception 'sem_permissao' using errcode = '42501';
  end if;
  select grupo_desde into v_desde from public.freela_configuracoes where unidade_id = p_unidade_id;
  if v_desde is null or p_dia is null or p_dia < v_desde then
    return jsonb_build_object('codigo', 'antes_do_inicio');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('freela_titulos:' || p_unidade_id, 0));
  if p_marca is distinct from public.freela_grupo_marca_dia(p_unidade_id, p_dia) then
    return jsonb_build_object('codigo', 'mudou_na_tela');
  end if;
  update public.freela_checkins
     set estado = 'conferido', valor = valor_informado, conferido_por = auth.uid(), conferido_em = now(), grupo_mudou = false
   where unidade_id = p_unidade_id and dia = p_dia and origem = 'grupo' and estado = 'pendente'
     and valor_informado is not null and not grupo_duvida;
  get diagnostics v_diarias = row_count;
  update public.freela_pagamentos p
     set estado = 'conferido', conferido_por = auth.uid(), conferido_em = now(), mudou = false
   where p.unidade_id = p_unidade_id and p.dia = p_dia and p.estado = 'pendente' and p.pagador <> 'outro'
     -- Possível dobro em aberto e correção do grupo ainda não relida ficam de fora.
     and not p.alerta_aberto and not p.mudou
     and (p.tipo in ('passagem', 'combustivel')
          or (p.tipo = 'freela' and p.freelancer_id is not null
              and (select coalesce(sum((d ->> 'valor')::numeric), 0) from jsonb_array_elements(p.diarias) d) = p.pix + p.dinheiro - p.a_descontar));
  get diagnostics v_pagamentos = row_count;
  insert into public.logs_auditoria (unidade_id, user_id, acao, entidade, entidade_id, dados_novos)
  values (p_unidade_id, auth.uid(), 'freela_grupo_conferir_dia', 'freela_dia', p_dia::text,
          jsonb_build_object('diarias', v_diarias, 'pagamentos', v_pagamentos));
  return jsonb_build_object('codigo', 'ok', 'diarias', v_diarias, 'pagamentos', v_pagamentos);
end;
$$;
revoke all on function public.freela_grupo_conferir_dia(text, date, text) from public, anon;
grant execute on function public.freela_grupo_conferir_dia(text, date, text) to authenticated;

create or replace function public.freela_grupo_desfazer_pagamento(p_pagamento_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p record;
begin
  select * into v_p from public.freela_pagamentos where id = p_pagamento_id for update;
  if not found or not public.freela_grupo_pode_conferir(v_p.unidade_id) then
    raise exception 'sem_permissao' using errcode = '42501';
  end if;
  if v_p.estado <> 'conferido' then
    return 'ja_pendente';
  end if;
  if v_p.chave like 'h%' then
    -- Registrado à mão e sem despesa: desfazer é tirar o registro.
    delete from public.freela_pagamentos where id = v_p.id;
    -- O número pode voltar a ser usado: nem o alerta nem o "já resolvido" dele ficam para trás.
    update public.freela_pagamentos set alerta_com = nullif(alerta_com, v_p.chave), alertas_resolvidos = array_remove(alertas_resolvidos, v_p.chave)
     where unidade_id = v_p.unidade_id and (alerta_com = v_p.chave or v_p.chave = any (alertas_resolvidos));
  else
    update public.freela_pagamentos set estado = 'desfazendo', aviso = null where id = v_p.id;
  end if;
  insert into public.logs_auditoria (unidade_id, user_id, acao, entidade, entidade_id, dados_antigos)
  values (v_p.unidade_id, auth.uid(), 'freela_grupo_desfazer', 'freela_pagamento', v_p.id::text, to_jsonb(v_p));
  return 'ok';
end;
$$;
revoke all on function public.freela_grupo_desfazer_pagamento(uuid) from public, anon;
grant execute on function public.freela_grupo_desfazer_pagamento(uuid) to authenticated;

-- Possível dobro conferido pela Zatti: volta ao caminho normal, junto com o par dele.
create or replace function public.freela_grupo_resolver_alerta(p_pagamento_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p record;
begin
  select * into v_p from public.freela_pagamentos where id = p_pagamento_id for update;
  if not found or not public.freela_grupo_pode_conferir(v_p.unidade_id) then
    raise exception 'sem_permissao' using errcode = '42501';
  end if;
  if not v_p.alerta_aberto then
    return 'ok';
  end if;
  update public.freela_pagamentos
     set alertas_resolvidos = array_append(alertas_resolvidos, case when id = v_p.id then v_p.alerta_com else v_p.chave end)
   where unidade_id = v_p.unidade_id and (id = v_p.id or (chave = v_p.alerta_com and alerta_com = v_p.chave));
  insert into public.logs_auditoria (unidade_id, user_id, acao, entidade, entidade_id, dados_antigos)
  values (v_p.unidade_id, auth.uid(), 'freela_grupo_resolver_alerta', 'freela_pagamento', v_p.id::text, jsonb_build_object('alertaCom', v_p.alerta_com));
  return 'ok';
end;
$$;
revoke all on function public.freela_grupo_resolver_alerta(uuid) from public, anon;
grant execute on function public.freela_grupo_resolver_alerta(uuid) to authenticated;

-- Pagamento direto que o grupo não mostra (extrato da ForcePay, da Scheila ou do Sérgio): fecha as diárias, sem despesa,
-- porque já entra pelo extrato de quem pagou. Sem saber os dias, entra sem dia e não abate nada.
create or replace function public.freela_grupo_registrar_direto(p_unidade_id text, p_freelancer_id uuid, p_data date, p_valor numeric, p_pagador text, p_diarias jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_desde date;
  v_numero integer;
  v_id uuid;
begin
  if not public.freela_grupo_pode_conferir(p_unidade_id) then
    raise exception 'sem_permissao' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('freela_titulos:' || p_unidade_id, 0));
  select grupo_desde into v_desde from public.freela_configuracoes where unidade_id = p_unidade_id;
  if v_desde is null or p_data is null or p_data < v_desde or p_data > public.freela_hoje() then
    return 'dia_invalido';
  end if;
  if p_valor is null or p_valor < 1 or p_valor > 100000 or p_pagador is null or p_pagador not in ('scheila', 'sergio', 'forcepay') then
    return 'valor_invalido';
  end if;
  if not exists (select 1 from public.freelancers where id = p_freelancer_id and unidade_id = p_unidade_id and grupo_chave is not null) then
    return 'nao_encontrado';
  end if;
  if jsonb_typeof(p_diarias) is distinct from 'array'
     or exists (select 1 from jsonb_array_elements(p_diarias) d where coalesce((d ->> 'valor')::numeric, 0) <= 0
                 or not exists (select 1 from public.freela_checkins c where c.freelancer_id = p_freelancer_id and c.unidade_id = p_unidade_id
                                 and c.origem = 'grupo' and c.estado <> 'recusado' and c.dia = (d ->> 'dia')::date
                                 and not c.marcada_paga -- a lista diz que já foi paga
                                 -- Nunca passa do que falta na diária.
                                 and (d ->> 'valor')::numeric <= coalesce(c.valor, c.valor_informado, 0) - (
                                   select coalesce(sum((x ->> 'valor')::numeric), 0) from public.freela_pagamentos p, jsonb_array_elements(p.diarias) x
                                    where p.unidade_id = p_unidade_id and p.freelancer_id = p_freelancer_id and p.tipo = 'freela' and x ->> 'dia' = d ->> 'dia')))
     or (select count(*) <> count(distinct d ->> 'dia') or coalesce(sum((d ->> 'valor')::numeric), 0) > p_valor from jsonb_array_elements(p_diarias) d) then
    return 'dias_invalidos';
  end if;
  if exists (select 1 from public.freela_pagamentos where unidade_id = p_unidade_id and chave like 'h%' and freelancer_id = p_freelancer_id
              and data = p_data and pix = round(p_valor, 2) and pagador = p_pagador) then
    return 'ja_registrado';
  end if;
  select coalesce(max(substr(chave, 2)::integer), 0) + 1 into v_numero from public.freela_pagamentos where unidade_id = p_unidade_id and chave like 'h%';
  insert into public.freela_pagamentos (unidade_id, chave, freelancer_id, dia, data, tipo, pix, pagador, diarias, estado, conferido_por, conferido_em)
  values (p_unidade_id, 'h' || v_numero, p_freelancer_id, p_data, p_data, 'freela', round(p_valor, 2), p_pagador,
          (select coalesce(jsonb_agg(jsonb_build_object('dia', d ->> 'dia', 'meio', 'pix', 'valor', round((d ->> 'valor')::numeric, 2)) order by d ->> 'dia'), '[]'::jsonb) from jsonb_array_elements(p_diarias) d),
          'conferido', auth.uid(), now())
  returning id into v_id;
  -- Mesma pessoa e mesmo valor em até 3 dias: pode ser a mesma transferência que o grupo já mostrou.
  update public.freela_pagamentos set alerta_com = 'h' || v_numero
   where unidade_id = p_unidade_id and chave like 'g%' and freelancer_id = p_freelancer_id and tipo not in ('passagem', 'combustivel')
     and pix + dinheiro = round(p_valor, 2) and abs(data - p_data) <= 3 and not alerta_aberto;
  insert into public.logs_auditoria (unidade_id, user_id, acao, entidade, entidade_id, dados_novos)
  values (p_unidade_id, auth.uid(), 'freela_grupo_registrar_direto', 'freela_pagamento', v_id::text,
          jsonb_build_object('data', p_data, 'valor', p_valor, 'pagador', p_pagador, 'diarias', p_diarias));
  return 'ok';
end;
$$;
revoke all on function public.freela_grupo_registrar_direto(text, uuid, date, numeric, text, jsonb) from public, anon;
grant execute on function public.freela_grupo_registrar_direto(text, uuid, date, numeric, text, jsonb) to authenticated;

-- ══ 6. Despesa a partir do pagamento conferido (só o servidor) ═══════════
create or replace function public.freela_grupo_sincronizar(p_unidade_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg record;
  v_fin boolean;
  v_p record;
  v_l record;
  v_b record;
  v_categoria uuid;
  v_conta uuid;
  v_lancamento uuid;
  v_parcela uuid;
  v_aviso text;
  v_linhas jsonb;
  v_criados integer := 0;
  v_apagados integer := 0;
  v_pendentes integer := 0;
begin
  if p_unidade_id is null then
    raise exception 'parametro_invalido' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('freela_titulos:' || p_unidade_id, 0));
  select grupo_desde, grupo_conta_pix_id, grupo_conta_dinheiro_id into v_cfg from public.freela_configuracoes where unidade_id = p_unidade_id;
  select financeiro_gerencial_habilitado into v_fin from public.unidades where id = p_unidade_id;

  -- 1. Desfeitos: o título sai junto com a baixa que nasceu com ele. Mês fechado ou título mexido: fica como estava.
  for v_p in select * from public.freela_pagamentos where unidade_id = p_unidade_id and estado = 'desfazendo' for update loop
    v_aviso := case
      when exists (select 1 from public.freela_pagamento_titulos t join public.fin_fechamentos fe on fe.unidade_id = p_unidade_id and fe.fechado
                    where t.pagamento_id = v_p.id and t.lancamento_id is not null
                      and fe.competencia in (date_trunc('month', t.dia)::date, date_trunc('month', v_p.data)::date)) then 'mes_fechado'
      when exists (select 1 from public.freela_pagamento_titulos t join public.fin_lancamentos l on l.id = t.lancamento_id
                    left join public.fin_parcelas pa on pa.lancamento_id = l.id
                    where t.pagamento_id = v_p.id
                      and (l.atualizado_em is distinct from l.criado_em or pa.atualizado_em is distinct from pa.criado_em
                           or exists (select 1 from public.fin_baixas b where b.parcela_id = pa.id and b.criado_em is distinct from pa.criado_em)))
        then 'titulo_editado'
      -- Baixa ligada ao extrato, mesmo com a conciliação já desfeita, não pode ser apagada.
      when exists (select 1 from public.freela_pagamento_titulos t
                    left join public.fin_parcelas pa on pa.lancamento_id = t.lancamento_id
                    left join public.fin_baixas b on b.parcela_id = pa.id
                    join public.fin_conciliacao_decisao_vinculos v on v.lancamento_id = t.lancamento_id or v.parcela_id = pa.id or v.baixa_id = b.id
                    where t.pagamento_id = v_p.id) then 'conciliado'
    end;
    if v_aviso is not null then
      update public.freela_pagamentos set estado = 'conferido', aviso = v_aviso where id = v_p.id;
      continue;
    end if;
    begin
      delete from public.fin_lancamentos l using public.freela_pagamento_titulos t where t.pagamento_id = v_p.id and l.id = t.lancamento_id;
    exception when foreign_key_violation then
      -- Outro vínculo do Financeiro segura o título: só este volta, os outros pagamentos seguem.
      update public.freela_pagamentos set estado = 'conferido', aviso = 'conciliado' where id = v_p.id;
      continue;
    end;
    delete from public.freela_pagamento_titulos where pagamento_id = v_p.id;
    update public.freela_pagamentos
       set estado = 'pendente', conferido_por = null, conferido_em = null, titulo_gerado_em = null, aviso = null -- `mudou` fica: só a próxima leitura do grupo traz o valor novo
     where id = v_p.id;
    v_apagados := v_apagados + 1;
  end loop;

  -- 2. Conferidos sem título. Pago direto pela dona não entra: a despesa já vem do extrato dela.
  for v_p in
    select p.*, f.funcao from public.freela_pagamentos p left join public.freelancers f on f.id = p.freelancer_id
     where p.unidade_id = p_unidade_id and p.estado = 'conferido' and p.titulo_gerado_em is null
       and p.pagador = 'luciane' and p.tipo in ('freela', 'passagem', 'combustivel') and p.dia >= v_cfg.grupo_desde
     order by p.data, p.chave for update of p
  loop
    select id into v_categoria from public.fin_categorias
     where unidade_id = p_unidade_id and nivel = 'conta' and not arquivado
       and codigo_sistema = case v_p.tipo when 'freela' then 'cmo_freelancers' when 'passagem' then 'cmo_vale_transporte' else 'cmo_vale_combustivel' end;
    -- Diária de antes do início fica só como registro.
    v_linhas := case when v_p.tipo = 'freela' then v_p.diarias
      else (select jsonb_agg(x) from (
              select jsonb_build_object('dia', v_p.dia, 'meio', 'pix', 'valor', v_p.pix) as x where v_p.pix > 0
              union all select jsonb_build_object('dia', v_p.dia, 'meio', 'dinheiro', 'valor', v_p.dinheiro) where v_p.dinheiro > 0) q) end;
    select coalesce(jsonb_agg(x), '[]'::jsonb) into v_linhas from jsonb_array_elements(v_linhas) x where (x ->> 'dia')::date >= v_cfg.grupo_desde;
    v_aviso := case
      when not coalesce(v_fin, false) then 'financeiro_desligado'
      when v_categoria is null then 'sem_conta_plano'
      when exists (select 1 from public.fin_fechamentos fe where fe.unidade_id = p_unidade_id and fe.fechado
                    and (fe.competencia = date_trunc('month', v_p.data)::date
                         or fe.competencia in (select date_trunc('month', (x ->> 'dia')::date)::date from jsonb_array_elements(v_linhas) x))) then 'mes_fechado'
      when exists (select 1 from jsonb_array_elements(v_linhas) x
                    where not exists (select 1 from public.fin_contas_financeiras c where c.unidade_id = p_unidade_id and c.ativo
                                       and c.id = case x ->> 'meio' when 'pix' then v_cfg.grupo_conta_pix_id else v_cfg.grupo_conta_dinheiro_id end)) then 'sem_conta_caixa'
    end;
    if v_aviso is not null then
      update public.freela_pagamentos set aviso = v_aviso where id = v_p.id and aviso is distinct from v_aviso;
      v_pendentes := v_pendentes + 1;
      continue;
    end if;

    for v_l in select (x ->> 'dia')::date as dia, sum((x ->> 'valor')::numeric) as valor, bool_or(x ->> 'meio' = 'pix') as tem_pix
                 from jsonb_array_elements(v_linhas) x group by 1 order by 1
    loop
      v_conta := case when v_l.tem_pix then v_cfg.grupo_conta_pix_id else v_cfg.grupo_conta_dinheiro_id end;
      insert into public.fin_lancamentos (unidade_id, tipo, categoria_id, descricao, data_competencia, conta_financeira_id, observacao, origem, criado_por)
      values (p_unidade_id, 'despesa', v_categoria,
              -- Sem o nome: quem vê o Financeiro não pode montar a frequência de cada um. Quem recebeu fica em freela_pagamento_titulos.
              left(case v_p.tipo when 'freela' then 'Diária freelancer' when 'passagem' then 'Passagem de freelancer' else 'Combustível de freelancer' end
                   || coalesce(', ' || v_p.funcao, '') || ', ' || to_char(v_l.dia, 'DD/MM/YYYY'), 200),
              v_l.dia, v_conta, 'Pagamento conferido, lido do grupo de freelancers.', 'freelancer', v_p.conferido_por)
      returning id into v_lancamento;
      insert into public.fin_parcelas (unidade_id, lancamento_id, numero, total_parcelas, valor, data_prevista, conta_financeira_id)
      values (p_unidade_id, v_lancamento, 1, 1, v_l.valor, v_p.data, v_conta)
      returning id into v_parcela;
      for v_b in select x ->> 'meio' as meio, sum((x ->> 'valor')::numeric) as valor from jsonb_array_elements(v_linhas) x where (x ->> 'dia')::date = v_l.dia group by 1 loop
        insert into public.fin_baixas (unidade_id, parcela_id, tipo, conta_financeira_id, valor, data, observacao, criado_por)
        values (p_unidade_id, v_parcela, 'baixa', case v_b.meio when 'pix' then v_cfg.grupo_conta_pix_id else v_cfg.grupo_conta_dinheiro_id end,
                v_b.valor, v_p.data, case v_b.meio when 'pix' then 'Pix, grupo de freelancers.' else 'Em dinheiro, grupo de freelancers.' end, v_p.conferido_por);
      end loop;
      -- Sem sessão o gatilho da parcela não recalcula o status: recalcula aqui.
      update public.fin_parcelas set status = public.status_por_saldo_parcela(valor, public.saldo_baixado_parcela(id)) where id = v_parcela;
      insert into public.freela_pagamento_titulos (pagamento_id, unidade_id, dia, valor, lancamento_id) values (v_p.id, p_unidade_id, v_l.dia, v_l.valor, v_lancamento);
      insert into public.logs_auditoria (unidade_id, user_id, acao, entidade, entidade_id, dados_novos)
      values (p_unidade_id, v_p.conferido_por, 'freela_gerar_titulo', 'fin_lancamento', v_lancamento::text,
              jsonb_build_object('pagamentoId', v_p.id, 'dia', v_l.dia, 'valor', v_l.valor));
      v_criados := v_criados + 1;
    end loop;
    update public.freela_pagamentos set titulo_gerado_em = now(), aviso = null where id = v_p.id;
  end loop;
  return jsonb_build_object('criados', v_criados, 'apagados', v_apagados, 'pendentes', v_pendentes);
end;
$$;
revoke all on function public.freela_grupo_sincronizar(text) from public, anon, authenticated;
grant execute on function public.freela_grupo_sincronizar(text) to service_role;

revoke execute on function public.freela_grupo_receber(text, jsonb) from vini_operador;
revoke execute on function public.freela_grupo_pode_conferir(text) from vini_operador;
revoke execute on function public.freela_grupo_conferir_dia(text, date, text) from vini_operador;
revoke execute on function public.freela_grupo_desfazer_pagamento(uuid) from vini_operador;
revoke execute on function public.freela_grupo_marca_dia(text, date) from vini_operador;
revoke execute on function public.freela_grupo_resolver_alerta(uuid) from vini_operador;
revoke execute on function public.freela_grupo_registrar_direto(text, uuid, date, numeric, text, jsonb) from vini_operador;
revoke execute on function public.freela_grupo_guarda() from vini_operador;
revoke execute on function public.freela_grupo_ve_tudo() from vini_operador;
revoke execute on function public.freela_grupo_dia_com_nomes(text, date) from vini_operador;
revoke execute on function public.freela_grupo_sincronizar(text) from vini_operador;

commit;
