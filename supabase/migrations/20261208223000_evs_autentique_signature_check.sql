alter table public.contracts
  add column autentique_check_after timestamptz,
  add column autentique_kanban_stage smallint not null default 0 check (autentique_kanban_stage between 0 and 2);

create index contracts_evs_autentique_due
  on public.contracts (offer_id, autentique_check_after nulls first)
  where autentique_kanban_stage < 2 and status in ('pending', 'signed')
    and fields->'_autentique_delivery'->>'state' = 'accepted';
