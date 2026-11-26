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

  if auth.role() = 'service_role'
    or current_setting('request.jwt.claim.role', true) = 'service_role'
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

commit;
