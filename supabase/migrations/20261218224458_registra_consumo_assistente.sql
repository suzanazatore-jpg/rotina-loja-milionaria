create table public.assistant_usage_events (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  agent_mode text not null check (agent_mode in ('geral', 'vendas', 'conteudo', 'analise')),
  kind text not null check (kind in ('embedding', 'response')),
  model text not null,
  input_tokens integer check (input_tokens >= 0),
  cached_input_tokens integer check (cached_input_tokens >= 0 and cached_input_tokens <= input_tokens),
  output_tokens integer check (output_tokens >= 0),
  cost_nanos_usd bigint check (cost_nanos_usd >= 0),
  created_at timestamptz not null default now()
);

create index assistant_usage_events_created_owner_idx
  on public.assistant_usage_events (created_at, owner_id);
create index assistant_usage_events_owner_idx on public.assistant_usage_events (owner_id);

alter table public.assistant_usage_events enable row level security;
revoke all on public.assistant_usage_events from public, anon, authenticated, service_role;
grant insert, select on public.assistant_usage_events to service_role;

create function public.admin_assistant_usage(
  p_month date, p_alert_nanos bigint, p_limit integer, p_offset integer, p_query text default ''
)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with per_owner as (
    select
      owner_id,
      count(*) filter (where kind = 'response') as responses,
      count(*) filter (where cost_nanos_usd is null) as unpriced,
      coalesce(sum(input_tokens), 0) as input_tokens,
      coalesce(sum(cached_input_tokens), 0) as cached_input_tokens,
      coalesce(sum(output_tokens), 0) as output_tokens,
      coalesce(sum(cost_nanos_usd), 0) as cost_nanos_usd
    from public.assistant_usage_events
    where created_at >= (p_month::timestamp at time zone 'America/Sao_Paulo')
      and created_at < ((p_month + interval '1 month') at time zone 'America/Sao_Paulo')
    group by owner_id
  ),
  identified as (
    select
      per_owner.*,
      nullif(trim(p.name), '') as student,
      p.email,
      nullif(trim(b.brand ->> 'name'), '') as store,
      per_owner.cost_nanos_usd >= p_alert_nanos as alert
    from per_owner
    left join public.profiles p on p.id = per_owner.owner_id
    left join public.store_brand_profiles b on b.owner_id = per_owner.owner_id
  ),
  matching as (
    select * from identified
    where position(lower(trim(coalesce(p_query, ''))) in lower(concat_ws(' ', student, email, store))) > 0
       or coalesce(trim(p_query), '') = ''
  ),
  visible_page as (
    select * from matching
    order by cost_nanos_usd desc, responses desc, owner_id
    limit greatest(0, least(p_limit, 100))
    offset greatest(0, p_offset)
  )
  select jsonb_build_object(
    'summary', (
      select jsonb_build_object(
        'stores', count(*),
        'alerts', count(*) filter (where cost_nanos_usd >= p_alert_nanos),
        'responses', coalesce(sum(responses), 0),
        'unpriced', coalesce(sum(unpriced), 0),
        'input_tokens', coalesce(sum(input_tokens), 0),
        'cached_input_tokens', coalesce(sum(cached_input_tokens), 0),
        'output_tokens', coalesce(sum(output_tokens), 0),
        'cost_nanos_usd', coalesce(sum(cost_nanos_usd), 0)
      ) from per_owner
    ),
    'matches', (select count(*) from matching),
    'rows', (select coalesce(jsonb_agg(to_jsonb(visible_page) order by cost_nanos_usd desc, responses desc, owner_id), '[]'::jsonb) from visible_page)
  );
$$;

revoke all on function public.admin_assistant_usage(date, bigint, integer, integer, text) from public, anon, authenticated;
grant execute on function public.admin_assistant_usage(date, bigint, integer, integer, text) to service_role;
