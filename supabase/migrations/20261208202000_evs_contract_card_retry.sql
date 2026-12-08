create function public.checkout_evs_orders_for_contract_card(p_offer_id uuid, p_limit integer)
returns table(order_id uuid)
language sql
stable
set search_path = ''
as $$
  select o.id from public.orders o
  left join public.webhook_events e on e.pagarme_event_id = 'evs-contract-card:' || o.id::text
  left join public.contracts c on c.order_id = o.id
  where o.offer_id = p_offer_id and o.status = 'paid' and o.paid_at is not null
    and o.parent_order_id is null and coalesce(o.event_id, '') not like 'cycle:%'
    and e.processed_at is null and (c.id is null or c.status = 'draft')
    and (e.payload->>'retry_at' is null or (e.payload->>'retry_at')::timestamptz <= now())
  order by o.paid_at, o.id
  limit greatest(1, least(coalesce(p_limit, 5), 10));
$$;

revoke execute on function public.checkout_evs_orders_for_contract_card(uuid, integer) from public, anon, authenticated;
grant execute on function public.checkout_evs_orders_for_contract_card(uuid, integer) to service_role;
