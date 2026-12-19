-- Keep less, and keep the promises on /privacy: sign-in log entries last a week, ended mutes are cleared daily,
-- accounts unused for two years are deleted, and a student can download everything.
create extension if not exists pg_cron with schema pg_catalog;

-- A mute that outlives its account keeps only the email hash and end date, not the admin's note.
create or replace function public.prepare_account_deletion(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g uuid;
begin
  for g in select group_id from public.group_members where user_id = p_user loop
    perform public.leave_group(p_user, g);
  end loop;
  insert into public.carried_mutes (email_hash, muted_until)
    select public.email_hash(u.email), p.muted_until from public.profiles p join auth.users u on u.id = p.id
    where p.id = p_user and p.muted_until > now()
    on conflict (email_hash) do update set muted_until = excluded.muted_until, note = null;
  delete from public.feedback where user_id = p_user;
  delete from public.reports where user_id = p_user;
end $$;
update public.carried_mutes set note = null;

create or replace function public.clean_up() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.carried_mutes where muted_until <= now();
  delete from public.rate_limits where window_start < now() - interval '2 days';
  -- Deleted comments with no text left and no replies. Two days keeps the daily posting limit honest.
  delete from public.comments c where c.status = 'deleted' and c.body = '-' and c.created_at < now() - interval '2 days'
    and not exists (select 1 from public.comments r where r.parent_id = c.id);
  -- The sign-in system owns this table. If it ever changes, the two deletes above still count.
  begin
    delete from auth.audit_log_entries where created_at < now() - interval '7 days';
  exception when others then raise warning 'sign-in log clean-up failed: %', sqlerrm;
  end;
end $$;

-- Signing in, keeping a session going, studying, and commenting all count as using the account.
create or replace function public.delete_inactive_accounts() returns int
language plpgsql security definer set search_path = '' as $$
declare
  cutoff constant timestamptz := now() - interval '2 years';
  u uuid;
  n int := 0;
begin
  for u in
    select a.id from auth.users a
    where a.created_at < cutoff
      and coalesce(a.last_sign_in_at, a.created_at) < cutoff
      and not exists (select 1 from auth.sessions s where s.user_id = a.id
        and greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'utc') >= cutoff)
      and not exists (select 1 from public.daily_activity d where d.user_id = a.id and d.day >= cutoff::date)
      and not exists (select 1 from public.study_time t where t.user_id = a.id and t.day >= cutoff::date)
      and not exists (select 1 from public.comments c where c.user_id = a.id and c.created_at >= cutoff)
  loop
    -- One account that can't be deleted doesn't stop the others.
    begin
      perform public.prepare_account_deletion(u);
      delete from auth.users where id = u;
      n := n + 1;
    exception when others then raise warning 'could not delete inactive account %: %', u, sqlerrm;
    end;
  end loop;
  return n;
end $$;

-- The parts of "Download my data" that live in the sign-in system.
create or replace function public.export_sign_in_records(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name_from_microsoft', coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name'),
    'microsoft_account', (select jsonb_agg(jsonb_build_object('provider', i.provider, 'account_id', i.provider_id))
      from auth.identities i where i.user_id = u.id),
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

-- The clean-up jobs run only on the database's own schedule. Not even the secret key can call them.
revoke execute on function public.clean_up(), public.delete_inactive_accounts(), public.export_sign_in_records(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.export_sign_in_records(uuid) to service_role;

select cron.schedule('clean-up', '17 10 * * *', 'select public.clean_up()');
select cron.schedule('delete-inactive-accounts', '27 10 * * *', 'select public.delete_inactive_accounts()');
