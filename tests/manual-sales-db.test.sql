-- Isolated Postgres fixture, never execute against production.
create role anon; create role authenticated; create role service_role;
create table customers(id uuid primary key);
create table products(id uuid primary key);
create table offers(id uuid primary key);
create table orders(id uuid primary key,status text,customer_id uuid,offer_id uuid,paid_at timestamptz,total_cents integer,interest_cents integer,event_id text,parent_order_id uuid,pagarme_charge_id text);
create table webhook_events(pagarme_event_id text,payload jsonb);
create type webhook_event_type as enum ('order.paid');
create table outbound_webhooks(id uuid primary key,active boolean,payload_format text,url text,product_ids uuid[]);
create table webhook_deliveries(id uuid primary key,webhook_id uuid,event_type webhook_event_type,order_id uuid,payload jsonb);
insert into customers values('00000000-0000-4000-8000-000000000001');
insert into products values('00000000-0000-4000-8000-000000000002');
insert into offers values('00000000-0000-4000-8000-000000000003');
insert into orders values('00000000-0000-4000-8000-000000000004','paid','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003','2026-12-17T12:00:00Z',124520,14520,'checkout:fixture',null,'charge_fixture');
insert into webhook_events values('request:fixture','{"gateway_base":"https://api.pagar.me/core/v5"}');
insert into outbound_webhooks values('00000000-0000-4000-8000-000000000005',true,'native','https://swrxcjgowjakfsypolfv.supabase.co/functions/v1/commercial-router',null);
insert into outbound_webhooks values('00000000-0000-4000-8000-000000000006',true,'native','https://example.test/other',null);
