# Plan pierwszego wdrożenia: Warsztatex na Cloudflare Workers

- **Data:** 2026-12-12
- **Status:** gotowy do zatwierdzenia (zatwierdzenie = merge PR-a wdrażającego ten plan)
- **Lokalizacja planu:** `context/deployment/deploy-plan.md`
- **Platforma:** Cloudflare Workers, `@astrojs/cloudflare` 14.x, Wrangler 4.156.0 (wersja z `package-lock.json`)
- **Worker:** `warsztatex`
- **Publiczny URL:** `https://warsztatex.<account-subdomain>.workers.dev` (bez własnej domeny w tym wdrożeniu)
- **Backend:** nowy hosted projekt Supabase (Free), potwierdzanie e-mail wyłączone (MVP)
- **Ścieżka wdrożenia:** GitHub Actions, job `deploy` po merge do `master` (decyzja użytkownika: „od razu przez CI”)

## 1. Decyzje i rozbieżności

1. **Workers, nie Pages.** `context/foundation/tech-stack.md` deklaruje w hintcie `deployment_target: cloudflare-pages`, ale nowszy `context/foundation/infrastructure.md` (2026-12-07) wybiera Cloudflare Workers, a projekt jest już skonfigurowany pod Workers (`@astrojs/cloudflare` + `wrangler.jsonc` z `main: @astrojs/cloudflare/entrypoints/server`). Realizujemy Workers. **Nie zmieniamy frontmattera `tech-stack.md`** — może być walidowany przez umiejętności 10x; rozbieżność jest tu jawnie odnotowana.
2. **Pierwszy deploy wykonuje CI.** Merge PR-a do `master` jest bramką zgody człowieka na pierwszy deploy produkcyjny. Nie uruchamiamy ręcznego `wrangler deploy` na produkcję przed merge.
3. **Sekrety runtime Workera są ustawiane atomowo w deployu** przez `wrangler deploy --secrets-file` (funkcja dostępna w Wranglerze 4.156.0, merged 2026-03-13). Nie ma osobnego, ręcznego kroku `wrangler secret put` i nie ma wersji Workera bez sekretów.
4. **Smoke produkcyjny w CI** uruchamia się, gdy w repo ustawiona jest zmienna `PRODUCTION_URL`. Pierwszy przebieg po merge może jej nie mieć — wtedy wykonujemy smoke ręcznie, ustawiamy zmienną i re-runujemy job `deploy`.
5. **Poza zakresem pierwszego wdrożenia:** własna domena, płatne plany (Workers Paid, Supabase Pro), keep-alive Supabase, migracje/tabele produktowe, migracja adaptera do v15 / CLI `cf`, preview deployments z Cloudflare Access.
6. **Koszt: wyłącznie plany darmowe.** Decyzja właściciela: Cloudflare Workers Free i Supabase Free. Nie aktywujemy Workers Paid ani Supabase Pro; żadna część wdrożenia ani CI nie wykonuje operacji billingowych.

## 2. Stan obecny (fakty z repo)

- `wrangler.jsonc` ma `"name": "10x-astro-starter"` — bez zmiany deploy trafi do Workera startera.
- `.github/workflows/ci.yml` ma joby `ci` i `smoke`; **brak joba `deploy`**. README i AGENTS.md opisują deploy jako ręczny.
- Brak lokalnych `.env` i `.dev.vars`; brak hosted Supabase dla produkcji.
- Brak tabel/migracji produktowych — używana jest tylko `auth.users`.
- Node 26 (`.nvmrc`), npm, Wrangler 4.156.0, adapter `^14.4.3`.
- Adapter Cloudflare domyślnie wstrzykuje bindingi `SESSION` (KV, auto-provisioning) i `IMAGES`; aplikacja ich nie używa, więc plan je wyłącza (4.2), aby nie tworzyć zasobów i nie rozszerzać uprawnień tokenu.
- `src/pages/auth/confirm-email.astro` używa `import.meta.env.DEV`; w buildzie produkcyjnym zawsze pokaże „Check your email”, nawet gdy w Supabase potwierdzanie e-mail jest wyłączone. To trzeba poprawić przed pierwszym wdrożeniem.

