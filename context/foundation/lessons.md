# Lessons Learned

> Append-only register of recurring rules and patterns. Re-read at start by /10x-frame, /10x-research, /10x-plan, /10x-plan-review, /10x-implement, /10x-impl-review.

## Commituj i wypychaj bezpośrednio na master

- **Context**: Polecenia commit/push w repozytorium Warsztatex — projekt kursowy realizowany po godzinach, jednoosobowo, z twardym terminem i pełnymi uprawnieniami do master.
- **Problem**: Gałąź robocza, PR albo rozbicie pracy na kilka commitów spowalnia projekt, w którym nie ma zespołu ani procesu review; w tej sesji praca trafiła na gałąź roboczą i dwa commity, mimo że oczekiwany był jeden commit bezpośrednio na master.
- **Rule**: Gdy użytkownik prosi o commit i push, utwórz jeden commit z całą zrealizowaną pracą i wypchnij go bezpośrednio na master; nie twórz gałęzi roboczych ani PR-ów, chyba że użytkownik wyraźnie poprosi inaczej.
- **Applies to**: implement, impl-review

## Prowadź konwersację po polsku

- **Context**: Rozmowy z agentem na czacie, niezależnie od wywoływanego skilla.
- **Problem**: Gdy agent odpowiada w innym języku, trudniej się dogadać i zrozumieć omawiane zagadnienie, co spowalnia pracę i zwiększa ryzyko nieporozumień.
- **Rule**: Prowadź całą konwersację w języku polskim — pytania, wyjaśnienia, podsumowania i komunikaty dla użytkownika. Kod, nazwy techniczne i komendy pozostaw bez tłumaczenia.
- **Applies to**: all

## Wykonuj mechaniczne weryfikacje samodzielnie

- **Context**: Manualna weryfikacja po zakończeniu fazy implementacji.
- **Problem**: Agent przenosi na użytkownika mechaniczne sprawdzenia, które może wykonać sam — np. uruchomienie serwera, sprawdzenie nagłówków HTTP lub smoke test. Wydłuża to pętlę i angażuje człowieka w pracę, która nie wymaga jego decyzji.
- **Rule**: Zanim zlecisz użytkownikowi manualną weryfikację, wykonaj samodzielnie wszystkie mechaniczne sprawdzenia, które są wykonalne przy dostępnych narzędziach i uprawnieniach. Użytkownikowi zostaw tylko oceny i decyzje wymagające jego kontekstu.
- **Applies to**: implement

## Korzystaj z WSL Docker do testów

- **Context**: Testowanie i weryfikacja funkcji wymagających Dockera lub środowiska Linux.
- **Problem**: Agent rezygnuje z testów albo zakłada brak możliwości, gdy zadanie wymaga Dockera lub Linuksa, przez co weryfikacja jest niepełna lub niepotrzebnie trafia do użytkownika.
- **Rule**: Komputer działa na Windows, ale dostępny jest WSL z Ubuntu i Dockerem — używaj `wsl.exe` do uruchamiania testów, kontenerów i weryfikacji wymagających Linuksa zamiast zgłaszać brak możliwości. Gdy test wymaga dłużej działających usług, utrzymaj sesję WSL, bo środowisko może usypiać między wywołaniami.
- **Applies to**: plan, implement

## Review przed pushem na master

- **Context**: Przepływ pracy po implementacji, przed pushem i deployem.
- **Problem**: Na master trafia kod bez wcześniejszego review, przez co błędy i odstępstwa od planu są wykrywane dopiero po wdrożeniu.
- **Rule**: Proponuj i przeprowadzaj review implementacji przed pushem zmian na master. Commity lokalne są dozwolone, ale pushuj dopiero sprawdzony kod.
- **Applies to**: plan, implement, impl-review
