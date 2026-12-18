-- Confirm the external payment and enqueue exactly one signed delivery in a single transaction.
-- Destination is fixed to the installed Papo Reto router; no other checkout integrations run.
create unique index checkout_manual_sale_bank_reference_unique on public.checkout_manual_sale_drafts(lower(btrim(external_reference)))
where external_reference is not null and state <> 'cancelled';

create or replace function public.checkout_confirm_manual_sale(p_draft uuid,p_admin uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  d public.checkout_manual_sale_drafts%rowtype;
  o public.orders%rowtype;
  hook uuid;
  order_data jsonb;
  delivery uuid;
begin
  select * into d from public.checkout_manual_sale_drafts where id=p_draft and created_by=p_admin for update;
  if not found then raise exception 'draft_not_found' using errcode='22023'; end if;
  if d.state in ('reviewed','routed') then
    return jsonb_build_object('id',d.id,'state',d.state,'delivery_id',d.id,'duplicate',true);
  end if;
  if d.state<>'draft' or nullif(btrim(d.external_reference),'') is null or d.product_code is null or d.product_code !~ '^[0-9]+$' then
    raise exception 'receipt_or_product_missing' using errcode='22023';
  end if;
  if d.checkout_order_id is not null then
    select * into o from public.orders where id=d.checkout_order_id for share;
    if not found or o.status::text<>'paid' or o.customer_id<>d.customer_id or o.offer_id<>d.offer_id or o.paid_at is null
      or o.total_cents<>d.checkout_total_cents or o.total_cents-o.interest_cents<>d.checkout_subtotal_cents then
      raise exception 'checkout_changed' using errcode='22023';
    end if;
    -- Prevent mismatched product/offer or an unknown gateway environment.
    if not exists(select 1 from public.webhook_events w where w.pagarme_event_id='request:'||substring(coalesce(o.event_id,'') from 10)
      and o.event_id like 'checkout:%' and coalesce(w.payload->>'gateway_base',w.payload#>>'{tracking,gateway_base}')='https://api.pagar.me/core/v5')
    and not exists(select 1 from public.orders origin join public.webhook_events w on w.pagarme_event_id='request:'||substring(origin.event_id from 10)
      where origin.id=o.parent_order_id and origin.event_id like 'checkout:%' and coalesce(w.payload->>'gateway_base',w.payload#>>'{tracking,gateway_base}')='https://api.pagar.me/core/v5') then
      raise exception 'checkout_environment_unconfirmed' using errcode='22023';
    end if;
    order_data:=jsonb_build_object('id',o.id,'status',o.status,'paid_at',o.paid_at,'total_cents',o.total_cents,'interest_cents',o.interest_cents,'pagarme_charge_id',o.pagarme_charge_id);
  end if;
  select id into hook from public.outbound_webhooks where active and payload_format='native' and url='https://swrxcjgowjakfsypolfv.supabase.co/functions/v1/commercial-router' and product_ids is null;
  if hook is null then raise exception 'router_unavailable' using errcode='55000'; end if;
  if (select count(*) from public.outbound_webhooks where active and payload_format='native' and url='https://swrxcjgowjakfsypolfv.supabase.co/functions/v1/commercial-router' and product_ids is null)<>1 then
    raise exception 'router_ambiguous' using errcode='55000';
  end if;
  delivery:=d.id;
  insert into public.webhook_deliveries(id,webhook_id,event_type,order_id,payload)
  values(delivery,hook,'sale.manual_confirmed',d.checkout_order_id,jsonb_build_object(
    'id',delivery,'event','sale.manual_confirmed','environment','live','created_at',now(),
    'customer',jsonb_build_object('id',d.customer_id,'name',d.customer_name,'email',d.customer_email,'phone',d.customer_phone),
    'item',jsonb_build_object('product_id',d.product_id,'product_code',d.product_code,'product_name',d.product_name,'offer_id',d.offer_id,'offer_name',d.offer_name),
    'order',order_data,'manual',jsonb_build_object('id',d.id,'amount_cents',d.external_amount_cents,'sale_type',d.sale_type,'payment_date',d.payment_date,'account',d.external_account,'reference',d.external_reference,'tag_hint',d.crm_tag_hint,'origin_hint',d.origin_hint)));
  update public.checkout_manual_sale_drafts set state='reviewed' where id=d.id;
  return jsonb_build_object('id',d.id,'state','reviewed','delivery_id',delivery,'duplicate',false);
end $$;
revoke all on function public.checkout_confirm_manual_sale(uuid,uuid) from public,anon,authenticated;
grant execute on function public.checkout_confirm_manual_sale(uuid,uuid) to service_role;
