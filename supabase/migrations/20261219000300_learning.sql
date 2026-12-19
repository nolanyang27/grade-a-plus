-- Learning: rate limits, grading, XP, time, streaks, leaderboards, page state.
-- Functions that take p_user are callable only with the secret key. Functions that use auth.uid() are for students.

-- Nicknames go through the server so the word filter can't be skipped.
revoke update (nickname) on public.profiles from authenticated;

create function public.pacific_today() returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Los_Angeles')::date;
$$;
create function public.week_start() returns timestamptz language sql stable set search_path = '' as $$
  select date_trunc('week', now() at time zone 'America/Los_Angeles') at time zone 'America/Los_Angeles';
$$;
create function public.day_start() returns timestamptz language sql stable set search_path = '' as $$
  select date_trunc('day', now() at time zone 'America/Los_Angeles') at time zone 'America/Los_Angeles';
$$;

create function public.check_rate_limit(p_key text, p_max int, p_window_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  n int;
begin
  insert into public.rate_limits as r (key, window_start, count) values (p_key, w, 1)
    on conflict (key, window_start) do update set count = r.count + 1
    returning count into n;
  if random() < 0.01 then delete from public.rate_limits where window_start < now() - interval '2 days'; end if;
  return n <= p_max;
end $$;

create function public.lock_user(p_user uuid) returns void language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended(p_user::text, 1));
$$;

