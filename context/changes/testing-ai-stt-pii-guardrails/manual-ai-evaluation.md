# Ręczna ocena AI — Phase 2

Data: 2026-12-17
Konto testowe: lokalne konto z klientem Jan Testowy, autem Toyota Corolla (WX 9001A) i dwiema usługami:
- 2024-05-10 — Wymiana oleju silnikowego i filtra oleju.
- 2025-02-14 — Wymiana przednich klocków hamulcowych i tarcz.

## Pytania i wyniki

1. „Kiedy wymieniano olej w Toyocie Corolla?” → „Olej w Toyocie Corolla wymieniano 2024-05-10.” Źródła: auto i usługa 10.05.2024. Zgodne.
2. „Jakie naprawy hamulców wykonano w Toyocie Corolla?” → odpowiedź o wymianie przednich klocków hamulcowych i tarcz; źródło: usługa 14.02.2025. Zgodne.
3. „Czy w Toyocie Corolla wymieniano rozrząd?” → „Nie, w dostarczonych informacjach nie ma wzmianki o wymianie rozrządu…” i wskazanie wyłącznie dwóch rzeczywistych usług. Zgodne.

## Wynik

3/3 odpowiedzi zgodne z zapisanymi usługami; nie zaobserwowano wymyślonej usługi jako faktu.

## Ograniczenie

Automatyczne testy pokrywają granicę źródeł/cytatowań i ścieżki błędów; przy co najmniej jednym ważnym cytowaniu narracja modelu nie jest weryfikowana semantycznie i pozostaje w ręcznej ocenie.
