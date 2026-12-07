-- Conta padrão "Material de consumo" em Custos Operacionais > Custos de Ocupação (Vinícius, 07/12/2026:
-- "guardanapo não é embalagem... é material de consumo, em custos operacionais, que nem tá tendo essa
-- opção nas nossas categorias já pré-cadastradas").
-- Aditiva e idempotente: nenhuma linha é apagada, nenhum lançamento muda de conta aqui (a reclassificação
-- das notas antigas é um SQL à parte, para Vinícius rodar).
-- 1. O plano padrão das unidades novas ganha a conta (ordem 14; "Outros custos de ocupação" vai para 15).
-- 2. Unidade que já criou uma conta própria com esse nome (Betones, 2 lançamentos em 07/12) não ganha
--    duplicata: a conta dela vira a conta padrão, com o mesmo id e o mesmo histórico.
-- 3. As demais unidades com plano recebem a conta nova.
begin;

-- ── 1) Seed padrão ───────────────────────────────────────────────────────
create or replace function public.semear_categorias_financeiras(p_unidade_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_receita uuid;
  v_deducoes uuid;
  v_deducoes_da_receita uuid;
  v_custos_venda_variaveis uuid;
  v_cmv uuid;
  v_cmc uuid;
  v_cmo uuid;
  v_custos_operacionais uuid;
  v_custos_ocupacao uuid;
  v_custos_administrativos uuid;
  v_custos_comerciais uuid;
  v_custos_venda_fixos uuid;
  v_saidas_nao_operacionais uuid;
  v_receitas_loja uuid;
  v_receitas_delivery uuid;
  v_outras_receitas uuid;
begin
  insert into public.fin_categorias (unidade_id, parent_id, nivel, nome, codigo_sistema, padrao, ordem)
  values
    (p_unidade_id, null, 'grupo_principal', 'Receita Operacional Bruta', 'receita', true, 1),
    (p_unidade_id, null, 'grupo_principal', 'Deduções', 'deducoes', true, 2),
    (p_unidade_id, null, 'grupo_principal', 'CMV - Custo da Mercadoria Vendida', 'cmv', true, 3),
    (p_unidade_id, null, 'grupo_principal', 'CMO - Custo de Mão de Obra', 'cmo', true, 4),
    (p_unidade_id, null, 'grupo_principal', 'Custos Operacionais', 'custos_operacionais', true, 5),
    (p_unidade_id, null, 'grupo_principal', 'Saídas Não Operacionais', 'saidas_nao_operacionais', true, 6)
  on conflict (unidade_id, codigo_sistema) do nothing;

  select id into v_receita from public.fin_categorias where unidade_id = p_unidade_id and codigo_sistema = 'receita';
  select id into v_deducoes from public.fin_categorias where unidade_id = p_unidade_id and codigo_sistema = 'deducoes';
  select id into v_cmv from public.fin_categorias where unidade_id = p_unidade_id and codigo_sistema = 'cmv';
  select id into v_cmo from public.fin_categorias where unidade_id = p_unidade_id and codigo_sistema = 'cmo';
  select id into v_custos_operacionais from public.fin_categorias where unidade_id = p_unidade_id and codigo_sistema = 'custos_operacionais';
  select id into v_saidas_nao_operacionais from public.fin_categorias where unidade_id = p_unidade_id and codigo_sistema = 'saidas_nao_operacionais';

  insert into public.fin_categorias (unidade_id, parent_id, nivel, nome, codigo_sistema, padrao, ordem)
  values
    (p_unidade_id, v_receita, 'subgrupo', 'Receitas da Loja', 'receitas_loja', true, 1),
    (p_unidade_id, v_receita, 'subgrupo', 'Receitas de Delivery', 'receitas_delivery', true, 2),
    (p_unidade_id, v_receita, 'subgrupo', 'Outras Receitas', 'outras_receitas', true, 3),
    (p_unidade_id, v_deducoes, 'subgrupo', 'Deduções da Receita', 'deducoes_da_receita', true, 1),
    (p_unidade_id, v_deducoes, 'subgrupo', 'Custos de Venda Variáveis', 'custos_venda_variaveis', true, 2),
    (p_unidade_id, v_cmv, 'subgrupo', 'CMC - Custo da Mercadoria Comprada', 'cmc', true, 1),
    (p_unidade_id, v_custos_operacionais, 'subgrupo', 'Custos de Ocupação', 'custos_ocupacao', true, 1),
    (p_unidade_id, v_custos_operacionais, 'subgrupo', 'Custos Administrativos', 'custos_administrativos', true, 2),
    (p_unidade_id, v_custos_operacionais, 'subgrupo', 'Custos Comerciais', 'custos_comerciais', true, 3),
    (p_unidade_id, v_custos_operacionais, 'subgrupo', 'Custos de Venda Fixos', 'custos_venda_fixos', true, 4)
  on conflict (unidade_id, codigo_sistema) do nothing;

  select id into v_receitas_loja from public.fin_categorias where unidade_id = p_unidade_id and codigo_sistema = 'receitas_loja';
  select id into v_receitas_delivery from public.fin_categorias where unidade_id = p_unidade_id and codigo_sistema = 'receitas_delivery';
  select id into v_outras_receitas from public.fin_categorias where unidade_id = p_unidade_id and codigo_sistema = 'outras_receitas';
  select id into v_deducoes_da_receita from public.fin_categorias where unidade_id = p_unidade_id and codigo_sistema = 'deducoes_da_receita';
  select id into v_custos_venda_variaveis from public.fin_categorias where unidade_id = p_unidade_id and codigo_sistema = 'custos_venda_variaveis';
  select id into v_cmc from public.fin_categorias where unidade_id = p_unidade_id and codigo_sistema = 'cmc';
  select id into v_custos_ocupacao from public.fin_categorias where unidade_id = p_unidade_id and codigo_sistema = 'custos_ocupacao';
  select id into v_custos_administrativos from public.fin_categorias where unidade_id = p_unidade_id and codigo_sistema = 'custos_administrativos';
  select id into v_custos_comerciais from public.fin_categorias where unidade_id = p_unidade_id and codigo_sistema = 'custos_comerciais';
  select id into v_custos_venda_fixos from public.fin_categorias where unidade_id = p_unidade_id and codigo_sistema = 'custos_venda_fixos';

  insert into public.fin_categorias (unidade_id, parent_id, nivel, papel_dre, nome, codigo_sistema, padrao, ordem)
  values
    (p_unidade_id, v_receitas_loja, 'conta', 'receita', 'Venda cartão de crédito', 'receita_loja_credito', true, 1),
    (p_unidade_id, v_receitas_loja, 'conta', 'receita', 'Venda cartão de débito', 'receita_loja_debito', true, 2),
    (p_unidade_id, v_receitas_loja, 'conta', 'receita', 'Venda dinheiro', 'receita_loja_dinheiro', true, 3),
    (p_unidade_id, v_receitas_loja, 'conta', 'receita', 'Venda Pix', 'receita_loja_pix', true, 4),
    (p_unidade_id, v_receitas_loja, 'conta', 'receita', 'Venda ticket alimentação', 'receita_loja_ticket', true, 5),
    (p_unidade_id, v_receitas_delivery, 'conta', 'receita', 'Venda iFood', 'receita_ifood_venda', true, 1),
    (p_unidade_id, v_receitas_delivery, 'conta', 'receita', 'Entrega iFood', 'receita_ifood_entrega', true, 2),
    (p_unidade_id, v_receitas_delivery, 'conta', 'receita', 'Venda 99', 'receita_99_venda', true, 3),
    (p_unidade_id, v_receitas_delivery, 'conta', 'receita', 'Entrega 99', 'receita_99_entrega', true, 4),
    (p_unidade_id, v_receitas_delivery, 'conta', 'receita', 'Venda app próprio', 'receita_app_proprio_venda', true, 5),
    (p_unidade_id, v_receitas_delivery, 'conta', 'receita', 'Entrega app próprio', 'receita_app_proprio_entrega', true, 6),
    (p_unidade_id, v_outras_receitas, 'conta', 'receita', 'Eventos', 'receita_outras_eventos', true, 1),
    (p_unidade_id, v_outras_receitas, 'conta', 'receita', 'Encomendas', 'receita_outras_encomendas', true, 2),
    (p_unidade_id, v_outras_receitas, 'conta', 'receita', 'Catering', 'receita_outras_catering', true, 3),
    (p_unidade_id, v_outras_receitas, 'conta', 'receita', 'Receitas financeiras', 'receita_outras_financeiras', true, 4),
    (p_unidade_id, v_outras_receitas, 'conta', 'receita', 'Outras receitas', 'receita_outras', true, 5),
    (p_unidade_id, v_deducoes_da_receita, 'conta', 'deducao_receita', 'Impostos sobre vendas', 'deducao_impostos', true, 1),
    (p_unidade_id, v_deducoes_da_receita, 'conta', 'deducao_receita', 'Descontos concedidos', 'deducao_descontos', true, 2),
    (p_unidade_id, v_deducoes_da_receita, 'conta', 'deducao_receita', 'Devoluções e cancelamentos', 'deducao_devolucoes', true, 3),
    (p_unidade_id, v_custos_venda_variaveis, 'conta', 'custo_venda_variavel', 'Taxas de adquirência e meios de pagamento', 'cvv_adquirencia', true, 1),
    (p_unidade_id, v_custos_venda_variaveis, 'conta', 'custo_venda_variavel', 'Comissões e taxas variáveis de marketplace', 'cvv_comissoes_marketplace', true, 2),
    (p_unidade_id, v_custos_venda_variaveis, 'conta', 'custo_venda_variavel', 'Descontos em entregas e frete grátis', 'cvv_entregas_fretes', true, 3),
    (p_unidade_id, v_custos_venda_variaveis, 'conta', 'custo_venda_variavel', 'Marketing de marketplace', 'cvv_marketing_marketplace', true, 4),
    (p_unidade_id, v_custos_venda_variaveis, 'conta', 'custo_venda_variavel', 'Tráfego pago vinculado diretamente à venda', 'cvv_trafego_pago_venda', true, 5),
    (p_unidade_id, v_custos_venda_variaveis, 'conta', 'custo_venda_variavel', 'Comissões de venda', 'cvv_comissoes_venda', true, 6),
    (p_unidade_id, v_custos_venda_variaveis, 'conta', 'custo_venda_variavel', 'Outros custos variáveis de venda', 'cvv_outros', true, 7),
    (p_unidade_id, v_cmc, 'conta', 'cmc_mercadorias', 'Custo com bebidas', 'cmc_bebidas', true, 1),
    (p_unidade_id, v_cmc, 'conta', 'cmc_mercadorias', 'Custo com mercadorias', 'cmc_compras_mercadorias', true, 2),
    (p_unidade_id, v_cmc, 'conta', 'cmc_mercadorias', 'Custo com proteínas', 'cmc_proteinas', true, 3),
    (p_unidade_id, v_cmc, 'conta', 'cmc_embalagens', 'Compras de embalagens', 'cmc_compras_embalagens', true, 4),
    (p_unidade_id, v_cmo, 'conta', 'cmo', 'Capacitação', 'cmo_capacitacao', true, 1),
    (p_unidade_id, v_cmo, 'conta', 'cmo', 'Exames médicos', 'cmo_exames_medicos', true, 2),
    (p_unidade_id, v_cmo, 'conta', 'cmo_ferias', 'Férias', 'cmo_ferias', true, 3),
    (p_unidade_id, v_cmo, 'conta', 'cmo', 'FGTS', 'cmo_fgts', true, 4),
    (p_unidade_id, v_cmo, 'conta', 'cmo', 'Folha salarial contábil', 'cmo_folha_salarial', true, 5),
    (p_unidade_id, v_cmo, 'conta', 'cmo', 'Freelancers', 'cmo_freelancers', true, 6),
    (p_unidade_id, v_cmo, 'conta', 'cmo', 'INSS folha', 'cmo_inss_folha', true, 7),
    (p_unidade_id, v_cmo, 'conta', 'cmo', 'Multas e atrasos', 'cmo_multas_atrasos', true, 8),
    (p_unidade_id, v_cmo, 'conta', 'cmo', 'Pagamento por fora da folha', 'cmo_pagamento_fora_folha', true, 9),
    (p_unidade_id, v_cmo, 'conta', 'cmo', 'Plano de saúde/odontológico', 'cmo_plano_saude', true, 10),
    (p_unidade_id, v_cmo, 'conta', 'cmo', 'Pró-labore', 'cmo_pro_labore', true, 11),
    (p_unidade_id, v_cmo, 'conta', 'cmo', 'Refeições', 'cmo_refeicoes', true, 12),
    (p_unidade_id, v_cmo, 'conta', 'cmo', 'Rescisões', 'cmo_rescisoes', true, 13),
    (p_unidade_id, v_cmo, 'conta', 'cmo', 'Taxa sindical', 'cmo_taxa_sindical', true, 14),
    (p_unidade_id, v_cmo, 'conta', 'cmo', 'Vale combustível', 'cmo_vale_combustivel', true, 15),
    (p_unidade_id, v_cmo, 'conta', 'cmo', 'Vale transporte', 'cmo_vale_transporte', true, 16),
    (p_unidade_id, v_cmo, 'conta', 'cmo_decimo_terceiro', '13º salário', 'cmo_decimo_terceiro', true, 17),
    (p_unidade_id, v_cmo, 'conta', 'cmo_multa_fgts', 'Provisão de multa do FGTS', 'cmo_multa_fgts', true, 18),
    (p_unidade_id, v_custos_ocupacao, 'conta', 'custo_ocupacao', 'Aluguel', 'co_aluguel', true, 1),
    (p_unidade_id, v_custos_ocupacao, 'conta', 'custo_ocupacao', 'Condomínio', 'co_condominio', true, 2),
    (p_unidade_id, v_custos_ocupacao, 'conta', 'custo_ocupacao', 'Água', 'co_agua', true, 3),
    (p_unidade_id, v_custos_ocupacao, 'conta', 'custo_ocupacao', 'Energia elétrica', 'co_energia_eletrica', true, 4),
    (p_unidade_id, v_custos_ocupacao, 'conta', 'custo_ocupacao', 'Gás', 'co_gas', true, 5),
    (p_unidade_id, v_custos_ocupacao, 'conta', 'custo_ocupacao', 'Internet e telefonia', 'co_internet_telefonia', true, 6),
    (p_unidade_id, v_custos_ocupacao, 'conta', 'custo_ocupacao', 'Manutenção elétrica', 'co_manutencao_eletrica', true, 7),
    (p_unidade_id, v_custos_ocupacao, 'conta', 'custo_ocupacao', 'Manutenção predial', 'co_manutencao_predial', true, 8),
    (p_unidade_id, v_custos_ocupacao, 'conta', 'custo_ocupacao', 'Limpeza', 'co_limpeza', true, 9),
    (p_unidade_id, v_custos_ocupacao, 'conta', 'custo_ocupacao', 'Dedetização', 'co_dedetizacao', true, 10),
    (p_unidade_id, v_custos_ocupacao, 'conta', 'custo_ocupacao', 'Segurança', 'co_seguranca', true, 11),
    (p_unidade_id, v_custos_ocupacao, 'conta', 'custo_ocupacao', 'Softwares operacionais', 'co_softwares', true, 12),
    (p_unidade_id, v_custos_ocupacao, 'conta', 'custo_ocupacao', 'Assessoria e consultorias recorrentes', 'co_assessoria', true, 13),
    (p_unidade_id, v_custos_ocupacao, 'conta', 'custo_ocupacao', 'Material de consumo', 'co_material_consumo', true, 14),
    (p_unidade_id, v_custos_ocupacao, 'conta', 'custo_ocupacao', 'Outros custos de ocupação', 'co_outros', true, 15),
    (p_unidade_id, v_custos_administrativos, 'conta', 'custo_administrativo', 'Tarifas bancárias', 'ca_tarifas_bancarias', true, 1),
    (p_unidade_id, v_custos_administrativos, 'conta', 'custo_administrativo', 'Aluguel e manutenção de maquininhas', 'ca_maquininhas', true, 2),
    (p_unidade_id, v_custos_administrativos, 'conta', 'custo_administrativo', 'Licenças e taxas administrativas', 'ca_licencas_taxas', true, 3),
    (p_unidade_id, v_custos_administrativos, 'conta', 'custo_administrativo', 'Material de escritório', 'ca_material_escritorio', true, 4),
    (p_unidade_id, v_custos_administrativos, 'conta', 'custo_administrativo', 'Assessoria contábil', 'ca_assessoria_contabil', true, 5),
    (p_unidade_id, v_custos_administrativos, 'conta', 'custo_administrativo', 'Assessoria de gestão', 'ca_assessoria_gestao', true, 6),
    (p_unidade_id, v_custos_administrativos, 'conta', 'custo_administrativo', 'Seguros', 'ca_seguros', true, 7),
    (p_unidade_id, v_custos_administrativos, 'conta', 'custo_administrativo', 'Outros custos administrativos', 'ca_outros', true, 8),
    (p_unidade_id, v_custos_comerciais, 'conta', 'custo_comercial', 'Marketing institucional', 'cc_marketing_institucional', true, 1),
    (p_unidade_id, v_custos_comerciais, 'conta', 'custo_comercial', 'Tráfego pago não vinculado diretamente à venda', 'cc_trafego_pago_geral', true, 2),
    (p_unidade_id, v_custos_comerciais, 'conta', 'custo_comercial', 'Produção de conteúdo e criativos', 'cc_producao_conteudo', true, 3),
    (p_unidade_id, v_custos_comerciais, 'conta', 'custo_comercial', 'Agência e assessoria de marketing', 'cc_agencia_marketing', true, 4),
    (p_unidade_id, v_custos_comerciais, 'conta', 'custo_comercial', 'Promoções e ações comerciais', 'cc_promocoes', true, 5),
    (p_unidade_id, v_custos_comerciais, 'conta', 'custo_comercial', 'Outros custos comerciais', 'cc_outros', true, 6),
    (p_unidade_id, v_custos_venda_fixos, 'conta', 'custo_venda_fixo', 'Logística fixa', 'cvf_logistica_fixa', true, 1),
    (p_unidade_id, v_custos_venda_fixos, 'conta', 'custo_venda_fixo', 'Diárias de motoboy', 'cvf_diarias_motoboy', true, 2),
    (p_unidade_id, v_custos_venda_fixos, 'conta', 'custo_venda_fixo', 'Mensalidades de plataformas de venda', 'cvf_mensalidades_plataformas', true, 3),
    (p_unidade_id, v_custos_venda_fixos, 'conta', 'custo_venda_fixo', 'Outros custos de venda fixos', 'cvf_outros', true, 4),
    (p_unidade_id, v_saidas_nao_operacionais, 'conta', 'saida_nao_operacional', 'Retiradas de sócios', 'sno_retiradas_socios', true, 1),
    (p_unidade_id, v_saidas_nao_operacionais, 'conta', 'saida_nao_operacional', 'Pagamento de principal de empréstimos', 'sno_pagamento_principal_emprestimos', true, 2),
    (p_unidade_id, v_saidas_nao_operacionais, 'conta', 'saida_nao_operacional', 'Compra de equipamentos e investimentos', 'sno_equipamentos_investimentos', true, 3),
    (p_unidade_id, v_saidas_nao_operacionais, 'conta', 'saida_nao_operacional', 'Outras saídas não operacionais', 'sno_outras', true, 4)
  on conflict (unidade_id, codigo_sistema) do nothing;
end;
$$;

revoke all on function public.semear_categorias_financeiras(text) from public, anon, authenticated;

-- ── 2) Conta própria com o mesmo nome vira a padrão (sem duplicar) ───────
update public.fin_categorias as c
  set codigo_sistema = 'co_material_consumo',
      padrao = true,
      parent_id = sg.id,
      papel_dre = 'custo_ocupacao',
      ordem = 14,
      arquivado = false,
      atualizado_em = now()
  from public.fin_categorias as sg
  where sg.unidade_id = c.unidade_id
    and sg.codigo_sistema = 'custos_ocupacao'
    and c.id = (
      select x.id from public.fin_categorias as x
      where x.unidade_id = c.unidade_id
        and x.nivel = 'conta'
        and x.codigo_sistema is null
        and not x.arquivado
        and lower(trim(x.nome)) = 'material de consumo'
      order by x.criado_em, x.id
      limit 1
    )
    and not exists (
      select 1 from public.fin_categorias as y
      where y.unidade_id = c.unidade_id and y.codigo_sistema = 'co_material_consumo'
    );

-- ── 3) Unidades que já têm plano recebem a conta ─────────────────────────
do $$
declare
  v_unidade text;
begin
  for v_unidade in
    select distinct unidade_id from public.fin_categorias where codigo_sistema = 'receita'
  loop
    perform public.semear_categorias_financeiras(v_unidade);
  end loop;
end
$$;

update public.fin_categorias
  set ordem = 15, atualizado_em = now()
  where codigo_sistema = 'co_outros' and padrao = true and ordem = 14;

commit;
