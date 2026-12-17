# AI/STT deterministic safety & PII guardrails — Plan Brief

> Full plan: `context/changes/testing-ai-stt-pii-guardrails/plan.md`
> Research: `context/changes/testing-ai-stt-pii-guardrails/research.md`

## What & Why

Phase 2 z `context/foundation/test-plan.md` ma udowodnić deterministycznie, że AI/STT nie ufa ślepym cytowaniom modelu, awarie dostawców kończą się bezpiecznymi polskimi błędami w znanym kontrakcie budżetu, a logi, komunikaty i bundle klienta nie wyciekają PII ani sekretów. Dziś istnieje wiele testów jednostkowych i tras, ale brakuje przejścia od surowego `fetch` przez prawdziwą trasę, dokładnych asercji logów oraz kontroli importów i bundla.

## Starting Point

Aplikacja ma ugruntowany search z walidacją cytowań i no-match (`grounding.ts:347-445`, `search.ts:88-95`), mapowanie błędów providerów na cztery kody i polskie komunikaty (`gemini.ts:163-199`, `groq.ts:71-105`, `ask.ts:81-137`, `transcribe.ts:113-157`) oraz logger z ograniczoną redakcją (`observability.ts:23-69,110-155`). Testy providerów używają `fetchImpl`, ale testy tras mockują `runGroundedSearch`/`transcribeAudio`; Vitest działa w node bez DOM, a CI sprawdza tylko brak tras `.test` w `dist/server`.

## Desired End State

`npm test` deterministycznie pokrywa granicę źródeł/cytatowań, awarie i timeouty providerów, próg `operation.slow` 28 s, stan retry `AskPanel`, PII-safe logi oraz statyczne granice źródeł. `npm run build && npm run check:bundle` skanuje `dist/client` i jest egzekwowany w jobie `ci`, a ograniczenia kontraktu są jawnie opisane.

## Key Decisions Made

| Decision             | Choice                                                                                                                | Why (1 sentence)                                                                                | Source   |
| -------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------- |
| Grounding #2         | Test granicy cytowań/źródeł + ręczna ocena narracji; jawny test obecnego ograniczenia                                 | Obecny kod gwarantuje źródła z DB, ale nie weryfikuje semantyki narracji przy ważnym cytowaniu. | Plan     |
| Budżet #3            | Test obecnego kontraktu: timeouty providerów, deadline, `operation.slow` 28 s; bez twardego `Promise.race`            | To deterministycznie utrwala działający kod bez zmiany semantyki tras w fazie testowej.         | Plan     |
| Testy UI             | Czysty helper `ask-panel-state.ts` + testy node; DOM/kliknięcia w Phase 3                                             | Pokrywa zachowanie pytania/retry bez jsdom/RTL/nowych zależności.                               | Plan     |
| PII/logi #4          | AI/STT + trasy/strony rekordów + negatywne testy loggera; auth `serializeError` poza zakresem                         | Pokrywa wymagania #4 i jawnie dokumentuje znane ograniczenia loggera.                           | Plan     |
| Static/bundle        | Test AST w `npm test` + `scripts/check-bundle.mjs` po buildzie, wpięty w job `ci`                                     | Chroni importy/console/DML/SDK w źródłach i realny bundle klienta w każdym PR.                  | Plan     |
| Harness integracyjny | Prawdziwa trasa → loader (stub query-buildera) → search/provider → globalny stub `fetch`; mock tylko `env`/`supabase` | Ćwiczy rzeczywisty łańcuch bez live dostawców i bez wstrzykiwania `fetchImpl` do tras.          | Plan     |
| Zależności           | Bez jsdom/RTL/Playwright/MSW/SDK; TypeScript compiler API z istniejącego devDependency                                | Minimalny koszt i zgodność z obecnym środowiskiem node/Vitest.                                  | Research |

## Scope

**In scope:**

- Route integration Ask i Transcribe ze stubowanym `fetch`, fake timerami i dokładnymi logami.
- Czysty helper stanu `AskPanel` i jego wpięcie w komponent.
- Negatywne testy loggera, wzmocnione testy logów rekordów/AI, AST guardraile `.astro`/importów/AI.
- `scripts/check-bundle.mjs`, skrypt npm, krok CI po buildzie i minimalna dokumentacja ograniczeń.

**Out of scope:**

