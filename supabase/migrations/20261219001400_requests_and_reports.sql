-- Students can ask for a class and report a problem on any page. Each way to write to the team has its own limits here,
-- so they hold even if the server's own checks are skipped or many requests arrive at once.

-- One row per class. It holds no student's words except `name_key`, the tidied-up name that matches repeats.
create table public.class_requests (
  id bigint generated always as identity primary key,
  name_key text not null unique check (char_length(name_key) between 1 and 200),
  status text not null default 'open' check (status in ('open','planned','added','declined')),
  created_at timestamptz not null default now()
);

-- One row per student per class. The name and note stay with the student who typed them, and go when they do.
create table public.class_request_votes (
  request_id bigint not null references public.class_requests on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  primary key (request_id, user_id)
);
create index on public.class_request_votes (user_id, created_at desc);

alter table public.class_requests enable row level security;
alter table public.class_request_votes enable row level security;
revoke all on public.class_requests, public.class_request_votes from anon, authenticated, public;
grant select, insert, update, delete on public.class_requests, public.class_request_votes to service_role;

-- A student sees their own requests and what we decided. Not when a class was first asked for, which would show that
-- someone else asked before them.
grant select on public.class_request_votes to authenticated;
create policy "read own" on public.class_request_votes for select to authenticated using ((select auth.uid()) = user_id);
grant select (id, status) on public.class_requests to authenticated;
create policy "read own" on public.class_requests for select to authenticated using (exists (
  select 1 from public.class_request_votes v where v.request_id = id and v.user_id = (select auth.uid())));

-- A class nobody asks for anymore goes away, however the last student's account was deleted.
create function public.drop_empty_class_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Locked first, so a student asking at this moment is either counted below or starts a new row.
  perform 1 from public.class_requests where id = old.request_id for update;
  delete from public.class_requests r where r.id = old.request_id
    and not exists (select 1 from public.class_request_votes v where v.request_id = r.id);
  return null;
end $$;
create trigger drop_empty_class_request after delete on public.class_request_votes
  for each row execute function public.drop_empty_class_request();

create function public.request_class(p_user uuid, p_name text, p_key text, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare rid bigint;
begin
  perform public.lock_user(p_user);
  if not exists (select 1 from public.profiles where id = p_user and onboarded_at is not null) then
    return jsonb_build_object('error', 'not_onboarded');
  end if;
  if exists (select 1 from public.class_request_votes v join public.class_requests r on r.id = v.request_id
      where v.user_id = p_user and r.name_key = p_key) then
    return jsonb_build_object('error', 'duplicate');
  end if;
  if exists (select 1 from public.class_request_votes where user_id = p_user and created_at > now() - interval '20 seconds') then
    return jsonb_build_object('error', 'too_fast');
  end if;
  if (select count(*) from public.class_request_votes where user_id = p_user and created_at >= public.day_start()) >= 3 then
    return jsonb_build_object('error', 'daily_limit');
  end if;
  -- The update changes nothing. It returns the id and locks the row, so it can't be dropped before the vote is in.
  insert into public.class_requests (name_key) values (p_key)
    on conflict (name_key) do update set name_key = excluded.name_key returning id into rid;
  insert into public.class_request_votes (request_id, user_id, name, note) values (rid, p_user, p_name, nullif(p_note, ''));
  return '{}';
end $$;

-- A problem report is feedback that says which page it came from.
alter table public.feedback add column page text check (char_length(page) <= 200);

create function public.send_feedback(p_user uuid, p_message text, p_page text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_user(p_user);
  if not exists (select 1 from public.profiles where id = p_user and onboarded_at is not null) then
    return jsonb_build_object('error', 'not_onboarded');
  end if;
  if exists (select 1 from public.feedback where user_id = p_user and lower(message) = lower(p_message)
      and page is not distinct from p_page) then
    return jsonb_build_object('error', 'duplicate');
  end if;
  if exists (select 1 from public.feedback where user_id = p_user and created_at > now() - interval '20 seconds') then
    return jsonb_build_object('error', 'too_fast');
  end if;
  if (select count(*) from public.feedback where user_id = p_user and created_at >= public.day_start()) >= 5 then
    return jsonb_build_object('error', 'daily_limit');
  end if;
  insert into public.feedback (user_id, message, page) values (p_user, p_message, p_page);
  return '{}';
end $$;

-- "Report a mistake" on a topic, question, or unit. A post marked "Possible mistake" has the comment limits instead.
create function public.send_report(p_user uuid, p_target text, p_kind text, p_message text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_user(p_user);
  if exists (select 1 from public.reports where user_id = p_user and target_id = p_target and kind = p_kind
      and lower(coalesce(message, '')) = lower(coalesce(p_message, '')) and status = 'open' and comment_id is null) then
    return jsonb_build_object('error', 'duplicate');
  end if;
  if exists (select 1 from public.reports where user_id = p_user and comment_id is null
      and created_at > now() - interval '20 seconds') then
    return jsonb_build_object('error', 'too_fast');
  end if;
  if (select count(*) from public.reports where user_id = p_user and comment_id is null
      and created_at >= public.day_start()) >= 20 then
    return jsonb_build_object('error', 'daily_limit');
  end if;
  insert into public.reports (user_id, target_id, kind, message) values (p_user, p_target, p_kind, nullif(p_message, ''));
  return '{}';
end $$;

-- The most wanted first, with the classes we've added or turned down at the end.
create function public.admin_class_requests(p_admin uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin(p_admin);
  return (select coalesce(jsonb_agg(to_jsonb(t) order by t.waiting desc, t.votes desc, t.since), '[]') from (
    select r.id, r.status, r.status in ('open','planned') as waiting, count(*) as votes, min(v.created_at) as since,
      (array_agg(v.name order by v.created_at))[1] as name,
      (array_agg(p.nickname order by v.created_at))[1] as "firstBy",
      (select coalesce(jsonb_agg(jsonb_build_object('text', n.note, 'by', n.nickname) order by n.created_at), '[]') from (
        select x.note, q.nickname, x.created_at from public.class_request_votes x join public.profiles q on q.id = x.user_id
        where x.request_id = r.id and x.note is not null order by x.created_at limit 20) n) as notes
    from public.class_requests r join public.class_request_votes v on v.request_id = r.id
      join public.profiles p on p.id = v.user_id
    group by r.id order by waiting desc, votes desc, since limit 100) t);
end $$;

create function public.admin_class_request(p_admin uuid, p_request bigint, p_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin(p_admin);
  update public.class_requests set status = p_status where id = p_request and status <> p_status;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  insert into public.moderation_log (admin_id, action, target) values (p_admin, 'class_' || p_status, 'class:' || p_request);
  return '{}';
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('drop_empty_class_request','request_class','send_feedback','send_report','admin_class_requests',
        'admin_class_request') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
