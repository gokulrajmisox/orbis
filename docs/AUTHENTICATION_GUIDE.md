# Authentication and authorization • Phase 4

Phase 4 supersedes Phase 3's proposed OIDC redirects with explicitly requested local password verification. No registration, password reset, role management or identity provider integration. No frontend login changes.

## Local workflow

After [database setup](DATABASE_SETUP.md), open http://localhost:8000/docs in development. Synthetic logins fixture1@example.invalid (analyst) and fixture2@example.invalid (viewer) belong to different synthetic workspaces. Use the locally generated SEED_PASSWORD privately. Do not share credentials, token values, screenshots or example requests with populated secrets.

|Route|Authorization and result|
|---|---|
|GET /health|Public process check, 200|
|GET /ready|Public bounded dependency check, 200 or sanitized 503|
|POST /api/v1/auth/login|Allowed Origin, JSON email, password, optional workspaceId. 200 sets cookie and returns csrfToken. Invalid credentials or inactive membership 401|
|GET /api/v1/me|Member profile, role, permissions, current workspace, active choices and csrfToken|
|GET /api/v1/workspaces|Active memberships as items with id and name|
|GET /api/v1/me/preferences|Own display and notification options with version|
|PATCH /api/v1/me/preferences|Member, Origin and CSRF. Send version plus at least one of motion, dateFormat, collapsed, high, completion. 200 or stale 409|
|POST /api/v1/auth/logout|Allowed Origin, valid CSRF for live session, revoke and clear cookie. 204 also for absent/expired session|

Use browser credentials include, same site host localhost for API and frontend. Do not mix 127.0.0.1 and localhost as cookie sites. Writes require exact configured Origin, or local Swagger origin http://localhost:8000 in development. Send X-CSRF-Token from login or /me on authenticated writes. Keep it in memory only. Change workspace by logging out and logging in with an active workspaceId. Without selection the first active membership by ID is used. The login audit records workspace establishment. No separate switch mutation yet.

Cookie path /, HttpOnly, SameSite=Lax, Secure and __Host- prefix when HTTPS configured. Absolute lifetime eight hours, idle expiry 30 minutes with minute-granularity touches. Server stores HMAC digests of random 256-bit tokens and session-bound CSRF values. Passwords use Argon2id 19 MiB, two iterations and parallelism one per [OWASP baseline](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Unknown accounts exercise a dummy hash. Origin, throttling and validation precede account use. Login cap ten/min/IP, general cap 120/min/IP per process. Distributed deployments need shared ingress limits.

## Trust boundaries

All four roles may read their own identity and edit personal preferences. Analyst and admin have future write/export permissions, reviewers and analysts can review, admins can manage policy. No financial operation is currently routed. Role claims in bodies are rejected. Membership is resolved at login and on every authenticated operation. Restricted SECURITY DEFINER lookups bootstrap identity, then transaction-local workspace, member and token digest gate scoped queries. Only the server is trusted to issue sessions after verification. Never give the DB role to browsers. Session locks serialize logout and writes. Login, logout, preference updates and authenticated CSRF denials create append-only workspace events. Pre-auth failures and origin denials produce restricted structured logs without identity or body. Do not log headers, raw URLs or errors.

Invalid body 400, absent credentials 401, denied 403, unknown route 404, conflict 409, excessive body 413, media 415, throttled 429, internal failure 500 or unavailable 503. Error envelope contains code, message and requestId. OpenAPI is generated at /docs/json in development. Production does not serve Swagger. The isolated Neon suite and live development authentication checks passed.
