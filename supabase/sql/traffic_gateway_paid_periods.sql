-- Immutable invoice proof for the exact traffic subscription. Service-only.
-- Never creates gateway payments, grants access on its own, or sends messages.
create table public.checkout_traffic_gateway_paid_periods (
 invoice_id text primary key check(invoice_id ~ '^in_[A-Za-z0-9]+$'),
 charge_id text not null unique check(charge_id ~ '^ch_[A-Za-z0-9]+$'),
 order_id uuid not null unique references public.orders(id) on delete restrict,
 origin_order_id uuid not null references public.orders(id) on delete restrict,
 subscription_id uuid not null references public.subscriptions(id) on delete restrict,
 gateway_subscription_id text not null check(gateway_subscription_id ~ '^sub_[A-Za-z0-9]+$'),
 customer_id uuid not null references public.customers(id) on delete restrict,
 offer_id uuid not null references public.offers(id) on delete restrict,
 amount_cents bigint not null check(amount_cents>0),
 period_start timestamptz not null,period_end timestamptz not null,billing_at timestamptz not null,
 paid_at timestamptz not null,verified_at timestamptz not null,created_at timestamptz not null default now(),
 unique(subscription_id,period_start),
 check(period_end>period_start and period_end-period_start<=interval '32 days'),
 check(verified_at>=paid_at)
);
alter table public.checkout_traffic_gateway_paid_periods enable row level security;
revoke all on public.checkout_traffic_gateway_paid_periods from public,anon,authenticated;
grant select,insert on public.checkout_traffic_gateway_paid_periods to service_role;
-- Explicitly identify the exact subscribed product from the registered order.
create function public.checkout_is_traffic_subscription_order(p_order uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.orders o join public.offers f on f.id=o.offer_id join public.products p on p.id=f.product_id
 where o.id=p_order and p.code=1715729806 and p.type::text='subscription' and o.payment_method::text='credit_card'
 and (o.event_id like 'checkout:%' or o.event_id like 'cycle:%'))
$$;
revoke all on function public.checkout_is_traffic_subscription_order(uuid) from public,anon,authenticated;
grant execute on function public.checkout_is_traffic_subscription_order(uuid) to service_role;

