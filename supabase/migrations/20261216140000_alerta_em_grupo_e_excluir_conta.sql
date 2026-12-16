-- Dois pedidos de Vinícius (16/12/2026, 12h42 e 12h43). Aditiva: nenhuma linha é alterada ou apagada por esta migration.
-- 1. O alerta diário de contas pode ir para um grupo de WhatsApp, escolhido no Configurar da Caixa de Entrada.
--    Só o master escolhe (a lista tem grupos de outros clientes) e só grupo em que o Vini está.
-- 2. Conta financeira ou cartão cadastrado errado pode ser excluído, se nunca foi usado.
begin;

-- ── 1) Alerta diário em grupo ────────────────────────────────────────────
-- A coluna telefone guarda o número ou o id do grupo (o id sempre tem algo além de dígitos).
alter table public.fin_alerta_destinatarios drop constraint if exists fin_alerta_destinatarios_telefone_check;
alter table public.fin_alerta_destinatarios add constraint fin_alerta_destinatarios_telefone_check
  check (telefone ~ '^[0-9]{12,13}$' or (telefone ~ '^[0-9A-Za-z@._-]{6,120}$' and telefone ~ '[^0-9]'));

create or replace function public.fin_alerta_configurar(p_unidade text, p_config jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_tel text;
  v_grupo public.fin_caixa_entrada_grupos_vini;
begin
  if not public.usuario_pode_usar_financeiro_gerencial(p_unidade, array['gestao']) then
    raise exception 'Configuracao do alerta e restrita a Gestao/master' using errcode = '42501';
  end if;
  if p_config->>'acao' = 'adicionar' then
    -- Só dígitos: por aqui nunca entra grupo.
    v_tel := regexp_replace(coalesce(p_config->>'telefone', ''), '\D', '', 'g');
    if char_length(v_tel) in (10, 11) then v_tel := '55' || v_tel; end if;
    insert into public.fin_alerta_destinatarios (unidade_id, telefone, nome, criado_por)
    values (p_unidade, v_tel, trim(p_config->>'nome'), auth.uid());
  elsif p_config->>'acao' = 'adicionar_grupo' then
    if not public.usuario_e_master() then
      raise exception 'Escolher grupo de WhatsApp e restrito ao master' using errcode = '42501';
    end if;
    select * into v_grupo from public.fin_caixa_entrada_grupos_vini g where g.grupo_id = p_config->>'grupo_id';
    if not found then
      raise exception 'Grupo nao encontrado na lista do Vini' using errcode = '23514';
    end if;
    insert into public.fin_alerta_destinatarios (unidade_id, telefone, nome, criado_por)
    values (p_unidade, v_grupo.grupo_id, left(trim(v_grupo.nome), 80), auth.uid());
  elsif p_config->>'acao' = 'remover' then
    update public.fin_alerta_destinatarios set ativo = false where unidade_id = p_unidade and id = (p_config->>'id')::uuid;
  else
    raise exception 'Acao invalida' using errcode = '23514';
  end if;
end;
$$;
revoke all on function public.fin_alerta_configurar(text, jsonb) from public, anon;
grant execute on function public.fin_alerta_configurar(text, jsonb) to authenticated;

-- ── 2) Excluir conta ou cartão nunca usado ───────────────────────────────
-- As chaves estrangeiras são a barreira: com qualquer lançamento, pagamento, extrato, transferência ou fatura com
-- compra, nada é apagado e a função devolve onde a conta é usada. A exclusão fica no log de auditoria.
create or replace function public.fin_conta_financeira_excluir(p_unidade text, p_conta uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_tabela text;
begin
  if not public.usuario_pode_usar_financeiro_gerencial(p_unidade, array['gestao']) then
    raise exception 'Excluir conta financeira e restrito a Gestao/master' using errcode = '42501';
  end if;
  begin
    -- Fatura que ficou vazia (compra lançada e depois apagada) sai junto; com compra ou pagamento, a chave barra.
    delete from public.fin_faturas_cartao where unidade_id = p_unidade and conta_cartao_id = p_conta;
    delete from public.fin_contas_financeiras where unidade_id = p_unidade and id = p_conta;
    if not found then return 'nao_encontrada'; end if;
  exception when foreign_key_violation then
    get stacked diagnostics v_tabela = table_name;
    return 'em_uso:' || coalesce(v_tabela, '');
  end;
  return 'excluida';
end;
$$;
revoke all on function public.fin_conta_financeira_excluir(text, uuid) from public, anon;
grant execute on function public.fin_conta_financeira_excluir(text, uuid) to authenticated;

commit;
