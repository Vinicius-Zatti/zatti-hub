-- Conciliação: a regra de leitura passa a ser avaliada uma vez por unidade, não uma vez por linha
-- (caso Dom Quixote, 10/12/2026 14h07, digest 2184136365).
--
-- O que aconteceu: às 12h08 entraram 706 movimentos do extrato da DQ e a fila foi a 818 linhas. As
-- políticas de SELECT chamavam usuario_pode_usar_conciliacao(unidade_id, null) em cada linha, e essa
-- função encadeia usuario_tem_acesso_unidade, sessao_vigente, pode_modulo (duas vezes, com
-- unidades_modulo_negadas) e agente_financeiro_na_unidade. Na fila com contagem exata, a leitura
-- passou de 8 s e o Postgres cancelou ("canceling statement due to statement timeout"); a tela caiu
-- no cartão de erro (conciliacao_leitura_fila).
--
-- A correção não muda quem lê o quê: a mesma função decide, só que sobre a lista de unidades
-- (11 hoje), uma vez por consulta. "unidade_id in (select ...)" vira um subplano com hash.

create or replace function public.unidades_conciliacao_do_usuario()
returns setof text
language sql
stable
security definer
set search_path = ''
rows 5
as $$
  select u.id from public.unidades u where public.usuario_pode_usar_conciliacao(u.id, null);
$$;

revoke all on function public.unidades_conciliacao_do_usuario() from public, anon;
grant execute on function public.unidades_conciliacao_do_usuario() to authenticated;

drop policy if exists "fin_importacoes_select" on public.fin_importacoes;
create policy "fin_importacoes_select" on public.fin_importacoes
  for select to authenticated using (unidade_id in (select public.unidades_conciliacao_do_usuario()));

drop policy if exists "fin_importacao_linhas_select" on public.fin_importacao_linhas;
create policy "fin_importacao_linhas_select" on public.fin_importacao_linhas
  for select to authenticated using (unidade_id in (select public.unidades_conciliacao_do_usuario()));

drop policy if exists "fin_movimentos_importados_select" on public.fin_movimentos_importados;
create policy "fin_movimentos_importados_select" on public.fin_movimentos_importados
  for select to authenticated using (unidade_id in (select public.unidades_conciliacao_do_usuario()));

drop policy if exists "fin_classificacoes_select" on public.fin_classificacoes;
create policy "fin_classificacoes_select" on public.fin_classificacoes
  for select to authenticated using (unidade_id in (select public.unidades_conciliacao_do_usuario()));

drop policy if exists "fin_conciliacao_decisoes_select" on public.fin_conciliacao_decisoes;
create policy "fin_conciliacao_decisoes_select" on public.fin_conciliacao_decisoes
  for select to authenticated using (unidade_id in (select public.unidades_conciliacao_do_usuario()));

drop policy if exists "fin_conciliacao_decisao_vinculos_select" on public.fin_conciliacao_decisao_vinculos;
create policy "fin_conciliacao_decisao_vinculos_select" on public.fin_conciliacao_decisao_vinculos
  for select to authenticated using (unidade_id in (select public.unidades_conciliacao_do_usuario()));
