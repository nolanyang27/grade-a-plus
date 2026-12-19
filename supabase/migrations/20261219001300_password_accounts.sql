-- Accounts use a password now. The site sends no email, so nothing here proves that an address belongs to the student
-- who typed it. An admin who knows them in person can hand an account to its real owner with admin_reset_password.

alter table public.profiles
  -- Set when an admin gives out a temporary password. Until the student picks their own, the account can't do anything.
  add column must_change_password boolean not null default false,
  -- Sessions that began earlier don't count. Without this, an old one would keep working for up to an hour.
  add column sessions_from timestamptz;

-- Supabase calls this before someone signs up with it directly. Only our server makes accounts, through the admin API,
-- which doesn't call this. The live project also has public sign-ups off. The @bcp.org check is guard_user_email().
create or replace function public.hook_before_user_created(event jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('error', jsonb_build_object(
    'http_code', 403, 'message', 'Accounts are made on the Grade A+ site.'));
$$;

-- Runs before our server sets the temporary password, so a failure in between leaves the account locked, not open.
create function public.admin_reset_password(p_admin uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin(p_admin);
  update public.profiles set must_change_password = true, sessions_from = date_trunc('second', now())
    where id = p_user and role <> 'admin';
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.moderation_log (admin_id, action, target) values (p_admin, 'reset_password', 'user:' || p_user);
end $$;

-- A search with an "@" looks for one exact school email, because an admin has to find the account a student asks about.
create or replace function public.admin_students(p_admin uuid, p_query text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin(p_admin);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname, 'role', p.role, 'visible', p.visible,
      'mutedUntil', case when p.muted_until > now() then p.muted_until::text end, 'joined', p.created_at,
      'courses', (select coalesce(jsonb_agg(course_id), '[]') from public.enrollments where user_id = p.id),
      'xp', (select coalesce(sum(amount), 0) from public.xp_events where user_id = p.id),
      'seconds', (select coalesce(sum(seconds), 0) from public.study_time where user_id = p.id)) order by p.nickname), '[]')
    from (select * from public.profiles where case when strpos(p_query, '@') > 0
        then id = (select u.id from auth.users u where u.email = lower(btrim(p_query)))
        else strpos(lower(nickname), lower(p_query)) > 0 end
      order by nickname limit 50) p);
end $$;

-- The same as before, without the two lines that came from Microsoft.
create or replace function public.export_sign_in_records(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'account_created', u.created_at,
    'last_sign_in', u.last_sign_in_at,
    'signed_in_devices', coalesce((select jsonb_agg(jsonb_build_object('since', s.created_at, 'last_used',
      coalesce(s.refreshed_at at time zone 'utc', s.updated_at), 'ip_address', host(s.ip), 'browser', s.user_agent)
      order by s.created_at) from auth.sessions s where s.user_id = u.id), '[]'),
    'sign_in_log', coalesce((select jsonb_agg(jsonb_build_object('event', l.payload->>'action', 'at', l.created_at,
      'ip_address', nullif(l.ip_address, '')) order by l.created_at)
      from auth.audit_log_entries l where l.payload->>'actor_id' = u.id::text), '[]'))
  from auth.users u where u.id = p_user;
$$;

revoke execute on function public.admin_reset_password(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_reset_password(uuid, uuid) to service_role;
