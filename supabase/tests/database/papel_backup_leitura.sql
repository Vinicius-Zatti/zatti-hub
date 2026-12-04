-- Papel do backup diário (04/12/2026, LGPD): lê tudo, não escreve nada.
-- Prova: atributos do papel, sessão READ ONLY, leitura de public/auth/storage com RLS ignorado
-- na leitura, e recusa de escrita mesmo com default_transaction_read_only desligado à mão.

begin;

create extension if not exists pgtap with schema extensions;

select plan(11);

-- A senha entra como verificador SCRAM (gerado no cofre), nunca em texto puro. Valor de teste.
select lives_ok(
  $$ alter role backup_leitura with password 'SCRAM-SHA-256$4096:c2FsdGRldGVzdGUxMjM0NQ==$WrMxSUMJouOqRiACXxaKSOXtmpfI25FVDF3XkayUPjo=:+ixbm/GtelRAniyS9hUofVgQ53URNNORCYuMuV2HY9M=' $$,
  'quem aplica a migração consegue definir a senha do backup_leitura por verificador SCRAM'
);

select ok((select rolcanlogin and rolbypassrls from pg_roles where rolname = 'backup_leitura'),
  'backup_leitura entra no banco e lê sem filtro de RLS (exigência do pg_dump)');
select ok((select not (rolsuper or rolcreaterole or rolcreatedb or rolreplication) from pg_roles where rolname = 'backup_leitura'),
  'backup_leitura não é superusuário nem cria papel, banco ou réplica');
select ok(pg_has_role('backup_leitura', 'pg_read_all_data', 'USAGE'),
  'backup_leitura herda pg_read_all_data (tabela nova também entra no backup)');
select ok(not pg_has_role('backup_leitura', 'pg_write_all_data', 'USAGE'),
  'backup_leitura não tem pg_write_all_data');
select ok(exists (
    select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole
     where r.rolname = 'backup_leitura' and 'default_transaction_read_only=on' = any (s.setconfig)),
  'sessão do backup_leitura nasce READ ONLY');

-- pg_dump roda com row_security = off: sem BYPASSRLS daria erro nas tabelas com RLS.
-- Quem criou o papel tem ADMIN sobre ele, mas não SET (PG16+); a concessão some no rollback.
grant backup_leitura to current_user with set true;
set local role backup_leitura;
set local row_security = off;
select lives_ok($$ select count(*) from public.organizacoes $$, 'lê tabela de public com RLS ligado');
select lives_ok($$ select count(*) from auth.users $$, 'lê auth.users (contas entram no dump)');
select lives_ok($$ select count(*) from storage.objects $$, 'lê storage.objects (lista de documentos da Verato)');
set local default_transaction_read_only = off;
select throws_ok($$ insert into public.organizacoes (id, nome) values ('backup-escreve', 'x') $$,
  '42501', null, 'mesmo fora do modo só leitura, não consegue inserir');
select throws_ok($$ delete from auth.users $$, '42501', null, 'não consegue apagar conta');
reset role;

select * from finish();
rollback;
