create table public.store_brand_profiles (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  brand jsonb not null check (jsonb_typeof(brand) = 'object'),
  voice jsonb not null check (jsonb_typeof(voice) = 'object'),
  updated_at timestamptz not null default now()
);

alter table public.store_brand_profiles enable row level security;
revoke all on table public.store_brand_profiles from public, anon, authenticated;
grant select, insert, update on table public.store_brand_profiles to service_role;
