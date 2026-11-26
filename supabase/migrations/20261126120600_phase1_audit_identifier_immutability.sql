begin;

alter table public.audit_logs
drop constraint audit_logs_workspace_id_fkey;

alter table public.audit_logs
drop constraint audit_logs_actor_user_id_fkey;

comment on column public.audit_logs.workspace_id is
  'Immutable historical workspace identifier. Deliberately not a foreign key so deletion cannot rewrite audit history.';

comment on column public.audit_logs.actor_user_id is
  'Immutable historical actor identifier. Deliberately not a foreign key so Auth deletion cannot rewrite audit history.';

commit;