## 3. Wymagania wstępne (człowiek, jednorazowo, przed merge)

1. **Cloudflare:** konto z aktywowanym Workers i zarejestrowaną subdomeną `workers.dev` (Workers & Pages → onboarding w dashboardzie). CI nie przejdzie interaktywnego onboardingu; bez subdomeny pierwszy deploy może się nie udać.
2. **Token API Cloudflare:** My Profile → API Tokens → Create Token → Custom token:
   - uprawnienie **Account → Workers Scripts → Edit**,
   - zasób: tylko to konto,
   - bez DNS, bez billing, bez global API key.
   Zapisz token jako GitHub secret `CLOUDFLARE_API_TOKEN`; dodaj też `CLOUDFLARE_ACCOUNT_ID` (Workers & Pages → Overview / URL dashboardu).
   Uwaga: `Workers Scripts:Edit` wystarcza, bo plan wyłącza sesje Astro (`session: false`). Gdyby binding `SESSION` pozostał, auto-provisioning KV wymagałby dodatkowo **Workers KV Storage:Edit**.
3. **Supabase:** nowy projekt hosted (plan Free), region UE (np. Frankfurt), nazwa `warsztatex`. Następnie:
   - Authentication → Sign In / Providers → Email: **Confirm email = OFF** (MVP),
   - Settings → API: skopiuj Project URL oraz klucz `anon` / publishable (klucz publiczny klienta).
   - Uwaga: Site URL ustawimy po pierwszym deployu, gdy poznamy adres Workera.
4. **GitHub:** w Settings → Secrets and variables → Actions ustaw/zweryfikuj `SUPABASE_URL` i `SUPABASE_KEY` (używane przez build oraz jako sekrety Workera). Jeśli ich nie ma, job `deploy` fail-fast.
5. **(Opcjonalnie) `PRODUCTION_URL`:** jeśli znasz już subdomenę `workers.dev`, ustaw zmienną repo `PRODUCTION_URL = https://warsztatex.<subdomain>.workers.dev` przed merge — pierwszy deploy od razu wykona smoke produkcyjny.
6. **Zgoda:** merge PR-a = zgoda na pierwszy deploy produkcyjny (zgodnie z `infrastructure.md`).

## 4. Zadania implementacyjne

### 4.0. Zapis planu w repozytorium

- Plan jest zapisany w `context/deployment/deploy-plan.md` i jest częścią PR-a (patrz 4.6).

### 4.1. Zmiana nazwy Workera

- `wrangler.jsonc`: zmień `"name": "10x-astro-starter"` na `"name": "warsztatex"`.
- Nie zmieniaj: `main`, `compatibility_date`, `compatibility_flags` (`nodejs_compat`), `assets.directory`, `not_found_handling`, `observability`.
- Nie zmieniaj `package.json` `name` ani `supabase/config.toml` `project_id` — to nie wpływa na deploy.

### 4.2. Wyłączenie nieużywanych bindingów Cloudflare

- `astro.config.mjs`: dodaj `session: false` oraz `adapter: cloudflare({ imageService: "passthrough" })`.
- Powód: adapter domyślnie wstrzykuje `SESSION` KV (auto-provisioning wymaga uprawnienia **Workers KV Storage:Edit** i tworzy nieużywany namespace) oraz `IMAGES`. Aplikacja używa cookies Supabase, nie sesji Astro, i nie optymalizuje obrazów. Dzięki temu token deployu pozostaje ograniczony do **Workers Scripts:Edit**.
- Weryfikacja: `npx wrangler deploy --dry-run` nie pokazuje już `env.SESSION` ani `env.IMAGES`; pozostaje `env.ASSETS`.

### 4.3. Poprawka komunikatu po rejestracji (produkcja)

Problem: przy wyłączonym potwierdzaniu e-mail `signUp` zwraca sesję, ale strona `/auth/confirm-email` w produkcji zawsze mówi „Check your email”.

