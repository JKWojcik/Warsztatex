<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Minimalna instrumentacja błędów i czasu (F-02)

- **Plan**: context/changes/observability-baseline/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-14
- **Verdict**: REJECTED
- **Findings**: 1 critical, 3 warnings, 5 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | PASS |
| Safety & Quality | FAIL |
| Architecture | PASS |
| Pattern Consistency | WARNING |
| Success Criteria | PASS |

## Findings

### F1 — Test file is a public production route and ships Vitest into the Worker

- **Severity**: ❌ CRITICAL
- **Impact**: 🔬 HIGH — architectural stakes; think carefully before deciding
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/auth/auth-routes.test.ts:1; dist/server/entry.mjs:10924
- **Detail**: Astro treats every `.ts` file under `src/pages` as an endpoint. The production build registers `/api/auth/auth-routes.test` and a `auth-routes_DjDVNT8w.mjs` chunk of 593,138 bytes, importing Vitest internals. This is already deployed in `07a20ce`. An unauthenticated request can lazily import the test harness, increase CPU/log volume, and expose test/source code. Middleware also calls Supabase `getUser()` before the route runs.
- **Fix**: Move the test to `src/lib/auth-routes.test.ts` (or an Astro-ignored `_`-prefixed path), update relative imports to `@/pages/api/auth/*`, and add a CI guard after build that fails when `dist/server/entry.mjs` registers any `.test` route. Redeploy after the fix.
  - Strength: Removes the route and the 593 KB test bundle from the Worker while keeping the tests in `src/**/*.test.ts`.
  - Tradeoff: One file move and import updates; CI gains one grep guard.
  - Confidence: HIGH — the build manifest proves the route and chunk.
  - Blind spot: None significant.
- **Decision**: FIXED — moved to `src/lib/auth-routes.test.ts`, CI guard added; build now has 0 `.test` routes and no auth-routes chunk.

### F2 — Redaction is key-name-only; error messages and token-like keys can leak PII/secrets

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/lib/observability.ts:23-34,122-146; src/lib/observability.test.ts:104-113; src/pages/api/auth/auth-routes.test.ts:148-155
- **Detail**: `sanitizeFields` drops exact key names only, and `serializeError` logs `errorMessage` verbatim (capped at 512 chars). Future PostgREST/AI errors can contain values, e.g. `Key (email)=(user@example.com) already exists` or provider tokens. Keys such as `accessToken`, `refreshToken`, `x-api-key` and `session` do not match the current denylist. Tests currently lock in verbatim error messages, so they stay green on a value-level leak.
- **Fix A ⭐ Recommended**: Normalize keys before matching (strip `-`/`_`, substring checks for token/password/secret/email/cookie/authorization) and redact email/JWT/`Bearer`/high-entropy patterns inside string values; add a test where `error.message` contains `user@example.com`.
  - Strength: Closes the PII/secrets class before the DB, AI and speech-to-text slices add richer error messages.
  - Tradeoff: More redaction code and possible over-redaction of useful diagnostics.
  - Confidence: HIGH — the current exact-key gap is demonstrated by the denylist and tests.
  - Blind spot: No exhaustive PII pattern; keep the denylist and document the limits.
- **Fix B**: Keep the exact-key denylist, restrict logging to current auth errors, and revisit before DB/AI error logging.
  - Strength: Minimal change now; no risk of over-redaction.
  - Tradeoff: The leak class remains open for the next slices.
  - Confidence: MEDIUM — depends on strict caller discipline.
  - Blind spot: Future callers may spread provider errors.
- **Decision**: FIXED — keys normalized; emails, JWTs and Bearer tokens redacted in strings; tests added (33 passing).

### F3 — 500 re-render can redirect to signin on a protected route

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Reliability
- **Location**: src/middleware.ts:77-81
- **Detail**: Astro re-runs middleware when rendering `500.astro`. On the second pass the original path is still protected; if the repeated `getUser()` returns null (expired/transient auth), middleware returns `302 /auth/signin` instead of rendering the 500 page. That masks the error page and its request ID. The duplicate log entry is accepted by the plan; the redirect is not.
- **Fix**: Set a flag on `locals` in the catch block and skip the protected-route redirect when the error page is being rendered; add a middleware test for this path.
- **Decision**: FIXED — `locals.requestFailed` set in catch and checked before the protected-route redirect.