-- Every XP write goes through here. Returns what was actually granted after the daily cap.
create function public.award_xp(p_user uuid, p_amount int, p_reason text, p_ref text, p_course text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  today int;
  grant_amount int;
begin
  if p_amount is null or p_amount < 1 then return 0; end if;
  perform public.lock_user(p_user);
  select coalesce(sum(amount), 0) into today from public.xp_events
    where user_id = p_user and created_at >= public.day_start();
  grant_amount := least(p_amount, 500, 1500 - today);
  if grant_amount < 1 then return 0; end if;
  insert into public.xp_events (user_id, amount, reason, ref, course_id)
    values (p_user, grant_amount, p_reason, p_ref, p_course)
    on conflict (user_id, reason, ref) where reason in ('level_proficient','level_mastered') do nothing;
  if not found then return 0; end if;
  insert into public.daily_activity as d (user_id, day, xp) values (p_user, public.pacific_today(), grant_amount)
    on conflict (user_id, day) do update set xp = d.xp + excluded.xp;
  return grant_amount;
end $$;

-- Records one graded answer, once. A retry returns the first result and never pays twice.
create function public.record_answer(
  p_user uuid, p_session uuid, p_question text, p_topic text, p_unit text, p_course text,
  p_correct boolean, p_response jsonb, p_xp int, p_track_mistake boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.activity_sessions;
  a public.attempts;
  earned int := 0;
  recent boolean;
begin
  perform public.lock_user(p_user);
  select * into s from public.activity_sessions where id = p_session and user_id = p_user;
  if not found or s.kind = 'game' then return jsonb_build_object('error', 'not_found'); end if;
  if not (p_question = any (s.item_ids)) then return jsonb_build_object('error', 'not_in_session'); end if;
  select * into a from public.attempts where session_id = p_session and question_id = p_question;
  if found then
    return jsonb_build_object('correct', a.correct, 'xp', a.xp, 'repeat', true, 'response', a.response);
  end if;
  if s.finished_at is not null then return jsonb_build_object('error', 'finished'); end if;
  if s.expires_at < now() then return jsonb_build_object('error', 'expired'); end if;

  if p_correct and p_xp > 0 then
    select exists (select 1 from public.attempts where user_id = p_user and question_id = p_question
      and correct and created_at > now() - interval '24 hours') into recent;
    if not recent then earned := public.award_xp(p_user, p_xp, s.kind, p_question, p_course); end if;
  end if;
  insert into public.attempts (user_id, session_id, question_id, topic_id, correct, response, xp)
    values (p_user, p_session, p_question, p_topic, p_correct, p_response, earned);

  if p_track_mistake and not p_correct then
    insert into public.mistakes (user_id, question_id, unit_id, course_id, session_id)
      values (p_user, p_question, p_unit, p_course, p_session)
      on conflict (user_id, question_id) do update
        set cleared_at = null, added_at = now(), session_id = excluded.session_id;
  elsif p_correct then
    update public.mistakes set cleared_at = now()
      where user_id = p_user and question_id = p_question and cleared_at is null and session_id is distinct from p_session;
  end if;
  return jsonb_build_object('correct', p_correct, 'xp', earned, 'repeat', false,
    'capped', p_correct and p_xp > 0 and not coalesce(recent, false) and earned < p_xp);
end $$;

-- Closes a quiz and applies the level changes the server worked out. p_levels: [{topic,unit,course,level}]
create function public.finish_session(p_user uuid, p_session uuid, p_score int, p_levels jsonb, p_result jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.activity_sessions;
  l record;
  bonus int := 0;
  got int;
begin
  perform public.lock_user(p_user);
  select * into s from public.activity_sessions where id = p_session and user_id = p_user;
  if not found or s.kind = 'game' then return jsonb_build_object('error', 'not_found'); end if;
  if s.finished_at is not null then return jsonb_build_object('repeat', true, 'result', s.result); end if;
  for l in select * from jsonb_to_recordset(p_levels) as x(topic text, unit text, course text, level public.mastery_level) loop
    -- Second lock on the rule that only a unit test or course challenge can reach Mastered.
    if l.level = 'mastered' and s.kind not in ('unit_test', 'course_challenge') then raise exception 'level not allowed for %', s.kind; end if;
    insert into public.topic_mastery (user_id, topic_id, unit_id, course_id, level)
      values (p_user, l.topic, l.unit, l.course, l.level)
      on conflict (user_id, topic_id) do update set level = excluded.level, updated_at = now();
    if l.level in ('proficient', 'mastered') then
      got := public.award_xp(p_user, 25, 'level_proficient', l.topic, l.course);
      bonus := bonus + got;
    end if;
    if l.level = 'mastered' then
      got := public.award_xp(p_user, 50, 'level_mastered', l.topic, l.course);
      bonus := bonus + got;
    end if;
  end loop;
  update public.activity_sessions
    set finished_at = now(), score = p_score, result = p_result || jsonb_build_object('bonus', bonus)
    where id = p_session;
  perform public.count_activity(p_user);
  return jsonb_build_object('repeat', false, 'result', p_result || jsonb_build_object('bonus', bonus));
end $$;

create function public.count_activity(p_user uuid) returns void language sql security definer set search_path = '' as $$
  insert into public.daily_activity as d (user_id, day, activities) values (p_user, public.pacific_today(), 1)
    on conflict (user_id, day) do update set activities = d.activities + 1;
$$;

create function public.count_card_review(p_user uuid) returns void language sql security definer set search_path = '' as $$
  insert into public.daily_activity as d (user_id, day, card_reviews) values (p_user, public.pacific_today(), 1)
    on conflict (user_id, day) do update set card_reviews = d.card_reviews + 1;
$$;

-- Games: at most 100 XP a round and 300 XP per game per day, on top of the daily cap.
create function public.finish_game(p_user uuid, p_session uuid, p_score int, p_xp int, p_result jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.activity_sessions;
  today int;
  earned int;
  best int;
  final jsonb;
begin
  perform public.lock_user(p_user);
  select * into s from public.activity_sessions where id = p_session and user_id = p_user and kind = 'game';
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if s.finished_at is not null then return jsonb_build_object('repeat', true, 'result', s.result); end if;
  if s.expires_at < now() then return jsonb_build_object('error', 'expired'); end if;
  select coalesce(sum(amount), 0) into today from public.xp_events
    where user_id = p_user and reason = 'game_' || s.ref and created_at >= public.day_start();
  earned := public.award_xp(p_user, least(coalesce(p_xp, 0), 100, 300 - today), 'game_' || s.ref, p_session::text, s.course_id);
  select max(score) into best from public.activity_sessions
    where user_id = p_user and kind = 'game' and ref = s.ref and unit_id = s.unit_id and finished_at is not null;
  final := p_result || jsonb_build_object('xp', earned, 'best', greatest(coalesce(best, 0), p_score), 'previousBest', best);
  update public.activity_sessions set finished_at = now(), score = p_score, result = final where id = p_session;
  perform public.count_activity(p_user);
  return jsonb_build_object('repeat', false, 'result', final);
end $$;

-- Study time. Beats closer than 25 seconds are ignored, each adds at most 30 seconds, 4 hours a day at most.
create function public.heartbeat(p_user uuid, p_course text, p_unit text, p_place text, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  last_beat timestamptz;
  today int;
  gain int;
begin
  perform public.lock_user(p_user);
  update public.profiles set last_place = jsonb_build_object('course', p_course, 'unit', p_unit, 'tab', p_place, 'at', now())
    where id = p_user;
  if p_active is not true then return; end if;
  select max(last_beat_at) into last_beat from public.study_time where user_id = p_user;
  if last_beat is not null and now() - last_beat < interval '25 seconds' then return; end if;
  select coalesce(sum(seconds), 0) into today from public.study_time where user_id = p_user and day = public.pacific_today();
  gain := least(coalesce(extract(epoch from now() - last_beat)::int, 30), 30, 14400 - today);
  insert into public.study_time as t (user_id, unit_id, course_id, day, seconds, last_beat_at)
    values (p_user, p_unit, p_course, public.pacific_today(), greatest(gain, 0), now())
    on conflict (user_id, unit_id, day) do update set seconds = t.seconds + greatest(gain, 0), last_beat_at = now();
end $$;

create function public.streak_of(p_user uuid) returns int language sql stable security definer set search_path = '' as $$
  with days as (
    select day, row_number() over (order by day desc) as n from public.daily_activity
    where user_id = p_user and (activities > 0 or card_reviews >= 10)
  ), latest as (select max(day) as d from days)
  select case when (select d from latest) >= public.pacific_today() - 1
    then (select count(*)::int from days where day = (select d from latest) - (n - 1)::int) else 0 end;
$$;

-- One call per page. These use auth.uid(), so a student can only ever ask about themself.
create function public.mastery_map(p_user uuid, p_course text, p_unit text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(topic_id, level), '{}') from public.topic_mastery
  where user_id = p_user and (p_course is null or course_id = p_course) and (p_unit is null or unit_id = p_unit);
$$;

create function public.get_unit_state(p_unit text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'mastery', public.mastery_map(auth.uid(), null, p_unit),
    'reviewed', (select coalesce(jsonb_agg(topic_id), '[]') from public.topic_reviewed
      where user_id = auth.uid() and starts_with(topic_id, p_unit || '.')),
    'cards', (select coalesce(jsonb_object_agg(card_id, due), '{}') from public.card_state
      where user_id = auth.uid() and unit_id = p_unit),
    'mistakes', (select coalesce(jsonb_agg(question_id), '[]') from public.mistakes
      where user_id = auth.uid() and unit_id = p_unit and cleared_at is null),
    'seconds', (select coalesce(sum(seconds), 0) from public.study_time where user_id = auth.uid() and unit_id = p_unit),
    'best', (select coalesce(jsonb_object_agg(ref, best), '{}') from (
      select ref, max(score) as best from public.activity_sessions
      where user_id = auth.uid() and kind = 'game' and unit_id = p_unit and finished_at is not null group by ref) g));
$$;

create function public.get_course_state(p_course text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'mastery', public.mastery_map(auth.uid(), p_course, null),
    'seconds', (select coalesce(sum(seconds), 0) from public.study_time where user_id = auth.uid() and course_id = p_course),
    'enrolled', exists (select 1 from public.enrollments where user_id = auth.uid() and course_id = p_course),
    'testDate', (select test_date from public.enrollments where user_id = auth.uid() and course_id = p_course));
$$;

create function public.get_home_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'enrollments', (select coalesce(jsonb_agg(jsonb_build_object('course', course_id, 'testDate', test_date) order by created_at), '[]')
      from public.enrollments where user_id = auth.uid()),
    'mastery', public.mastery_map(auth.uid(), null, null),
    'practicedAt', (select coalesce(jsonb_object_agg(topic_id, updated_at), '{}') from public.topic_mastery where user_id = auth.uid()),
    'reviewed', (select coalesce(jsonb_agg(topic_id), '[]') from public.topic_reviewed where user_id = auth.uid()),
    'reviewedToday', (select coalesce(jsonb_agg(topic_id), '[]') from public.topic_reviewed
      where user_id = auth.uid() and reviewed_at >= public.day_start()),
    'cards', (select coalesce(jsonb_agg(jsonb_build_object('id', card_id, 'course', course_id, 'unit', unit_id, 'due', due)), '[]')
      from (select * from public.card_state where user_id = auth.uid() and due <= now() order by due limit 500) c),
    'mistakes', (select coalesce(jsonb_agg(jsonb_build_object('id', question_id, 'course', course_id, 'unit', unit_id)), '[]')
      from (select * from public.mistakes where user_id = auth.uid() and cleared_at is null order by added_at limit 500) m),
    'doneToday', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'ref', ref)), '[]') from public.activity_sessions
      where user_id = auth.uid() and finished_at >= public.day_start()),
    'cardReviewsToday', (select coalesce(max(card_reviews), 0) from public.daily_activity
      where user_id = auth.uid() and day = public.pacific_today()),
    'units', (select coalesce(jsonb_object_agg(course_id, unit_id), '{}') from (
      select distinct on (course_id) course_id, unit_id from public.study_time
      where user_id = auth.uid() order by course_id, last_beat_at desc nulls last) u),
    'weekXp', (select coalesce(sum(amount), 0) from public.xp_events where user_id = auth.uid() and created_at >= public.week_start()),
    'weekSeconds', (select coalesce(sum(seconds), 0) from public.study_time
      where user_id = auth.uid() and day >= (public.week_start() at time zone 'America/Los_Angeles')::date),
    'streak', public.streak_of(auth.uid()),
    'announcement', (select jsonb_build_object('id', a.id, 'title', a.title, 'body', a.body) from public.announcements a
      join public.profiles p on p.id = auth.uid() where a.active and a.id is distinct from p.dismissed_announcement));
