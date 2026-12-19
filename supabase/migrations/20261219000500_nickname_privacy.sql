-- A directory name with only one word might be a last name, so don't show it. The student picks a nickname in onboarding.
create or replace function public.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  given text := coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', '');
  -- School directories often store "Last, First". Put it in order first, so a last name never shows in full.
  full_name text := regexp_replace(regexp_replace(given, '^([^,]+),\s*(.+)$', '\2 \1'), '[^A-Za-z -]', '', 'g');
  parts text[] := regexp_split_to_array(btrim(full_name), '\s+');
  nick text := 'Student';
begin
  if array_length(parts, 1) > 1 then
    nick := left(parts[1], 20) || ' ' || upper(left(parts[array_length(parts, 1)], 1)) || '.';
  end if;
  if nick !~ '^[A-Za-z0-9](?:[A-Za-z0-9 ._-]{0,22})[A-Za-z0-9.]$' then nick := 'Student'; end if;
  insert into public.profiles (id, nickname, muted_until, mute_note)
    select new.id, nick, m.muted_until, m.note from (select 1) x
    left join public.carried_mutes m on m.email_hash = public.email_hash(new.email) and m.muted_until > now();
  delete from public.carried_mutes where muted_until <= now();
  return new;
end $$;
