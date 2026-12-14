# Review fixes

- **F1 — FIXED**: bezpieczne parsowanie `formData()` i walidacja pól w `signin.ts` / `signup.ts`; komunikat `AUTH_INVALID_FORM_MESSAGE`; 3 testy regresyjne.
- **F2 — FIXED**: allowlista `normalizeAuthErrorMessage` w `auth-errors.ts`, użyta na stronach logowania, rejestracji i panelu; 3 testy.
- **F3 — ACCEPTED**: konkretny komunikat „Konto z tym adresem e-mail już istnieje.” pozostaje świadomym kompromisem UX/bezpieczeństwo (enumeracja kont) i jest udokumentowany w raporcie review.
- **F4 — FIXED**: `AUTH_SIGNOUT_FAILED_MESSAGE` dla błędu wylogowania zalogowanego użytkownika zamiast komunikatu o wygaśnięciu sesji; test zaktualizowany.

Weryfikacja po poprawkach: `npm test` (74 testy), `npm run lint`, `npx astro check`, `npm run build`, smoke 13/13.
