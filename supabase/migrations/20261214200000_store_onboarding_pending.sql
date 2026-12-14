create table if not exists public.store_onboarding_pending (
  email text primary key check (email = lower(email) and length(email) between 5 and 254),
  brand jsonb,
  voice jsonb,
  diagnosis jsonb not null default '{}'::jsonb,
  instagram jsonb,
  ai_reads integer not null default 0,
  completed_at timestamptz,
  applied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.store_onboarding_pending enable row level security;
revoke all on table public.store_onboarding_pending from public, anon, authenticated;
grant select, insert, update on table public.store_onboarding_pending to service_role;