$$;

-- Leaderboards. Output never includes ids or emails.
create function public.get_leaderboard(p_user uuid, p_period text, p_scope text, p_scope_id text, p_limit int default 25)
returns table (rank bigint, nickname text, xp bigint, is_me boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_period not in ('week', 'all') or p_scope not in ('everyone', 'course', 'group') then raise exception 'bad argument'; end if;
  if p_scope = 'group' and not exists (
    select 1 from public.group_members m where m.group_id = p_scope_id::uuid and m.user_id = p_user) then return; end if;
  return query
  with totals as (
    select e.user_id, sum(e.amount) as total, max(e.created_at) as reached
    from public.xp_events e
    where (p_period = 'all' or e.created_at >= public.week_start())
      and (p_scope <> 'course' or e.course_id = p_scope_id)
      and (p_scope <> 'group' or e.user_id in (select m.user_id from public.group_members m where m.group_id = p_scope_id::uuid))
    group by e.user_id
  ), ranked as (
    select row_number() over (order by t.total desc, t.reached, p.created_at) as r, p.nickname as nick, t.total, t.user_id = p_user as me
    from totals t join public.profiles p on p.id = t.user_id where p.visible
  )
  select r, nick, total::bigint, me from ranked where r <= least(p_limit, 100) or me order by r;
end $$;

create function public.get_unit_studiers(p_user uuid, p_unit text, p_sort text, p_limit int default 25)
returns table (rank bigint, nickname text, total_seconds bigint, week_seconds bigint, proficient_count bigint, last_active timestamptz, is_me boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_sort not in ('time', 'week', 'mastery') then raise exception 'bad argument'; end if;
  return query
  with t as (
    select s.user_id, sum(s.seconds)::bigint as total,
      coalesce(sum(s.seconds) filter (where s.day >= (public.week_start() at time zone 'America/Los_Angeles')::date), 0)::bigint as week,
      max(s.last_beat_at) as seen
    from public.study_time s where s.unit_id = p_unit group by s.user_id having sum(s.seconds) > 0
  ), m as (
    select k.user_id, count(*) as n from public.topic_mastery k
    where k.unit_id = p_unit and k.level in ('proficient', 'mastered') group by k.user_id
  ), ranked as (
    select row_number() over (order by case p_sort when 'time' then t.total when 'week' then t.week else coalesce(m.n, 0) end desc, t.total desc, p.created_at) as r,
      p.nickname as nick, t.total, t.week, coalesce(m.n, 0) as n, t.seen, t.user_id = p_user as me
    from t join public.profiles p on p.id = t.user_id left join m on m.user_id = t.user_id where p.visible
  )
  select r, nick, total, week, n, seen, me from ranked where r <= least(p_limit, 100) or me order by r;
end $$;

-- Groups
create function public.create_group(p_user uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text;
  gid uuid;
begin
  perform public.lock_user(p_user);
  if (select count(*) from public.group_members where user_id = p_user) >= 20 then return jsonb_build_object('error', 'too_many'); end if;
  loop
    select string_agg(substr(alphabet, 1 + get_byte(extensions.gen_random_bytes(1), 0) % 31, 1), '') into code from generate_series(1, 8);
    begin
      insert into public.groups (name, invite_code, owner_id) values (p_name, code, p_user) returning id into gid;
      exit;
    exception when unique_violation then null;
    end;
  end loop;
  insert into public.group_members (group_id, user_id) values (gid, p_user);
  return jsonb_build_object('id', gid);
end $$;

create function public.join_group(p_user uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gid uuid;
begin
  perform public.lock_user(p_user);
  select id into gid from public.groups where invite_code = upper(btrim(p_code)) for update;
  if gid is null then return jsonb_build_object('error', 'not_found'); end if;
  if exists (select 1 from public.group_members where group_id = gid and user_id = p_user) then return jsonb_build_object('id', gid); end if;
  if (select count(*) from public.group_members where group_id = gid) >= 30 then return jsonb_build_object('error', 'full'); end if;
  if (select count(*) from public.group_members where user_id = p_user) >= 20 then return jsonb_build_object('error', 'too_many'); end if;
  insert into public.group_members (group_id, user_id) values (gid, p_user);
  return jsonb_build_object('id', gid);
end $$;

-- Members are addressed by an opaque key, never by user id.
create function public.member_key(p_group uuid, p_user uuid) returns text language sql immutable set search_path = '' as $$
  select left(encode(sha256(convert_to(p_group::text || ':' || p_user::text, 'UTF8')), 'hex'), 16);
$$;

-- The combined totals leave hidden students out. Otherwise a two-person group would reveal the other one's XP.
create function public.get_group(p_user uuid, p_group uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.group_members where group_id = p_group and user_id = p_user) then return null; end if;
  return (select jsonb_build_object('id', g.id, 'name', g.name, 'code', g.invite_code, 'isOwner', g.owner_id = p_user,
    'weekXp', (select coalesce(sum(e.amount), 0) from public.xp_events e join public.group_members m on m.user_id = e.user_id
      join public.profiles v on v.id = m.user_id and v.visible where m.group_id = g.id and e.created_at >= public.week_start()),
    'weekSeconds', (select coalesce(sum(s.seconds), 0) from public.study_time s join public.group_members m on m.user_id = s.user_id
      join public.profiles v on v.id = m.user_id and v.visible where m.group_id = g.id and s.day >= (public.week_start() at time zone 'America/Los_Angeles')::date),
    'members', (select jsonb_agg(jsonb_build_object('key', public.member_key(g.id, p.id), 'nickname', p.nickname,
        'isOwner', p.id = g.owner_id, 'isMe', p.id = p_user) order by m.joined_at)
      from public.group_members m join public.profiles p on p.id = m.user_id where m.group_id = g.id))
    from public.groups g where g.id = p_group);
end $$;

create function public.my_groups(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'isOwner', g.owner_id = p_user,
    'members', (select count(*) from public.group_members x where x.group_id = g.id)) order by m.joined_at), '[]')
  from public.group_members m join public.groups g on g.id = m.group_id where m.user_id = p_user;
$$;

-- Leaving hands ownership to whoever joined first; an empty group is removed.
create function public.leave_group(p_user uuid, p_group uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare heir uuid;
begin
  delete from public.group_members where group_id = p_group and user_id = p_user;
  if exists (select 1 from public.groups where id = p_group and owner_id = p_user) then
    select user_id into heir from public.group_members where group_id = p_group order by joined_at limit 1;
    if heir is null then delete from public.groups where id = p_group;
    else update public.groups set owner_id = heir where id = p_group; end if;
  end if;
end $$;

create function public.remove_group_member(p_user uuid, p_group uuid, p_key text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.groups where id = p_group and owner_id = p_user) then return false; end if;
  delete from public.group_members where group_id = p_group and user_id <> p_user and public.member_key(group_id, user_id) = p_key;
  return found;
end $$;

create function public.delete_group(p_user uuid, p_group uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.groups where id = p_group and owner_id = p_user;
  return found;
end $$;

-- Run before deleting the auth user, so a group isn't lost when its owner leaves the site.
create function public.prepare_account_deletion(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g uuid;
begin
  for g in select group_id from public.group_members where user_id = p_user loop
    perform public.leave_group(p_user, g);
  end loop;
  insert into public.carried_mutes (email_hash, muted_until, note)
    select public.email_hash(u.email), p.muted_until, p.mute_note from public.profiles p join auth.users u on u.id = p.id
    where p.id = p_user and p.muted_until > now()
    on conflict (email_hash) do update set muted_until = excluded.muted_until, note = excluded.note;
  delete from public.feedback where user_id = p_user;
  delete from public.reports where user_id = p_user;
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
grant execute on function public.is_group_member(uuid), public.get_unit_state(text), public.get_course_state(text),
  public.get_home_state() to authenticated;
grant execute on function public.hook_before_user_created(jsonb), public.is_allowed_email(text) to supabase_auth_admin;
