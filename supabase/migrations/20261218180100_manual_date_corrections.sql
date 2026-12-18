-- Date-only corrections of already confirmed manual Pix sales.
-- The receipt, original confirmation delivery and amount remain auditable.
alter table public.checkout_manual_sale_drafts
  add column if not exists sale_date date,
  add column if not exists date_revision integer not null default 0 check(date_revision>=0),
  add column if not exists last_date_correction_id uuid;

create table if not exists public.checkout_manual_date_corrections (
  id uuid primary key,
  draft_id uuid not null references public.checkout_manual_sale_drafts(id),
  admin_id uuid not null,
  revision integer not null check(revision>0),
  previous_sale_date date not null,
  previous_payment_date date not null,
  sale_date date not null,
  payment_date date not null,
  reason text not null check(length(btrim(reason)) between 5 and 500),
  created_at timestamptz not null default now(),
  unique(draft_id,revision)
);
alter table public.checkout_manual_date_corrections enable row level security;
revoke all on public.checkout_manual_date_corrections from public,anon,authenticated;
grant select,insert on public.checkout_manual_date_corrections to service_role;

create or replace function public.checkout_correct_manual_sale_dates(p_draft uuid,p_admin uuid,p_correction uuid,p_expected_revision integer,p_sale_date date,p_payment_date date,p_reason text)
returns jsonb language plpgsql set search_path='' as $$
declare
  d public.checkout_manual_sale_drafts%rowtype;
  old_c public.checkout_manual_date_corrections%rowtype;
  hook uuid;
  prev_sale date;
  rev integer;
  today date:=(now() at time zone 'America/Sao_Paulo')::date;
  why text:=btrim(p_reason);
  router constant text:='https://swrxcjgowjakfsypolfv.supabase.co/functions/v1/commercial-router';
begin
  if p_correction is null or p_expected_revision is null or p_expected_revision<0 or p_expected_revision>=2147483647
     or p_sale_date is null or p_payment_date is null or p_sale_date>p_payment_date or p_payment_date>today
     or length(coalesce(why,'')) not between 5 and 500 then raise exception 'invalid_correction' using errcode='22023'; end if;
  select * into d from public.checkout_manual_sale_drafts where id=p_draft and created_by=p_admin for update;
  if not found then raise exception 'draft_not_found' using errcode='22023'; end if;
  select * into old_c from public.checkout_manual_date_corrections where id=p_correction;
  if found then
    if old_c.draft_id<>d.id or old_c.admin_id<>p_admin or old_c.revision<>p_expected_revision+1
       or old_c.sale_date<>p_sale_date or old_c.payment_date<>p_payment_date or old_c.reason<>why then
      raise exception 'correction_conflict' using errcode='23505';
    end if;
    return jsonb_build_object('id',d.id,'correction_id',old_c.id,'delivery_id',old_c.id,'revision',old_c.revision,'duplicate',true);
  end if;
  if d.state not in ('reviewed','routed') or d.checkout_order_id is not null or d.checkout_subtotal_cents<>0 or d.checkout_total_cents<>0 then
    raise exception 'standalone_confirmed_required' using errcode='22023';
  end if;
  if d.date_revision<>p_expected_revision then raise exception 'revision_conflict' using errcode='23505'; end if;
  prev_sale:=coalesce(d.sale_date,d.payment_date);
  if prev_sale=p_sale_date and d.payment_date=p_payment_date then raise exception 'no_changes' using errcode='22023'; end if;
  if not exists(
    select 1 from public.webhook_deliveries wd join public.outbound_webhooks ow on ow.id=wd.webhook_id
    where wd.id=d.id and wd.event_type::text='sale.manual_confirmed' and wd.status='delivered'
      and wd.response_status between 200 and 299 and ow.url=router
      and wd.payload#>>'{manual,id}'=d.id::text
  ) then raise exception 'original_not_delivered' using errcode='55000'; end if;
  if d.date_revision>0 and not exists(
    select 1 from public.webhook_deliveries wd join public.outbound_webhooks ow on ow.id=wd.webhook_id
    where wd.id=d.last_date_correction_id and wd.event_type::text='sale.manual_dates_corrected' and wd.status='delivered'
      and wd.response_status between 200 and 299 and ow.url=router
      and wd.payload#>>'{correction,manual_id}'=d.id::text
  ) then raise exception 'correction_pending' using errcode='55000'; end if;
  select id into hook from public.outbound_webhooks where active and payload_format='native' and url=router and product_ids is null;
  if hook is null or (select count(*) from public.outbound_webhooks where active and payload_format='native' and url=router and product_ids is null)<>1 then
    raise exception 'router_unavailable' using errcode='55000';
  end if;
  rev:=d.date_revision+1;
  insert into public.checkout_manual_date_corrections(id,draft_id,admin_id,revision,previous_sale_date,previous_payment_date,sale_date,payment_date,reason)
  values(p_correction,d.id,p_admin,rev,prev_sale,d.payment_date,p_sale_date,p_payment_date,why);
  insert into public.webhook_deliveries(id,webhook_id,event_type,payload)
  values(p_correction,hook,'sale.manual_dates_corrected',jsonb_build_object(
    'id',p_correction,'event','sale.manual_dates_corrected','environment','live','created_at',now(),
    'correction',jsonb_build_object('manual_id',d.id,'revision',rev,'previous_sale_date',prev_sale,'previous_payment_date',d.payment_date,
      'sale_date',p_sale_date,'payment_date',p_payment_date,'reason',why)));
  update public.checkout_manual_sale_drafts
  set sale_date=p_sale_date,payment_date=p_payment_date,date_revision=rev,last_date_correction_id=p_correction
  where id=d.id;
  return jsonb_build_object('id',d.id,'correction_id',p_correction,'delivery_id',p_correction,'revision',rev,'duplicate',false);
end $$;
revoke all on function public.checkout_correct_manual_sale_dates(uuid,uuid,uuid,integer,date,date,text) from public,anon,authenticated;
grant execute on function public.checkout_correct_manual_sale_dates(uuid,uuid,uuid,integer,date,date,text) to service_role;

create or replace function public.checkout_retry_manual_date_correction(p_draft uuid,p_admin uuid)
returns jsonb language plpgsql set search_path='' as $$
declare d public.checkout_manual_sale_drafts%rowtype; delivery_id uuid;
begin
  select * into d from public.checkout_manual_sale_drafts where id=p_draft and created_by=p_admin for update;
  if not found or d.last_date_correction_id is null then raise exception 'correction_not_found' using errcode='22023'; end if;
  update public.webhook_deliveries wd set status='retry',attempts=0,next_attempt_at=now()
  from public.outbound_webhooks ow
  where wd.id=d.last_date_correction_id and wd.webhook_id=ow.id and ow.active and ow.payload_format='native' and ow.product_ids is null
    and ow.url='https://swrxcjgowjakfsypolfv.supabase.co/functions/v1/commercial-router'
    and wd.event_type::text='sale.manual_dates_corrected' and wd.status='failed' and wd.payload#>>'{correction,manual_id}'=d.id::text
  returning wd.id into delivery_id;
  if delivery_id is null then raise exception 'correction_not_failed' using errcode='22023'; end if;
  return jsonb_build_object('delivery_id',delivery_id);
end $$;
revoke all on function public.checkout_retry_manual_date_correction(uuid,uuid) from public,anon,authenticated;
grant execute on function public.checkout_retry_manual_date_correction(uuid,uuid) to service_role;
