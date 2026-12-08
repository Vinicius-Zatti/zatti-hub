-- Nome do agente financeiro nas telas do Financeiro (briefing Anderson 08/12/2026, item 3).
-- O agente (Eliandro) não tem vínculo de equipe, então a RLS de perfis não mostra o nome dele a quem olha o
-- lançamento e a tela caía em "Usuário". fin_agentes segue fechada para a API: esta função devolve só o
-- primeiro nome do agente com "(agente)", e só para quem usa o Financeiro de alguma unidade em que ele atua.
create or replace function public.fin_nomes_agentes(p_user_ids uuid[])
returns table (user_id uuid, nome text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.user_id, split_part(a.nome, ' (', 1) || ' (agente)'
    from public.fin_agentes a
   where a.user_id = any (p_user_ids)
     and exists (
       select 1 from public.fin_agentes_unidades au
        where au.user_id = a.user_id
          and public.usuario_pode_usar_financeiro_gerencial(au.unidade_id)
     );
$$;

revoke all on function public.fin_nomes_agentes(uuid[]) from public, anon;
grant execute on function public.fin_nomes_agentes(uuid[]) to authenticated;
