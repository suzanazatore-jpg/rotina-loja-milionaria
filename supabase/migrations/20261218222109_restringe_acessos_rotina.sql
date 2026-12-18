-- A identidade e os campos de autorização do perfil são mantidos pelo servidor.
drop policy if exists "students can update own profile" on public.profiles;
revoke insert, update, delete, truncate on public.profiles from public, anon, authenticated;

-- O cadastro legado continua salvando os dados de contato da própria conta.
-- Os campos de assinatura e vigência ficam fora das permissões do navegador.
drop policy if exists "usuario_edita_proprio_perfil" on public.perfis;
drop policy if exists "usuario_atualiza_proprio_perfil" on public.perfis;
revoke insert, update, delete, truncate on public.perfis from public, anon, authenticated;
grant insert (id, nome, whatsapp, email), update (id, nome, whatsapp, email)
  on public.perfis to authenticated;

create policy "usuario_edita_proprio_perfil"
  on public.perfis for insert to authenticated
  with check (
    id = (select auth.uid())
    and nullif(lower(btrim(email)), '') = (select lower(btrim(auth.jwt() ->> 'email')))
  );

create policy "usuario_atualiza_proprio_perfil"
  on public.perfis for update to authenticated
  using (id = (select auth.uid()))
  with check (
    id = (select auth.uid())
    and nullif(lower(btrim(email)), '') = (select lower(btrim(auth.jwt() ->> 'email')))
  );

-- Os respectivos endpoints autorizam o plano antes da leitura e a administração
-- antes da publicação. As tabelas são usadas pelo servidor com service_role.
drop policy if exists "Autenticados podem atualizar rotinas" on public.rotinas;
drop policy if exists "Autenticados podem deletar rotinas" on public.rotinas;
drop policy if exists "Autenticados podem inserir rotinas" on public.rotinas;
drop policy if exists "Alunas podem ler rotinas" on public.rotinas;
drop policy if exists "Qualquer autenticado pode ler campanhas" on public.campanhas;
drop policy if exists "alunas_veem_calendario" on public.calendario;
revoke all privileges on public.rotinas, public.campanhas, public.calendario
  from public, anon, authenticated;

alter function public.is_admin() set search_path = '';
alter function public.set_updated_at() set search_path = '';
alter function public.validate_pricing_fixed_expenses() set search_path = '';
revoke execute on function public.validate_pricing_fixed_expenses()
  from public, anon, authenticated;
