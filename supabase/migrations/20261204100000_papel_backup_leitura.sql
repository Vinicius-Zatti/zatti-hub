-- Papel só de leitura do backup diário (serviço backup-zatti-hub no Railway). LGPD, Vinícius em
-- 04/12/2026: o backup deixa de usar o usuário postgres, que pode tudo no banco.
--
-- O que ele pode: ler todas as tabelas e sequências (pg_read_all_data, inclusive as que nascerem
-- depois) e ignorar RLS na leitura (BYPASSRLS). O pg_dump exige o BYPASSRLS: com RLS ligado e sem
-- ele, o dump para com erro em vez de sair incompleto. Toda sessão nasce READ ONLY.
-- O que ele não pode: escrever, apagar, alterar estrutura, criar papel ou banco, replicar.
-- A senha é definida fora do repositório (verificador SCRAM gerado no cofre local de Vinícius).

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'backup_leitura') then
    create role backup_leitura login inherit bypassrls connection limit 4;
  end if;
end
$$;

-- Sem ALTER ROLE dos atributos: no Supabase só superusuário mexe em SUPERUSER/REPLICATION, mesmo
-- para negar (CI, 04/12). O CREATE acima já nasce sem eles, e a conferência abaixo garante.
alter role backup_leitura set default_transaction_read_only = on;
alter role backup_leitura set idle_in_transaction_session_timeout = '15min';

grant pg_read_all_data to backup_leitura;

-- Conferência: se qualquer coisa abaixo falhar, a migração inteira volta atrás.
do $$
declare
  v_papel record;
  v_sem_leitura text;
  v_escreve text;
begin
  select rolbypassrls, rolsuper, rolcreaterole, rolcreatedb, rolreplication
    into v_papel from pg_roles where rolname = 'backup_leitura';
  if not v_papel.rolbypassrls then
    raise exception 'backup_leitura sem BYPASSRLS: o pg_dump não conseguiria ler as tabelas com RLS';
  end if;
  if v_papel.rolsuper or v_papel.rolcreaterole or v_papel.rolcreatedb or v_papel.rolreplication then
    raise exception 'backup_leitura com atributo além de leitura';
  end if;

  select string_agg(format('%I.%I', schemaname, tablename), ', ' order by schemaname, tablename)
    into v_sem_leitura
    from pg_tables
   where schemaname in ('public', 'auth', 'supabase_migrations')
     and not has_table_privilege('backup_leitura', format('%I.%I', schemaname, tablename), 'SELECT');
  if v_sem_leitura is not null then
    raise exception 'backup_leitura sem leitura em: %', v_sem_leitura;
  end if;
  if to_regclass('storage.objects') is not null
     and not has_table_privilege('backup_leitura', 'storage.objects', 'SELECT') then
    raise exception 'backup_leitura sem leitura em storage.objects (lista de documentos da Verato)';
  end if;

  select string_agg(format('%I.%I', schemaname, tablename), ', ' order by schemaname, tablename)
    into v_escreve
    from pg_tables
   where schemaname in ('public', 'auth', 'supabase_migrations', 'storage')
     and has_table_privilege('backup_leitura', format('%I.%I', schemaname, tablename),
                             'INSERT, UPDATE, DELETE, TRUNCATE');
  if v_escreve is not null then
    raise exception 'backup_leitura consegue escrever em: %', v_escreve;
  end if;
end
$$;
