-- Community and admin. Every function here is callable only with the secret key.

create function public.create_comment(
  p_user uuid, p_course text, p_unit text, p_topic text, p_parent bigint, p_kind text, p_body text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles;
  parent public.comments;
  cid bigint;
  rid bigint;
begin
  perform public.lock_user(p_user);
  select * into me from public.profiles where id = p_user;
  if me.onboarded_at is null then return jsonb_build_object('error', 'not_onboarded'); end if;
  if me.muted_until > now() then return jsonb_build_object('error', 'muted', 'until', me.muted_until); end if;
  if p_parent is not null then
    select * into parent from public.comments where id = p_parent;
    if not found or parent.parent_id is not null or parent.status <> 'visible' or parent.unit_id <> p_unit then
      return jsonb_build_object('error', 'not_found');
    end if;
  end if;
  if p_kind = 'mistake' and p_parent is null and p_topic is null then return jsonb_build_object('error', 'topic_required'); end if;
  if exists (select 1 from public.comments where user_id = p_user and created_at > now() - interval '20 seconds') then
    return jsonb_build_object('error', 'too_fast');
  end if;
  if (select count(*) from public.comments where user_id = p_user and created_at >= public.day_start()
      and (parent_id is null) = (p_parent is null)) >= (case when p_parent is null then 10 else 20 end) then
    return jsonb_build_object('error', 'daily_limit');
  end if;
  if exists (select 1 from public.comments where user_id = p_user and lower(body) = lower(p_body)
      and created_at > now() - interval '10 minutes') then
    return jsonb_build_object('error', 'duplicate');
  end if;
  insert into public.comments (user_id, course_id, unit_id, topic_id, parent_id, kind, body, team_reply)
    values (p_user, p_course, p_unit, case when p_parent is null then p_topic end, p_parent,
      case when p_parent is null then p_kind else 'general' end, p_body,
      p_parent is not null and me.role = 'admin' and parent.kind = 'mistake')
    returning id into cid;
  if p_kind = 'mistake' and p_parent is null then
    insert into public.reports (user_id, target_id, kind, message, comment_id)
      values (p_user, p_topic, 'wrong', p_body, cid) returning id into rid;
    update public.comments set report_id = rid where id = cid;
  end if;
  return jsonb_build_object('id', cid);
end $$;

create function public.edit_comment(p_user uuid, p_comment bigint, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profiles where id = p_user and muted_until > now()) then return jsonb_build_object('error', 'muted'); end if;
  update public.comments set body = p_body, edited_at = now()
    where id = p_comment and user_id = p_user and status = 'visible' and created_at > now() - interval '15 minutes';
  if not found then return jsonb_build_object('error', 'too_late'); end if;
  return '{}';
end $$;

-- With replies the thread stays and shows "Deleted by author". Without, the row goes away.
create function public.delete_comment(p_user uuid, p_comment bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.comments where id = p_comment and user_id = p_user and status <> 'deleted' for update;
  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;
  if exists (select 1 from public.comments where parent_id = p_comment) then
    update public.comments set status = 'deleted', body = '-' where id = p_comment;
  else
    delete from public.comments where id = p_comment;
  end if;
  return '{}';
end $$;

create function public.toggle_vote(p_user uuid, p_comment bigint, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.comments where id = p_comment and status = 'visible' and user_id is distinct from p_user) then
    return jsonb_build_object('error', 'not_found');
  end if;
  if p_on then insert into public.comment_votes (comment_id, user_id) values (p_comment, p_user) on conflict do nothing;
  else delete from public.comment_votes where comment_id = p_comment and user_id = p_user; end if;
  return '{}';
end $$;

-- Three open reports from different students hide a comment until an admin looks at it.
create function public.report_comment(p_user uuid, p_comment bigint, p_reason text, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.comments;
begin
  select * into c from public.comments where id = p_comment for update;
  if not found or c.status <> 'visible' or c.user_id = p_user then return jsonb_build_object('error', 'not_found'); end if;
  insert into public.comment_reports (comment_id, user_id, reason, note) values (p_comment, p_user, p_reason, nullif(p_note, ''))
    on conflict do nothing;
  if (select count(*) from public.comment_reports where comment_id = p_comment and status = 'open') >= 3 then
    update public.comments set status = 'hidden' where id = p_comment;
    insert into public.moderation_log (admin_id, action, target, note) values (null, 'auto_hide', 'comment:' || p_comment, '3 reports');
  end if;
  return '{}';
end $$;

-- The feed. Nicknames only; hidden comments never leave the database.
create function public.comment_json(c public.comments, p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'kind', c.kind, 'topic', c.topic_id, 'status', c.status,
    'body', case when c.status = 'visible' then c.body else '' end,
    'author', case when c.status = 'visible' then (select nickname from public.profiles where id = c.user_id) end,
    'isMine', coalesce(c.user_id = p_user, false), 'team', c.team_reply,
    'resolution', c.resolution, 'resolutionNote', c.resolution_note, 'reported', c.report_id is not null,
    'edited', c.edited_at is not null, 'createdAt', c.created_at,
    'canEdit', coalesce(c.user_id = p_user, false) and c.status = 'visible' and c.created_at > now() - interval '15 minutes',
    'helpful', (select count(*) from public.comment_votes v where v.comment_id = c.id),
    'voted', exists (select 1 from public.comment_votes v where v.comment_id = c.id and v.user_id = p_user));
$$;

create function public.get_comments(p_user uuid, p_unit text, p_sort text, p_kind text, p_topic text, p_offset int, p_limit int default 20)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.comment_json(t.c, p_user) || jsonb_build_object('replies',
      (select coalesce(jsonb_agg(public.comment_json(r, p_user) order by r.created_at), '[]') from public.comments r
        where r.parent_id = (t.c).id and r.status = 'visible')) order by t.n), '[]')
  from (
    select c, row_number() over (order by case when p_sort = 'helpful'
        then (select count(*) from public.comment_votes v where v.comment_id = c.id) else 0 end desc, c.created_at desc) as n
    from public.comments c
    where c.unit_id = p_unit and c.parent_id is null
      and (c.status = 'visible' or (c.status = 'deleted' and exists (
        select 1 from public.comments r where r.parent_id = c.id and r.status = 'visible')))
      and (p_kind is null or c.kind = p_kind) and (p_topic is null or c.topic_id = p_topic)
    order by n offset greatest(p_offset, 0) limit least(p_limit, 50)
  ) t;
$$;

-- Admin. Each function checks the role itself and writes the log in the same transaction.
create function public.assert_admin(p_admin uuid) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = p_admin and role = 'admin') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
end $$;

