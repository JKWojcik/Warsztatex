# Promptfoo Evaluations for the AI Code Review Agent — Plan Brief

> Full plan: `context/changes/code-review-evals/plan.md`
> Requirements: `context/changes/code-review-evals/requirements.md`
> Research: `context/changes/code-review-evals/research.md`

## What & Why

Dodać do `tools/ai-review` ewaluacje promptfoo (M5L3 Zad. 3) jako lokalną bramkę regresji przed zmianą promptu/kryteriów: ten sam `reviewDiff` (`REVIEWER_PROMPT` + `ReviewResult`) na 3 darmowych modelach i 3 tych samych diffach, z asercjami `is-json`, polskim `llm-rubric` i `javascript` (F2) oraz czytelną macierzą pass/fail + koszt + czas.

## Starting Point

`tools/ai-review` ma działający agent, schemat 6 kryteriów, bezpieczne kody błędów i 18 testów, ale brakuje `evals/`, skryptu `eval` i zależności promptfoo; `CRITERIA.md:78` wskazuje nieistniejące `npm run eval`, a README/AGENTS nie opisują ewaluacji. W repo nie ma zmian poza `context/changes/code-review-evals/` (requirements + research).

## Desired End State

`npm --prefix tools/ai-review run eval` uruchamia promptfoo 0.128.0 na 3 darmowych modelach × 3 fixturach (15 requestów), drukuje macierz pass/fail + koszt + czas i odrzuca niepoprawne odpowiedzi przez asercje (F2 w `javascript`). Wyniki z odpowiedziami zostają w ignorowanym `.promptfoo/`, repo dostaje sanityzowany `evals/BASELINE.md`, a CRITERIA/README/AGENTS opisują komendę i bramkę.

## Key Decisions Made

| Decision      | Choice                                                                                                                              | Why (1 sentence)                                                                                                          | Source            |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Modele        | 3 darmowe: `nvidia/nemotron-3.5-super-vl:free`, `nvidia/nemotron-3.5-lightning:free`, `nvidia/nemotron-3-ultra-550b-a55b:free`      | Po sondach 2026-12-18: `openrouter/free` timeout, a GLM/Liquid zwróciły 429; Nvidia przeszły probe z kosztem $0           | Requirements      |
| Grader rubric | `openrouter:nvidia/nemotron-3.5-super-vl:free` + `max_tokens: 4096`, `temperature: 0`, strict `json_schema` `{reason, pass, score}` | `openrouter/free` zwracał nieparsowalny JSON, a `ultra` nie wspiera structured outputs; super-vl wymusza klucze promptfoo | Requirements      |
| Fixtury       | `pii-logging.diff` (fail), `clean-helper.diff` (pass), `jsx-xss.diff` (fail, `{{`)                                                  | Pokrycie PII/null-check, false-positive i regresji templatingu                                                            | Plan              |
| Asercje       | `is-json` + polski `llm-rubric` na 2 fail + `javascript` na kontrakt F2 i progi                                                     | Wymagania M5L3 i F2 z poprzedniego change                                                                                 | Requirements      |
| Provider      | custom TS `review-provider.ts` wołający `reviewDiff`                                                                                | Jedno źródło promptu/schematu; koszt/czas/tokeny trafiają do promptfoo                                                    | Research          |
| Runner        | `tsx evals/run-eval.ts`: `.env`, `PROMPTFOO_DISABLE_TEMPLATING=true`, `--no-cache --no-write --output`                              | Działa na Windows/Linux; macierz w konsoli bez surowych odpowiedzi                                                        | Plan              |
| Wyniki        | ignorowane `evals/.promptfoo/results.json` + sanityzowany `evals/BASELINE.md`                                                       | Brak odpowiedzi modeli i sekretów w repo                                                                                  | Requirements/Plan |
| Zakres        | tylko `tools/ai-review` + docs; zero zmian app/root/workflows/deploy                                                                | Twarde ograniczenia zadania                                                                                               | Requirements      |
| Release       | impl-review → 1 commit → `/10x-archive` → 1 push → obserwacja `ci`/`smoke`/`deploy` (ze zgodą)                                      | Zgodne z lessons.md i poleceniem użytkownika                                                                              | Plan              |

## Scope

**In scope:** devDependency promptfoo w `tools/ai-review`, custom provider, runner, config promptfoo + 3 fixtury + asercje, testy helpera, sondy i baseline, dokumentacja CRITERIA/README/AGENTS, review/commit/archiwizacja/push i obserwacja deployu (po zgodzie).

