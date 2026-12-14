-- Conciliação: motivo de descarte "Arquivo repetido" (Vinícius, 14/12/2026).
-- Só amplia a lista de motivos aceitos; o resto do descarte é idêntico a
-- 20261007120000_financeiro_conciliacao_conta_e_descarte.sql.

begin;

alter table public.fin_importacoes drop constraint if exists fin_importacoes_descarte_motivo_check;
alter table public.fin_importacoes add constraint fin_importacoes_descarte_motivo_check
  check (descarte_motivo is null or descarte_motivo in ('arquivo_repetido', 'conta_errada', 'arquivo_errado', 'outro'));

create or replace function public.fin_conciliacao_descartar_importacao(p_envelope text, p_atestado text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_env jsonb;
  v_imp public.fin_importacoes;
  v_motivo text;
  v_movs uuid[];
  v_removidos integer;
begin
  v_env := public.fin_conciliacao_conferir_atestado(p_envelope, p_atestado, 'descartar_importacao');
  v_imp := public.fin_conciliacao_travar_tentativa(v_env);
  v_motivo := v_env->>'motivo';
  if v_motivo is null or v_motivo not in ('arquivo_repetido', 'conta_errada', 'arquivo_errado', 'outro') then
    raise exception 'Motivo de descarte invalido' using errcode = '23514';
  end if;
  if v_imp.situacao = 'descartada' then
    raise exception 'Importacao ja descartada' using errcode = 'P0001';
  end if;
  if v_imp.situacao = 'processando' and v_imp.processamento_iniciado_em >= now() - interval '10 minutes' then
    raise exception 'Importacao ainda sendo lida' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('fin_conc_conta:' || v_imp.conta_financeira_id::text, 0));
  select coalesce(array_agg(m.id), '{}') into v_movs
    from public.fin_movimentos_importados m where m.importacao_origem_id = v_imp.id;

  if exists (select 1 from public.fin_movimentos_importados m
             where m.id = any(v_movs) and m.estado not in ('pendente', 'revisar')) then
    raise exception 'Importacao com movimento ja tratado' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.fin_importacao_linhas l
             where l.movimento_id = any(v_movs) and l.importacao_id <> v_imp.id) then
    raise exception 'Outra importacao usa movimentos desta' using errcode = 'P0001';
  end if;

  -- Movimentos de outros arquivos que apontavam para estes como possível
  -- duplicidade perdem o par; se esse era o único motivo da revisão, voltam a pendente.
  update public.fin_movimentos_importados
    set duplicidade_candidata_id = null,
        estado = case when estado = 'revisar' and motivo_revisao = 'possivel_duplicidade' then 'pendente' else estado end,
        motivo_revisao = case when estado = 'revisar' and motivo_revisao = 'possivel_duplicidade' then null else motivo_revisao end
    where duplicidade_candidata_id = any(v_movs) and not (id = any(v_movs));

  delete from public.fin_classificacoes where movimento_id = any(v_movs);
  delete from public.fin_importacao_linhas where importacao_id = v_imp.id;
  delete from public.fin_movimentos_importados where id = any(v_movs);
  get diagnostics v_removidos = row_count;

  update public.fin_importacoes
    set situacao = 'descartada', descartada_por = auth.uid(), descartada_em = now(), descarte_motivo = v_motivo,
        processamento_nonce = null
    where id = v_imp.id;
  perform public.fin_conciliacao_auditar(v_imp.unidade_id, 'conciliacao_importacao_descartada', v_imp.id,
    jsonb_build_object('motivo', v_motivo, 'situacao_anterior', v_imp.situacao, 'movimentos_removidos', v_removidos));
  return jsonb_build_object('descartada', true, 'movimentos_removidos', v_removidos);
end;
$$;

revoke all on function public.fin_conciliacao_descartar_importacao(text, text) from public, anon;
grant execute on function public.fin_conciliacao_descartar_importacao(text, text) to authenticated;

commit;