- `src/pages/api/auth/signup.ts`: odbierz `data` z `supabase.auth.signUp(...)` i przekieruj do `/auth/confirm-email?confirmed=1`, gdy `data.session` istnieje; w przeciwnym razie bez parametru.
- `src/pages/auth/confirm-email.astro`: zastąp `import.meta.env.DEV` odczytem `Astro.url.searchParams.get("confirmed") === "1"`.
- Efekt: komunikat odzwierciedla rzeczywisty stan (auto-potwierdzone konto vs. konieczne potwierdzenie e-mail), niezależnie od środowiska.

### 4.4. Job `deploy` w `.github/workflows/ci.yml`

Dodaj po jobie `smoke`:

```yaml
  deploy:
    needs: [ci, smoke]
    if: github.event_name == 'push' && github.ref == 'refs/heads/master'
    runs-on: ubuntu-latest
    concurrency:
      group: deploy-production
      cancel-in-progress: false
    env:
      CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
      CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 26
          cache: npm
      - run: npm ci
      - name: Validate deploy secrets
        env:
          SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
          SUPABASE_KEY: ${{ secrets.SUPABASE_KEY }}
        run: |
          test -n "$CLOUDFLARE_API_TOKEN"
          test -n "$CLOUDFLARE_ACCOUNT_ID"
          test -n "$SUPABASE_URL"
          test -n "$SUPABASE_KEY"
      - name: Write Worker secrets file
        env:
          SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
          SUPABASE_KEY: ${{ secrets.SUPABASE_KEY }}
        run: |
          node -e 'const fs=require("node:fs");const p=process.env.RUNNER_TEMP+"/wrangler-secrets.json";fs.writeFileSync(p,JSON.stringify({SUPABASE_URL:process.env.SUPABASE_URL,SUPABASE_KEY:process.env.SUPABASE_KEY}));'
      - name: Build
        run: npm run build
        env:
          SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
          SUPABASE_KEY: ${{ secrets.SUPABASE_KEY }}
      - name: Deploy to Cloudflare Workers
        run: npx wrangler deploy --secrets-file "$RUNNER_TEMP/wrangler-secrets.json"
      - name: Remove secrets file
        if: always()
        run: rm -f "$RUNNER_TEMP/wrangler-secrets.json"
      - name: Smoke production
        if: vars.PRODUCTION_URL != ''
        env:
          BASE_URL: ${{ vars.PRODUCTION_URL }}
        run: npm run smoke
```

Wymagania: nie używaj `wrangler pages deploy` ani poleceń z adaptera v15/CLI `cf`. Deploy odbywa się wyłącznie przez Workers.

### 4.5. Dokumentacja

- `README.md` (sekcja „CI i wdrożenie”): usuń stwierdzenie, że nie ma joba wdrożeniowego; opisz job `deploy`, wymagane sekrety (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `SUPABASE_URL`, `SUPABASE_KEY`), zmienną `PRODUCTION_URL`, nową nazwę Workera i rollback.
- `AGENTS.md`: zaktualizuj dwa nieaktualne punkty:
  - critical rule o nazwie `10x-astro-starter` → Worker nazywa się `warsztatex`, a produkcja idzie przez job `deploy` w CI; nadal nie używać `wrangler pages deploy`;
  - „There is no deploy job…” → deploy jest w `.github/workflows/ci.yml` na push do `master`, po `ci` i `smoke`, z `--secrets-file`.
- `context/foundation/infrastructure.md` pozostaje bez zmian (Getting Started jest zgodne z planem).

### 4.6. Commit i PR

- Branch np. `feat/cloudflare-workers-deploy`, Conventional Commits, PR do `master`.
- W commicie: `wrangler.jsonc`, `astro.config.mjs`, `src/pages/api/auth/signup.ts`, `src/pages/auth/confirm-email.astro`, `.github/workflows/ci.yml`, `README.md`, `AGENTS.md`, `context/foundation/infrastructure.md` (dotąd untracked, rejestr decyzji) oraz `context/deployment/deploy-plan.md` (ten plan).
- Nie commituj `.env`/`.dev.vars` (nie istnieją), nie zmieniaj `supabase/config.toml` ani `package.json` `name`.
- PR musi przejść `ci` i `smoke`; dopiero wtedy merge.

