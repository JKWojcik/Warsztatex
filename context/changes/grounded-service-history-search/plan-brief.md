# Ugruntowana wyszukiwarka historii usług (S-04) — Plan Brief

> Full plan: `context/changes/grounded-service-history-search/plan.md`

## What & Why

S-04 to gwiazda przewodnia MVP: właściciel zadaje pytanie tekstem lub głosem o dane zapisane na koncie i dostaje odpowiedź opartą wyłącznie na tych zapisach, wskazującą konkretne rekordy. Dzięki temu zamiast przeszukiwać listy i pamiętać historię warsztatu, dostaje szybką odpowiedź z jawnymi źródłami — przy limicie < 30 s i kryterium ≥ 9/10 dla polskiego rozpoznawania mowy.

## Starting Point

Aplikacja ma już uwierzytelnianie, klientów, auta i usługi z RLS per konto, listy z filtrami, obserwowalność (`withOperation`, nagłówki `X-Request-Id`/`Server-Timing`) i schemat chronionego endpointu JSON (`/api/clients/search`). Nie ma żadnych zależności ani kodu AI/STT, a środowisko to Cloudflare Workers Free + Supabase Free z sekretami tylko Supabase.

## Desired End State

Zalogowany właściciel wchodzi na stronę główną `/` (hero + dominujący panel pytania), wpisuje pytanie albo nagrywa mowę — auto-stop po 1,8 s ciszy po wykryciu mowy, a transkrypcja trafia do pola do korekty i wysyła się dopiero ręcznie. Serwer pobiera dane konta przez RLS, buduje ugruntowany kontekst, pyta Gemini o odpowiedź w JSON z cytowaniami, waliduje cytowania wobec bazy i pokazuje odpowiedź oraz karty źródeł (usługa/auto/klient) z linkami. Błędy dostawcy, limit 429 i przekroczenie czasu dają polski komunikat, zachowane pytanie i „Spróbuj ponownie”; logi nie zawierają pytań, odpowiedzi, nagrań, transkrypcji ani danych klientów. Brak `GEMINI_API_KEY` lub `GROQ_API_KEY` zatrzymuje build/dev, a deploy wymaga obu sekretów.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) |
| -------- | ------ | ---------------- |
| Zakres i wejście | Strona główna `/` (hero + panel dla zalogowanego, landing dla anonimowego) dla całego konta (klienci, auta, usługi); po fazie 6 `/ask` usunięte (404) | Umożliwia pytania przekrojowe („czyje jest auto”, „auta klienta”, „dane klienta”), a pytanie jest główną akcją na starcie. |
| Tryb i historia | Jednorazowe Q&A bez zapisu | Zgodne z PRD, bez nowych tabel/RLS i bez przechowywania pytań czy transkrypcji. |
| Głos | `MediaRecorder` z auto-stopem po 1,8 s ciszy (VAD Web Audio API) → `POST /api/ai/transcribe` (Groq Whisper), tekst do pola pytania | Działa w wielu przeglądarkach i daje sprawdzoną jakość polskiego Whisper; użytkownik widzi i poprawia transkrypcję przed wysłaniem. |
| Odpowiedź | Pełna po walidacji źródeł (bez streamingu) | Serwer waliduje cytowania w DB przed pokazaniem odpowiedzi i źródeł; prostszy timeout, retry i testy. |
| LLM | Google Gemini API (darmowy plan) | Duży kontekst i dobra polszczyzna przy wymuszonym JSON; brak SDK — wywołanie REST przez `fetch`. |
| Grounding | Zrzut konta w limicie znaków + prefiltr SQL ponad limit + walidacja ID w DB | Jedno wywołanie modelu, źródła zawsze z bazy; typowe konto mieści się całe, a duże konta dostają jawny `limited` i dopasowany wycinek. |
| Limity | Twarde limity pytania (500 znaków), nagrania (60 s / 5 MB) i kontekstu (60 tys. znaków); bez throttlingu | Zero nowej infrastruktury i tabel; błędy 429 dostawcy są jawnie komunikowane. |
| Konfiguracja | `GEMINI_API_KEY`/`GROQ_API_KEY` wymagane w `astro:env` + `validateSecrets: true` | Build/dev fail-fast: wdrożona aplikacja nigdy nie jest half-configured, bez banera i trybu częściowego. |
| Błędy | Jawny polski komunikat + ręczne ponowienie z zachowanym pytaniem | Spełnia guardrail „brak cichych błędów” i nie podwaja czasu ani zużycia darmowych limitów. |
| Testy i ewaluacja | Mocki `fetch`/Supabase w Vitest + ręczna checklista (≥ 9/10 STT), bez skryptu live | CI bez sekretów i kosztów, a kryterium jakościowe mierzone lokalnie i powtarzalnie. |
| Źródła | Narracja + karty źródeł per encja, budowane z DB | Spełnia kryterium „widzi, z których zapisanych usług pochodzi informacja”; model nie może wskazać rekordu spoza kontekstu. |

