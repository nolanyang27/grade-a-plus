-- The question of the day: one quiz of one question, once a day for each student.
alter table public.activity_sessions drop constraint activity_sessions_kind_check;
alter table public.activity_sessions add constraint activity_sessions_kind_check
  check (kind in ('topic_quiz','unit_test','course_challenge','mistakes','game','ultra','weekly','starred','daily'));
-- The ref is the date in California, like "2026-12-20".
create unique index daily_once on public.activity_sessions (user_id, ref) where kind = 'daily';
