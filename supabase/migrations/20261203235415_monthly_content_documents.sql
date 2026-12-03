create table public.monthly_content_documents (
  mes_ano text not null check (mes_ano ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  formato text not null check (formato in ('feed', 'stories', 'campanhas')),
  arquivo bytea not null check (
    octet_length(arquivo) between 5 and 4194304
    and substring(arquivo from 1 for 5) = decode('255044462d', 'hex')
  ),
  primary key (mes_ano, formato)
);

alter table public.monthly_content_documents enable row level security;
revoke all on public.monthly_content_documents from public, anon, authenticated;
grant select, insert, update on public.monthly_content_documents to service_role;
