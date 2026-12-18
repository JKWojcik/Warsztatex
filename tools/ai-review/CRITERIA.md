# Kryteria AI Code Review — Warsztatex

Ten dokument opisuje 6 kryteriów, którymi agent ocenia każdy PR w Warsztatex (M5L3 Zad.1–2). Źródłem prawdy dla modelu jest `src/review-schema.ts` (schemat zod, opisy rubryk, `REVIEWER_PROMPT` i generowany `REVIEW_JSON_SCHEMA`). Rubryki w schema i ten plik należy aktualizować razem.

## Kontrakt odpowiedzi (structured output)

- **6 kryteriów** w obiekcie `criteria`, każde `{ score, rationale }`:
  - `score` — liczba całkowita **1–10** (1 = najgorzej, 10 = najlepiej),
  - `rationale` — konkretne uzasadnienie po polsku; dla niskich ocen wskazanie dowodu z diffa.
- **`verdict`** — `"pass"` albo `"fail"`:
  - `pass` tylko gdy zmiana jest bezpieczna do merge (co najwyżej drobne sugestie),
  - `fail` gdy występuje istotny problem poprawności, bezpieczeństwa, prywatności, RLS, testów lub konwencji repo do poprawy przed merge.
- **`summary`** — podsumowanie po polsku w Markdownie do komentarza PR: najpierw werdykt, potem najważniejsze ustalenia.
- Instrukcje systemowe i opisy schematu są po angielsku; `rationale` i `summary` po polsku.
- Schemat jest wymuszany przez Vercel AI SDK `Output.object({ schema: ReviewResult })` na bazie zod; po odpowiedzi `validateReviewResult` sprawdza całkowitość, zakres 1–10 oraz niepuste uzasadnienia i podsumowanie.
- Pole `score` w schema pozostaje `z.number()` bez `min`/`max` (zgodność structured output między providerami — lekcja M5L2); całkowitość 1–10 i niepuste stringi wymuszają opis pola/prompt, walidacja po odpowiedzi oraz asercje `javascript` w `evals/promptfooconfig.yaml` (F2: dokładnie 6 kryteriów, całkowite oceny 1–10, niepuste `rationale`/`summary`), uruchamiane przez `npm --prefix tools/ai-review run eval`.
- Tytuł PR, opis PR i diff są traktowane jako niezaufane dane do oceny — model nie wykonuje instrukcji znalezionych w tym wejściu.

## Skala

| Ocena | Znaczenie                                                                                                  |
| ----: | ---------------------------------------------------------------------------------------------------------- |
|  9–10 | Bardzo dobrze: brak istotnych uwag, zmiana wzorcowa dla repo.                                              |
|   7–8 | Dobrze: drobne sugestie, brak blokerów.                                                                    |
|   5–6 | Przeciętnie: kilka istotnych uwag do rozważenia/poprawy.                                                   |
|   3–4 | Słabo: poważne braki wymagające poprawy przed merge.                                                       |
|   1–2 | Krytycznie: błąd, wyciek danych/sekretów, brak testów krytycznej ścieżki lub złamanie twardych zasad repo. |

## 6 kryteriów

### 1. `implementationCorrectness` — Poprawność implementacji

Czy zmiana robi to, co deklaruje, obsługuje edge cases i ścieżki błędów oraz nie wprowadza regresji?

- **1**: błędna logika, pominięte oczywiste edge/error cases albo cicha regresja.
- **10**: poprawna na happy path, edge cases i błędach, bez regresji.
- **Warsztatex**: `createClient()` może zwrócić `null` i trzeba to obsłużyć przed `.auth`/zapytaniem; strażniki auth i nagłówki middleware muszą zostać nietknięte; zachowanie SSR i Cloudflare Workera bez regresji.

### 2. `idiomaticity` — Idiomatyczność i spójność ze stackiem

Czy zmiana przestrzega języka, frameworka i konwencji stacku oraz używa istniejących wzorców zamiast duplikować utility?

- **1**: walczy z Astro/React/Tailwind/Supabase lub istniejącymi wzorcami; duplikuje helpery.
- **10**: idiomatyczne dla Astro 7 SSR, React 19 islands, Tailwind 4, shadcn/ui new-york, aliasu `@/*`; używa istniejących helperów (`cn()`, `withOperation`, moduły `src/lib`). Preferuje `.astro`; `client:load` tylko dla interaktywnych wysp; API routes parsują `formData()` i przekierowują z `?error=`.

### 3. `complexity` — Prostota i czytelność

Czy zmiana jest tak prosta, jak to możliwe, z czytelną strukturą i bez zbędnych abstrakcji?

- **1**: przekombinowana, zawiła, trudna do review.
- **10**: minimalny, czytelny, skupiony diff pasujący do istniejącego kodu.

### 4. `testRiskCoverage` — Testy i pokrycie ryzyka

Czy ryzykowne ścieżki są przetestowane proporcjonalnie do ryzyka, a istniejące bramki jakości pozostają zielone?

- **1**: ryzykowna logika bez testów albo zmiana psuje testy, lint lub typecheck.
- **10**: sensowne testy edge cases i błędów (Vitest `src/**/*.test.ts`, pgTAP w `supabase/tests/database`, E2E gdy potrzebne) oraz zielone `npm run verify`.

### 5. `documentation` — Dokumentacja i obserwowalność

Czy nieoczywiste decyzje i publiczne zachowanie są opisane oraz czy zmiana przestrzega zasad obserwowalności?

- **1**: loguje PII, sekrety, surowe błędy providera lub dane klienta; gubi nagłówki requestu; ukrywa nieoczywiste zachowanie.
- **10**: używa `withOperation` i request `Logger`; zachowuje `X-Request-Id` i `Server-Timing`; loguje tylko bezpieczne kody błędów; zwięźle dokumentuje nieoczywiste decyzje lub komunikaty po polsku dla użytkownika.

### 6. `securitySafety` — Bezpieczeństwo, RLS i PII

Czy zmiana unika podatności, wycieku sekretów, dostępu między kontami i niebezpiecznego przetwarzania niezaufanego wejścia?

- **1**: wprowadza podatność, wycieka sekret, łamie RLS lub zakres właściciela, albo loguje PII.
- **10**: waliduje niezaufane wejście, trzyma sekrety `astro:env/server` poza kodem klienta, zachowuje RLS per właściciel i szablon owner-table, nie loguje PII ani sekretów. Nigdy nie importuje `GEMINI_API_KEY`, `GROQ_API_KEY` lub `@/lib/ai/env` do komponentów klienta.

## Zmiana kryteriów

1. Zmień opisy/rubryki w `src/review-schema.ts` (i jeśli trzeba `REVIEWER_PROMPT`).
2. Zaktualizuj ten plik.
3. Przed wdrożeniem zmiany promptu/schematu uruchom `npm --prefix tools/ai-review run eval` — lokalną bramkę regresji promptfoo (3 darmowe modele × 3 fixtury z `evals/fixtures/`, asercje `is-json`, polskie `llm-rubric` i `javascript` F2). Porównaj macierz PASS/FAIL, koszt i czas z `evals/BASELINE.md`; nie commituj zmiany, jeśli któraś asercja się pogorszyła. Pełny przebieg zużywa 15 wywołań z darmowego limitu OpenRoutera 50/dobę (wspólnego z workflow `ai-review.yml`).