## Scope

**In scope:**
- Strona główna `/` z panelem tekstowym i głosowym (`MediaRecorder` + auto-stop po ciszy), pusty stan z linkami szybkiego startu, kafelek „Zapytaj o historię” na dashboardzie i nawigacja „Start” (bez „Zapytaj”).
- Endpointy `POST /api/ai/ask` i `POST /api/ai/transcribe` chronione przez middleware, z walidacją, timeoutami i bezpiecznymi logami.
- Moduły `src/lib/ai/*`: walidacja, grounding, serializacja kontekstu, klienci Gemini i Groq, loader z RLS i paginacją/prefiltrem.
- Wymagane env + walidacja build/dev, `.env.example`, zmiany CI (wartości zastępcze w `ci`/`smoke`, prawdziwe sekrety w `deploy`), testy, smoke, README/AGENTS.

**Out of scope:**
- Historia rozmów, wieloturowa rozmowa, zapis pytań/odpowiedzi/nagrań w bazie.
- Embeddingi/pgvector/RAG, streaming SSE, Web Speech API, TTS.
- Throttling aplikacyjny, retry, fallback do filtra tekstowego, skrypt live `ai:check`.
- Migracje, zmiany RLS/`database.types.ts`, zmiany CRUD/list/observability (`wrangler.jsonc` bez zmian), nowe zależności SDK.

## Architecture / Approach

`/` (SSR; anonimowy widzi landing, zalogowany hero + `AskPanel`) osadza wyspę React `AskPanel`, która wysyła tekst do `POST /api/ai/ask` i nagrania (z VAD auto-stopem po ciszy) do `POST /api/ai/transcribe`. Trasa `ask`: walidacja → `loadAccountData` (RLS, paginacja `.range`, limit znaków, prefiltr SQL ponad limit) → `serializeAccountData` → Gemini REST z wymuszonym JSON → `parseModelAnswer` → `resolveGroundedAnswer` (cytowania filtrowane po ID z DB, karty źródeł). Trasa `transcribe`: walidacja pliku → Groq Whisper multipart → `{ text }`. Wspólny deadline 27 s (budżet operacji 28 s) i `withOperation` z `budgetMs: 28_000`; providerzy zwracają wyłącznie bezpieczne kody błędów, bez treści dostawcy. `/ask` zostało usunięte (404).

## Phases at a Glance

