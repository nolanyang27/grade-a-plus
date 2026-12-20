-- Students show up on leaderboards as soon as they finish setup. Until they earn XP they come after everyone with a
-- rank, newest first, and their rank is null. A course lists only the students taking it. Hidden students still never
-- appear, and neither does anyone still in setup, because that's where they choose.
create or replace function public.get_leaderboard(p_user uuid, p_period text, p_scope text, p_scope_id text, p_limit int default 25)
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
    group by e.user_id having sum(e.amount) > 0
  ), listed as (
    select p.nickname as nick, p.id = p_user as me, coalesce(t.total, 0) as points, t.user_id is not null as has_rank,
      row_number() over (order by t.total desc nulls last, t.reached, case when t.user_id is null then p.created_at end desc, p.created_at) as place
    from public.profiles p left join totals t on t.user_id = p.id
    where p.visible
      and (t.user_id is not null or p.onboarded_at is not null)
      and case p_scope
        when 'group' then exists (select 1 from public.group_members m where m.group_id = p_scope_id::uuid and m.user_id = p.id)
        when 'course' then t.user_id is not null
          or exists (select 1 from public.enrollments n where n.user_id = p.id and n.course_id = p_scope_id)
        else true end
  )
  select case when has_rank then place end, nick, points::bigint, me
  from listed where place <= least(p_limit, 100) or me order by place;
end $$;