- Zmiana runtime pod claim-level grounding, twardy deadline 28 s, hardening auth/middleware.
- DOM/komponentowe testy `AskPanel`, przepływ głosu i VAD (Phase 3).
- Migracje/RLS/`database.types.ts`, zapis pytań/odpowiedzi/nagrań, live Gemini/Groq w CI, nowe SDK.
- Przepisywanie cookbooka i reguł `test-plan.md` (Phase 4 rollout).

## Architecture / Approach

Fazy 1–2 budują wspólny harness (`supabase-query-stub`, `log-capture`) i testują prawdziwą trasę przez loader, serializację, grounding i providerów z globalnym stubem `fetch`; jedyną zmianą kodu aplikacji jest ekstrakcja `ask-panel-state.ts` i jej wpięcie w `AskPanel` bez dotykania DOM. Faza 3 dokłada negatywne testy loggera, dokładne logi tras/rekordów i statyczne testy TypeScript AST. Faza 4 dodaje skan `dist/client` (bez `dist/server`) z bezpiecznym raportowaniem i wiąże go z CI.

## Phases at a Glance

| Phase                                                     | What it delivers                                                                        | Key risk                                                                                                           |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 1. Grounding i granica cytowań — testy integracyjne       | Wspólny harness + route integration Ask dla cytowań, no-match i ograniczenia narracji   | Błędne rozróżnienie nieznanego cytowania (200/no-match) od złego kształtu (502) i pominięcia przez limit kontekstu |
| 2. Awarie providerów, budżet 28 s i helper retry AskPanel | Macierz awarii/timeoutów/slow dla Ask i Transcribe oraz czysty helper stanu UI          | Fałszywe przejście przez mockowanie providera, niestabilne timery, przypadkowa zmiana zachowania `AskPanel`        |
| 3. PII, logi i statyczne guardraile źródeł                | Negatywne testy loggera, dokładne logi rekordów/AI, AST guardraile `.astro`/importów/AI | Fałszywe poczucie bezpieczeństwa z denylisty i niepełne pokrycie miejsc logowania                                  |
| 4. Skan bundla klienta, CI i weryfikacja końcowa          | `check-bundle.mjs`, krok CI po buildzie, pełne bramki i ręczna ocena narracji           | Skan z fałszywymi trafieniami lub wyciekiem dopasowanej wartości; brak twardego deadline pozostaje ograniczeniem   |

**Prerequisites:** zainstalowane zależności (`npm install`), działający Vitest (bez Docker/Supabase), niepuste `GEMINI_API_KEY`/`GROQ_API_KEY` lub placeholdery do builda; do ręcznej checklisty AI prawdziwe klucze i przykładowe dane konta.
**Estimated effort:** ~2–3 sesje robocze w 4 fazach.

## Open Risks & Assumptions

- Narracja modelu nie jest weryfikowana automatycznie; test z ważnym cytowaniem i wymyśloną narracją utrwala obecne ograniczenie, a jakość ocenia ręczna checklista.
- 28 s pozostaje progiem logowania `operation.slow` i timeoutów providerów; loader/body/preflight nie mają twardego `Promise.race`, co może przekroczyć wall-clock < 30 s.
- Logger nie redaguje PII w dowolnych stringach ani `errorMessage`; auth i middleware nadal używają `serializeError` i są poza zakresem Phase 2.
- Statyczne testy AST nie widzą aliasów/wrapperów/dynamicznych importów; allowlista 13 stron `.astro` celowo wymaga aktualizacji przy nowych wywołaniach.
- Skrypt bundla wykrywa nazwy sekretów, `ci-placeholder` i znane markery serwerowe, ale nie dowolne nieznane wartości; zakłada obecny układ `dist/client`/`dist/server`.
- Wpięcie helpera w `AskPanel` jest sprawdzane typecheckiem i ręcznie; interakcje DOM pozostają w Phase 3.

## Success Criteria (Summary)

- Deterministyczne testy `npm test` pokrywają ryzyka #2, #3 i #4 bez live providerów i bez nowych zależności.
- `npm run build && npm run check:bundle` przechodzi lokalnie i w jobie `ci`, a skan nie ujawnia dopasowanych wartości.
- Ograniczenia kontraktu (narracja, 28 s, auth `serializeError`) są jawnie opisane i potwierdzone ręczną oceną narracji.
