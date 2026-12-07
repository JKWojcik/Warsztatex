# Repository Guidelines

Warsztatex is an Astro 7 SSR app (React 19 islands, Tailwind 4, Supabase auth) for a car workshop's service history. Only authentication is implemented; clients, vehicles, services, AI search and speech-to-text are still planned. Read `@README.md` for setup/deploy and `@context/foundation/prd.md` for scope.

## Critical rules

- `createClient()` in `src/lib/supabase.ts` returns `null` when `SUPABASE_URL`/`SUPABASE_KEY` are unset. Handle that branch; never call `.auth` on a possibly-null client.
- Those variables are server-only secrets (`astro:env/server`, declared in `astro.config.mjs`). Never import them into client components; the app must still render its "Supabase not configured" banner and redirect protected routes.
- Every new table needs RLS policies scoped to `auth.uid()`: the PRD forbids cross-account access. Put migrations in `supabase/migrations/` as `YYYYMMDDHHmmss_description.sql`. Do not run `supabase init`; `supabase/config.toml` already exists.
- No test runner, zod or validation library is installed. Add a dependency before using one; there is no `npm test`.
- Before `npx wrangler deploy`, check the Worker name in `wrangler.jsonc`: it still says `10x-astro-starter`, so a deploy targets that Worker, not a Warsztatex-named one.

## Commands

- `npm run dev` — dev server at `http://localhost:4321` (Node 26 from `.nvmrc`).
- `npx astro sync && npm run lint && npx astro check` — CI order; generated types first, then type-aware ESLint, then typecheck (`astro check` has no npm script).
- `npm run build` / `npm run preview` — SSR build and local production preview.
- `npm run smoke` — dependency-free auth-flow test; needs a running server (`BASE_URL`, default `http://localhost:4321`) and Supabase with email confirmation off.
- `npm run lint:fix` / `npm run format` — auto-fix; pre-commit runs lint-staged (`eslint --fix`, `prettier --write`).

## Architecture and style

- Prefer `.astro`; add a React island with `client:load` only where it renders interaction.
- `src/middleware.ts` resolves `Astro.locals.user` on every request. Add new protected prefixes to `PROTECTED_ROUTES`; the type lives in `src/env.d.ts`.
- API routes under `src/pages/api/` export uppercase methods, parse `formData()` and redirect with `?error=`; copy `src/pages/api/auth/signin.ts`.
- Use the `@/*` alias for `src/*`. Tailwind 4 runs via the Vite plugin with no Tailwind config. shadcn/ui uses the "new-york" style in `src/components/ui`; merge classes with `cn()` from `@/lib/utils`.
- Any new dependency used in SSR must be exercised through `npm run build` and `npm run preview` on the route that uses it; dev mode alone is not proof it bundles for the Worker. A dependency importing `node:*` outside `nodejs_compat` coverage, or shipping native binaries, does not go in without a workaround documented in this file.

## CI and git

- Pipeline: `@.github/workflows/ci.yml` (pushes and PRs to `master`).
- There is no deploy job: run `npm run build` then `npx wrangler deploy`.
- Commits use Conventional Commits (`feat:`, `docs(context):`, `chore:`); PRs target `master`.
