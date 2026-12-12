# Lessons Learned

> Append-only register of recurring rules and patterns. Re-read at start by /10x-frame, /10x-research, /10x-plan, /10x-plan-review, /10x-implement, /10x-impl-review.

## Commituj i wypychaj bezpośrednio na master

- **Context**: Polecenia commit/push w repozytorium Warsztatex — projekt kursowy realizowany po godzinach, jednoosobowo, z twardym terminem i pełnymi uprawnieniami do master.
- **Problem**: Gałąź robocza, PR albo rozbicie pracy na kilka commitów spowalnia projekt, w którym nie ma zespołu ani procesu review; w tej sesji praca trafiła na gałąź roboczą i dwa commity, mimo że oczekiwany był jeden commit bezpośrednio na master.
- **Rule**: Gdy użytkownik prosi o commit i push, utwórz jeden commit z całą zrealizowaną pracą i wypchnij go bezpośrednio na master; nie twórz gałęzi roboczych ani PR-ów, chyba że użytkownik wyraźnie poprosi inaczej.
- **Applies to**: implement, impl-review
