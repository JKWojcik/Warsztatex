# AI Code Review CI/CD Workflow — Plan Brief

> Full plan: `context/changes/ci-cd-code-review/plan.md`
> Research: `context/changes/ci-cd-code-review/research.md`

## What & Why

Dodać do Warsztatexu workflow GitHub Actions, który uruchamia istniejący agent AI Code Review (`tools/ai-review`) dla PR-ów do `master` i publikuje komentarz z werdyktem, ocenami i podsumowaniem. To domyka ścieżkę A 10xChampion (pipeline + promptfoo w osobnej zmianie + 3 zrzuty dowodów) i daje repo spójne, bezpieczne narzędzie review z bezpiecznymi logami.

## Starting Point

W repo istnieje `tools/ai-review` (CLI z flagami `--diff-file`/`--json-out`/`--comment-out`, schemat 6 kryteriów, renderer komentarza, testy i fixture) oraz `.github/workflows/ci.yml` z jobami `ci`, `smoke`, `deploy`. Brakuje workflow `ai-review.yml`, hardeningu błędów CLI (obecnie surowy `error.message`), dokumentacji workflow/sekretu w `README.md`/`AGENTS.md` i dowodów 10xChampion.

## Desired End State

PR z tej samej repo do `master` uruchamia job `review`: liczy diff względem `origin/<base>`, instaluje zależności w `tools/ai-review`, wywołuje darmowy model OpenRouter, uploaduje artefakt `ai-review-result` i publikuje komentarz Markdown pod PR-em. `workflow_dispatch` uruchamia review ręcznie (logi tylko z bezpiecznymi metrykami, pełny wynik w artefakcie, bez komentarza). Błędy CLI mają bezpieczne kody bez surowych treści providera. Bramki root/tool przechodzą, a w repo są 3 zrzuty dowodów.

## Key Decisions Made

| Decision           | Choice                                                                               | Why (1 sentence)                                                                                  | Source        |
| ------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- | ------------- |
| Triggery i wejścia | `pull_request` do `master` + `workflow_dispatch` (`base_ref`, `pr_title`, `pr_body`) | Zgodne z wymaganiami i testem PR bez merge                                                        | Research      |
| Źródło narzędzia   | Uruchamiane z gałęzi PR (same-repo)                                                  | Prostsze i zgodne z lekcją; fork PR-y nie dostają sekretów, a autorzy same-repo mają prawa zapisu | Plan          |
| Błędy CLI          | `ReviewError` + zamknięte kody + testy, bez surowego `error.message`                 | Logi workflow mają zawierać tylko bezpieczne metadane                                             | Plan          |
| Wynik i komentarz  | Artefakt `ai-review-result` (7 dni) + `gh pr comment` tylko dla `pull_request`       | `workflow_dispatch` nie ma PR-u; logi nie echoują treści review                                   | Research      |
| Docs               | Minimalny update `README.md` i `AGENTS.md`                                           | Weryfikujący i przyszli agenci potrzebują kompletnego obrazu workflow/sekretu                     | Plan          |
| Poza MVP           | Composite action, etykiety `ai-cr:*`, merge gate, promptfoo w osobnej zmianie        | Opcjonalne w M5L3; komentarz na PR jest wymagany do dowodu                                        | Research      |
| Model i budżet     | `openrouter/free` (auto-router), 1 request/PR, limit 50/dobę, job timeout 15 min     | Darmowy router działa, gdy `z-ai/glm-5.3:free` był rate-limited upstream; ~70 s odpowiedzi        | Research/Plan |
| Pinning akcji      | `checkout`/`setup-node`/`upload-artifact` v4 przypięte do pełnych SHA                | Zgodnie z M5L3:171/372 (brak ruchomych tagów w workflow z sekretem)                               | Plan          |

## Scope

**In scope:** hardening błędów CLI + testy; `.github/workflows/ai-review.yml` z artefaktem i komentarzem; minimalne wpisy w `README.md`/`AGENTS.md`; pełna weryfikacja i 3 zrzuty 10xChampion.

**Out of scope:** composite action, etykiety/merge gate, idempotencja komentarza, retry/fallback modelu, testy `workflow_dispatch` w UI przed merge, zmiany w `ci.yml`/`src/`/`wrangler.jsonc`/deployu/root `package.json`, promptfoo (osobny change `code-review-evals`).

## Architecture / Approach

Job `review` na `ubuntu-latest`: `checkout` (v4, pinned SHA; `fetch-depth: 0`) → `setup-node` (v4, pinned SHA; Node 26, cache npm z `tools/ai-review/package-lock.json`) → `npm ci` w `tools/ai-review` → `git diff origin/$BASE_REF...HEAD` do `$RUNNER_TEMP/pr.diff` → CLI z `PR_TITLE`/`PR_BODY` w env i `--json-out`/`--comment-out` → `upload-artifact` (v4, pinned SHA) → `gh pr comment --body-file` tylko dla `pull_request`. Hardening błędów CLI idzie pierwszy, żeby logi były bezpieczne od dnia 1.

## Phases at a Glance

| Phase                               | What it delivers                                           | Key risk                                                    |
| ----------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------- |
| 1. Hardening błędów CLI + testy     | Bezpieczne kody błędów i testy w `tools/ai-review`         | Zbyt szeroka klasyfikacja może zgubić diagnostykę           |
| 2. Workflow `ai-review.yml`         | Triggery, job, diff, agent, artefakt, komentarz PR         | Błędny checkout/diff lub wyciek treści do logów             |
| 3. Minimalne docs                   | README/AGENTS o workflow, sekrecie i lokalnym uruchomieniu | Rozjazd z faktycznym workflow                               |
| 4. Weryfikacja i dowody 10xChampion | Bramki, testowy PR, logi/komentarz/artefakt, 3 zrzuty      | Brak sekretu w GitHub/konieczność nie mergować testowego PR |

**Prerequisites:** działający `OPENROUTER_API_KEY` w `.env` (dla lokalnych testów), użytkownik dodaje `OPENROUTER_API_KEY` w GitHub Actions Secrets przed fazą 4; zgoda na branch/push/PR (same-repo).
**Estimated effort:** ~1–2 sesje (implementacja + testowy PR i zrzuty ekranu).

## Open Risks & Assumptions

- Workflow na `pull_request` uruchamia kod z gałęzi PR z sekretem i tokenem `pull-requests: write`; ryzyko ograniczone do autorów same-repo z prawem zapisu (świadoma decyzja MVP), forki kończą się fail-closed.
- Darmowy model bywa wolny (~60–65 s na małym diffie) i podlega limitowi 50 requestów/dobę; brak automatycznego fallbacku, błąd providera kończy job.
- `workflow_dispatch` jest widoczny w Actions UI dopiero po merge workflow na `master`; testowy PR zamykamy bez merge, żeby nie wywołać deployu.
- Komentarze nie są idempotentne — każdy przebieg dodaje nowy komentarz; merge gate/etykiety są zaparkowane.
- Zrzuty ekranu wymagają realnego przebiegu na GitHubie i dodatniego sekretu (użytkownik).

## Success Criteria (Summary)

- Job `review` na testowym PR publikuje komentarz LLM i artefakt `ai-review-result`, a logi zawierają tylko bezpieczne metryki (bez diffa/PR/sekretów).
- `npm run verify`, `npm run build`, `npm run check:bundle` oraz testy/typecheck `tools/ai-review` przechodzą; README/AGENTS opisują workflow i sekret.
- W `context/changes/ci-cd-code-review/evidence/` są 3 zrzuty ekranu wymagane do 10xChampion, a testowy PR nie jest mergowany.
