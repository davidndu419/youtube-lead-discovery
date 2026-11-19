# Migration convention

Migration files use the Supabase timestamp convention:

`YYYYMMDDHHMMSS_short_snake_case_description.sql`

Rules:

1. Never edit or squash a migration that has reached a shared environment.
2. Add constraints, indexes, grants and RLS policies in the same reviewed phase as the table or behavior they protect.
3. Default to no browser grants and enable RLS before exposing workspace-owned data.
4. Use forward repair migrations in production; record rollback/recovery guidance in the phase notes.
5. Keep seed data non-sensitive and deterministic.
6. Target Supabase Cloud DEV explicitly for integration work; database CLI commands must use
   `--remote=<verified-project-ref>` and must not rely on a local runtime or implicit target.

Phase 0 deliberately contains no product tables or business migrations. Phase 1 owns the approved baseline schema.
