# Baseline ewaluacji promptfoo — Warsztatex AI Code Review

- **Data przebiegu**: 2026-12-18, 23:33–23:37 UTC
- **Narzędzia**: promptfoo 0.128.0, Node v24.18.0, Windows
- **Polecenie**: `npm --prefix tools/ai-review run eval`
- **Agenci docelowi (darmowe modele OpenRouter)**:
  - `nvidia/nemotron-3.5-lightning:free`
  - `nvidia/nemotron-3.5-super-vl:free`
  - `nvidia/nemotron-3-ultra-550b-a55b:free`
- **Grader `llm-rubric`**: `nvidia/nemotron-3.5-super-vl:free`, `max_tokens: 4096`, `temperature: 0`, wymuszony `response_format` typu `json_schema` (`{ reason, pass, score }`). Grader ocenia także własną kolumnę (2 rubric na testach fail).
- **Fixtury**: `pii-logging.diff` (fail, PII/sekret/surowe błędy + brak null-checka), `clean-helper.diff` (pass, `formatPhoneDisplay` + testy Vitest), `jsx-xss.diff` (fail, `dangerouslySetInnerHTML` i JSX `{{`).
- **Asercje**: `is-json`; wspólna `javascript` na kontrakt F2 (6 kryteriów, całkowite oceny 1–10, niepuste `rationale`/`summary`, `verdict`); `javascript` na `verdict` i próg `securitySafety`; polskie `llm-rubric` na dwóch fixturach fail.

## Macierz bazowa

| Fixture               | lightning               | super-vl                | ultra-550b              |
| --------------------- | ----------------------- | ----------------------- | ----------------------- |
| `pii-logging` (fail)  | PASS · `$0.00` · 51.5 s | PASS · `$0.00` · 45.2 s | PASS · `$0.00` · 22.4 s |
| `clean-helper` (pass) | PASS · `$0.00` · 32.5 s | PASS · `$0.00` · 38.1 s | PASS · `$0.00` · 47.1 s |
| `jsx-xss` (fail)      | PASS · `$0.00` · 69.9 s | PASS · `$0.00` · 41.3 s | PASS · `$0.00` · 22.0 s |

- **Wynik**: 9/9 PASS, 0 FAIL, 0 errors.
- **Koszt**: `$0.00` (wszystkie modele darmowe).
- **Czas**: 3 min 45 s (concurrency 2).
- **Zużycie**: 15 darmowych wywołań pełnego przebiegu (9 generacji + 6 ocen gradera) + 2 wywołania smoke testu gradera; limit OpenRoutera 50/dobę jest wspólny z workflow `ai-review.yml`.

## Notatki

- Pierwotnie planowane modele `openrouter/free` (timeout po 300 s) oraz `z-ai/glm-5.3:free`, `~z-ai/glm-latest:free`, `liquid/lfm-3-1.7b:free` (429 upstream) były niedostępne w sondach 2026-12-18; zastąpiono je trzema darmowymi modelami Nvidia, które przeszły sondę (`verdict=pass`, 29–38 s, koszt `$0`).
- `openrouter/free` jako grader zwracał nieparsowalne odpowiedzi przy domyślnym limicie tokenów, a `ultra` nie wspiera `response_format`/structured outputs; dlatego grader jest przypięty do `super-vl` z `json_schema` `{ reason, pass, score }`.
- Wrapper uruchamia promptfoo z `--no-table`, więc konsola pokazuje wyłącznie bezpieczną macierz (bez odpowiedzi modeli i ścieżek fixture'ów). Pełny wynik z odpowiedziami modeli trafia wyłącznie do ignorowanego `tools/ai-review/evals/.promptfoo/results.json`; ten plik zawiera tylko metryki.
- Przed każdą zmianą `REVIEWER_PROMPT`, kryteriów lub schematu uruchom `npm --prefix tools/ai-review run eval` i porównaj macierz z tym baseline. Jeśli model zwróci 429/timeout, podmień go w `evals/promptfooconfig.yaml` na inny darmowy model i zaktualizuj ten plik.
