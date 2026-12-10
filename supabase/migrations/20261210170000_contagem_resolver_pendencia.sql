-- Pendências da Contagem: corrigir o nome, juntar num produto já cadastrado ou recusar
-- (pedido de Vinícius, 10/12/2026 16h30).
--
-- Item avulso da contagem (SKU PENDENTE-...) fica pendente até existir um produto com o mesmo
-- nome. Antes não havia como corrigir "ovvo" para "ovo" nem recusar o item: ele ficava pendente
-- para sempre. Esta função resolve as linhas avulsas de um nome (sem diferença de maiúscula e
-- espaço nas pontas), em todas as contagens da unidade, numa transação:
--
--   renomear  troca só o nome das linhas avulsas (o produto novo nasce com o nome certo e a
--             pendência some pelo nome, como sempre foi: o SKU PENDENTE- continua o mesmo).
--   juntar    "é o mesmo que o produto X": a linha passa a ser do produto X. Se o produto X já
--             foi contado na mesma contagem e no mesmo setor, a quantidade soma na linha dele e a
--             linha avulsa sai. Contagem por setor: o produto entra no escopo do setor daquela
--             data, para o extrato e a correção do setor reconhecerem a linha. Unidade de medida
--             diferente é recusada (somar KG com UN daria número errado).
--   excluir   apaga as linhas avulsas desse nome (item lançado por engano).
--
-- Security definer porque a escrita direta em contagem_itens só vale para contagem legada (RLS);
-- a barreira fica aqui: gestão da unidade com "editar" em Cadastros. Os gatilhos de permissão do
-- Estoque continuam valendo (rodam com a sessão da pessoa). Devolve quantas linhas mudaram.
-- Não muda fórmula de CMV nem linha de produto cadastrado fora do "juntar".

begin;

create or replace function public.resolver_pendencia_contagem(
  p_unidade_id text,
  p_nome text,
  p_acao text,
  p_sku_destino text default null,
  p_nome_novo text default null
)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_chave text := lower(btrim(coalesce(p_nome, '')));
  v_nome_novo text := btrim(coalesce(p_nome_novo, ''));
  v_produto public.produtos%rowtype;
  v_linha record;
  v_alvo record;
  v_unidade_errada text;
  v_preco numeric;
  v_qtd integer := 0;
begin
  if auth.uid() is null or not public.usuario_tem_acesso_unidade(p_unidade_id, array['gestao']) then
    raise exception 'Sem acesso a esta unidade.' using errcode = '42501';
  end if;
  if not public.pode_modulo('cadastros', 'editar', p_unidade_id) then
    raise exception 'Seu acesso a Cadastros é só para ver. Peça a quem administra a equipe para liberar a edição.'
      using errcode = '42501';
  end if;
  if v_chave = '' then
    raise exception 'Informe o item da contagem.' using errcode = 'P0001';
  end if;

  if p_acao = 'excluir' then
    delete from public.contagem_itens ci
    using public.contagens c
    where c.id = ci.contagem_id
      and c.unidade_id = p_unidade_id
      and ci.sku like 'PENDENTE-%'
      and lower(btrim(ci.nome)) = v_chave;
    get diagnostics v_qtd = row_count;
    return v_qtd;
  end if;

  if p_acao = 'renomear' then
    if v_nome_novo = '' then
      raise exception 'Informe o nome novo.' using errcode = 'P0001';
    end if;
    update public.contagem_itens ci
    set nome = v_nome_novo
    from public.contagens c
    where c.id = ci.contagem_id
      and c.unidade_id = p_unidade_id
      and ci.sku like 'PENDENTE-%'
      and lower(btrim(ci.nome)) = v_chave;
    get diagnostics v_qtd = row_count;
    return v_qtd;
  end if;

  if p_acao <> 'juntar' then
    raise exception 'Ação desconhecida: %', p_acao using errcode = 'P0001';
  end if;

  select * into v_produto
  from public.produtos
  where unidade_id = p_unidade_id and sku = btrim(coalesce(p_sku_destino, ''));
  if not found then
    raise exception 'Produto não encontrado no cadastro.' using errcode = 'P0001';
  end if;

  select min(ci.unidade_base) into v_unidade_errada
  from public.contagem_itens ci
  join public.contagens c on c.id = ci.contagem_id
  where c.unidade_id = p_unidade_id
    and ci.sku like 'PENDENTE-%'
    and lower(btrim(ci.nome)) = v_chave
    and upper(btrim(ci.unidade_base)) <> upper(btrim(v_produto.unidade_base));
  if v_unidade_errada is not null then
    raise exception 'O item foi contado em % e o produto % é em %: a quantidade não pode ir direto para ele. Corrija a quantidade na Conferência da contagem ou recuse o item.',
      v_unidade_errada, v_produto.nome, v_produto.unidade_base
      using errcode = 'P0001';
  end if;

  for v_linha in
    select ci.id, ci.contagem_id, ci.setor_id, ci.quantidade, ci.preco_unitario
    from public.contagem_itens ci
    join public.contagens c on c.id = ci.contagem_id
    where c.unidade_id = p_unidade_id
      and ci.sku like 'PENDENTE-%'
      and lower(btrim(ci.nome)) = v_chave
    order by ci.ordem
    for update of ci
  loop
    select ci.id, ci.quantidade, ci.preco_unitario into v_alvo
    from public.contagem_itens ci
    where ci.contagem_id = v_linha.contagem_id
      and ci.setor_id is not distinct from v_linha.setor_id
      and ci.sku = v_produto.sku
    order by ci.ordem
    limit 1
    for update;

    if found then
      update public.contagem_itens
      set quantidade = case
            when v_alvo.quantidade is null and v_linha.quantidade is null then null
            else coalesce(v_alvo.quantidade, 0) + coalesce(v_linha.quantidade, 0)
          end,
          total = case
            when v_alvo.preco_unitario is null then null
            else round((coalesce(v_alvo.quantidade, 0) + coalesce(v_linha.quantidade, 0)) * v_alvo.preco_unitario, 2)
          end
      where id = v_alvo.id;
      delete from public.contagem_itens where id = v_linha.id;
    else
      v_preco := coalesce(v_linha.preco_unitario, v_produto.preco_unitario);
      update public.contagem_itens
      set sku = v_produto.sku,
          grupo = v_produto.grupo,
          nome = v_produto.nome,
          unidade_base = v_produto.unidade_base,
          avulso = false,
          preco_unitario = v_preco,
          total = case
            when v_preco is null or v_linha.quantidade is null then null
            else round(v_linha.quantidade * v_preco, 2)
          end,
          alerta = ''
      where id = v_linha.id;
      if v_linha.setor_id is not null then
        insert into public.contagem_escopo (contagem_id, setor_id, sku, produto_id, nome, grupo, unidade_base)
        values (v_linha.contagem_id, v_linha.setor_id, v_produto.sku, v_produto.id, v_produto.nome,
                v_produto.grupo, v_produto.unidade_base)
        on conflict (contagem_id, setor_id, sku) do nothing;
      end if;
    end if;
    v_qtd := v_qtd + 1;
  end loop;

  return v_qtd;
end;
$$;

revoke all on function public.resolver_pendencia_contagem(text, text, text, text, text) from public, anon;
grant execute on function public.resolver_pendencia_contagem(text, text, text, text, text) to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'vini_operador') then
    revoke execute on function public.resolver_pendencia_contagem(text, text, text, text, text) from vini_operador;
  end if;
end $$;

commit;