create function public.checkout_record_traffic_gateway_period(p_order uuid,p_proof jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 o public.orders%rowtype; origin public.orders%rowtype; s public.subscriptions%rowtype;
 existing public.checkout_traffic_gateway_paid_periods%rowtype;
 proof_order uuid; proof_offer uuid; amount bigint; starts timestamptz; ends timestamptz;billed timestamptz;paid timestamptz;verified timestamptz;
 inv text:=p_proof->>'invoice_id'; ch text:=p_proof->>'charge_id'; sub text:=p_proof->>'subscription_id';
 snapshot jsonb; hook record; delivery_id uuid; n integer;
begin
 if not public.checkout_is_traffic_subscription_order(p_order) or p_proof->>'product_code' is distinct from '1715729806'
  or p_proof->>'environment' is distinct from 'live' or p_proof->>'subscription_status' is distinct from 'active'
  or coalesce(inv,'')!~'^in_[A-Za-z0-9]{1,90}$' or coalesce(ch,'')!~'^ch_[A-Za-z0-9]{1,90}$' or coalesce(sub,'')!~'^sub_[A-Za-z0-9]{1,90}$'
 then return jsonb_build_object('status','review_required','reason','scope');end if;
 begin
  proof_order:=(p_proof->>'origin_order_id')::uuid;proof_offer:=(p_proof->>'offer_id')::uuid;amount:=(p_proof->>'amount_cents')::bigint;
  starts:=(p_proof->>'period_start')::timestamptz;ends:=(p_proof->>'period_end')::timestamptz;
  billed:=(p_proof->>'billing_at')::timestamptz;paid:=(p_proof->>'paid_at')::timestamptz;verified:=(p_proof->>'verified_at')::timestamptz;
 exception when others then return jsonb_build_object('status','review_required','reason','invalid_proof');end;
 if proof_order is null or proof_offer is null or amount is null or amount<=0 or starts is null or ends is null or billed is null or paid is null or verified is null
  or verified>now()+interval '1 minute' or verified<now()-interval '15 minutes' or paid>verified or ends<=starts or ends-starts>interval '32 days'
 then return jsonb_build_object('status','review_required','reason','invalid_period');end if;
 select * into o from public.orders where id=p_order for update;
 select * into origin from public.orders where id=coalesce(o.parent_order_id,o.id);
 select * into s from public.subscriptions where pagarme_subscription_id=sub and origin_order_id=origin.id;
 if s.id is null or s.status::text<>'active' or s.canceled_at is not null or origin.event_id not like 'checkout:%'
  or origin.id is distinct from proof_order or origin.offer_id is distinct from proof_offer
  or o.offer_id is distinct from proof_offer or s.offer_id is distinct from proof_offer
  or o.customer_id is distinct from origin.customer_id or s.customer_id is distinct from origin.customer_id
  or o.status::text<>'paid' or o.pagarme_charge_id is distinct from ch or o.paid_at is distinct from paid
  or o.total_cents is distinct from amount or origin.total_cents is distinct from amount
 then return jsonb_build_object('status','review_required','reason','order_or_payment_mismatch');end if;
 select payload into snapshot from public.webhook_events where pagarme_event_id='request:'||substring(origin.event_id from 10);
 if coalesce(snapshot->>'gateway_base',snapshot#>>'{tracking,gateway_base}') is distinct from 'https://api.pagar.me/core/v5'
  or (select count(*) from public.order_items i where i.order_id=origin.id)<>1
  or not exists(select 1 from public.order_items i join public.products p on p.id=i.product_id join public.offers f on f.id=i.offer_id and f.product_id=p.id where i.order_id=origin.id and p.code=1715729806 and i.offer_id=proof_offer)
 then return jsonb_build_object('status','review_required','reason','origin_product_or_environment');end if;
 insert into public.checkout_traffic_gateway_paid_periods(invoice_id,charge_id,order_id,origin_order_id,subscription_id,gateway_subscription_id,customer_id,offer_id,amount_cents,period_start,period_end,billing_at,paid_at,verified_at)
 values(inv,ch,o.id,origin.id,s.id,sub,o.customer_id,proof_offer,amount,starts,ends,billed,paid,verified)
 on conflict do nothing;
 get diagnostics n=row_count;
 select * into existing from public.checkout_traffic_gateway_paid_periods where invoice_id=inv;
 if not found or (existing.charge_id,existing.order_id,existing.origin_order_id,existing.subscription_id,existing.gateway_subscription_id,existing.customer_id,existing.offer_id,existing.amount_cents,existing.period_start,existing.period_end,existing.billing_at,existing.paid_at)
  is distinct from (ch,o.id,origin.id,s.id,sub,o.customer_id,proof_offer,amount,starts,ends,billed,paid)
 then return jsonb_build_object('status','review_required','reason','period_conflict');end if;
 -- Dedicated signed outbox receipt; no customer/contact data and no other
 -- destination. Uniqueness prevents duplicate notifications or sales.
 for hook in select id from public.outbound_webhooks where active and payload_format='native' and product_ids is null
  and url='https://swrxcjgowjakfsypolfv.supabase.co/functions/v1/commercial-router'
 loop
   delivery_id:=md5(hook.id::text||':traffic-cycle-paid:'||inv)::uuid;
   insert into public.webhook_deliveries(id,webhook_id,event_type,order_id,subscription_id,payload)
   values(delivery_id,hook.id,'subscription.renewed',o.id,s.id,jsonb_build_object('id',delivery_id,'event','traffic.subscription_cycle_paid','environment','live','created_at',now(),'order_id',o.id,'proof',jsonb_build_object(
    'environment','live','product_code','1715729806','subscription_status','active','origin_order_id',existing.origin_order_id,'offer_id',existing.offer_id,'subscription_id',existing.gateway_subscription_id,'invoice_id',existing.invoice_id,'charge_id',existing.charge_id,'amount_cents',existing.amount_cents,'period_start',existing.period_start,'period_end',existing.period_end,'billing_at',existing.billing_at,'paid_at',existing.paid_at,'verified_at',existing.verified_at)))
   on conflict(id) do nothing;
 end loop;
 return jsonb_build_object('status','accepted','duplicate',n=0,'period_end',ends);
end $$;
revoke all on function public.checkout_record_traffic_gateway_period(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.checkout_record_traffic_gateway_period(uuid,jsonb) to service_role;

-- Paid period for the access ledger, not a mutable subscription.current_cycle.
-- NULL means other product; exact traffic purchase without proof raises and is
-- sent to review. Future or expired cycle cannot silently change current access.
create function public.checkout_traffic_access_expiry(p_order uuid)
returns timestamptz language plpgsql stable security invoker set search_path='' as $$
declare v timestamptz;
begin
 if not public.checkout_is_traffic_subscription_order(p_order) then return null;end if;
 select g.period_end into v from public.checkout_traffic_gateway_paid_periods g join public.orders o on o.id=g.order_id
 join public.subscriptions s on s.id=g.subscription_id and s.origin_order_id=g.origin_order_id
 where g.order_id=p_order and o.status::text='paid' and o.paid_at=g.paid_at
 and o.pagarme_charge_id=g.charge_id and o.total_cents=g.amount_cents and o.customer_id=g.customer_id and o.offer_id=g.offer_id
 and s.status::text='active' and s.canceled_at is null and s.pagarme_subscription_id=g.gateway_subscription_id
 and g.period_start<=now() and g.period_end>now();
 if v is null then raise exception using errcode='22023',message='Assinatura de tráfego requer fatura paga e período vigente verificados';end if;
 return v;
end $$;
revoke all on function public.checkout_traffic_access_expiry(uuid) from public,anon,authenticated;
grant execute on function public.checkout_traffic_access_expiry(uuid) to service_role;
