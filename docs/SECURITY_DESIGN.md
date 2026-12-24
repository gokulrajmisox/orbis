# Security design • before real financial use

Proposed controls. Deployment and data governance require Flowgrid approval. Synthetic fixtures only, including demos, logs, CI, browser captures and restoration exercises.

## Identity and access

Use approved OIDC authorization code with PKCE, single-use state and nonce bound to short-lived secure login cookie, exact redirect allowlist, issuer/audience/signature/expiry validation through maintained library. No local passwords or open registration. Provision issuer+subject and memberships separately. Identity provider receives no financial payload. Fail closed if unavailable. Secure random 256-bit opaque session token, digest only in DB, __Host- cookie Secure HttpOnly SameSite=Lax Path=/, no Domain. Rotate on login, privilege or workspace change. Proposed 30 min idle and 8 h absolute TTL. Revoke on logout or deactivation. GET /me supplies a session-bound CSRF token derived with server secret, verify stored digest and Origin on writes including multipart. Strict same-origin CORS. Callback uses state, never accept arbitrary return URLs.

|Grant|Viewer|Reviewer|Analyst|Admin|
|---|---|---|---|---|
|M view scoped data, notes, own alerts/preferences|yes|yes|yes|yes|
|R review and append|no|yes|yes|yes|
|W ingest and run|no|no|yes|yes|
|X export|no|no|yes|yes|
|A policy, audit|no|no|no|yes|

Resolve session through restricted bootstrap lookup returning only principal and active memberships. Runtime role cannot bypass RLS or own tables. Set transaction-local workspace and member context on same pooled connection before every query including reads. Policies deny missing scope, require matching workspace on USING and WITH CHECK, recipient checks on personal data. Scope global user and workspace lookups to authenticated membership. Separate narrowly privileged dispatcher to claim jobs, scoped worker transactions thereafter. Never trust workspace IDs from payloads. Return 404 for foreign objects. Reauthorize streaming exports and jobs at start. Clear caches on logout/switch.

## Abuse and disclosure controls

- TLS at edge, HSTS in production, private database network, verified database TLS. CSP limited to required assets and approved identity flow, test WebGL and generated styles. No-store for authenticated responses. Do not cache financial routes in a service worker.
- Initial limits: login 10/min/IP, reads 120/min/member, uploads 5/min/member, runs 3/min/workspace, exports 5/min/member. Edge quotas plus durable active-job constraint. 429 and Retry-After. Trust forwarding headers only from known proxy.
- [Ingestion](FILE_INGESTION.md) limits at proxy and application. Restrict object store by environment and workspace, random keys, encryption, quarantine and local scanning, no execution or public URLs. Reject traversal, decompression bombs and formula evaluation. Never transmit statements to external AI.
- Parameterized Prisma and bound SQL only. Allowlist sort identifiers, validate IDs, escape wildcard search, cap query duration. Render plain text, no trusted HTML from uploads. Never compile user-supplied schemas.
- Generate authorized CSV server-side from a pinned snapshot. Quote and double embedded quotes, neutralize text starting with spreadsheet operators (= + - @ and full-width equivalents) after whitespace/control normalization, including tab/CR/LF. Prefix dangerous text with apostrophe inside quoted field, replace control characters, keep validated numeric columns typed separately. Sanitize filenames and use attachment/nosniff. Test supported spreadsheet viewers including re-save, warn that CSV consumers may remove escapes. Disable export for unsupported consumers if protection fails.
- Audit imports, confirmation, runs, rules, reviews, notes, export start/completion or interruption, access denials and session changes. Record actor, action, target, time, scope, outcome, correlation and counts. No raw files, notes, account numbers, cookie values, OAuth codes, credentials or sensitive query strings in logs. Restrict audit reads, prohibit edits. Pre-auth failures go to separate redacted operational logs.
- Validate required environment configuration at boot. Separate local synthetic credentials, CI and production identities, storage and DBs. Secret manager with rotation, least privilege and separate migration role. Never commit credentials or put secrets in VITE variables. Restrict Swagger UI to development or authenticated internal access.
- Proposed encrypted daily backups plus WAL archiving, versioned private objects and separately recoverable keys. Target RPO 15 min, RTO 4 h pending approval. Quarterly isolated restore: verify checksums, row counts, allocation totals, object links, RLS and session invalidation. Apply retention holds to replicas and backups and record actual recovery times.

Reference guidance: [OWASP sessions](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [uploads](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) and [CSV injection](https://owasp.org/www-community/attacks/CSV_Injection).
