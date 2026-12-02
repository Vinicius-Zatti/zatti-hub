-- Prazo e forma de pagamento do fornecedor (Vinícius, 01/12/2026 23h12: "como conseguimos gravar esse conhecimento agora").
-- Nota que chega sem duplicata (ex.: XML da BRF, pago por boleto) ganha vencimento previsto = emissão + prazo.
-- Só colunas novas, opcionais: RLS, auditoria e "só Gestão altera" já valem pela tabela.

begin;

alter table public.fin_contrapartes
  add column if not exists prazo_dias smallint,
  add column if not exists forma_pagamento text;

alter table public.fin_contrapartes
  drop constraint if exists fin_contrapartes_prazo_dias_check,
  add constraint fin_contrapartes_prazo_dias_check check (prazo_dias is null or prazo_dias between 0 and 180),
  drop constraint if exists fin_contrapartes_forma_pagamento_check,
  add constraint fin_contrapartes_forma_pagamento_check
    check (forma_pagamento is null or forma_pagamento in ('boleto', 'pix', 'cartao', 'transferencia', 'dinheiro'));

comment on column public.fin_contrapartes.prazo_dias is 'Dias entre a emissão da nota e o pagamento. Usado para prever o vencimento de nota sem duplicata.';
comment on column public.fin_contrapartes.forma_pagamento is 'boleto, pix, cartao, transferencia ou dinheiro.';

commit;
