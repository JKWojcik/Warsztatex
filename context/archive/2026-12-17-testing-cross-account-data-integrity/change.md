---
change_id: testing-cross-account-data-integrity
title: Cross-account and data-integrity HTTP coverage
status: archived
created: 2026-12-17
updated: 2026-12-17
archived_at: 2026-12-17T14:33:08Z
---

## Notes

Otwórz folder zmiany dla rollout Phase 1 z context/foundation/test-plan.md: "Cross-account & data-integrity HTTP coverage".
Ryzyka: #1, #5, #6.
Typy testów: integration (HTTP + lokalny Supabase), pgTAP, unit.
Intencja odpowiedzi na ryzyka:
- #1: udowodnij przy prawdziwym DB/auth na granicy HTTP, że konto A nie odczytuje ani nie zmienia klienta/auta/usługi konta B — cudze ID daje 404 (nie 200/500), brak mutacji wiersza, brak wycieku w HTML/JSON; żądanie anonimowe daje przekierowanie/401. Zakwestionuj „RLS/pgTAP wystarcza" i „zalogowany = uprawniony". Unikaj testowania wyłącznie pgTAP lub mocka Supabase zwracającego not-found oraz jednego konta testowego.
- #5: udowodnij, że każda nieudana operacja daje widoczny polski błąd i status 400/404/500/503 bez pozornego sukcesu; udany zapis faktycznie trafia do bazy; kody informacyjne/błędów przeżywają przekierowanie przez allowlisty. Zakwestionuj „przekierowanie = zapis się udał", „200/302 = sukces", „brak konfiguracji Supabase to edge case", „pusta lista = brak danych". Unikaj testowania tylko happy-path przekierowań, asercji komunikatów skopiowanych z implementacji i pomijania gałęzi braku konfiguracji/błędu Supabase.
- #6: udowodnij, że zmiana właściciela auta przenosi auto z całą historią usług; edycja zapisuje dokładnie zgłoszone pola bez utraty historii; usunięcie kaskaduje tylko właściwe poddrzewo, konto B zostaje nietknięte; błąd walidacji nic nie zapisuje i zachowuje wpisane wartości. Zakwestionuj „pgTAP + testy jednostkowe dowodzą przepływu HTTP", „zmiana właściciela to zwykła aktualizacja FK", „przekierowanie = wszystkie pola zapisane". Unikaj duplikowania pgTAP na mockach, kaskad tylko dla jednej encji i asercji przekierowania/UI bez sprawdzenia wierszy w bazie. Last-write-wins bez optimistic lockingu to świadomy non-goal — nie wymagaj blokad wersji.
Po utworzeniu folderu zasugeruj następne naturalne polecenie w procesie research → plan → implement.
