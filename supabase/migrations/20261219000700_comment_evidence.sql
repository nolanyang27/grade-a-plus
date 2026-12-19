-- Deleting a comment used to remove its row. That reset the posting limits and erased any reports about it.
-- Now the row stays (the nightly clean-up removes it later), its text is erased, and reported text waits for an admin.
create or replace function public.delete_comment(p_user uuid, p_comment bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.comments where id = p_comment and user_id = p_user and status <> 'deleted' for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  update public.comments set status = 'deleted', body = case when exists (
      select 1 from public.comment_reports r where r.comment_id = p_comment and r.status = 'open') then body else '-' end
    where id = p_comment;
  -- Deleting a "Possible mistake" post takes back the mistake report that came with it.
  delete from public.reports where comment_id = p_comment and status = 'open';
  update public.reports set message = null where comment_id = p_comment;
  return '{}';
end $$;

-- A reported comment can't be edited, or the author could rewrite what was reported.
create or replace function public.edit_comment(p_user uuid, p_comment bigint, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profiles where id = p_user and muted_until > now()) then return jsonb_build_object('error', 'muted'); end if;
  perform 1 from public.comments where id = p_comment and user_id = p_user and status = 'visible'
    and created_at > now() - interval '15 minutes' for update;
  if not found or exists (select 1 from public.comment_reports where comment_id = p_comment and status = 'open') then
    return jsonb_build_object('error', 'too_late');
  end if;
  update public.comments set body = p_body, edited_at = now() where id = p_comment;
  -- Admins see the report, so it has to match what the post says now.
  update public.reports set message = p_body where comment_id = p_comment and status = 'open';
  return '{}';
end $$;

create or replace function public.admin_comment(p_admin uuid, p_comment bigint, p_action text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin(p_admin);
  if p_action = 'hide' then update public.comments set status = 'hidden' where id = p_comment and status <> 'deleted';
  elsif p_action in ('unhide', 'dismiss') then update public.comments set status = 'visible' where id = p_comment and status = 'hidden';
  elsif p_action = 'delete' then delete from public.comments where id = p_comment;
  else raise exception 'bad argument'; end if;
  update public.comment_reports set status = 'resolved' where comment_id = p_comment;
  -- An admin has seen it, so text its author deleted doesn't need to be kept.
  update public.comments set body = '-' where id = p_comment and status = 'deleted';
  insert into public.moderation_log (admin_id, action, target, note) values (p_admin, p_action, 'comment:' || p_comment, p_note);
end $$;

create or replace function public.admin_resolve_report(p_admin uuid, p_report bigint, p_resolution text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.reports; c public.comments;
begin
  perform public.assert_admin(p_admin);
  if p_resolution not in ('fixed', 'not_a_mistake') then raise exception 'bad argument'; end if;
  update public.reports set status = p_resolution, resolved_by = p_admin, resolved_at = now(), resolution_note = p_note
    where id = p_report and status = 'open' returning * into r;
  if not found then return; end if;
  if r.comment_id is not null then
    update public.comments set resolution = p_resolution, resolution_note = p_note where id = r.comment_id returning * into c;
    if c.id is not null and c.status <> 'deleted' and coalesce(p_note, '') <> '' then
      insert into public.comments (user_id, course_id, unit_id, parent_id, kind, body, team_reply)
        values (p_admin, c.course_id, c.unit_id, c.id, 'general', p_note, true);
    end if;
  end if;
  insert into public.moderation_log (admin_id, action, target, note) values (p_admin, 'report_' || p_resolution, 'report:' || p_report, p_note);
end $$;

-- Students can read their own reports, but not which admin handled them.
revoke select on public.reports from authenticated;
grant select (id, target_id, kind, message, comment_id, status, created_at, resolved_at, resolution_note)
  on public.reports to authenticated;
