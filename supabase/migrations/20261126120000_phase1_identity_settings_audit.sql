begin;

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  initial_workspace_id uuid not null unique references public.workspaces(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create table public.app_settings (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  ai_mode_default text not null default 'MANUAL' check (ai_mode_default in ('AI', 'MANUAL')),
  ai_primary_provider text,
  ai_fallback_provider text,
  automatic_ai_fallback boolean not null default false,
  translation_enabled boolean not null default false,
  translation_provider text,
  preferred_language text not null default 'en' check (preferred_language ~ '^[a-z]{2,3}(-[A-Z]{2})?$'),
  automatic_translation boolean not null default false,
  default_reply_language text not null default 'ORIGINAL' check (char_length(default_reply_language) between 2 and 20),
  default_publishing_mode text not null default 'MANUAL' check (default_publishing_mode in ('AUTOMATIC', 'APPROVAL_REQUIRED', 'MANUAL')),
  manual_score_threshold integer not null default 60 check (manual_score_threshold between 0 and 100),
  global_auto_publish_enabled boolean not null default false,
  global_publish_pause boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (default_publishing_mode <> 'AUTOMATIC' or global_auto_publish_enabled)
);

comment on column public.app_settings.global_publish_pause is
  'Safe Phase 1 default. Publishing remains unavailable until its approved later phase.';

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete set null,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null check (char_length(action) between 3 and 100),
  target_type text not null check (char_length(target_type) between 1 and 80),
  target_id uuid,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  correlation_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create index workspaces_created_at_idx on public.workspaces (created_at desc);
create index workspace_members_user_workspace_idx on public.workspace_members (user_id, workspace_id);
create index workspace_members_workspace_role_idx on public.workspace_members (workspace_id, role);
create index audit_logs_workspace_created_idx on public.audit_logs (workspace_id, created_at desc);
create index audit_logs_actor_created_idx on public.audit_logs (actor_user_id, created_at desc);
create index audit_logs_correlation_idx on public.audit_logs (correlation_id);

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.updated_at = statement_timestamp();
  return new;
end;
$$;

create trigger workspaces_set_updated_at
before update on public.workspaces
for each row execute function private.set_updated_at();

create trigger user_profiles_set_updated_at
before update on public.user_profiles
for each row execute function private.set_updated_at();

create trigger workspace_members_set_updated_at
before update on public.workspace_members
for each row execute function private.set_updated_at();

create trigger app_settings_set_updated_at
before update on public.app_settings
for each row execute function private.set_updated_at();

create or replace function public.is_workspace_member(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = p_workspace_id
      and wm.user_id = (select auth.uid())
  );
$$;

create or replace function public.workspace_role(p_workspace_id uuid)
returns text
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select wm.role
  from public.workspace_members wm
  where wm.workspace_id = p_workspace_id
    and wm.user_id = (select auth.uid())
  limit 1;
$$;

create or replace function public.has_workspace_capability(
  p_workspace_id uuid,
  p_capability text
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with caller as (
    select wm.role
    from public.workspace_members wm
    where wm.workspace_id = p_workspace_id
      and wm.user_id = (select auth.uid())
  )
  select coalesce(
    case p_capability
      when 'workspace.read' then role in ('owner', 'admin', 'member')
      when 'settings.read' then role in ('owner', 'admin', 'member')
      when 'settings.manage' then role = 'owner'
      when 'audit.read' then role in ('owner', 'admin')
      when 'members.manage' then role = 'owner'
      when 'campaigns.manage' then role in ('owner', 'admin')
      when 'publishing.manage' then role in ('owner', 'admin')
      when 'integrations.manage' then role = 'owner'
      when 'workspace.delete' then role = 'owner'
      else false
    end,
    false
  )
  from caller;
$$;

create or replace function private.bootstrap_user(
  p_user_id uuid,
  p_email text,
  p_display_name text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_workspace_id uuid;
  v_workspace_name text;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 0)
  );

  select up.initial_workspace_id
  into v_workspace_id
  from public.user_profiles up
  where up.user_id = p_user_id;

  if v_workspace_id is not null then
    return v_workspace_id;
  end if;

  v_workspace_name := left(
    coalesce(
      nullif(btrim(p_display_name), ''),
      nullif(split_part(coalesce(p_email, ''), '@', 1), ''),
      'My'
    ) || ' Workspace',
    120
  );

  insert into public.workspaces (name)
  values (v_workspace_name)
  returning id into v_workspace_id;

  insert into public.user_profiles (user_id, initial_workspace_id)
  values (p_user_id, v_workspace_id);

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_workspace_id, p_user_id, 'owner');

  insert into public.app_settings (workspace_id)
  values (v_workspace_id);

  insert into public.audit_logs (
    workspace_id,
    actor_user_id,
    action,
    target_type,
    target_id,
    metadata
  )
  values (
    v_workspace_id,
    p_user_id,
    'workspace.bootstrap_completed',
    'workspace',
    v_workspace_id,
    jsonb_build_object('initial_role', 'owner')
  );

  return v_workspace_id;
