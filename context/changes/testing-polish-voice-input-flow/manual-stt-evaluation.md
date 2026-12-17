# Ręczna ocena polskiego STT — ryzyko #7

Artefakt cyklicznej ręcznej checklisty ≥ 9/10 z `README.md` (sekcja „Ręczna ewaluacja AI i polskiego STT”). Do czasu ręcznego przebiegu z prawdziwym kluczem `GROQ_API_KEY` sekcje wyników pozostają nieuzupełnione — nie wpisuj fikcyjnych ocen.

## Metadane przebiegu

- Data: 2026-12-18
- Commit: 9d0dce4
- Środowisko: `npm run dev -- --port 4321` z lokalnym `.env`/`.dev.vars` i prawdziwymi kluczami `GEMINI_API_KEY` oraz `GROQ_API_KEY` (nie wartościami zastępczymi), lokalny Supabase, konto testowe E2E
- Przeglądarki: Chromium (przeglądarka główna) oraz Microsoft Edge (druga przeglądarka) — nagrywanie działa w obu
- Dane testowe konta: konto testowe E2E z danymi mockowymi: Jan Kowalski (tel. 600 100 200) — Toyota Corolla WX 1234A, Honda Civic WX 5678B; Anna Nowak (tel. 601 200 300) — Skoda Octavia KR 5678C, Ford Focus KR 9012D

## Procedura

1. Skonfiguruj lokalne `.env`/`.dev.vars` z prawdziwymi kluczami `GEMINI_API_KEY` i `GROQ_API_KEY` oraz uruchom `npm run dev`.
2. Zaloguj się na konto testowe z danymi i wejdź na `/`.
3. W Chromium nagraj po kolei 10 polskich pytań z tabeli („Nagraj głosem”, wypowiedz zdanie, zatrzymaj ręcznie lub odczekaj auto-stop VAD po ciszy).
4. Dla każdego zdania zapisz dokładną transkrypcję z pola „Pytanie” (bez poprawiania) i oceń, czy treść pozwala użyć pytania („użyteczna: tak/nie”).
5. Powtórz co najmniej jedno nagranie w drugiej przeglądarce lub potwierdź jej jasny komunikat o braku wsparcia.
6. Sprawdź punkty kontrolne z sekcji poniżej i uzupełnij wynik.

## 10 polskich pytań

| # | Zdanie | Transkrypcja z pola | Użyteczna: tak/nie |
| --- | --- | --- | --- |
| 1 | „Kiedy ostatnio wymieniano olej w Toyocie Corolla?” | Kiedy ostatnio wymieniano olej w Toyocie Corolla? | [x] tak / [ ] nie |
| 2 | „Kto jest właścicielem auta o numerze rejestracyjnym WX 1234A?” | Kto jest właścicielem auta o numerze rejestracyjnym WX 1234A? | [x] tak / [ ] nie |
| 3 | „Jakie usługi wykonaliśmy w Hondzie Civic?” | Jakie usługi wykonaliśmy w Hondzie Civic? | [x] tak / [ ] nie |
| 4 | „Czy w historii tego auta jest wymiana klocków hamulcowych?” | Czy w historii tego auta jest wymiana klocków hamulcowych? | [x] tak / [ ] nie |
| 5 | „Jaki numer telefonu ma Jan Kowalski?” | Jaki numer telefonu ma Jan Kowalski? | [x] tak / [ ] nie |
| 6 | „Ile aut ma klient o nazwisku Nowak?” | Ile aut ma klient o nazwisku Nowak? | [x] tak / [ ] nie |
| 7 | „Które auto miało ostatnio wymieniany filtr powietrza?” | Które auto miało ostatnio wymieniany filtr powietrza? | [x] tak / [ ] nie |
| 8 | „Kiedy dodano ostatnią usługę?” | Kiedy dodano ostatnią usługę? | [x] tak / [ ] nie |
| 9 | „Jakie auta należą do tego klienta?” | Jakie auta należą do tego klienta? | [x] tak / [ ] nie |
| 10 | „Czy zapisano coś o wymianie rozrządu?” | Czy zapisano coś o wymianie rozrządu? | [x] tak / [ ] nie |

## Punkty kontrolne

- [x] Transkrypcja trafia do pola pytania i nie wysyła się sama — odpowiedź nie pojawia się bez kliknięcia „Zapytaj”.
- [x] Licznik czasu i auto-stop 60 s działają — po 60 s nagrywanie zatrzymuje się automatycznie z polskim komunikatem, a nagranie trafia do transkrypcji.
- [x] Mikrofon jest zwalniany po wyjściu ze strony `/` w trakcie nagrywania.
- [x] Nagrywanie działa w Chromium i co najmniej jednej innej przeglądarce lub przeglądarka pokazuje jasny komunikat o braku wsparcia.
- [x] Po chwilowym ustawieniu nieprawidłowego `GEMINI_API_KEY` lub `GROQ_API_KEY` UI pokazuje polski komunikat błędu, zachowuje pytanie i „Spróbuj ponownie”.

## Wynik

- Liczba użytecznych prób: 10 / 10
- Próg ≥ 9/10: `[x] PASS` / `[ ] FAIL`
- Data i podpis / notatka: 2026-12-18 — ocena ręczna użytkownika: wszystkie 10 zdań rozpoznane w 100% poprawnie (10/10 użytecznych), pozostałe punkty kontrolne potwierdzone.

## Ograniczenie

Testy Playwright (`tests/e2e/seed.spec.ts`, `voice-vad-autostop.spec.ts`, `voice-recording-limit.spec.ts`, `voice-mic-support.spec.ts`, `voice-transcription-error-retry.spec.ts`) stubują `POST /api/ai/transcribe` i dowodzą przepływu, VAD, limitu 60 s, zwolnienia mikrofonu oraz braku auto-wysyłki na poziomie przeglądarki; nie mierzą jakości rozpoznawania mowy przez Groq Whisper. Jakość polskiego STT potwierdza wyłącznie wynik powyższej tabeli (≥ 9/10).
