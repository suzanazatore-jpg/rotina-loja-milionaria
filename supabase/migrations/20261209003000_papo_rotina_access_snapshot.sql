create function public.papo_rotina_access_snapshot(p_key text)
returns jsonb
language sql stable
set search_path = ''
as $$
  with student_access as (
    select p.id,
           lower(nullif(btrim(p.email), '')) as email,
           regexp_replace(coalesce(p.whatsapp, ''), '[^0-9]', '', 'g') as phone,
           p.acesso_expira_em as ends_on,
           coalesce(p.status_assinatura, '') not in ('reembolsado', 'cancelado')
             and coalesce(student.status, '') = 'active' as active,
           (select (min(e.purchased_at) at time zone 'America/Sao_Paulo')::date
              from public.enrollments e where e.profile_id = p.id and e.purchased_at is not null) as first_enrollment
    from public.perfis p join public.profiles student on student.id = p.id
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
      'first_enrollment', case when s.first_enrollment <= s.ends_on then s.first_enrollment end,
      'ends_on', s.ends_on, 'active', s.active
    )
  ), '[]'::jsonb))
  from student_access s;
$$;

revoke execute on function public.papo_rotina_access_snapshot(text) from public, anon, authenticated;
grant execute on function public.papo_rotina_access_snapshot(text) to service_role;
