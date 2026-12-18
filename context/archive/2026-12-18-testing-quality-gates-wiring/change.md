---
change_id: testing-quality-gates-wiring
title: Quality-gates wiring and test cookbook
status: archived
created: 2026-12-18
updated: 2026-12-18
archived_at: 2026-12-18T01:24:27Z
---

## Notes

Otwórz folder zmiany dla rollout Phase 4 z context/foundation/test-plan.md: "Quality-gates wiring & cookbook".
Ryzyka: cross-cutting (bramki jakości i cookbook).
Typy testów: gates, hooks, docs.
Intencja odpowiedzi:
- wpiąć nowe zestawy w CI i lokalny loop: Playwright e2e (obecnie brak w .github/workflows/ci.yml i brak skryptu npm), istniejące npm run test:http, lint/test/astro check/build/check:bundle/db:test/smoke; zapewnić potrzebne zmienne/sekrety (E2E_USERNAME/E2E_PASSWORD, lokalny Supabase + preview) bez live providerów AI/STT.
- dodać wskaźnik do context/foundation/test-plan.md w regułach agenta (AGENTS.md) oraz ewentualny lokalny hook/skrót weryfikacji §6 cookbooka.
- domknąć §6 cookbooka: uzupełnić pozostałe TBD (m.in. 6.1 reference test), brakującą notę Phase 2 w 6.6, zaktualizować §5 (statusy bramek) i §8 (daty); utrzymać §7 (bez snapshotów UI i live providerów).
Unikaj: aspirational gates bez pokrycia w testach, dodawania live Gemini/Groq do CI, duplikowania komend już obecnych w CI.
Po utworzeniu folderu zasugeruj następne naturalne polecenie w procesie research → plan → implement.
