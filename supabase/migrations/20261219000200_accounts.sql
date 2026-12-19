-- Accounts: @bcp.org only, enforced in the database as well as in the app.

-- No "+" addresses: name+1@ and name+2@ reach the same inbox, so they would be extra accounts for one student.
create function public.is_allowed_email(p_email text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(lower(p_email) ~ '^[a-z0-9._''-]+@bcp\.org$', false);
$$;

-- Supabase Auth calls this before it creates a user.
create function public.hook_before_user_created(event jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  if public.is_allowed_email(event->'user'->>'email') then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403, 'message', 'Grade A+ is only for @bcp.org accounts.'));
end $$;

-- Second lock: covers the admin API and any later email change.
create function public.guard_user_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_allowed_email(new.email) or coalesce(new.phone, '') <> '' then
    raise exception 'Grade A+ is only for @bcp.org accounts.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guard_user_email before insert or update of email, phone on auth.users
  for each row execute function public.guard_user_email();

-- A mute outlives the account. If a muted student deletes it and signs up again, the mute comes back.
-- Holds only a hash of the email, and only while the mute lasts.
create table public.carried_mutes (
  email_hash text primary key,
  muted_until timestamptz not null,
  note text
);
alter table public.carried_mutes enable row level security;
revoke all on public.carried_mutes from anon, authenticated, public;
grant select, insert, update, delete on public.carried_mutes to service_role;

create function public.email_hash(p_email text) returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(lower(btrim(p_email)), 'UTF8')), 'hex');
$$;

-- Every new user gets a student profile, with first name + last initial as a starting nickname.
create function public.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  given text := coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', '');
  -- School directories often store "Last, First". Put it in order first, so a last name never shows in full.
  full_name text := regexp_replace(regexp_replace(given, '^([^,]+),\s*(.+)$', '\2 \1'), '[^A-Za-z -]', '', 'g');
  parts text[] := regexp_split_to_array(btrim(full_name), '\s+');
  nick text;
begin
  nick := case
    when coalesce(parts[1], '') = '' then 'Student'
    when array_length(parts, 1) > 1 then left(parts[1], 20) || ' ' || upper(left(parts[array_length(parts, 1)], 1)) || '.'
    else left(parts[1], 24) end;
  if nick !~ '^[A-Za-z0-9](?:[A-Za-z0-9 ._-]{0,22})[A-Za-z0-9.]$' then nick := 'Student'; end if;
  insert into public.profiles (id, nickname, muted_until, mute_note)
    select new.id, nick, m.muted_until, m.note from (select 1) x
    left join public.carried_mutes m on m.email_hash = public.email_hash(new.email) and m.muted_until > now();
  delete from public.carried_mutes where muted_until <= now();
  return new;
end $$;
create trigger create_profile after insert on auth.users for each row execute function public.create_profile();

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_group_member(uuid) to authenticated, service_role;
grant execute on function public.hook_before_user_created(jsonb), public.is_allowed_email(text) to supabase_auth_admin;
