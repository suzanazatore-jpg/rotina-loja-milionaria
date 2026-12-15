create function public.checkout_orders_for_contract_card(p_limit integer)
returns table(order_id uuid)
language sql stable set search_path = ''
as $$
  select o.id from public.orders o
  join public.offers f on f.id = o.offer_id
  left join public.webhook_events receipt on receipt.pagarme_event_id = 'evs-contract-card:' || o.id::text
  left join public.webhook_events request on request.pagarme_event_id = 'request:' || substr(o.event_id,10)
  left join public.contracts c on c.order_id = o.id
  where o.status = 'paid' and o.paid_at is not null
    and o.parent_order_id is null and coalesce(o.event_id, '') not like 'cycle:%'
    and receipt.processed_at is null
    and (receipt.payload->>'retry_at' is null or (receipt.payload->>'retry_at')::timestamptz <= now())
    and (
      (c.id is null and (
        (o.event_id like 'checkout:%' and coalesce(
          request.payload#>>'{contract_policy,contract,required}', f.checkout_config#>>'{contract,required}'
        ) = 'true' and coalesce(
          request.payload#>>'{contract_policy,contract,signature_provider}', f.checkout_config#>>'{contract,signature_provider}'
        ) = 'autentique')
        or (o.event_id is null and f.payment_path = 'evs-equipe-vende-sozinha-3m')
      ))
      or (c.status = 'draft' and c.fields->>'_signature_provider' = 'autentique')
    )
  order by o.paid_at, o.id
  limit greatest(1, least(coalesce(p_limit, 5), 10));
$$;

revoke all on function public.checkout_orders_for_contract_card(integer) from public, anon, authenticated;
grant execute on function public.checkout_orders_for_contract_card(integer) to service_role;