## 5. Sekwencja pierwszego wdrożenia

1. Człowiek realizuje punkty 3.1–3.4 (Cloudflare, token, Supabase, sekrety GitHub).
2. Push brancha → PR do `master` → zielone joby `ci` i `smoke`.
3. Merge PR-a → uruchamia się job `deploy` (build + `wrangler deploy --secrets-file`).
4. Odczytaj URL Workera z logu `deploy` (linia `Deployed warsztatex …`).
5. Supabase → Authentication → URL Configuration: ustaw `Site URL` na URL Workera; dodaj do Additional Redirect URLs URL produkcyjny oraz `http://localhost:4321`.
6. Ustaw zmienną repo `PRODUCTION_URL` na URL Workera, następnie z Actions → CI → ostatni run → **Re-run all jobs**; potwierdź, że krok `Smoke production` przechodzi automatycznie.
7. Wykonaj ręczny smoke i przeglądarkowy test auth (sekcja 6).
8. Bramki po wdrożeniu (nie blokują merge, bez płatnych planów): pozostań na Cloudflare Workers Free i Supabase Free. Monitoruj CPU/1102 w Workers Logs, ograniczaj ruch botów i utrzymuj lekkie middleware; dla Supabase uruchom codzienny keep-alive (np. darmowy scheduled workflow) zamiast Pro. Własna domena osobno.

## 6. Weryfikacja i kryteria akceptacji

Po merge:

- [ ] `npx wrangler deploy --dry-run` przechodzi, a lista bindingów zawiera tylko `env.ASSETS` (bez `env.SESSION` i `env.IMAGES`).
- [ ] Job `deploy` zielony; w Cloudflare istnieje Worker `warsztatex` z sekretami (nazwy `SUPABASE_URL`, `SUPABASE_KEY` widoczne w dashboardzie lub przez `npx wrangler secret list`).
- [ ] `https://warsztatex.<subdomain>.workers.dev/` zwraca 200 i **nie** pokazuje bannera „Supabase nie jest skonfigurowany”.
- [ ] `BASE_URL=https://warsztatex.<subdomain>.workers.dev npm run smoke` → wszystkie kroki PASS (w PowerShell: `$env:BASE_URL = "..."`, potem `Remove-Item Env:BASE_URL`).
- [ ] Ręcznie: rejestracja → poprawny komunikat na `/auth/confirm-email` (success, bo confirmacje OFF), logowanie → `/`, `/dashboard` 200, wylogowanie → `/`, anonimowy `/dashboard` → redirect na `/auth/signin`.
- [ ] `PRODUCTION_URL` ustawione; re-run joba `deploy` przechodzi z automatycznym smoke produkcyjnym.
- [ ] `npx wrangler deployments list` (po `npx wrangler login`) pokazuje wdrożenie; logi przez `npx wrangler tail warsztatex --format pretty` nie pokazują błędów 500/1102 podczas smoke.
- [ ] README i AGENTS.md nie opisują już ręcznego deployu jako jedynej ścieżki; plan jest w repo.

## 7. Rollback

- Kod: `npx wrangler rollback` (poprzednia wersja) albo deterministycznie:
  ```powershell
  npx wrangler versions list
  npx wrangler versions deploy <version-id>@100% -y
  ```
- Sekrety są częścią wersji (`--secrets-file`), więc rollback nie gubi konfiguracji Supabase.
- Supabase: brak migracji produktowych, więc brak rollbacku danych. Zasada na przyszłość: migracje wyłącznie additive; cofanie danych to ręczna decyzja człowieka.
- Po rollbacku ponownie uruchom smoke produkcyjny.

## 8. Ryzyka wdrożeniowe

