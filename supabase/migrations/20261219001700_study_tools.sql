-- Stars, ultra hard mode, the weekly challenge, and a streak with one day off a week.

alter table public.activity_sessions drop constraint activity_sessions_kind_check;
alter table public.activity_sessions add constraint activity_sessions_kind_check
  check (kind in ('topic_quiz','unit_test','course_challenge','mistakes','game','ultra','weekly','starred'));
-- One try at each week's challenge. The ref is the course and the Monday, like "apush:2026-12-14".
create unique index weekly_once on public.activity_sessions (user_id, ref) where kind = 'weekly';

-- Only the server writes stars, so the limit and the check that the item exists can't be skipped.
create table public.stars (
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('card','question')),
  item_id text not null check (char_length(item_id) <= 160),
  unit_id text not null,
  course_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, kind, item_id)
);
alter table public.stars enable row level security;
revoke all on public.stars from anon, authenticated, public;
grant select, insert, update, delete on public.stars to service_role;
grant select on public.stars to authenticated;
create policy "read own" on public.stars for select to authenticated using ((select auth.uid()) = user_id);

-- False when the student already has 500. `p_on` is what the star should be, so a retry can't flip it back.
create function public.set_star(p_user uuid, p_kind text, p_item text, p_unit text, p_course text, p_on boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_user(p_user);
  if not p_on then
    delete from public.stars where user_id = p_user and kind = p_kind and item_id = p_item;
    return true;
  end if;
  if exists (select 1 from public.stars where user_id = p_user and kind = p_kind and item_id = p_item) then return true; end if;
  if (select count(*) from public.stars where user_id = p_user) >= 500 then return false; end if;
  insert into public.stars (user_id, kind, item_id, unit_id, course_id) values (p_user, p_kind, p_item, p_unit, p_course);
  return true;
end $$;

-- One missed day a week, Monday to Sunday, doesn't end a streak. A second one does. Days off aren't counted in it, and
-- today isn't missed until it's over. `day_off` is whether this week's is used.
create function public.streak_state(p_user uuid, out streak int, out day_off boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := public.pacific_today();
  d date;
  active boolean;
  off_week date;
begin
  streak := 0;
  for d, active in
    select g.day::date, coalesce(a.activities > 0 or a.card_reviews >= 10, false)
    from generate_series((select min(x.day) from public.daily_activity x where x.user_id = p_user)::timestamp, today::timestamp, interval '1 day') as g(day)
    left join public.daily_activity a on a.user_id = p_user and a.day = g.day::date
    order by g.day
  loop
    if active then streak := streak + 1;
    elsif d < today and streak > 0 then
      if off_week is distinct from date_trunc('week', d)::date then off_week := date_trunc('week', d)::date;
      else streak := 0; end if;
    end if;
  end loop;
  day_off := streak > 0 and off_week is not distinct from date_trunc('week', today)::date;
end $$;

create or replace function public.get_home_state() returns jsonb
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
    'weekly', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'ref', ref, 'done', finished_at is not null,
        'score', score, 'total', cardinality(item_ids))), '[]') from public.activity_sessions
      where user_id = auth.uid() and kind = 'weekly' and started_at >= public.week_start()),
    'cardReviewsToday', (select coalesce(max(card_reviews), 0) from public.daily_activity
      where user_id = auth.uid() and day = public.pacific_today()),
    'units', (select coalesce(jsonb_object_agg(course_id, unit_id), '{}') from (
      select distinct on (course_id) course_id, unit_id from public.study_time
      where user_id = auth.uid() order by course_id, last_beat_at desc nulls last) u),
    'weekXp', (select coalesce(sum(amount), 0) from public.xp_events where user_id = auth.uid() and created_at >= public.week_start()),
    'weekSeconds', (select coalesce(sum(seconds), 0) from public.study_time
      where user_id = auth.uid() and day >= (public.week_start() at time zone 'America/Los_Angeles')::date),
    'streak', (select s.streak from public.streak_state(auth.uid()) s),
    'dayOff', (select s.day_off from public.streak_state(auth.uid()) s),
    'announcement', (select jsonb_build_object('id', a.id, 'title', a.title, 'body', a.body) from public.announcements a
      join public.profiles p on p.id = auth.uid() where a.active and a.id is distinct from p.dismissed_announcement));
$$;

revoke execute on function public.set_star(uuid, text, text, text, text, boolean), public.streak_state(uuid) from public, anon, authenticated;
grant execute on function public.set_star(uuid, text, text, text, text, boolean), public.streak_state(uuid) to service_role;
drop function public.streak_of(uuid);
