# Edge Functions

Edge Functions are organized by bounded service. Shared authentication context, validation, structured errors, correlation IDs, CORS and redacting logs belong in `_shared/`.

Phase 0 includes only a dependency-free health function and shared foundations. Authentication, workspace behavior and all external-provider integrations belong to later phases.

Functions must never expose service-role credentials or provider secrets to browser responses or logs. Each future function documents its authorization, request/response contract, idempotency behavior and error categories.
