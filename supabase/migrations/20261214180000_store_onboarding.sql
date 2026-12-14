create table if not exists public.store_onboarding (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  diagnosis jsonb not null default '{}'::jsonb check (jsonb_typeof(diagnosis) = 'object'),
  instagram jsonb,
  skipped_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.store_onboarding enable row level security;
revoke all on table public.store_onboarding from public, anon, authenticated;
grant select, insert, update on table public.store_onboarding to service_role;
