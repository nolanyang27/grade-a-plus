-- Grade A+ schema. Nothing is reachable by default: every grant below is deliberate.

revoke all on schema public from public;
grant usage on schema public to anon, authenticated, service_role, supabase_auth_admin;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges revoke execute on functions from public;

create type public.mastery_level as enum ('not_started','attempted','familiar','proficient','mastered');

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  nickname text not null check (nickname ~ '^[A-Za-z0-9](?:[A-Za-z0-9 ._-]{0,22})[A-Za-z0-9.]$'),
  role text not null default 'student' check (role in ('student','admin')),
  visible boolean not null default true,
  theme text not null default 'system' check (theme in ('system','light','dark')),
  reduce_motion boolean,
  onboarded_at timestamptz,
  muted_until timestamptz,
  mute_note text check (char_length(mute_note) <= 300),
  dismissed_announcement bigint,
  last_place jsonb,
  created_at timestamptz not null default now()
);

create table public.enrollments (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  course_id text not null check (course_id ~ '^[a-z0-9-]{1,60}$'),
  test_date date,
  created_at timestamptz not null default now(),
  primary key (user_id, course_id)
);

create table public.topic_reviewed (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  topic_id text not null check (char_length(topic_id) <= 120),
  reviewed_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);

create table public.topic_mastery (
  user_id uuid not null references public.profiles on delete cascade,
  topic_id text not null,
  unit_id text not null,
  course_id text not null,
  level public.mastery_level not null default 'not_started',
  updated_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);
create index on public.topic_mastery (user_id, course_id);
create index on public.topic_mastery (unit_id);

create table public.activity_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('topic_quiz','unit_test','course_challenge','mistakes','game')),
  ref text not null,
  course_id text,
  unit_id text,
  item_ids text[] not null default '{}',
  -- Choice shuffles for quizzes. For games: the round the server dealt, including its answers.
  choice_orders jsonb not null default '{}',
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  finished_at timestamptz,
  score int,
  result jsonb
);
create index on public.activity_sessions (user_id, started_at desc);

create table public.attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles on delete cascade,
  session_id uuid not null references public.activity_sessions on delete cascade,
  question_id text not null,
  topic_id text not null,
  correct boolean not null,
  response jsonb,
  xp int not null default 0,
  created_at timestamptz not null default now(),
  unique (session_id, question_id)
);
create index on public.attempts (user_id, question_id, created_at desc);

create table public.mistakes (
  user_id uuid not null references public.profiles on delete cascade,
  question_id text not null,
  unit_id text not null,
  course_id text not null,
  session_id uuid,
  added_at timestamptz not null default now(),
  cleared_at timestamptz,
  primary key (user_id, question_id)
);
create index on public.mistakes (user_id, unit_id) where cleared_at is null;

create table public.card_state (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  card_id text not null check (char_length(card_id) <= 160),
  unit_id text not null,
  course_id text not null,
  due timestamptz not null default now(),
  stability real not null default 0,
  difficulty real not null default 0,
  reps int not null default 0,
  lapses int not null default 0,
  state smallint not null default 0,
  learning_steps int not null default 0,
  scheduled_days int not null default 0,
  last_review timestamptz,
  primary key (user_id, card_id)
);
create index on public.card_state (user_id, due);

create table public.xp_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles on delete cascade,
  amount int not null check (amount between 1 and 500),
  reason text not null,
  ref text,
  course_id text,
  created_at timestamptz not null default now()
);
create index on public.xp_events (created_at, user_id);
create index on public.xp_events (course_id, created_at);
create index on public.xp_events (user_id, created_at);
-- A level-up pays once per topic per level, ever.
create unique index xp_level_once on public.xp_events (user_id, reason, ref) where reason in ('level_proficient','level_mastered');

create table public.study_time (
  user_id uuid not null references public.profiles on delete cascade,
  unit_id text not null,
  course_id text not null,
  day date not null,
  seconds int not null default 0,
  last_beat_at timestamptz,
  primary key (user_id, unit_id, day)
);
create index on public.study_time (unit_id, day);

create table public.daily_activity (
  user_id uuid not null references public.profiles on delete cascade,
  day date not null,
  xp int not null default 0,
  activities int not null default 0,
  card_reviews int not null default 0,
  primary key (user_id, day)
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 40),
  invite_code text not null unique,
  owner_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now()
);
create index on public.groups (owner_id);

