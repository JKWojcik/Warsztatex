---
change_id: testing-ai-stt-pii-guardrails
title: Deterministic AI/STT safety and PII guardrails
status: archived
created: 2026-12-17
updated: 2026-12-17
archived_at: 2026-12-17T20:30:34Z
---

## Notes

Otwórz folder zmiany dla rollout Phase 2 z context/foundation/test-plan.md: "AI/STT deterministic safety & PII guardrails".
Ryzyka: #2, #3, #4.
Typy testów: unit, route integration (stubowany fetch), static/bundle check.
Intencja odpowiedzi na ryzyka:
- #2: udowodnij, że odpowiedź AI nie przedstawia nieistniejących usług jako faktów, cytowania spoza identyfikatorów pobranych w tym samym żądaniu są odrzucane, a brak ważnych źródeł daje polski komunikat o braku dopasowań i puste źródła. Zakwestionuj „wymuszony JSON i prompt gwarantują grounding", „200 z cytowaniami = prawdziwe cytowania", „mock dostawcy dowodzi jakości". Unikaj live Gemini w CI jako wyroczni, asercji treści odpowiedzi skopiowanej z promptu, wyroczni z filtra produkcyjnego i testowania wyłącznie happy-path.
- #3: udowodnij, że timeout/429/5xx/zły JSON daje polski błąd z zachowanym pytaniem i ponowieniem, dozwolony status, brak surowej treści dostawcy i log tylko operation/provider/errorCode w budżecie 28 s. Zakwestionuj „200 z pustą treścią = sukces", „surowy błąd dostawcy można pokazać", „log z komunikatem błędu dostawcy jest bezpieczny", „brak automatycznego retry to defekt". Unikaj asercji tylko końcowego 200 po przechwyceniu wyjątku, lustra mapowania błędów, testowania wyłącznie happy-path, wymagania nowego mechanizmu retry i polegania na ręcznej checkliście dla deterministycznych ścieżek błędów.
- #4: udowodnij brak PII i sekretów w logach, treściach błędów i bundlu klienta; duplikat numeru i błąd dostawcy dają ogólny polski komunikat, a log zawiera tylko bezpieczne kody i metadane. Zakwestionuj „denylist loggera pokrywa wszystkie miejsca logowania", „details/message z PostgREST można pokazać użytkownikowi", „komponenty klienckie nie widzą sekretów serwera". Unikaj snapshotu logu z serializowanym błędem, sprawdzania braku PII tylko w happy-path, testu denylisty bez nowych miejsc logowania i modelu wizyjnego tam, gdzie deterministyczny check wystarcza.
Po utworzeniu folderu zasugeruj następne naturalne polecenie w procesie research → plan → implement.
