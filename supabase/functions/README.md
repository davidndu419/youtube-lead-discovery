# Edge Functions

Edge Functions are organized by bounded service. Shared authentication context, validation, structured errors, correlation IDs, CORS and redacting logs belong in `_shared/`.

The `youtube` function implements Phase 2a read-only connection and verification. Its POST API validates Supabase Auth and workspace authorization. Its GET callback is public and guarded by single-use state and PKCE. The Data API transport lives in `_shared/youtube/gateway.ts`. Deployment configuration and smoke steps are in the repository README.

Functions must never expose service-role credentials or provider secrets to browser responses or logs. Each future function documents its authorization, request/response contract, idempotency behavior and error categories.
