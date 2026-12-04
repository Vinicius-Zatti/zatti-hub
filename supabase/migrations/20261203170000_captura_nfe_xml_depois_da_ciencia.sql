-- Captura de NF-e (03/12/2026, X-Tudo e Betones): a Ciência saiu às 16h28, mas o XML só viria na busca
-- das 8h do dia seguinte, porque a rodada ok tirava o certificado da busca em vigor. Agora o certificado
-- com nota em Ciência feita nesta busca volta uma vez, 65 min depois da Ciência, para buscar o XML.
-- 65 min: depois de cStat 137 (fila vazia) a SEFAZ exige 1 hora antes de nova consulta, senão 656.
-- Só volta se nenhuma rodada começou 60 min depois da Ciência (uma volta só; Ciência antiga já teve rodada).
-- A hora entra por parâmetro em fin_sefaz_pendencias_em para o teste não depender do relógio.
-- Continua valendo o teto de 3 rodadas por busca e a reserva de 61 min.
create or replace function public.fin_sefaz_pendencias_em(p_agora timestamptz)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_hoje date := (p_agora at time zone 'America/Sao_Paulo')::date;
  v_busca timestamptz := public.fin_sefaz_inicio_da_busca(p_agora);
  v_ids uuid[];
begin
  with livres as (
    select c.id
      from public.fin_sefaz_certificados c
     where c.ativo and c.envelope is not null
       and (c.bloqueado_ate is null or c.bloqueado_ate < p_agora)
       and (not exists (select 1 from public.fin_sefaz_rodadas r
                         where r.certificado_id = c.id and r.situacao = 'ok' and r.iniciado_em >= v_busca)
            or exists (select 1 from public.fin_sefaz_notas n
                        where n.certificado_id = c.id and n.situacao = 'ciencia'
                          and n.ciencia_em < p_agora - interval '65 minutes'
                          and not exists (select 1 from public.fin_sefaz_rodadas r
                                           where r.certificado_id = c.id
                                             and r.iniciado_em > n.ciencia_em + interval '60 minutes')))
       and (select count(*) from public.fin_sefaz_rodadas r
             where r.certificado_id = c.id and r.iniciado_em >= v_busca) < 3
     for update of c skip locked
  ), reservados as (
    update public.fin_sefaz_certificados c
       set bloqueado_ate = p_agora + interval '61 minutes', atualizado_em = now()
      from livres where c.id = livres.id
    returning c.id
  )
  select coalesce(array_agg(id), '{}') into v_ids from reservados;

  return jsonb_build_object(
    'certificados', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'unidadeId', c.unidade_id, 'unidadeNome', u.nome, 'cnpj', c.cnpj, 'uf', c.uf,
        'ultNsu', c.ult_nsu, 'validoAte', c.valido_ate, 'envelope', c.envelope,
        'tentativasHoje', (select count(*) from public.fin_sefaz_rodadas r
                            where r.certificado_id = c.id and (r.iniciado_em at time zone 'America/Sao_Paulo')::date = v_hoje),
        'tentativasBusca', (select count(*) from public.fin_sefaz_rodadas r
                             where r.certificado_id = c.id and r.iniciado_em >= v_busca)))
      from public.fin_sefaz_certificados c join public.unidades u on u.id = c.unidade_id
     where c.id = any(v_ids)), '[]'::jsonb),
    'pendentes', coalesce((select jsonb_agg(jsonb_build_object(
        'certificadoId', n.certificado_id, 'chave', n.chave, 'situacao', n.situacao, 'cienciaEm', n.ciencia_em))
      from (select n.*, row_number() over (partition by n.certificado_id order by n.criado_em) as ordem
              from public.fin_sefaz_notas n
             where n.certificado_id = any(v_ids) and n.situacao in ('resumo', 'ciencia')) n
     where n.ordem <= 1000), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.fin_sefaz_pendencias_em(timestamptz) from public, anon, authenticated;
grant execute on function public.fin_sefaz_pendencias_em(timestamptz) to service_role;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'vini_operador') then
    revoke execute on function public.fin_sefaz_pendencias_em(timestamptz) from vini_operador;
  end if;
end $$;

create or replace function public.fin_sefaz_pendencias()
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$ select public.fin_sefaz_pendencias_em(now()) $$;
revoke all on function public.fin_sefaz_pendencias() from public, anon, authenticated;
grant execute on function public.fin_sefaz_pendencias() to service_role;