### F4 — Failure logs lose `cfRay` and `userId`

- **Severity**: ⚠️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Reliability
- **Location**: src/middleware.ts:59-75,82-84
- **Detail**: The logger is created only after `createClient`/`getUser()`. If either throws, the catch fallback has only `requestId`; exactly the unexpected failures the feature should diagnose lose `cfRay` and any already-known `userId`.
- **Fix**: Build the catch fallback with `cf-ray` and the current `locals.user?.id`, or extend `getRequestLogger` to accept those fields.
- **Decision**: FIXED — catch now builds the fallback with `requestId`, `cfRay` and `userId`.

### F5 — Caller fields can overwrite the log envelope

- **Severity**: ⚠️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/observability.ts:70-76
- **Detail**: `...sanitizeFields(fields)` is spread last over `ts`, `level`, `event`, `requestId`, `cfRay` and `userId`. A future caller using `...data` could rewrite severity, event or request ID. No current caller does this.
- **Fix**: Merge caller fields first and envelope fields last, or strip reserved keys; add a test.
- **Decision**: FIXED — caller fields are spread before the envelope; regression test added (34 passing).

### F6 — Tests do not protect core middleware and response-clone behavior

- **Severity**: ⚠️ OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Success Criteria
- **Location**: src/pages/api/auth/auth-routes.test.ts:100; src/lib/observability.test.ts:198-233; scripts/smoke.mjs:47-56
- **Detail**: No test imports `src/middleware.ts`; protected redirects, rethrow-to-500 and double-run idempotency are covered only by smoke, which asserts headers on `/` alone. Auth failure tests assert `Location` but not status 302, so a 200-with-Location regression would pass. `finalizeResponse` rebuilds every response but no test asserts multiple `Set-Cookie` values survive the clone.
- **Fix**: Add a middleware unit test with a fake context; assert 302 in auth failure tests; add a `Set-Cookie`/`getSetCookie()` case for `finalizeResponse`.
- **Decision**: FIXED — middleware test added (redirect, error rethrow, requestFailed, Set-Cookie), 302 assertions added; 39 tests passing.

### F7 — 500 page overwrites `Server-Timing` instead of preserving other metrics

- **Severity**: ⚠️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/pages/500.astro:11-13
- **Detail**: The error page hard-sets `app;dur=...`; `finalizeResponse` preserves non-`app` metrics, but the page's direct set would drop any existing metric before middleware runs. Current error renders start empty, so impact is low.
- **Fix**: Reuse a shared merge helper or read the existing header and append before setting.
- **Decision**: FIXED — 500 page now appends `app;dur` to any existing `Server-Timing` value.

### F8 — Smoke header assertion is stricter than the timing contract

- **Severity**: ⚠️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: scripts/smoke.mjs:42-43,83-85
- **Detail**: `SERVER_TIMING_PATTERN` is anchored at `^app;dur=`; `finalizeResponse` preserves other metrics and appends `app`, so a future metric before `app` would fail smoke although behavior is correct. Only the home step asserts headers, not the redirect path.
- **Fix**: Match `app;dur=\d+(?:\.\d+)?` anywhere (or parse entries) and assert headers on the dashboard redirect step.
- **Decision**: FIXED — smoke now matches the metric anywhere and asserts observability headers on the dashboard redirect; 8/8 passed.

### F9 — Plan text still describes append-only `Server-Timing`

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/changes/observability-baseline/plan.md:57,85,91-98
- **Detail**: The implementation intentionally replaces an existing `app` metric to avoid duplicates from the 500 page and middleware; the plan's Critical Implementation Details, contract and snippet still say append. README documents the replacement, so the source of truth is inconsistent.
- **Fix**: Update the plan text and snippet to say “preserve other metrics, replace `app`”, matching `src/lib/observability.ts:163-171`.
- **Decision**: FIXED — plan contract, Critical Details and snippet now describe replacing the `app` metric while preserving others.

## Post-triage verification

- All findings F1-F9 have decisions recorded above; F1-F9 fixed.
- Gates after fixes: 
pm test 39/39, 
pm run lint, 
px astro check, 
pm run build, 
pm run smoke 8/8.
- Build guard: 0 .test routes in dist/server/entry.mjs; no uth-routes chunk.
- Production still runs the pre-fix  7a20ce until the fix commit is pushed and deployed.

