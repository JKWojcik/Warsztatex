---
bootstrapped_at: 2026-12-07T14:49:40Z
starter_id: 10x-astro-starter
starter_name: 10x Astro Starter (Astro + Supabase + Cloudflare)
project_name: warsztatex
language_family: js
package_manager: npm
cwd_strategy: git-clone
bootstrapper_confidence: first-class
phase_3_status: ok
audit_command: npm audit --json
---

## Hand-off

```yaml
starter_id: 10x-astro-starter
package_manager: npm
project_name: warsztatex
hints:
  language_family: js
  team_size: solo
  deployment_target: cloudflare-pages
  ci_provider: github-actions
  ci_default_flow: auto-deploy-on-merge
  bootstrapper_confidence: first-class
  path_taken: standard
  quality_override: false
  self_check_answers: null
  has_auth: true
  has_payments: false
  has_realtime: false
  has_ai: true
  has_background_jobs: false
```

## Why this stack

Jednoosobowy projekt web-app o średniej skali i 4-tygodniowym MVP z auth i AI w zakresie. Rekomendowany domyślny starter dla `(web-app, js)` to 10x Astro Starter: Astro + React + TypeScript + Supabase (PostgreSQL, auth, storage) + Cloudflare Pages. Daje gotowe konto i logowanie, bazę oraz edge deploy od pierwszego dnia, przechodzi wszystkie cztery bramki agent-friendly i ma first-class scaffolding — zarejestrowany, poprawny CLI, choć nieprzetestowany end-to-end. Integracja AI nie jest częścią startera i nie ma w zestawie startera z AI pierwszorzędnie, więc dodajemy ją ręcznie: wywołania LLM z API route/Workera, a speech-to-text po polsku przez Web Speech API albo Whisper. Deployment na Cloudflare Pages, CI na GitHub Actions z auto-deployem po merge do main.

## Pre-scaffold verification

| Signal      | Value                                                        | Severity | Notes                                                    |
| ----------- | ------------------------------------------------------------ | -------- | -------------------------------------------------------- |
| npm package | not run                                                      | —        | cmd_template starts with `git clone`; no npm CLI package |
| GitHub repo | przeprogramowani/10x-astro-starter last pushed 2026-10-29     | fresh    | from card.docs_url                                       |

## Scaffold log

**Resolved invocation**: `git clone https://github.com/przeprogramowani/10x-astro-starter .bootstrap-scaffold && cd .bootstrap-scaffold && npm install`
**Strategy**: git-clone
**Exit code**: 0
**Files moved**: 21 top-level entries — 51 files outside `node_modules` plus `node_modules/` (31,208 files); cloned `.git/` deleted before move-up
**Conflicts (.scaffold siblings)**: `AGENTS.md.scaffold` (existing user `AGENTS.md` won; scaffold copy is a symlink to `CLAUDE.md`)
**.gitignore handling**: moved silently (absent in cwd)
**.bootstrap-scaffold cleanup**: deleted

CLI notes: `npm install` added 635 packages, audited 636; warned that 2 packages (esbuild, workerd) have install scripts not yet covered by allowScripts.

## Post-scaffold audit

**Tool**: npm audit --json
**Summary**: 1 CRITICAL, 4 HIGH, 10 MODERATE, 0 LOW
**Direct vs transitive**: 0/1/3/0 direct of total 1/4/10/0

#### CRITICAL findings

- **cross-spawn** 7.0.6 (transitive)
  - GHSA-ghv9-86vm-4v8m — command injection on Windows when spawning batch files
  - GHSA-m6qr-m48x-3xhh — argument injection on Windows via backslashes before a double quote
  - GHSA-w3gc-668g-rf8f — command injection on Windows when the command is not a plain program name or path
  - Vulnerable range: 7.0.0 – 7.1.0; fix available: true

#### HIGH findings

- **wrangler** 4.156.0 (direct) — via miniflare; vulnerable range 3.108.0 – 4.170.0 (and <=0.0.0-kickoff-demo); fix available: true
- **@cloudflare/vite-plugin** 1.66.0 (transitive) — via miniflare, wrangler, ws; fix available: true
- **miniflare** 5.20261023.1-beta (transitive) — via ws; fix available: true
- **ws** 8.22.0 (transitive) — GHSA-37g9-w4hg-h9qr — memory exhaustion DoS via unbounded automatic pong responses; vulnerable range 8.0.0 – 8.22.2; fix available: true

#### MODERATE findings

- **astro** 7.4.4 (direct)
  - GHSA-mh32-jxcr-mh9f — XSS via attribute injection in dynamic tag names
  - GHSA-r3h5-4585-7x3w — image endpoint in @astrojs/node can read files from a case-variant sibling of the output directory on case-sensitive filesystems
  - Vulnerable range: <=7.4.6; fix available: true
- **eslint** 10.13.0 (direct) — via minimatch; vulnerable range 10.0.0-alpha.0 – 10.14.0; fix available: true
- **typescript-eslint** 8.72.1 (direct) — via @typescript-eslint/eslint-plugin, parser, typescript-estree, utils; vulnerable range <=8.72.2; fix available: true
- **minimatch** 10.2.6 (transitive)
  - GHSA-g3hv-75wg-m249 — potential denial of service via globparts amplification
  - GHSA-c859-jr93-m5j4 — `minimatch.escape()` output matches more or less than the literal input
  - Vulnerable range: 7.0.0 – 11.0.7; fix available: true
- **@eslint/config-array** 0.23.5 (transitive) — via minimatch; vulnerable range 0.23.0 – 0.23.5; fix available: true
- **@typescript-eslint/eslint-plugin** 8.72.1 (transitive) — via @typescript-eslint/type-utils, utils; vulnerable range 6.16.0 – 8.72.2; fix available: true
- **@typescript-eslint/parser** 8.72.1 (transitive) — via @typescript-eslint/typescript-estree; vulnerable range 6.16.0 – 8.72.2; fix available: true
- **@typescript-eslint/type-utils** 8.72.1 (transitive) — via @typescript-eslint/typescript-estree, utils; vulnerable range 6.16.0 – 8.72.2; fix available: true
- **@typescript-eslint/typescript-estree** 8.72.1 (transitive) — via minimatch; vulnerable range 6.16.0 – 8.72.2; fix available: true
- **@typescript-eslint/utils** 8.72.1 (transitive) — via @typescript-eslint/typescript-estree; vulnerable range 6.16.0 – 8.72.2; fix available: true

#### LOW / INFO findings

None.

## Hints recorded but not acted on

| Hint                    | Value                  |
| ----------------------- | ---------------------- |
| bootstrapper_confidence | first-class            |
| quality_override        | false                  |
| path_taken              | standard               |
| self_check_answers      | null                   |
| team_size               | solo                   |
| deployment_target       | cloudflare-pages       |
| ci_provider             | github-actions         |
| ci_default_flow         | auto-deploy-on-merge   |
| has_auth                | true                   |
| has_payments            | false                  |
| has_realtime            | false                  |
| has_ai                  | true                   |
| has_background_jobs     | false                  |

## Next steps

Next: a future skill will set up agent context (CLAUDE.md, AGENTS.md). For now, your project is scaffolded and verified — happy hacking.

Useful manual steps in the meantime:
- `git init` (if you have not already) to start your own repo history.
- Review any `.scaffold` siblings the conflict policy created and decide which version of each file to keep.
- Address audit findings per your project's risk tolerance — the full breakdown is in this log.
