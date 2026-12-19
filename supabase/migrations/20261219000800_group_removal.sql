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
