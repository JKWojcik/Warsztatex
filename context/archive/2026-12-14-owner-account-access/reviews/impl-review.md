<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Konto właściciela i ekran startowy aplikacji (S-01)

- **Plan**: `context/changes/owner-account-access/plan.md`
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-14
- **Verdict**: APPROVED
- **Findings**: 0 critical 1 warning 3 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## Findings

### F1 — Nieobsłużony `formData()` daje 500 dla żądania bez formularza

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: `src/pages/api/auth/signin.ts:10-12`, `src/pages/api/auth/signup.ts:10-12`
- **Detail**: `context.request.formData()` rzuca `TypeError` dla body innego niż formularz (np. `application/json`); `withOperation` ponawia wyjątek, więc żądanie kończy się 500 i wpisem `operation.failed`. Potwierdzone żądaniem JSON → 500. Pola nie są też sprawdzane przed `as string`, choć Supabase zwraca `validation_failed` dla pustych wartości. Normalne formularze działają.
- **Fix**: Owinąć `formData()` w `try/catch`, sprawdzić niepuste stringi pól i przekierować z polskim komunikatem ogólnym; dodać test trasy dla body non-form i brakujących pól.
- **Decision**: FIXED — try/catch + walidacja pól + testy regresyjne (70 testów)

### F2 — Dowolny tekst `?error=` renderuje się jako komunikat zaufanej domeny

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: `src/pages/dashboard.astro:5,18-22`, `src/pages/auth/signin.astro:5,20`, `src/pages/auth/signup.astro:5,14`
- **Detail**: Astro/React escapują HTML, więc nie ma XSS, ale link `?error=dowolny tekst` pozwala pokazać użytkownikowi sfałszowany komunikat (UI spoofing/phishing), w tym na nowym alercie panelu. API generuje tekst, ale strony nie rozróżniają komunikatu serwera od dowolnego parametru.
- **Fix**: Przekazywać kod błędu i mapować go serwerowo (allowlista) zamiast dowolnego tekstu w URL.
- **Decision**: FIXED — allowlista `normalizeAuthErrorMessage` + testy (73 testy)

### F3 — Rejestracja ujawnia, czy adres e-mail już istnieje

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: `src/lib/auth-errors.ts:9-10,25`
- **Detail**: `user_already_exists` / `email_exists` / `User already registered` mapują na „Konto z tym adresem e-mail już istnieje.”. Przy `enable_confirmations=false` Supabase zwraca ten błąd, więc rejestracja pozwala sprawdzić istnienie konta. Plan świadomie wybrał konkretny komunikat; to kompromis bezpieczeństwo/UX, nie odchylenie implementacji.
- **Fix**: Dla rejestracji użyć neutralnego komunikatu („Nie udało się utworzyć konta. Jeśli masz konto, zaloguj się.”) albo świadomie zaakceptować i udokumentować enumerację.
- **Decision**: ACCEPTED — zachowano konkretny komunikat o istniejącym koncie jako świadomy kompromis UX/bezpieczeństwo (2026-12-14)

### F4 — Błąd wylogowania może pokazać „Sesja wygasła” zalogowanemu użytkownikowi

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: `src/pages/api/auth/signout.ts:23-24`, `src/lib/auth-errors.ts:17-18`
- **Detail**: Gdy `signOut()` zwróci `session_not_found`/`session_expired`, a middleware nadal widzi użytkownika, panel pokazuje „Sesja wygasła. Zaloguj się ponownie.” mimo aktywnej sesji. Gdy sesji naprawdę nie ma, middleware przekierowuje na `/auth/signin` bez komunikatu błędu.
- **Fix**: Dla błędu wylogowania zalogowanego użyć ogólnego „Nie udało się wylogować. Spróbuj ponownie.” zamiast komunikatu o wygaśnięciu sesji.
- **Decision**: FIXED — `AUTH_SIGNOUT_FAILED_MESSAGE` dla zalogowanego + testy (74 testy)
