-- Two admins acting on one comment at the same moment: the second is told it was handled, and only the first is logged.
drop function public.admin_comment(uuid, bigint, text, text);
create function public.admin_comment(p_admin uuid, p_comment bigint, p_action text, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare now_status text; has_reports boolean;
begin
  perform public.assert_admin(p_admin);
  if p_action not in ('hide', 'unhide', 'dismiss', 'delete') then raise exception 'bad argument'; end if;
  -- The lock makes a second admin wait, then see what the first one did.
  select status into now_status from public.comments where id = p_comment for update;
  has_reports := exists (select 1 from public.comment_reports where comment_id = p_comment and status = 'open');
  if now_status is null
    or (p_action = 'hide' and now_status <> 'visible')
    or (p_action = 'unhide' and now_status <> 'hidden')
    or (p_action = 'dismiss' and not has_reports)
    or (p_action = 'delete' and now_status = 'deleted') then
    return jsonb_build_object('error', 'handled');
  end if;
  if p_action = 'hide' then update public.comments set status = 'hidden' where id = p_comment;
  elsif p_action = 'delete' then delete from public.comments where id = p_comment;
  else update public.comments set status = 'visible' where id = p_comment and status = 'hidden'; end if;
  update public.comment_reports set status = 'resolved' where comment_id = p_comment;
  -- An admin has seen it, so text its author deleted doesn't need to be kept.
  update public.comments set body = '-' where id = p_comment and status = 'deleted';
  insert into public.moderation_log (admin_id, action, target, note) values (p_admin, p_action, 'comment:' || p_comment, p_note);
  return '{}';
end $$;
revoke execute on function public.admin_comment(uuid, bigint, text, text) from public, anon, authenticated;
grant execute on function public.admin_comment(uuid, bigint, text, text) to service_role;