create table public.group_members (
  group_id uuid not null references public.groups on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index on public.group_members (user_id);

create table public.comments (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles on delete set null,
  course_id text not null,
  unit_id text not null,
  topic_id text,
  parent_id bigint references public.comments on delete cascade,
  kind text not null check (kind in ('question','mistake','tip','general')),
  body text not null check (char_length(body) between 1 and 500),
  status text not null default 'visible' check (status in ('visible','hidden','deleted')),
  resolution text check (resolution in ('fixed','not_a_mistake')),
  resolution_note text check (char_length(resolution_note) <= 500),
  team_reply boolean not null default false,
  report_id bigint,
  edited_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.comments (unit_id, created_at desc);
create index on public.comments (parent_id);
create index on public.comments (user_id, created_at desc);

create table public.comment_votes (
  comment_id bigint not null references public.comments on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index on public.comment_votes (user_id);

create table public.comment_reports (
  comment_id bigint not null references public.comments on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  reason text not null check (reason in ('mean','inappropriate','spam','cheating','other')),
  note text check (char_length(note) <= 300),
  status text not null default 'open' check (status in ('open','resolved')),
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index on public.comment_reports (user_id);
create index on public.comment_reports (status, created_at);

create table public.reports (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles on delete set null,
  target_id text not null check (char_length(target_id) <= 200),
  kind text not null check (kind in ('wrong','typo','confusing','broken','other')),
  message text check (char_length(message) <= 500),
  comment_id bigint references public.comments on delete set null,
  status text not null default 'open' check (status in ('open','fixed','not_a_mistake')),
  created_at timestamptz not null default now(),
  resolved_by uuid references public.profiles on delete set null,
  resolved_at timestamptz,
  resolution_note text check (char_length(resolution_note) <= 500)
);
create index on public.reports (status, created_at);
create index on public.reports (user_id);
create index on public.reports (comment_id);
create index on public.reports (resolved_by);
alter table public.comments add foreign key (report_id) references public.reports on delete set null;
create index on public.comments (report_id);

create table public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles on delete set null,
  message text not null check (char_length(message) between 1 and 1000),
  status text not null default 'new' check (status in ('new','read')),
  created_at timestamptz not null default now()
);
create index on public.feedback (user_id);

create table public.announcements (
  id bigint generated always as identity primary key,
  title text not null check (char_length(title) between 1 and 80),
  body text not null default '' check (char_length(body) <= 200),
  active boolean not null default false,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create unique index one_active_announcement on public.announcements (active) where active;
create index on public.announcements (created_by);

create table public.moderation_log (
  id bigint generated always as identity primary key,
  admin_id uuid references public.profiles on delete set null,
  action text not null,
  target text not null,
  note text,
  created_at timestamptz not null default now()
);
create index on public.moderation_log (admin_id);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);
create index on public.rate_limits (window_start);

-- RLS on every table, then the narrowest grants that work.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, public', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
grant usage, select on all sequences in schema public to service_role;

-- Students read only their own rows.
do $$
declare t text;
begin
  foreach t in array array['enrollments','topic_reviewed','topic_mastery','attempts','mistakes',
      'card_state','xp_events','study_time','daily_activity','reports','feedback'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy "read own" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

-- Sessions: students may read their own, but not the column that holds a game round's answers.
grant select (id, user_id, kind, ref, course_id, unit_id, started_at, expires_at, finished_at, score)
  on public.activity_sessions to authenticated;
create policy "read own" on public.activity_sessions for select to authenticated using ((select auth.uid()) = user_id);

-- Tables a student may write directly.
do $$
declare t text;
begin
  foreach t in array array['enrollments','topic_reviewed','card_state'] loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "insert own" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "update own" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "delete own" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

grant select on public.profiles to authenticated;
grant update (nickname, visible, theme, reduce_motion) on public.profiles to authenticated;
create policy "read own" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "update own" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

grant select (id, title, body, active, created_at) on public.announcements to authenticated;
create policy "read active" on public.announcements for select to authenticated using (active);

-- Groups: membership is checked by a definer function so the two policies can't recurse.
create function public.is_group_member(p_group uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_members m where m.group_id = p_group and m.user_id = auth.uid());
$$;
revoke execute on function public.is_group_member(uuid) from public, anon;
grant execute on function public.is_group_member(uuid) to authenticated, service_role;

-- Not owner_id: a student's id is never shown to another student.
grant select (id, name, created_at) on public.groups to authenticated;
create policy "read joined" on public.groups for select to authenticated using (public.is_group_member(id));
-- Students see only their own membership row. Member lists come from get_group(), which returns nicknames, not ids.
grant select on public.group_members to authenticated;
create policy "read own" on public.group_members for select to authenticated using ((select auth.uid()) = user_id);
