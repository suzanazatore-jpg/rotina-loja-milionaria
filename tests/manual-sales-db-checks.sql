insert into checkout_manual_sale_drafts(id, request_id, request_fingerprint, created_by, customer_id, customer_name, customer_email, customer_phone, product_id, offer_id, product_code, product_name, offer_name, sale_type, payment_date, external_amount_cents, external_account, external_reference, checkout_order_id, checkout_subtotal_cents, checkout_total_cents)
values('00000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000008',repeat('a',64),'00000000-0000-4000-8000-000000000009','00000000-0000-4000-8000-000000000001','Fixture','fixture@example.test','5584999990000','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003','1708106221','EVS','3M','renewal','2026-12-17',100000,'Nubank','E-fixture','00000000-0000-4000-8000-000000000004',110000,124520);
do $$
declare r jsonb; p jsonb;
begin
  r:=checkout_confirm_manual_sale('00000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000009');
  if r->>'state'<>'reviewed' then raise exception 'confirmation failed'; end if;
  r:=checkout_confirm_manual_sale('00000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000009');
  if r->>'duplicate'<>'true' then raise exception 'duplicate failed'; end if;
  select payload into p from webhook_deliveries;
  if (select count(*) from webhook_deliveries)<>1 or (select webhook_id from webhook_deliveries)<>'00000000-0000-4000-8000-000000000005' or (select event_type::text from webhook_deliveries)<>'sale.manual_confirmed' then raise exception 'wrong routing'; end if;
  if (p#>>'{manual,amount_cents}')::integer+(p#>>'{order,total_cents}')::integer-(p#>>'{order,interest_cents}')::integer<>210000 then raise exception 'wrong amount'; end if;
  if (select count(*) from orders)<>1 then raise exception 'created another gateway order'; end if;
  begin
    perform checkout_confirm_manual_sale('00000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000099');
    raise exception 'unauthorized confirmation';
  exception when invalid_parameter_value then null; end;
end $$;
