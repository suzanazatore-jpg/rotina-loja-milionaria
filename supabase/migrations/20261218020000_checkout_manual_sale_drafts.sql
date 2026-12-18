-- Registro administrativo isolado. Nenhum pedido do gateway, evento de conversão,
-- contrato, lançamento financeiro ou mensagem é criado por esta tabela.
create table public.checkout_manual_sale_drafts (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  request_fingerprint text not null check (length(request_fingerprint) = 64),
  created_at timestamptz not null default now(),
  created_by uuid not null,
  state text not null default 'draft' check (state in ('draft','reviewed','routed','cancelled')),
  customer_id uuid references public.customers(id) on delete restrict,
  customer_name text not null,
  customer_email text not null,
  customer_phone text,
  product_id uuid not null references public.products(id) on delete restrict,
  offer_id uuid not null references public.offers(id) on delete restrict,
  product_code text,
  product_name text not null,
  offer_name text not null,
  sale_type text not null check (sale_type in ('new','renewal','upsell','recurring')),
  original_tag text,
  commercial_tag text,
  product_tag text,
  payment_date date not null,
  external_amount_cents integer not null check (external_amount_cents > 0),
  external_account text not null,
  external_reference text,
  checkout_order_id uuid references public.orders(id) on delete restrict,
  checkout_subtotal_cents integer not null default 0 check (checkout_subtotal_cents >= 0),
  checkout_total_cents integer not null default 0 check (checkout_total_cents >= 0),
  notes text,
  check (checkout_order_id is not null or (checkout_subtotal_cents = 0 and checkout_total_cents = 0))
);
create unique index checkout_manual_sale_drafts_checkout_order
on public.checkout_manual_sale_drafts (checkout_order_id) where checkout_order_id is not null and state <> 'cancelled';
create unique index checkout_manual_sale_drafts_external_ref
on public.checkout_manual_sale_drafts (lower(external_account), lower(external_reference))
where external_reference is not null and state <> 'cancelled';
alter table public.checkout_manual_sale_drafts enable row level security;
revoke all on public.checkout_manual_sale_drafts from anon, authenticated, public;
grant select, insert, update on public.checkout_manual_sale_drafts to service_role;
