<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: AI/STT deterministic safety & PII guardrails — Phase 2 Implementation Plan

- **Plan**: context/changes/testing-ai-stt-pii-guardrails/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-17
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 2 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | WARNING |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | WARNING |
| Success Criteria | PASS |

## Findings

### F1 — Brak zapisanego wyniku ręcznej oceny AI

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/changes/testing-ai-stt-pii-guardrails/plan.md:287
- **Detail**: Kryterium 4.4 wymaga zapisania wyniku ręcznej oceny narracji, a w repo jest tylko ogólne ograniczenie w README (`README.md:282,348`). W rozmowie wykonano 3 pytania na prawdziwych kluczach (3/3 odpowiedzi zgodne z zapisanymi usługami, w tym pytanie o nieistniejący rozrząd bez wymyślonej usługi), ale ten wynik nie ma artefaktu w folderze zmiany.
- **Fix**: Dodać krótki `manual-ai-evaluation.md` w folderze zmiany z datą, trzema pytaniami/skrótami odpowiedzi, wynikiem 3/3 i ograniczeniem narracji.
- **Decision**: FIXED — dodano `manual-ai-evaluation.md`

### F2 — Guard logowania skanuje pliki testowe

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/lib/logging-static.test.ts:328-332
- **Detail**: `auditedTsFiles()` wybiera wszystkie pliki `.ts` w `src/lib/ai` oraz `src/lib/record-*.ts`, w tym `*.test.ts`. W przeciwieństwie do `src/lib/ai/guardrails.test.ts`, które wyklucza testy, może to dawać fałszywe pozytywy, gdy test w tych obszarach legalnie użyje `console` lub `serializeError` do weryfikacji loggera.
- **Fix**: Wykluczyć `*.test.ts` z `aiFiles` i `recordFiles` oraz dodać asercję, że lista audytowanych plików nie zawiera testów.
- **Decision**: FIXED — wykluczono `*.test.ts` i dodano asercję

### F3 — Format komunikatów guardraila AI odbiega od kontraktu

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/lib/ai/guardrails.test.ts:320-403
- **Detail**: Plan wymaga komunikatów `file:line -> specifier`, tymczasem naruszenia runtime i zależności formatują odpowiednio `file:line -> console.warn` / `.insert` / nazwa pakietu. Komunikaty pozostają bezpieczne (bez treści źródła i sekretów); różnica dotyczy wyłącznie literalnego formatu opisanego w kontrakcie.
- **Fix**: Ujednolicić format komunikatów guardraila lub doprecyzować w kontrakcie, że `specifier` oznacza również naruszoną API/nazwę pakietu.
- **Decision**: FIXED — doprecyzowano kontrakt w plan.md

### F4 — Nieaktualny status i liczba testów w test-plan.md

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: context/foundation/test-plan.md:71,93,117
- **Detail**: Wiersz Phase 2 ma status `change opened`, mimo że Progress planu jest w pełni `[x]`, a `change.md` ma status `implemented`; stała słownikowa wymaga wtedy `complete`. Liczba plików testów pozostała `20`, podczas gdy suite ma teraz `25`. Zmiana wiersza Phase 2 była wcześniej istniejącą modyfikacją użytkownika, zatwierdzoną do commitu w Phase 1.
- **Fix**: Zaktualizować status Phase 2 na `complete` oraz liczbę plików testów z `20` na `25` (albo jawnie odłożyć ten dokument do rollout Phase 4).
- **Decision**: FIXED — zaktualizowano status Phase 2 i liczbę plików testów
