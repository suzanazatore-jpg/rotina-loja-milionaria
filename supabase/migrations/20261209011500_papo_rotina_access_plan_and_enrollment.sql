create or replace function public.papo_rotina_access_snapshot(p_key text)
returns jsonb
language sql stable
set search_path = ''
as $$
  with enrollment_dates as (
    select e.profile_id,
           (min(e.purchased_at) at time zone 'America/Sao_Paulo')::date as purchased_on,
           (min(e.created_at) at time zone 'America/Sao_Paulo')::date as recorded_on
    from public.enrollments e
    group by e.profile_id
  ), student_plans as (
    select link.profile_id,
           coalesce(nullif(btrim(plan.name), ''), nullif(btrim(plan.commercial_name), '')) as name,
           starts_with(coalesce(plan.offer_id, ''), '__individual_') as individual
    from public.profile_plans link join public.plans plan on plan.id = link.plan_id
  ), plan_names as (
    select profile_id,
           coalesce(
             array_agg(distinct name order by name) filter (where name is not null and not individual),
             array_agg(distinct name order by name) filter (where name is not null),
             array[]::text[]
           ) as names
    from student_plans
    group by profile_id
  ), student_access as (
    select p.id,
           lower(nullif(btrim(p.email), '')) as email,
           regexp_replace(coalesce(p.whatsapp, ''), '[^0-9]', '', 'g') as phone,
           p.acesso_expira_em as ends_on,
           coalesce(p.status_assinatura, '') not in ('reembolsado', 'cancelado')
             and coalesce(student.status, '') = 'active' as active,
           coalesce(plan_names.names, array[]::text[]) as plans,
           case
             when e.purchased_on <= p.acesso_expira_em then e.purchased_on
             when e.recorded_on <= p.acesso_expira_em then e.recorded_on
           end as first_enrollment,
           case
             when e.purchased_on <= p.acesso_expira_em then 'purchased'
             when e.recorded_on <= p.acesso_expira_em then 'recorded'
           end as enrollment_source
    from public.perfis p join public.profiles student on student.id = p.id
    left join enrollment_dates e on e.profile_id = p.id
    left join plan_names on plan_names.profile_id = p.id
    where student.role = 'student'
      and coalesce(p.tipo_acesso, '') <> 'teste' and p.acesso_expira_em is not null
  )
  select jsonb_build_object('observed_at', statement_timestamp(), 'access', coalesce(jsonb_agg(
    jsonb_build_object(
      'profile_id', s.id,
      'email_hash', case when s.email is not null then encode(extensions.hmac(s.email, p_key, 'sha256'), 'hex') end,
      'phone_hash', case when length(s.phone) between 10 and 15 then
        encode(extensions.hmac(case when length(s.phone) in (10, 11) then '55' || s.phone else s.phone end, p_key, 'sha256'), 'hex')
      end,
      'plans', s.plans, 'first_enrollment', s.first_enrollment, 'enrollment_source', s.enrollment_source,
      'ends_on', s.ends_on, 'active', s.active
    )
  ), '[]'::jsonb))
  from student_access s;
$$;

revoke execute on function public.papo_rotina_access_snapshot(text) from public, anon, authenticated;
grant execute on function public.papo_rotina_access_snapshot(text) to service_role;
