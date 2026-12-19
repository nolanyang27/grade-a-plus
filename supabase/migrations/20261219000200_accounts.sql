-- Accounts: @bcp.org only, enforced in the database as well as in the app.

create function public.is_allowed_email(p_email text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(lower(p_email) ~ '^[a-z0-9._%+''-]+@bcp\.org$', false);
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

-- Every new user gets a student profile, with first name + last initial as a starting nickname.
create function public.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  full_name text := regexp_replace(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''), '[^A-Za-z -]', '', 'g');
  parts text[] := regexp_split_to_array(btrim(full_name), '\s+');
  nick text;
begin
  nick := case
    when coalesce(parts[1], '') = '' then 'Student'
    when array_length(parts, 1) > 1 then left(parts[1], 20) || ' ' || upper(left(parts[array_length(parts, 1)], 1)) || '.'
    else left(parts[1], 24) end;
  if nick !~ '^[A-Za-z0-9](?:[A-Za-z0-9 ._-]{0,22})[A-Za-z0-9.]$' then nick := 'Student'; end if;
  insert into public.profiles (id, nickname) values (new.id, nick);
  return new;
end $$;
create trigger create_profile after insert on auth.users for each row execute function public.create_profile();

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_group_member(uuid) to authenticated, service_role;
grant execute on function public.hook_before_user_created(jsonb), public.is_allowed_email(text) to supabase_auth_admin;