**Out of scope:** zmiany agenta/promptu/schematu w `tools/ai-review/src/*`, app `src/`, root `package.json`/lockfile, `ci.yml`/`ai-review.yml`, `wrangler.jsonc`, deploy, CI dla eval, M5L3 Zad. 4, composite action, etykiety/merge gate, F3/F8/F9 ponad F2, commit wyników/odpowiedzi.

## Architecture / Approach

`run-eval.ts` ładuje `.env`, spawnuje promptfoo 0.128.0 z `promptfooconfig.yaml` (3 providery mapowe → `review-provider.ts` → `reviewDiff`; grader `openrouter:nvidia/nemotron-3.5-super-vl:free` z `json_schema`) i po `--output results.json` drukuje macierz. Config ma 3 testy (`file://fixtures/*.diff`), `defaultTest` z `is-json` + F2 `javascript`, per-fixture JS z progiem i polskim `llm-rubric`. `BASELINE.md` powstaje z jednego przebiegu 15 requestów; docs opisują komendę i bramkę.

## Phases at a Glance

| Phase                                                 | What it delivers                                         | Key risk                                                      |
| ----------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------- |
| 1. Eval harness promptfoo, provider i asercje offline | promptfoo devDep, provider+runner+config+3 fixtury+testy | Zły kontrakt custom providera / kolizja id / walidacja YAML   |
| 2. Sondy modeli, baseline eval i macierz              | Sondy + smoke gradera + pełny eval 3×3 + `BASELINE.md`   | 429/niestabilność darmowych modeli lub gradera; limit 50/dobę |
| 3. Dokumentacja i pełna weryfikacja                   | CRITERIA/README/AGENTS + bramki tool/root + audyt        | Rozjazd docs z realnym poleceniem lub wyciek sekretu          |

**Prerequisites:** `OPENROUTER_API_KEY` w root `.env` (świeży licznik 50/dobę; 2026-12-18 pierwotny klucz wyczerpał limit, dlatego końcowy przebieg użył klucza z wolnym licznikiem), Node 24.18 lokalnie / 26 w CI (spełnia `engines` promptfoo), wyraźna zgoda przed commit/push/archiwizacją.

**Estimated effort:** ~2–3 sesje (implementacja offline, live baseline, docs+weryfikacja, release).

## Open Risks & Assumptions

- Modele free mogą zwrócić 429 lub słabą odpowiedź; fallback zmniejsza ryzyko, ale każda podmiana wydłuża czas i wymaga odnotowania w `BASELINE.md` (2026-12-18 wyczerpało to dzienny limit przed końcowym przebiegiem).
- `openrouter/free` jako grader okazał się niestabilny (router + domyślny limit tokenów), a `ultra` nie wspiera `response_format`/structured outputs; ostatecznie grader jest przypięty do `nvidia/nemotron-3.5-super-vl:free` z `json_schema` `{reason, pass, score}`, `max_tokens: 4096`, `temperature: 0` (ten model wspiera `structured_outputs`).
- Promptfoo to duża devDependency; `npm ci` w istniejącym `ai-review.yml` zacznie go instalować (job wolniejszy), root lockfile pozostaje nietknięty.
- Runtime trzeba potwierdzić dla `file://` vars z `{{` przy wyłączonym templatingu, unikalnych 3 kolumn providerów i `--no-write --output` (źródła 0.128.0 wskazują, że działa).
- `/api/v1/key` nie pokazuje dziennego licznika 50 requestów; budżet opiera się na liczniku operatora.

## Success Criteria (Summary)

- `npm --prefix tools/ai-review run eval` daje czytelną macierz 3 modele × 3 fixtury z PASS/FAIL, kosztem i czasem; wszystkie asercje (`is-json`, `llm-rubric`, F2 `javascript`) przechodzą, a surowe wyniki zostają poza repo.
- CRITERIA/README/AGENTS opisują prawdziwą komendę, modele, fixtury, budżet i bramkę regresji; `npm --prefix tools/ai-review test`, `... run typecheck` i root `npm run verify` przechodzą.
- Zmiana jest zrecenzowana, zarchiwizowana i wypchnięta jednym ciągiem commitów na `master` z zielonym `ci`/`smoke`/`deploy` i potwierdzonym wdrożeniem Workera.