| Phase | What it delivers | Key risk |
| ----- | ---------------- | -------- |
| 1. Fundament ugruntowania i walidacji | Czyste moduły `src/lib/ai/*` (typy, limity, komunikaty, walidacja, grounding) + testy | Niezgodność kontraktu cytowań/źródeł i niezmiennika kompletności rodziców |
| 2. Konfiguracja i klienci dostawców | Wymagane klucze z `validateSecrets`, klienci Gemini/Groq, `.env.example`, CI + testy mock `fetch` | Zmiana darmowych modeli/limitów i formatu API; placeholdery w CI vs prawdziwe sekrety w deploy |
| 3. Warstwa serwerowa wyszukiwania i głosu | Loader RLS/prefiltr, orkiestracja, endpointy `/api/ai/*`, middleware + testy tras i logów | Obcięcie PostgREST do 1000 wierszy, PII/wyciek błędów dostawcy w logach |
| 4. Strona i panel pytania | `AskPanel` (tekst, mikrofon, stany, źródła), wejścia w nawigacji/dashboardzie + testy pomocników | Zgodność `MediaRecorder` między przeglądarkami, dostępność i cleanup |
| 5. Smoke, dokumentacja i pełna weryfikacja | Smoke bez wywołań dostawców, README/AGENTS, ręczna checklista ≥ 9/10 STT i błędy/logi | Ręczna ewaluacja jakości wymaga prawdziwych kluczy i nagrań |
| 6. Strona główna jako strona pytania | `/` zależne od sesji/danych, usunięcie `/ask`, redirecty auth na `/`, pusty stan CTA, auto-stop po ciszy | Zgodność SSR/RWD i cleanup VAD; aktualizacja testów/smoke/docs |

**Prerequisites:** konta z darmowymi kluczami Google Gemini i Groq, sekrety GitHub `GEMINI_API_KEY`/`GROQ_API_KEY` (dla deployu), lokalne `.env`/`.dev.vars` z kluczami, Node 26 i lokalny Supabase/Docker do smoke.
**Estimated effort:** ~3–4 sesje robocze w 6 fazach.

## Open Risks & Assumptions

- Darmowe limity i dostępność modeli Gemini/Groq mogą się zmienić; opcjonalne `GEMINI_MODEL`/`GROQ_STT_MODEL` pozwalają zmienić model bez zmian kodu, ale nie ma zapasowego dostawcy.
- Limit < 30 s może być ciasny przy długim kontekście (do 60 tys. znaków) lub wolnym uploadzie nagrania; nie ma retry ani streamingu — użytkownik dostaje jawny komunikat timeoutu.
- Prefiltr ponad limit znaków dopasowuje słowa (bez odmiany i synonimów), więc przy bardzo dużym koncie część rekordów może zostać pominięta — UI pokazuje `limited`, ale trafność może spaść.
- Walidacja gwarantuje, że źródła pochodzą z DB, ale narracja modelu może nieprecyzyjnie oddać szczegół; prompt, niska temperatura i ręczna checklista ograniczają to ryzyko.
- Dane klientów (nazwy, telefony, rejestracje, opisy usług) trafiają do Google Gemini, a nagrania do Groq; UI nie zawiera informacji o przetwarzaniu (świadoma decyzja), brak dodatkowej zgody/opt-inu.
- Brak throttlingu: jedno konto może wyczerpać darmowy limit dostawcy; trasy mapują 429 na jawny komunikat z ponowieniem.
- Wymagane klucze oznaczają, że `npm run build`/`npm run dev` nie zadziałają bez `.env` z kluczami; CI używa wartości zastępczych, a deploy wymaga skonfigurowania sekretów przed pierwszym pushem.
- Brak testów komponentów React/Astro — zachowanie UI (mikrofon, dostępność, cleanup) zależy od ręcznej weryfikacji.

## Success Criteria (Summary)

- Zalogowany właściciel może zadać tekstem lub głosem pytanie o klientów, auta i usługi z całego konta i w < 30 s dostać odpowiedź po polsku (lub w języku pytania) wraz z widocznymi, poprawnymi źródłami z bazy, albo jasny komunikat braku dopasowania.
- Polskie rozpoznawanie mowy osiąga ≥ 9/10 na ręcznej liście 10 pytań, a transkrypcja trafia do pola do korekty; błędy dostawców pokazują komunikat z ponowieniem, a logi nie zawierają danych osobowych.
- CI przechodzi (testy, lint, typecheck, build z placeholderami, smoke), deploy wymaga prawdziwych `GEMINI_API_KEY`/`GROQ_API_KEY`, a schemat bazy i `database.types.ts` pozostają bez zmian.
