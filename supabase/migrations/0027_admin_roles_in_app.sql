-- 0027: admins set anyone's role from the app (Account > App users): member, editor or admin.
-- You can't change your own role, and the app never ends up with no admins.
create or replace function public.admin_set_role(p_user uuid, p_role text) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only admins can change roles.'; end if;
  if p_role not in ('member', 'editor', 'admin') then raise exception 'Role must be member, editor or admin.'; end if;
  if p_user = auth.uid() then raise exception 'You can''t change your own role.'; end if;
  if p_role <> 'admin'
     and (select role from public.profiles where id = p_user) = 'admin'
     and (select count(*) from public.profiles where role = 'admin') <= 1 then
    raise exception 'The app needs at least one admin.';
  end if;
  update public.profiles set role = p_role where id = p_user;
end;
$$;
revoke all on function public.admin_set_role(uuid, text) from public, anon;
grant execute on function public.admin_set_role(uuid, text) to authenticated;

-- Everyone with an account, for Account > App users: photo, when they joined and were last
-- signed in, and how many sales they've logged. Admins only.
create or replace function public.admin_list_users()
returns table (id uuid, full_name text, email text, role text, photo_url text, created_at timestamptz, last_sign_in_at timestamptz, total_sales int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only.'; end if;
  return query
    select p.id, p.full_name, u.email::text, p.role, p.photo_url, p.created_at, u.last_sign_in_at,
           (select count(*)::int from public.sales s where s.user_id = p.id)
    from public.profiles p
    join auth.users u on u.id = p.id
    order by p.full_name;
end;
$$;
revoke all on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;
