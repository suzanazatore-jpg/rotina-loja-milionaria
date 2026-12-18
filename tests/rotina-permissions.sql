-- Verificação de privilégios após a migração. Não altera registros.
do $$
declare
  table_name text;
begin
  if has_column_privilege('authenticated', 'public.profiles', 'role', 'UPDATE')
    or has_column_privilege('authenticated', 'public.profiles', 'status', 'UPDATE')
    or has_column_privilege('authenticated', 'public.profiles', 'assistant_enabled', 'UPDATE')
    or has_column_privilege('authenticated', 'public.perfis', 'tipo_acesso', 'UPDATE')
    or has_column_privilege('authenticated', 'public.perfis', 'status_assinatura', 'UPDATE')
    or has_column_privilege('authenticated', 'public.perfis', 'acesso_expira_em', 'INSERT')
  then raise exception 'O perfil da aluna ainda pode mudar permissões';
  end if;

  if not has_column_privilege('authenticated', 'public.perfis', 'nome', 'UPDATE')
    or not has_table_privilege('service_role', 'public.profiles', 'UPDATE')
  then raise exception 'Permissões de cadastro necessárias foram removidas';
  end if;

  foreach table_name in array array['public.rotinas','public.campanhas','public.calendario']
  loop
    if has_table_privilege('authenticated', table_name, 'SELECT, INSERT, UPDATE, DELETE')
      or has_table_privilege('anon', table_name, 'SELECT, INSERT, UPDATE, DELETE')
      or not has_table_privilege('service_role', table_name, 'SELECT')
      or not has_table_privilege('service_role', table_name, 'INSERT')
    then raise exception 'Permissões inesperadas em %', table_name;
    end if;
  end loop;

  if has_function_privilege('anon', 'public.validate_pricing_fixed_expenses()', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.validate_pricing_fixed_expenses()', 'EXECUTE')
  then raise exception 'Gatilho interno de precificação disponível a usuários';
  end if;
end $$;
