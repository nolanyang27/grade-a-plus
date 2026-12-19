-- Removing someone also changes the invite code. Otherwise they could walk back in with the old one.
create or replace function public.remove_group_member(p_user uuid, p_group uuid, p_key text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text;
begin
  perform 1 from public.groups where id = p_group and owner_id = p_user for update;
  if not found then return false; end if;
  delete from public.group_members where group_id = p_group and user_id <> p_user and public.member_key(group_id, user_id) = p_key;
  if not found then return false; end if;
  loop
    select string_agg(substr(alphabet, 1 + get_byte(extensions.gen_random_bytes(1), 0) % 31, 1), '') into code from generate_series(1, 8);
    begin
      update public.groups set invite_code = code where id = p_group;
      exit;
    exception when unique_violation then null;
    end;
  end loop;
  return true;
end $$;

-- Review and the challenge count study time without becoming the place Continue goes back to.
create or replace function public.heartbeat(p_user uuid, p_course text, p_unit text, p_place text, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  last_beat timestamptz;
  today int;
  gain int;
begin
  perform public.lock_user(p_user);
  update public.profiles set last_place = jsonb_build_object('course', p_course, 'unit', p_unit, 'tab', p_place, 'at', now())
    where id = p_user and p_place is not null;
  if p_active is not true then return; end if;
  select max(last_beat_at) into last_beat from public.study_time where user_id = p_user;
  if last_beat is not null and now() - last_beat < interval '25 seconds' then return; end if;
  select coalesce(sum(seconds), 0) into today from public.study_time where user_id = p_user and day = public.pacific_today();
  gain := least(coalesce(extract(epoch from now() - last_beat)::int, 30), 30, 14400 - today);
  insert into public.study_time as t (user_id, unit_id, course_id, day, seconds, last_beat_at)
    values (p_user, p_unit, p_course, public.pacific_today(), greatest(gain, 0), now())
    on conflict (user_id, unit_id, day) do update set seconds = t.seconds + greatest(gain, 0), last_beat_at = now();
end $$;