| Ryzyko | Wpływ | Mitygacja |
| --- | --- | --- |
| Deploy trafia do Workera `10x-astro-starter` | Mylące URL-e, kolizja ze starterem | Zmiana `name` w `wrangler.jsonc` przed merge; weryfikacja `deployments list` |
| Brak subdomeny `workers.dev` na koncie | Pierwszy deploy w CI nie przejdzie | Rejestracja subdomeny w dashboardzie przed merge (wymóg wstępny) |
| Token Cloudflare zbyt szeroki lub zły account | Bezpieczeństwo / błąd auth | Tylko Workers Scripts:Edit dla jednego konta; `CLOUDFLARE_ACCOUNT_ID` jawnie |
| Nieużywany binding `SESSION` KV wymusza auto-provisioning i szerszy token | Deploy FAIL lub zbędny namespace | `session: false` w `astro.config.mjs`; weryfikacja przez `wrangler deploy --dry-run` |
| Brak/rozjazd sekretów `SUPABASE_*` | Aplikacja bez auth lub smoke FAIL | Walidacja przed buildem; sekrety ustawiane atomowo z kodem |
| Potwierdzanie e-mail włączone w Supabase | Smoke produkcyjny FAIL na logowaniu | Wyłączyć Confirm email przed merge |
| Utrata `Set-Cookie` przy redirectach (rejestr ryzyk `infrastructure.md`) | Losowe wylogowania | Smoke pokrywa sign-up → sign-in → dashboard → sign-out; przy FAIL wrócić do wzorca „zbuduj odpowiedź przed `getUser()`” |
| Limit 10 ms CPU na Free → error 1102 | 500 dla użytkownika | Pozostajemy na Free: obserwacja Workers Logs, prerender statycznych tras, lekkie middleware, ograniczanie botów; akceptacja ryzyka 1102 |
| Supabase Free pauzuje po 7 dniach bezczynności | 500 i wrażenie awarii | Codzienny keep-alive (np. scheduled workflow) przed przekazaniem właścicielowi; bez Supabase Pro |
| Smoke produkcyjny tworzy użytkowników `smoke-*@example.com` | Śmieciowe konta w Supabase | Akceptowane dla MVP; ewentualne okresowe czyszczenie |
| Zmiana zachowania `--secrets-file` przy przyszłej aktualizacji Wranglera | Deploy może przestać działać | Wersja 4.156.0 jest pinowana w lockfile; aktualizacje tylko świadome |

## 9. Poza zakresem

- Własna domena i DNS (wymaga osobnej zgody człowieka).
- Aktywacja Workers Paid lub Supabase Pro — wykluczona decyzją właściciela; projekt pozostaje na planach darmowych.
- Automatyczny keep-alive Supabase — do dodania później jako darmowy scheduled workflow; bez płatnego planu.
- Tabele, migracje i RLS produktu (klienci, auta, usługi).
- AI, speech-to-text, integracje zewnętrzne.
- Preview deployments, Cloudflare Access, GitHub Environment z required reviewers.
- Migracja do `@astrojs/cloudflare` v15 / CLI `cf`.
- Zmiana frontmattera `tech-stack.md` (`cloudflare-pages` → Workers) — ryzyko walidacji przez umiejętności 10x.

## 10. Założenia i otwarte punkty

- GitHub secrets `SUPABASE_URL`/`SUPABASE_KEY` są już ustawione lub zostaną dodane przed merge (README zakłada, że CI z nich korzysta).
- Konto Cloudflare ma zarejestrowaną subdomenę `workers.dev`; w przeciwnym razie pierwszy krok to dashboard.
- W koncie nie istnieje wcześniejszy Worker `warsztatex`; jeśli istnieje, deploy go nadpisze — potwierdzić przed merge.
- Region Supabase: UE (Frankfurt) — rekomendowany, nie blokuje wdrożenia.
- Pierwsza rejestracja właściciela warsztatu nastąpi po wdrożeniu; publiczna rejestracja pozostaje otwarta w MVP (do decyzji produktowej później).