end;
$$;

create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
begin
  perform private.bootstrap_user(
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'full_name')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function private.handle_new_auth_user();

create or replace function public.ensure_user_workspace()
returns table (workspace_id uuid, role text)
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_display_name text;
  v_workspace_id uuid;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required';
  end if;

  select
    au.email,
    coalesce(au.raw_user_meta_data ->> 'display_name', au.raw_user_meta_data ->> 'full_name')
  into v_email, v_display_name
  from auth.users au
  where au.id = v_user_id;

  if not found then
    raise exception using errcode = '28000', message = 'Authenticated user could not be resolved';
  end if;

  v_workspace_id := private.bootstrap_user(v_user_id, v_email, v_display_name);

  return query
  select wm.workspace_id, wm.role
  from public.workspace_members wm
  where wm.workspace_id = v_workspace_id
    and wm.user_id = v_user_id;
end;
$$;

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

  if current_setting('request.jwt.claim.role', true) = 'service_role' then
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

create trigger workspace_members_protect_owners
before update or delete on public.workspace_members
for each row execute function private.protect_workspace_owners();

create or replace function private.audit_workspace_member_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_row public.workspace_members;
  v_action text;
begin
  v_row := case when tg_op = 'DELETE' then old else new end;
  v_action := case
    when tg_op = 'INSERT' then 'workspace_member.created'
    when tg_op = 'DELETE' then 'workspace_member.removed'
    else 'workspace_member.role_changed'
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
      coalesce(auth.uid(), v_row.user_id),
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

create trigger workspace_members_audit
after insert or update or delete on public.workspace_members
for each row execute function private.audit_workspace_member_change();

create or replace function private.audit_settings_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.audit_logs (
    workspace_id,
    actor_user_id,
    action,
    target_type,
    target_id,
    metadata
  )
  values (
    new.workspace_id,
    auth.uid(),
    'workspace.settings_changed',
    'app_settings',
    new.workspace_id,
    jsonb_build_object(
      'changed_fields', array(
        select key
        from jsonb_each(to_jsonb(new) - array['created_at', 'updated_at'])
        where value is distinct from (to_jsonb(old) - array['created_at', 'updated_at']) -> key
      )
    )
  );
  return new;
end;
$$;

create trigger app_settings_audit
after update on public.app_settings
for each row execute function private.audit_settings_change();

create or replace function public.set_workspace_member_role(
  p_workspace_id uuid,
  p_member_user_id uuid,
  p_role text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.has_workspace_capability(p_workspace_id, 'members.manage') then
    raise exception using errcode = '42501', message = 'Workspace owner capability required';
  end if;

  if p_role not in ('owner', 'admin', 'member') then
    raise exception using errcode = '22023', message = 'Invalid workspace role';
  end if;

  update public.workspace_members
  set role = p_role
  where workspace_id = p_workspace_id
    and user_id = p_member_user_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'Workspace member not found';
  end if;
end;
$$;

create or replace function public.log_auth_event(p_action text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid := auth.uid();
  v_workspace_id uuid;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required';
  end if;

  if p_action not in (
    'auth.sign_in',
    'auth.sign_out',
    'auth.password_recovery_requested',
    'auth.password_updated'
  ) then
    raise exception using errcode = '22023', message = 'Unsupported authentication event';
  end if;

  select up.initial_workspace_id
  into v_workspace_id
  from public.user_profiles up
  where up.user_id = v_user_id;

  insert into public.audit_logs (
    workspace_id,
    actor_user_id,
    action,
    target_type,
    target_id
  )
  values (v_workspace_id, v_user_id, p_action, 'user', v_user_id);
end;
$$;

create or replace function private.reject_immutable_change()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  raise exception using errcode = '55000', message = format('%I is append-only', tg_table_name);
end;
$$;

create trigger audit_logs_immutable
before update or delete on public.audit_logs
for each row execute function private.reject_immutable_change();

commit;
