alter table public.contracts
  drop constraint contracts_status_check,
  add constraint contracts_status_check check (status in ('draft', 'pending', 'viewed', 'signed', 'canceled'));
