-- Desfazer o vínculo de uma nota com a Caixa de entrada (08/12/2026, pedido da Agenda; caso real Betones,
-- "Comprovante nº 0431026501 - CPFL ENERGIA" lançado em dobro). fin_excluir_documento_pagamento_desfeito
-- recusa nota ligada à Caixa de entrada, e não havia caminho para desligar.
--
-- Só Gestão/master humano (o agente financeiro nunca vale como Gestão), com motivo, foto no log. Para cada
-- entrada ligada à nota (pelo documento ou por um lançamento dela):
--   - com p_lancamento_destino (lançamento da mesma unidade, fora desta nota): o arquivo fica "anexado" a ele;
--   - sem destino: a entrada fica "descartada" com o motivo (o arquivo continua guardado, fora da fila).
-- Não apaga nada. Devolve quantas entradas mudaram (0 se a nota já não tinha vínculo: pode rodar de novo).
begin;

create or replace function public.fin_caixa_entrada_desfazer_lancamento(
  p_unidade text,
  p_documento uuid,
  p_motivo text,
  p_lancamento_destino uuid default null
)
returns int
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_lancs uuid[];
  v_foto jsonb;
  v_qtd int;
begin
  if auth.uid() is null
     or public.agente_financeiro_na_unidade(p_unidade)
     or not public.usuario_pode_usar_financeiro_gerencial(p_unidade, array['gestao']) then
    raise exception 'Desfazer vinculo da Caixa de entrada e restrito a Gestao/master' using errcode = '42501';
  end if;
  if p_motivo is null or char_length(trim(p_motivo)) not between 10 and 300 then
    raise exception 'Informe o motivo (10 a 300 caracteres)' using errcode = '23514';
  end if;
  if not exists (select 1 from public.fin_documentos d where d.unidade_id = p_unidade and d.id = p_documento) then
    raise exception 'Nota nao encontrada nesta unidade' using errcode = '23514';
  end if;

  select coalesce(array_agg(l.id), '{}') into v_lancs
    from public.fin_lancamentos l where l.unidade_id = p_unidade and l.documento_id = p_documento;

  if p_lancamento_destino is not null and (
       p_lancamento_destino = any(v_lancs)
       or not exists (select 1 from public.fin_lancamentos l where l.unidade_id = p_unidade and l.id = p_lancamento_destino)
     ) then
    raise exception 'Lancamento de destino invalido: precisa ser desta unidade e de outra nota' using errcode = '23514';
  end if;

  select coalesce(jsonb_agg(to_jsonb(c) - 'extracao'), '[]') into v_foto
    from public.fin_caixa_entrada c
   where c.unidade_id = p_unidade and (c.documento_id = p_documento or c.lancamento_id = any(v_lancs));

  update public.fin_caixa_entrada c
     set situacao = case when p_lancamento_destino is null then 'descartado' else 'anexado' end,
         documento_id = null,
         lancamento_id = p_lancamento_destino,
         descarte_motivo = case when p_lancamento_destino is null then left(trim(p_motivo), 300) else null end,
         tratado_por = auth.uid(), tratado_em = now(), atualizado_em = now()
   where c.unidade_id = p_unidade and (c.documento_id = p_documento or c.lancamento_id = any(v_lancs));
  get diagnostics v_qtd = row_count;

  if v_qtd > 0 then
    insert into public.logs_auditoria (unidade_id, user_id, acao, entidade, entidade_id, dados_antigos, dados_novos)
      values (p_unidade, auth.uid(), 'desfazer_caixa_entrada_da_nota', 'fin_documentos', p_documento::text,
              jsonb_build_object('motivo', trim(p_motivo), 'entradas', v_foto),
              jsonb_build_object('entradas', v_qtd, 'lancamento_destino', p_lancamento_destino));
  end if;
  return v_qtd;
end;
$$;

revoke all on function public.fin_caixa_entrada_desfazer_lancamento(text, uuid, text, uuid) from public, anon;
grant execute on function public.fin_caixa_entrada_desfazer_lancamento(text, uuid, text, uuid) to authenticated;

commit;