create function public.admin_comment(p_admin uuid, p_comment bigint, p_action text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin(p_admin);
  if p_action = 'hide' then update public.comments set status = 'hidden' where id = p_comment and status <> 'deleted';
  elsif p_action in ('unhide', 'dismiss') then update public.comments set status = 'visible' where id = p_comment and status = 'hidden';
  elsif p_action = 'delete' then delete from public.comments where id = p_comment;
  else raise exception 'bad argument'; end if;
  update public.comment_reports set status = 'resolved' where comment_id = p_comment;
  insert into public.moderation_log (admin_id, action, target, note) values (p_admin, p_action, 'comment:' || p_comment, p_note);
end $$;

-- p_days null means permanent, 0 lifts the mute.
create function public.admin_mute(p_admin uuid, p_user uuid, p_days int, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin(p_admin);
  if p_days not in (0, 1, 7) then raise exception 'bad argument'; end if;
  update public.profiles set mute_note = p_note, muted_until = case when p_days is null then 'infinity'::timestamptz
    when p_days <= 0 then null else now() + make_interval(days => p_days) end where id = p_user;
  insert into public.moderation_log (admin_id, action, target, note)
    values (p_admin, case when p_days is null then 'mute_permanent' when p_days <= 0 then 'unmute' else 'mute_' || p_days || 'd' end, 'user:' || p_user, p_note);
end $$;

create function public.admin_resolve_report(p_admin uuid, p_report bigint, p_resolution text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.reports; c public.comments;
begin
  perform public.assert_admin(p_admin);
  if p_resolution not in ('fixed', 'not_a_mistake') then raise exception 'bad argument'; end if;
  update public.reports set status = p_resolution, resolved_by = p_admin, resolved_at = now(), resolution_note = p_note
    where id = p_report and status = 'open' returning * into r;
  if not found then return; end if;
  if r.comment_id is not null then
    update public.comments set resolution = p_resolution, resolution_note = p_note where id = r.comment_id returning * into c;
    if c.id is not null and coalesce(p_note, '') <> '' then
      insert into public.comments (user_id, course_id, unit_id, parent_id, kind, body, team_reply)
        values (p_admin, c.course_id, c.unit_id, c.id, 'general', p_note, true);
    end if;
  end if;
  insert into public.moderation_log (admin_id, action, target, note) values (p_admin, 'report_' || p_resolution, 'report:' || p_report, p_note);
end $$;

create function public.admin_rename(p_admin uuid, p_user uuid, p_nickname text) returns void
language plpgsql security definer set search_path = '' as $$
declare old text;
begin
  perform public.assert_admin(p_admin);
  select nickname into old from public.profiles where id = p_user;
  update public.profiles set nickname = p_nickname where id = p_user;
  insert into public.moderation_log (admin_id, action, target, note) values (p_admin, 'rename', 'user:' || p_user, old || ' -> ' || p_nickname);
end $$;

create function public.admin_reset_xp(p_admin uuid, p_user uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin(p_admin);
  perform public.lock_user(p_user);
  delete from public.xp_events where user_id = p_user;
  update public.daily_activity set xp = 0 where user_id = p_user;
  insert into public.moderation_log (admin_id, action, target, note) values (p_admin, 'reset_xp', 'user:' || p_user, p_note);
end $$;

create function public.admin_announce(p_admin uuid, p_title text, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin(p_admin);
  update public.announcements set active = false where active;
  if p_title is not null then
    insert into public.announcements (title, body, active, created_by) values (p_title, coalesce(p_body, ''), true, p_admin);
  end if;
  insert into public.moderation_log (admin_id, action, target, note)
    values (p_admin, case when p_title is null then 'announcement_clear' else 'announcement_set' end, 'announcement', p_title);
end $$;

create function public.admin_read_feedback(p_admin uuid, p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin(p_admin);
  update public.feedback set status = 'read' where id = p_id;
  insert into public.moderation_log (admin_id, action, target) values (p_admin, 'feedback_read', 'feedback:' || p_id);
end $$;

create function public.admin_students(p_admin uuid, p_query text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin(p_admin);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname, 'role', p.role, 'visible', p.visible,
      'mutedUntil', case when p.muted_until > now() then p.muted_until::text end, 'joined', p.created_at,
      'courses', (select coalesce(jsonb_agg(course_id), '[]') from public.enrollments where user_id = p.id),
      'xp', (select coalesce(sum(amount), 0) from public.xp_events where user_id = p.id),
      'seconds', (select coalesce(sum(seconds), 0) from public.study_time where user_id = p.id)) order by p.nickname), '[]')
    from (select * from public.profiles where strpos(lower(nickname), lower(p_query)) > 0 order by nickname limit 50) p);
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace
      and (p.proname like 'admin\_%' or p.proname in ('create_comment','edit_comment','delete_comment','toggle_vote',
        'report_comment','comment_json','get_comments','assert_admin')) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
