-- Conta recorrente com rateio em vários Plano de Contas (Vinícius, 01/12/2026: "as contas recorrentes do
-- betones, na sua maioria tem que ter dois planos de contas por conta do rateio com o tex").
--
-- 1. fin_recorrencias.rateio: null = um Plano de Contas só (como sempre foi, categoria_id); lista de
--    { categoria_id, percentual } com 2 a 20 linhas = rateio. categoria_id fica com a 1ª linha.
-- 2. Cada ocorrência com rateio é um documento (origem 'recorrencia') com um lançamento por linha, todos
--    com recorrencia_id: em Contas a Pagar aparece UMA conta com o valor cheio e o pagamento se divide
--    pelo documento, como a "Nota com vários Plano de Contas".
-- 3. fin_recorrencia_ocorrencias_gravar grava ocorrências novas e regrava as sem pagamento (mesma regra
--    do "Editar pagamento recorrente": paga nunca muda). Lançamentos existentes são reaproveitados na
--    ordem; linha a mais vira lançamento novo; linha a menos sai (anexo passa para a 1ª).
-- 4. fin_documento_editar mantém origem 'recorrencia' nos lançamentos que vieram de recorrência.

alter table public.fin_recorrencias add column if not exists rateio jsonb;
alter table public.fin_recorrencias drop constraint if exists fin_recorrencias_rateio_check;
alter table public.fin_recorrencias add constraint fin_recorrencias_rateio_check
  check (rateio is null or (jsonb_typeof(rateio) = 'array' and jsonb_array_length(rateio) between 2 and 20));

alter table public.fin_documentos drop constraint if exists fin_documentos_origem_check;
alter table public.fin_documentos add constraint fin_documentos_origem_check
  check (origem in ('manual', 'conciliacao', 'caixa_entrada', 'importacao_planilha', 'recorrencia'));

-- Entrada (jsonb, centavos inteiros):
-- { unidade, recorrencia_id, descricao, conta_financeira_id,
--   ocorrencias: [ { lancamentos: [uuid existentes, na ordem] ou [], competencia, data_prevista,
--                    linhas: [ { categoria_id, valor } ] } ] }
-- Devolve a lista com o 1º lançamento de cada ocorrência, na ordem recebida.
-- SECURITY DEFINER com checagem explícita (fin_documentos não tem policy de update), como
-- fin_documento_editar; os gatilhos (período fechado, Plano de Contas, permissão do módulo, auditoria)
-- continuam valendo pelo auth.uid() de quem chamou.
create or replace function public.fin_recorrencia_ocorrencias_gravar(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_unidade text := p->>'unidade';
  v_rec uuid := nullif(p->>'recorrencia_id', '')::uuid;
  v_conta uuid := nullif(p->>'conta_financeira_id', '')::uuid;
  v_descricao text := trim(coalesce(p->>'descricao', ''));
  v_tipo text;
  v_ocs jsonb := p->'ocorrencias';
  v_oc jsonb;
  v_linhas jsonb;
  v_linha jsonb;
  v_antigos uuid[];
  v_m int;
  v_n int;
  v_i int;
  v_k int;
  v_doc uuid;
  v_contraparte uuid;
  v_total bigint;
  v_lanc uuid;
  v_chave text;
  v_competencia date;
  v_data date;
  v_saida jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or not public.usuario_pode_usar_financeiro_gerencial(v_unidade, null) then
    raise exception 'Sem acesso ao Financeiro desta unidade' using errcode = '42501';
  end if;
  select tipo into v_tipo from public.fin_recorrencias where unidade_id = v_unidade and id = v_rec;
  if not found then
    raise exception 'Recorrencia invalida' using errcode = '23514';
  end if;
  if char_length(v_descricao) not between 1 and 200 then
    raise exception 'Descricao obrigatoria' using errcode = '23514';
  end if;
  if v_conta is not null and not exists (
    select 1 from public.fin_contas_financeiras where unidade_id = v_unidade and id = v_conta
  ) then
    raise exception 'Conta financeira invalida' using errcode = '23514';
  end if;
  if jsonb_typeof(v_ocs) is distinct from 'array' or jsonb_array_length(v_ocs) < 1 or jsonb_array_length(v_ocs) > 360 then
    raise exception 'Ocorrencias fora do limite' using errcode = '23514';
  end if;
  -- Mexer em ocorrência já gravada é editar: só Gestão/master (mesma regra de update/delete de lançamento).
  if exists (select 1 from jsonb_array_elements(v_ocs) o where jsonb_array_length(coalesce(o->'lancamentos', '[]'::jsonb)) > 0)
     and not public.usuario_pode_usar_financeiro_gerencial(v_unidade, array['gestao']) then
    raise exception 'Editar pagamento recorrente e restrito a Gestao/master' using errcode = '42501';
  end if;

  for v_k in 0 .. jsonb_array_length(v_ocs) - 1 loop
    v_oc := v_ocs->v_k;
    v_linhas := v_oc->'linhas';
    v_competencia := (v_oc->>'competencia')::date;
    v_data := (v_oc->>'data_prevista')::date;
    if jsonb_typeof(v_linhas) is distinct from 'array' or jsonb_array_length(v_linhas) not between 1 and 20 then
      raise exception 'Ocorrencia % sem linhas de Plano de Contas', v_k + 1 using errcode = '23514';
    end if;
    v_n := jsonb_array_length(v_linhas);
    v_total := 0;
    for v_i in 0 .. v_n - 1 loop
      v_linha := v_linhas->v_i;
      if not exists (select 1 from public.fin_categorias c
                     where c.unidade_id = v_unidade and c.id = (v_linha->>'categoria_id')::uuid) then
        raise exception 'Plano de Contas invalido' using errcode = '23514';
      end if;
      if (v_linha->>'valor')::bigint <= 0 then
        raise exception 'Linha do rateio sem valor' using errcode = '23514';
      end if;
      v_total := v_total + (v_linha->>'valor')::bigint;
    end loop;

    select coalesce(array_agg(x::uuid order by o), '{}') into v_antigos
      from jsonb_array_elements_text(coalesce(v_oc->'lancamentos', '[]'::jsonb)) with ordinality as t(x, o);
    v_m := coalesce(array_length(v_antigos, 1), 0);
    if v_m > 0 then
      if (select count(*) from public.fin_lancamentos
           where unidade_id = v_unidade and id = any(v_antigos) and recorrencia_id = v_rec) <> v_m then
        raise exception 'Lancamento fora desta recorrencia' using errcode = '23514';
      end if;
      if exists (select 1 from public.fin_baixas b join public.fin_parcelas pa on pa.id = b.parcela_id
                  where pa.unidade_id = v_unidade and pa.lancamento_id = any(v_antigos))
         or exists (select 1 from public.fin_conciliacao_decisao_vinculos v
                     where v.lancamento_id = any(v_antigos)
                        or v.parcela_id in (select id from public.fin_parcelas where lancamento_id = any(v_antigos))) then
        raise exception 'Ocorrencia com pagamento nao muda' using errcode = 'P0001';
      end if;
      select documento_id, contraparte_id into v_doc, v_contraparte
        from public.fin_lancamentos where unidade_id = v_unidade and id = v_antigos[1];
    else
      v_doc := null;
      v_contraparte := null;
    end if;

    if v_doc is null and v_n >= 2 then
      v_chave := 'recorrencia:' || gen_random_uuid()::text;
      insert into public.fin_documentos (
        unidade_id, tipo, contraparte_id, descricao, origem, chave_idempotencia, conteudo_digest, total, criado_por
      ) values (
        v_unidade, v_tipo, v_contraparte, v_descricao, 'recorrencia', v_chave,
        encode(extensions.digest(convert_to(v_chave, 'UTF8'), 'sha256'), 'hex'), v_total / 100.0, auth.uid()
      ) returning id into v_doc;
    elsif v_doc is not null then
      update public.fin_documentos set descricao = v_descricao, total = v_total / 100.0
       where unidade_id = v_unidade and id = v_doc;
    end if;

    -- Linha a menos: o anexo vai para a 1ª linha; o lançamento sai (parcelas em cascata).
    for v_i in v_n + 1 .. v_m loop
      update public.fin_caixa_entrada set lancamento_id = v_antigos[1]
       where unidade_id = v_unidade and lancamento_id = v_antigos[v_i];
      delete from public.fin_lancamentos where unidade_id = v_unidade and id = v_antigos[v_i];
    end loop;

    for v_i in 0 .. v_n - 1 loop
      v_linha := v_linhas->v_i;
      if v_i < v_m then
        v_lanc := v_antigos[v_i + 1];
        update public.fin_lancamentos
           set categoria_id = (v_linha->>'categoria_id')::uuid,
               descricao = v_descricao,
               data_competencia = v_competencia,
               conta_financeira_id = v_conta,
               documento_id = v_doc
         where unidade_id = v_unidade and id = v_lanc;
        delete from public.fin_parcelas where unidade_id = v_unidade and lancamento_id = v_lanc;
      else
        insert into public.fin_lancamentos (
          unidade_id, tipo, origem, recorrencia_id, categoria_id, descricao, data_competencia,
          conta_financeira_id, observacao, criado_por, documento_id, contraparte_id
        ) values (
          v_unidade, v_tipo, 'recorrencia', v_rec, (v_linha->>'categoria_id')::uuid, v_descricao, v_competencia,
          v_conta, '', auth.uid(), v_doc, v_contraparte
        ) returning id into v_lanc;
      end if;
      insert into public.fin_parcelas (
        unidade_id, lancamento_id, numero, total_parcelas, valor, data_prevista, conta_financeira_id, vencimento_documento
      ) values (
        v_unidade, v_lanc, 1, 1, (v_linha->>'valor')::bigint / 100.0, v_data, v_conta,
        case when v_doc is null then null else 1 end
      );
      if v_i = 0 then
        v_saida := v_saida || to_jsonb(v_lanc);
      end if;
    end loop;
  end loop;

  return v_saida;
end;
$$;

revoke all on function public.fin_recorrencia_ocorrencias_gravar(jsonb) from public, anon;
grant execute on function public.fin_recorrencia_ocorrencias_gravar(jsonb) to authenticated;

-- fin_documento_editar igual à de 20261124170000, só mantendo origem 'recorrencia' no lançamento que veio
-- de recorrência (senão o vínculo recorrencia_id quebraria fin_lancamentos_origem_recorrencia_check).
create or replace function public.fin_documento_editar(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_unidade text := p->>'unidade';
  v_doc_id uuid := nullif(p->>'documento_id', '')::uuid;
  v_doc record;
  v_contraparte uuid := nullif(p->>'contraparte_id', '')::uuid;
  v_conta uuid := nullif(p->>'conta_financeira_id', '')::uuid;
  v_vencs jsonb := p->'vencimentos';
  v_linhas jsonb := p->'linhas';
  v_n int;
  v_i int;
  v_j int;
  v_linha jsonb;
  v_celula bigint;
  v_soma_linha bigint;
  v_total bigint := 0;
  v_soma_col bigint[];
  v_antigos uuid[];
  v_m int;
  v_lanc uuid;
  v_papel text;
  v_numero int;
  v_qtd int;
  v_travado boolean;
  v_atual jsonb;
  v_novo jsonb;
begin
  if auth.uid() is null or not public.usuario_pode_usar_financeiro_gerencial(v_unidade, array['gestao']) then
    raise exception 'Editar nota e restrito a Gestao/master' using errcode = '42501';
  end if;
  select id, tipo into v_doc from public.fin_documentos
    where unidade_id = v_unidade and id = v_doc_id for update;
  if not found then
    raise exception 'Nota invalida' using errcode = '23514';
  end if;
  if char_length(trim(coalesce(p->>'descricao', ''))) not between 1 and 200 then
    raise exception 'Descricao obrigatoria' using errcode = '23514';
  end if;
  if v_contraparte is not null and not exists (
    select 1 from public.fin_contrapartes where unidade_id = v_unidade and id = v_contraparte and ativo
  ) then
    raise exception 'Fornecedor ou cliente invalido' using errcode = '23514';
  end if;
  if v_conta is not null and not exists (
    select 1 from public.fin_contas_financeiras where unidade_id = v_unidade and id = v_conta
  ) then
    raise exception 'Conta financeira invalida' using errcode = '23514';
  end if;
  if jsonb_typeof(v_vencs) <> 'array' or jsonb_typeof(v_linhas) <> 'array' then
    raise exception 'Documento sem vencimentos ou linhas' using errcode = '23514';
  end if;
  v_n := jsonb_array_length(v_vencs);
  if v_n < 1 or v_n > 360 or jsonb_array_length(v_linhas) < 1 or jsonb_array_length(v_linhas) > 50 then
    raise exception 'Quantidade de vencimentos ou linhas fora do limite' using errcode = '23514';
  end if;

  -- Mesma conferência do rateio de fin_documento_criar.
  v_soma_col := array_fill(0::bigint, array[v_n]);
  for v_i in 0 .. jsonb_array_length(v_linhas) - 1 loop
    v_linha := v_linhas->v_i;
    if jsonb_array_length(v_linha->'celulas') <> v_n then
      raise exception 'Linha % com quantidade de vencimentos diferente', v_i + 1 using errcode = '23514';
    end if;
    if not exists (select 1 from public.fin_categorias c
                   where c.unidade_id = v_unidade and c.id = (v_linha->>'categoria_id')::uuid) then
      raise exception 'Plano de Contas invalido na linha %', v_i + 1 using errcode = '23514';
    end if;
    v_soma_linha := 0;
    for v_j in 0 .. v_n - 1 loop
      v_celula := (v_linha->'celulas'->>v_j)::bigint;
      if v_celula < 0 then
        raise exception 'Rateio com valor negativo' using errcode = '23514';
      end if;
      v_soma_linha := v_soma_linha + v_celula;
      v_soma_col[v_j + 1] := v_soma_col[v_j + 1] + v_celula;
    end loop;
    if v_soma_linha <= 0 or v_soma_linha <> (v_linha->>'valor')::bigint then
      raise exception 'Linha % nao fecha com o proprio valor', v_i + 1 using errcode = '23514';
    end if;
    v_total := v_total + v_soma_linha;
  end loop;
  for v_j in 1 .. v_n loop
    if v_soma_col[v_j] <= 0 then
      raise exception 'Vencimento % sem valor', v_j using errcode = '23514';
    end if;
  end loop;

  select array_agg(id order by criado_em, id) into v_antigos
    from public.fin_lancamentos where unidade_id = v_unidade and documento_id = v_doc_id;
  v_m := coalesce(array_length(v_antigos, 1), 0);

  -- Travado: qualquer pagamento (mesmo estornado) ou vínculo de Conciliação nas parcelas/lançamentos.
  v_travado := exists (
      select 1 from public.fin_baixas b join public.fin_parcelas pa on pa.id = b.parcela_id
       where pa.unidade_id = v_unidade and pa.lancamento_id = any(v_antigos))
    or exists (
      select 1 from public.fin_conciliacao_decisao_vinculos v
       where v.lancamento_id = any(v_antigos)
          or v.parcela_id in (select id from public.fin_parcelas where lancamento_id = any(v_antigos)));

  if v_travado then
    -- Estrutura atual: por linha (ordem dos lançamentos) o valor em centavos de cada vencimento.
    select jsonb_build_object(
             'vencimentos', (select coalesce(jsonb_agg(d order by k), '[]'::jsonb) from (
                 select pa.vencimento_documento as k, min(pa.data_prevista)::text as d
                   from public.fin_parcelas pa where pa.lancamento_id = any(v_antigos)
                  group by pa.vencimento_documento) vv),
             'celulas', (select coalesce(jsonb_agg(c order by o), '[]'::jsonb) from (
                 select o, (select jsonb_agg(coalesce((select round(pa.valor * 100)::bigint
                                                         from public.fin_parcelas pa
                                                        where pa.lancamento_id = l.id and pa.vencimento_documento = k), 0) order by k)
                              from generate_series(1, v_n) k) as c
                   from unnest(v_antigos) with ordinality as l(id, o)) cc))
      into v_atual;
    select jsonb_build_object(
             'vencimentos', v_vencs,
             'celulas', (select jsonb_agg(l->'celulas' order by o) from jsonb_array_elements(v_linhas) with ordinality as x(l, o)))
      into v_novo;
    if jsonb_array_length(v_linhas) <> v_m
       or (select jsonb_agg(to_jsonb(x)) from jsonb_array_elements_text(v_atual->'vencimentos') x)
          is distinct from (select jsonb_agg(to_jsonb(x)) from jsonb_array_elements_text(v_novo->'vencimentos') x)
       or (select jsonb_agg(c) from jsonb_array_elements(v_atual->'celulas') c)
          is distinct from (select jsonb_agg((select jsonb_agg((e)::bigint) from jsonb_array_elements_text(c) e))
                              from jsonb_array_elements(v_novo->'celulas') c) then
      raise exception 'Nota com pagamento: valores e vencimentos nao mudam. Estorne o pagamento antes'
        using errcode = 'P0001';
    end if;
  end if;

  -- Documento primeiro: o gatilho confere cada lançamento contra a contraparte do documento.
  update public.fin_documentos
     set contraparte_id = v_contraparte,
         numero = nullif(trim(p->>'numero'), ''),
         descricao = trim(p->>'descricao'),
         data_emissao = nullif(p->>'data_emissao', '')::date,
         total = v_total / 100.0
   where unidade_id = v_unidade and id = v_doc_id;

  -- Linha a menos: o arquivo anexado a ela passa para a 1ª linha; o lançamento sai (sem parcelas
  -- pagas, garantido acima; as parcelas saem em cascata).
  for v_i in jsonb_array_length(v_linhas) + 1 .. v_m loop
    update public.fin_caixa_entrada set lancamento_id = v_antigos[1]
     where unidade_id = v_unidade and lancamento_id = v_antigos[v_i];
    delete from public.fin_lancamentos where unidade_id = v_unidade and id = v_antigos[v_i];
  end loop;

  if not v_travado then
    delete from public.fin_parcelas
     where unidade_id = v_unidade and lancamento_id = any(v_antigos[1:least(v_m, jsonb_array_length(v_linhas))]);
  end if;

  for v_i in 0 .. jsonb_array_length(v_linhas) - 1 loop
    v_linha := v_linhas->v_i;
    select c.papel_dre into v_papel from public.fin_categorias c
      where c.unidade_id = v_unidade and c.id = (v_linha->>'categoria_id')::uuid;
    if v_i < v_m then
      v_lanc := v_antigos[v_i + 1];
      update public.fin_lancamentos
         set categoria_id = (v_linha->>'categoria_id')::uuid,
             descricao = coalesce(nullif(trim(v_linha->>'descricao'), ''), trim(p->>'descricao')),
             data_competencia = (p->>'data_competencia')::date,
             conta_financeira_id = v_conta,
             observacao = coalesce(p->>'observacao', ''),
             contraparte_id = v_contraparte,
             origem = case when v_papel in ('cmo_ferias', 'cmo_decimo_terceiro', 'cmo_multa_fgts') then 'liquidacao_provisao' when recorrencia_id is not null then 'recorrencia' else 'comum' end
       where unidade_id = v_unidade and id = v_lanc;
    else
      insert into public.fin_lancamentos (
        unidade_id, tipo, origem, categoria_id, descricao, data_competencia, conta_financeira_id,
        observacao, criado_por, documento_id, contraparte_id
      ) values (
        v_unidade, v_doc.tipo,
        case when v_papel in ('cmo_ferias', 'cmo_decimo_terceiro', 'cmo_multa_fgts') then 'liquidacao_provisao' else 'comum' end,
        (v_linha->>'categoria_id')::uuid,
        coalesce(nullif(trim(v_linha->>'descricao'), ''), trim(p->>'descricao')),
        (p->>'data_competencia')::date, v_conta, coalesce(p->>'observacao', ''),
        auth.uid(), v_doc_id, v_contraparte
      ) returning id into v_lanc;
    end if;

    if v_travado then
      -- Valores e datas iguais (conferido acima): só a conta prevista acompanha a nota.
      update public.fin_parcelas set conta_financeira_id = v_conta
       where unidade_id = v_unidade and lancamento_id = v_lanc;
      continue;
    end if;

    select count(*) into v_qtd from jsonb_array_elements_text(v_linha->'celulas') c where c::bigint > 0;
    v_numero := 0;
    for v_j in 0 .. v_n - 1 loop
      v_celula := (v_linha->'celulas'->>v_j)::bigint;
      continue when v_celula = 0;
      v_numero := v_numero + 1;
      insert into public.fin_parcelas (
        unidade_id, lancamento_id, numero, total_parcelas, valor, data_prevista,
        conta_financeira_id, vencimento_documento
      ) values (
        v_unidade, v_lanc, v_numero, v_qtd, v_celula / 100.0, (v_vencs->>v_j)::date, v_conta, v_j + 1
      );
    end loop;
  end loop;

  return v_doc_id;
end;
$$;

revoke all on function public.fin_documento_editar(jsonb) from public, anon;
grant execute on function public.fin_documento_editar(jsonb) to authenticated;
