begin;

create or replace function private.protect_workspace_owners()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'UPDATE' and (new.workspace_id, new.user_id) is distinct from (old.workspace_id, old.user_id) then
    raise exception using errcode = '22023', message = 'Workspace membership identity cannot be changed';
  end if;

  if current_setting('request.jwt.claim.role', true) = 'service_role'
    or session_user in ('supabase_auth_admin', 'postgres') then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    if not exists (
      select 1
      from public.workspace_members wm
      where wm.workspace_id = old.workspace_id
        and wm.role = 'owner'
        and wm.id <> old.id
    ) then
      raise exception using errcode = '23514', message = 'A workspace must retain at least one owner';
    end if;
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create or replace function private.audit_workspace_member_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_row public.workspace_members;
  v_action text;
  v_actor_user_id uuid;
begin
  v_row := case when tg_op = 'DELETE' then old else new end;
  v_action := case
    when tg_op = 'INSERT' then 'workspace_member.created'
    when tg_op = 'DELETE' then 'workspace_member.removed'
    else 'workspace_member.role_changed'
  end;
  v_actor_user_id := case
    when session_user = 'supabase_auth_admin' then null
    else coalesce(auth.uid(), v_row.user_id)
  end;

  if tg_op <> 'UPDATE' or new.role is distinct from old.role then
    insert into public.audit_logs (
      workspace_id,
      actor_user_id,
      action,
      target_type,
      target_id,
      metadata
    )
    values (
      v_row.workspace_id,
      v_actor_user_id,
      v_action,
      'workspace_member',
      v_row.id,
      jsonb_build_object(
        'user_id', v_row.user_id,
        'previous_role', case when tg_op = 'INSERT' then null else old.role end,
        'role', case when tg_op = 'DELETE' then null else new.role end
      )
    );
  end if;

  return v_row;
end;
$$;

commit;
