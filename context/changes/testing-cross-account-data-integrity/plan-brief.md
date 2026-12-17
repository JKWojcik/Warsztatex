# Cross-account and data-integrity HTTP coverage — Plan Brief

> Full plan: `context/changes/testing-cross-account-data-integrity/plan.md`
> Research: `context/changes/testing-cross-account-data-integrity/research.md`

## What & Why

Domknąć Phase 1 z `context/foundation/test-plan.md` (ryzyka #1, #5, #6): udowodnić na granicy HTTP z prawdziwym lokalnym Supabase, że konto A nie czyta ani nie zmienia danych konta B, że nieudane operacje nie dają pozornego sukcesu, a zmiana właściciela auta/edycja/kaskady nie gubią historii usług.

## Starting Point

Istnieją: RLS i złożone FK z kaskadami, 20 plików Vitest z mockami Supabase, 8 plików pgTAP (78 asercji) i smoke z jednym kontem (`scripts/smoke.mjs`) uruchamiany w jobie `smoke` CI razem z lokalnym Supabase i `preview`. Brakuje dwukontowego testu HTTP, weryfikacji wierszy DB po żądaniach HTTP, pozytywnego testu zmiany właściciela auta w pgTAP i jednolitego 503 przy błędach odczytu stron list/detail/new (obecnie 200 z alertem).

## Desired End State

Strony list/detail/new zwracają 503 z polskim alertem przy błędzie odczytu (a 404/400/200 pozostają jak dotąd), pgTAP dowodzi niezmienników zmiany właściciela/edycji/no-write, a `npm run test:http` (`scripts/http-integration.mjs`) przechodzi lokalnie i w jobie `smoke` CI, pokrywając ryzyka #1, #5 i #6 z weryfikacją wierszy przez service-role REST. Cookbook `test-plan.md` (§6.2/§6.4/§6.5) opisuje wzorce, a Phase 1 ma status `complete`.

## Key Decisions Made

| Decision                      | Choice                                                                                           | Why (1 sentence)                                                                                                           | Source   |
| ----------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | -------- |
| Miejsce i runner testu HTTP   | Nowy samodzielny `scripts/http-integration.mjs` + `npm run test:http` w jobie `smoke` CI         | Wykorzystuje istniejący lokalny Supabase, build/preview i wzorzec cookie jar ze smoke bez nowych zależności i nowego joba. | Plan     |
| Konta i sesje                 | Dwa konta przez `POST /api/auth/signup` + `/api/auth/signin`, osobne cookie jary                 | Dowodzi realnego auth/middleware bez service-role i bez ręcznego budowania cookies `@supabase/ssr`.                        | Plan     |
| Weryfikacja wierszy DB        | Service-role REST wyłącznie do odczytu (`SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`)            | Pozwala precyzyjnie porównać pola i brak mutacji bez nowego klienta DB; wszystkie zapisy nadal idą przez HTTP.             | Plan     |
| Podział pgTAP vs HTTP         | pgTAP na niezmienniki DB (owner change, pełne pola, no-write); HTTP na przepływ i dwa konta      | Rozdziela warstwy zgodnie z test-planem i unika duplikowania pgTAP na mockach.                                             | Plan     |
| Kolejność walidacji edycji    | Zachować obecny kontrakt: błędny formularz z obcym ID → 400 bez mutacji, poprawny → 404          | Nie zmienia produktu, nie ujawnia istnienia rekordu; testy pokrywają oba przypadki.                                        | Plan     |
| Błąd odczytu stron            | Ujednolicić list/detail/new na 503 z zachowanym polskim alertem (helper `resolvePageReadStatus`) | Spełnia brzmienie test-planu i ryzyka #5 („400/404/500/503 bez pozornego sukcesu”) i jest spójne z edit/delete GET.        | Plan     |
| Gałęzie `Supabase=null` i 401 | Pozostają w istniejących testach route z mockami; HTTP testuje tylko ścieżki osiągalne           | Unika zmiany middleware/tras i drugiego serwera; brak pokrycia HTTP dla tych gałęzi jest świadomy.                         | Plan     |
| Wektor 500 dla testu HTTP     | Pole tekstowe z NUL (`%00`) przechodzi walidację i daje błąd PostgREST `22P05` → 500 + alert     | Udowadnia gałąź 500 na prawdziwym DB bez mocków (potwierdzone lokalnie); asercja braku mutacji.                            | Plan     |
| Last-write-wins               | Bez optimistic lockingu/wersjonowania                                                            | Świadomy non-goal z `change.md:18`; nie rozszerzamy zakresu.                                                               | Research |

## Scope

**In scope:**

- Kontrakt 503 dla `clients/index`, `vehicles/index`, `clients/[id]`, `vehicles/[id]`, `vehicles/new`, `services/new` + helper i test jednostkowy.
- Nowe asercje pgTAP w `record_updates_test.sql` (zmiana właściciela z historią, pełne pola/nietknięte kolumny, no-write po odrzuconym UPDATE).
- `scripts/http-integration.mjs`, `npm run test:http`, wpięcie w `.github/workflows/ci.yml` (job `smoke`, `SERVICE_ROLE_KEY`).
- Kroki HTTP dla #1 (cross-account 404/400, brak mutacji/wycieku, anonim 302, izolacja search/FK), #5 (trwałość zapisu, 10 kodów info, odrzucanie nieznanych kodów, błędy 302/400/500, empty-state, search API) i #6 (zmiana właściciela, dokładne pola, kaskady z nietkniętym B).
- Aktualizacja `context/foundation/test-plan.md` (§6.2/§6.4/§6.5/§6.6, Status Phase 1) i lista komend w `AGENTS.md`.

**Out of scope:**

- Zmiany schematu/RLS/migracji/`database.types.ts`, nowe zależności npm, zmiany `scripts/smoke.mjs`.
- Zmiana middleware/tras (401 dla anonimowego search, osiągalne HTTP gałęzie `Supabase=null`) i drugi serwer bez konfiguracji Supabase.
- Zmiana kolejności walidacji w edycji klienta/auta; zmiana ostrzeżeń częściowych stron edycji oraz `/`/dashboardu.
- E2E przeglądarkowe, snapshoty UI, live AI/Groq, seed kont, optimistic locking, wskaźnik test-planu w AGENTS.md (rollout Phase 4).

## Architecture / Approach

Skrypt `scripts/http-integration.mjs` rejestruje konta A i B przez endpointy auth aplikacji (dwa cookie jary), tworzy dane wyłącznie przez HTTP (formularze i `/api/*`), odczytuje wiersze PostgREST z service-role do porównań i wykonuje sekwencję kroków ryzyka #1, #5, #6, a każdy scenariusz niszczący buduje świeże rekordy. W CI działa w jobie `smoke` po smoke, przy tym samym `preview` i lokalnym Supabase, z kluczem service-role tylko w env kroku. Zmiany produktu ograniczają się do ustawienia 503 na sześciu stronach przez wspólny helper.

## Phases at a Glance

| Phase                                          | What it delivers                                                                     | Key risk                                                                                           |
| ---------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| 1. Kontrakt 503 dla błędów odczytu stron       | 503 + polski alert na list/detail/new, helper 404/503, test jednostkowy              | Weryfikacja 503 wymaga zatrzymania PostgREST (nie do wywołania zwykłym inputem).                   |
| 2. Niezmienniki danych w pgTAP                 | Owner change z usługami, pełne pola/nietknięte kolumny, no-write po CHECK UPDATE     | Błędne dane testowe/plan(N) mogą rozjechać istniejące asercje.                                     |
| 3. Dwukontowy harness HTTP i ryzyko #1         | `scripts/http-integration.mjs`, `test:http`, CI `smoke`, testy cross-account         | Ekstrakcja `SERVICE_ROLE_KEY` w CI i lifetime preview między krokami.                              |
| 4. Sygnalizacja błędów, allowlisty i zapisy #5 | 10 kodów info, odrzucanie nieznanych, 302/400/500 z alertem, weryfikacja DB          | 500 przez NUL zależne od zachowania PostgREST (kod `22P05`); asercje bez kopiowania implementacji. |
| 5. Przepływy integralności danych #6 + docs    | Owner change z historią, dokładne pola, kaskady z B nietkniętym, cookbook test-planu | Kolejność scenariuszy niszczących i izolacja świeżych danych per scenariusz.                       |

**Prerequisites:** lokalny Supabase (WSL Docker) do pgTAP i `test:http`, zbudowany `preview` na porcie 4321, Node 26, placeholdery `GEMINI_API_KEY`/`GROQ_API_KEY` do builda, klucz `SERVICE_ROLE_KEY` dostępny w `supabase status -o env` (lokalnie/CI).
**Estimated effort:** ~3–5 sesji w 5 fazach; fazy 1–2 małe, faza 3 największa (harness + CI), fazy 4–5 to rozbudowa skryptu i dokumentacja.

## Open Risks & Assumptions

- `supabase status -o env` w CLI 2.122.0 emituje `SERVICE_ROLE_KEY` obok `API_URL`/`ANON_KEY`; jeśli nazwa się różni, należy dostosować ekstrakcję w kroku CI i env skryptu.
- 503 przy błędzie odczytu nie jest wywoływalne poprawnym żądaniem HTTP (filtr z NUL zwrócił 200); dowód opiera się na teście jednostkowym helpera i mechanicznym zatrzymaniu kontenera PostgREST przy działającym GoTrue.
- Wartość z NUL powoduje błąd `22P05` na lokalnym stacku; przy zmianie wersji PostgREST każdy błąd zapisu nieznany `mapRecordError` nadal mapuje się na `RECORD_SAVE_FAILED_MESSAGE` → 500, ale test może wymagać potwierdzenia wektora.
- Limit `sign_in_sign_ups = 30/5 min` per IP: dwa konta na przebieg mieszczą się z zapasem; scenariusze nie tworzą dodatkowych kont.
- `test-plan.md` Status Phase 1 przechodzi na `complete` dopiero po zieleni wszystkich bramek; jeśli statusem zarządza zewnętrzny orchestrator, wymagane jest co najmniej wypełnienie cookbooka.

## Success Criteria (Summary)

- Wszystkie bramki (lint, unit, astro check, build, pgTAP, smoke, `test:http`) są zielone lokalnie i w CI.
- Dwukontowy test HTTP dowodzi 404/400 bez mutacji i wycieku dla cudzych ID, widocznych polskich błędów i trwałości zapisów, zmiany właściciela auta z pełną historią oraz kaskad z nietkniętym kontem B.
- `test-plan.md` cookbook Phase 1 jest wypełniony bez placeholderów TBD, a `npm run test:http` jest wpięte w CI job `smoke` i udokumentowane w `AGENTS.md`.
