# Edge Functions

Edge Functions are organized by bounded service. Shared authentication context, validation, structured errors, correlation IDs, CORS and redacting logs belong in `_shared/`.

Phase 1 includes the dependency-free health function and `_shared/auth.ts`. The shared authorization context validates bearer sessions, resolves workspace membership/role from the database, checks centralized capabilities and attaches correlation IDs. External-provider integrations remain in later phases.

Functions must never expose service-role credentials or provider secrets to browser responses or logs. Each future function documents its authorization, request/response contract, idempotency behavior and error categories.
