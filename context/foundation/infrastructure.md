---
project: Warsztatex
researched_at: 2026-12-07
recommended_platform: Cloudflare Workers
runner_up: Fly.io
context_type: mvp
tech_stack:
  language: TypeScript
  framework: Astro 7 (SSR) + React 19
  runtime: Cloudflare Workers (workerd)
---

> **Decyzja właściciela (2026-12-12):** projekt pozostaje w 100% na planach darmowych — Cloudflare Workers Free i Supabase Free. Nie aktywujemy Workers Paid ani Supabase Pro. Rekomendacje „Paid/Pro” w tym dokumencie są materiałem badawczym, nie zaplanowanymi krokami.

## Recommendation

**Deploy on Cloudflare Workers.**

Projekt jest już skonfigurowany pod Workers: `@astrojs/cloudflare` `14.4.3` + `wrangler.jsonc` (`main: @astrojs/cloudflare/entrypoints/server`, assets `./dist`, `nodejs_compat`) i nie wymaga zmiany adaptera — żadna inna platforma nie daje tego na start. Cloudflare wygrywa wszystkie pięć kryteriów agent-friendly (20/20), oferuje najlepszy stosunek kosztu do możliwości ($0 na Free, $5/mies. na Paid) i najlepsze CLI do wdrożeń, wersji, rollbacku i logów. Wywiad potwierdził brak trwałych połączeń (brak hard filtra), priorytet kosztu (karze Vercel Pro $20/mies. i Render Starter $7/mies.), użytkowników w jednym regionie (edge nie jest przewagą) oraz akceptację zewnętrznego Supabase (współlokalizacja nie jest przewagą).

## Platform Comparison

Wagi przyjęte z wywiadu: P1 brak trwałych połączeń (bez hard filtra), P2 minimalizacja kosztu (najsilniejsza waga), P3 brak silnej znajomości (bez tie-breaku), P4 jeden region (edge bez premii), P5 zewnętrzni dostawcy OK (współlokalizacja bez premii). Punktacja: Pass = 2, Partial = 1, Fail = 0. Wagi kryteriów: CLI-first ×3, Managed ×2, Docs ×1, Deploy API ×3, MCP ×1 (maks. 20).

| Platforma          | CLI-first | Managed | Docs | Deploy API | MCP     | Wynik     | Koszt always-on (MVP)                                  |
| ------------------ | --------- | ------- | ---- | ---------- | ------- | --------- | ------------------------------------------------------ |
| Cloudflare Workers | Pass      | Pass    | Pass | Pass       | Pass    | **20/20** | $0–5/mies.                                             |
| Vercel             | Pass      | Pass    | Pass | Pass       | Pass    | **20/20** | $20/mies. (Pro, bo Hobby zakazuje użycia komercyjnego) |
| Fly.io             | Pass      | Pass    | Pass | Pass       | Partial | **19/20** | ~$2–4/mies. w ramach $5 credit                         |
| Netlify            | Partial   | Pass    | Pass | Pass       | Pass    | **17/20** | $0–9/mies. (funkcje Free/Personal tylko Ohio)          |
| Render             | Partial   | Pass    | Pass | Pass       | Pass    | **17/20** | $7/mies. (Starter; Free usypia po 15 min)              |
| Railway            | Partial   | Pass    | Pass | Partial    | Partial | **13/20** | $5–6/mies. (Free śpi, brak custom domain)              |

**Cloudflare Workers** — komplet punktów: `wrangler deploy` / `versions deploy` / `rollback` / `tail` pokrywają cały cykl bez GUI; pełny managed runtime (brak OS, TLS, skalowania po stronie dewelopera); dokumentacja w `llms.txt` i markdownie oraz w `cloudflare/cloudflare-docs`; deterministyczne wdrożenia i wersje z 30-dniową retencją; MCP (`mcp.cloudflare.com/mcp`) w GA. Jedynym realnym obszarem ryzyka są limity CPU na Free, nie operacyjność. Dodatkowo to jedyna platforma, na której projekt już działa bez zmiany adaptera.

**Vercel** — również 20/20: najlepszy DX, `vercel --prod`, `promote`, `rollback`, logi z filtrami, dokumentacja `.md` + `llms.txt`, MCP na wszystkich planach. Zostaje poza krótką listą wyłącznie przez wagę kosztu: Hobby ($0) zabrania użycia komercyjnego w ToS, więc aplikacja dla warsztatu wymaga Pro za $20/mies. — czterokrotnie więcej niż Cloudflare Paid i sześciokrotnie więcej niż realne zużycie na Fly.io. Gdyby projekt był niekomercyjnym demo, Vercel byłby remisem.

**Fly.io** — 19/20: pełne VM, `fly deploy`, `fly releases` + `fly deploy --image` jako deterministyczny rollback, `fly logs`, docs w GitHubie (MDX) i `llms.txt`, MCP hostowany przez `fly setup agent` (ale `fly mcp` jest oznaczone jako experimental — stąd Partial). Koszt najniższy w stawce: 512 MB `shared-cpu-1x` w `ams` to $3,83/mies., w `fra` $4,26/mies., egress $0,02/GB; mieści się w $5/mies. credit. Wymaga przejścia na `@astrojs/node` w trybie standalone i Dockerfile'a, a region `waw` został zamknięty — najbliżej są `ams` i `fra`.

**Netlify** — 17/20: deploy i logi w CLI są dobre, ale rollback nie istnieje jako polecenie w CLI 27.x (tylko UI lub `netlify api restoreSiteDeploy`), stąd Partial na CLI-first. Model creditowy (300 creditów na Free, twardy limit) wystarcza na 10k–100k żądań tylko przy małych odpowiedziach; przy 300 KB/żądanie i 100k żądań Free zostaje wstrzymany, a Personal kosztuje $9/mies. Krytyczne dla tego projektu: funkcje na Free/Personal działają wyłącznie w `cmh` (Ohio), więc każdy request z Polski i każde odświeżenie sesji Supabase leci przez Atlantyk.

**Render** — 17/20: oficjalny CLI GA (`render deploys create --wait`, `render logs --tail`) i GA MCP, ale brak rollbacku w CLI — pozostaje `POST /v1/services/{id}/rollback` lub dashboard, stąd Partial. Free web service usypia po 15 minutach i ma ~1 min zimnego startu, co dla właściciela warsztatu oznacza „pierwsze wejście zawsze wolne”; produkcyjnie trzeba Startera za $7/mies. Frankfurt to jedyny region UE. Najprostsza ścieżka kontenerowa bez Dockerfile'a (natywny Node 24).

**Railway** — 13/20: dobry Railpack i szybki `railway up`, ale rollback istnieje tylko w dashboardzie (brak w CLI), MCP jest w publicznym testowaniu (nie GA), a Free usypia po 5–10 minutach i nie pozwala na custom domain — czyli nie nadaje się do aplikacji używanej przez klienta. Hobby za $5/mies. + zużycie (~$6/mies. dla 0,5 GB / 0,05 vCPU) jest konkurencyjne, ale operacyjnie ustępuje Fly.io i Renderowi.

### Shortlisted Platforms

#### 1. Cloudflare Workers (Recommended)

Wygrywa na wszystkich pięciu kryteriach i jako jedyna nie wymaga zmiany adaptera ani punktu wejścia — `wrangler.jsonc` już wskazuje `@astrojs/cloudflare/entrypoints/server`. Astro jest wystarczająco lekkie CPU (niezależny pomiar: 4,7 ms P50 / 6,7 ms P90 dla strony z danymi), by Free był realny, a Paid za $5/mies. usuwa ryzyko 1102. CLI pokrywa deploy, wersje, rollback i tail; MCP i dokumentacja dla agentów są w GA.

#### 2. Fly.io

Najtańsza opcja always-on: ~$2–4/mies. zużycia pokryte $5 credit, pełny rollback przez ponowne wdrożenie obrazu, regiony `ams`/`fra` blisko Polski. Dystans do rekomendacji: wymaga zmiany na `@astrojs/node` + Dockerfile (choć `fly launch` auto-detekuje Astro), a MCP jest experimental.

#### 3. Render

Najprostsza alternatywa managed Node: natywny runtime, oficjalny CLI i GA MCP, Frankfurt, $7/mies. za always-on. Dystans: rollback tylko przez REST API/dashboard, Free tier nie nadaje się do produkcji (spin-down), a region UE jest jeden.

## Anti-Bias Cross-Check: Cloudflare Workers

### Devil's Advocate — Weaknesses

1. **10 ms CPU na Free to nie „darmowy” tier dla SSR.** Cloudflare sam dokumentuje, że auth i SSR zużywają 10–20 ms CPU; niezależny pomiar Astro dał 4,7 ms P50 / 6,7 ms P90 — jesteś pod sufitem, ale bez zapasu. Boty, jeden cięższy render albo middleware z odświeżaniem sesji mogą przekroczyć limit i zwrócić error 1102. Realny koszt to $5/mies. na Paid.
2. **Cookies sesji Supabase na Workers.** `@supabase/ssr` musi dopisać `Set-Cookie` do finalnej odpowiedzi; redirect lub stream zwrócony z middleware może je zgubić, co daje losowe wylogowania. Sesje Astro są oparte na KV z propagacją do 60 s między regionami — nie wolno używać ich do auth.
3. **`wrangler.jsonc` nadal nazywa się `10x-astro-starter`.** Pierwszy `wrangler deploy` wdroży kod pod tę nazwę, a nie pod Warsztatex — kolizja z Workerem startera i mylące URL-e.
4. **Adapter v14 to „maintenance lane”.** `@astrojs/cloudflare` v15 jest w becie i przechodzi na `cf` CLI + `cloudflare.config.ts`; poradniki mieszające v14 i v15 dają niepoprawną konfigurację. Limity: 64 MiB bundle, 1 s startup, brak natywnych binarek (Sharp).
5. **AI i speech-to-text.** Workers nie uruchomią lokalnego Whispera; STT musi być zewnętrznym API (koszt, opóźnienie, upload audio). Web Speech API w Chrome wysyła audio do Google, a wsparcie w Safari/Firefox jest ograniczone — ryzyko prywatności i niespełnienia kryterium 9/10 rozpoznań.

### Pre-Mortem — How This Could Fail

> Decyzja wyglądała tanio: Astro na Workers, Supabase Free, zero migracji. Przez pierwsze tygodnie wszystko działało. Potem właściciel warsztatu wrócił po świętach, a Supabase zdążyło zapauzować projekt po siedmiu dniach bezczynności — aplikacja zwróciła 500 i uznał, że system się zepsuł. W tym samym tygodniu roboty indeksujące uderzyły w chronione trasy; każdy redirect do logowania zużywał invocation, a część żądań przekroczyła 10 ms CPU i zwróciła 1102. Zespół awaryjnie przeszedł na Paid, ale sesje zaczęły się rozjeżdżać: middleware odświeżał token i gubił `Set-Cookie` przy redirectach, więc użytkownik bywał wylogowywany w połowie zapisu usługi. Funkcja AI, na której opierał się cały produkt, odpowiadała coraz wolniej, bo prompt rósł z każdym miesiącem historii. Nikt nie zauważył, że deploy szedł do Workera `10x-astro-starter`, bo nazwa została ze startera. Po czterech miesiącach koszt był wyższy niż Fly.io, zaufanie właściciela niższe, a każda aktualizacja adaptera wymagała czytania changelogu bety.

### Unknown Unknowns

- `npm run dev` **już** uruchamia workerd przez adapter Cloudflare — nie potrzebujesz `wrangler dev`, ale musisz utrzymywać `.env` i `.dev.vars` w zgodzie (dwa pliki, te same wartości).
- Supabase Free pauzuje projekt po 7 dniach niskiej aktywności (dane wracają do roku). To nie awaria Cloudflare, a i tak wygląda jak awaria platformy.
- Żądania do chronionych tras liczą się jako invocations nawet wtedy, gdy kończą się redirectem na `/auth/signin` — boty podnoszą koszt bez pracy dla użytkownika.
- `imageService` w adapterze domyślnie korzysta z bindingu IMAGES, który może zostać automatycznie utworzony i billowany; w MVP najlepiej unikać optymalizacji obrazów albo ustawić tryb jawnie.
- `cf` CLI jest release candidate; dla przypiętego adaptera v14 obowiązuje Wrangler 4 — polecenia z nowych poradników `cf` nie mają zastosowania.

## Operational Story

- **Preview deploys**: `npx wrangler versions upload` tworzy wersję z własnym preview URL; przy podłączonym Gitcie Workers Builds buduje podglądy dla gałęzi. Podglądy z danymi Supabase chroni Cloudflare Access, a PR-y z forków nie dostają sekretów — preview buduje się z zaufanej gałęzi.
- **Secrets**: `SUPABASE_URL` i `SUPABASE_KEY` żyją jako Worker Secrets (`npx wrangler secret put ...`), lokalnie w `.dev.vars` (gitignored), w CI jako GitHub Actions secrets. Czyta je każdy z uprawnieniem Workers Scripts:Edit na koncie; rotacja = ponowne `wrangler secret put` i redeploy.
- **Rollback**: `npx wrangler rollback` (poprzednia wersja) lub `npx wrangler versions deploy <version-id>@100% -y`; czas powrotu to sekundy do minuty. Migracje Supabase nie cofają się automatycznie — każda migracja musi być zgodna wprzód (additive), a rollback danych to osobna, ręczna decyzja.
- **Approval**: człowiek zatwierdza pierwszy deploy na produkcję, podpięcie domeny, rotację kluczy Supabase, usunięcie Workera/projektu i drop tabel. Agent może bez nadzoru: build, lint, `astro check`, `versions upload`, `wrangler tail`, migracje na lokalnym Supabase i otwieranie PR-ów.
- **Logs**: `npx wrangler tail warsztatex --format pretty` (na żywo) lub `--format json` (maszynowo), `npx wrangler deployments list`, a `observability.enabled` w `wrangler.jsonc` daje Workers Logs w panelu. Odczyt przez agenta: Cloudflare MCP `https://mcp.cloudflare.com/mcp` (narzędzia observability) albo `gh run view --log` dla CI.

## Risk Register

| Risk                                                                                           | Source                              | Likelihood | Impact | Mitigation                                                                                                                                                   |
| ---------------------------------------------------------------------------------------------- | ----------------------------------- | ---------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Free-tier 10 ms CPU przekroczone przy SSR/auth/botach → error 1102                             | Devil's advocate                    | M          | H      | Pozostań na Free: monitoruj CPU w Workers Logs; prerenderuj statyczne trasy; trzymaj middleware lekkie; ograniczaj ruch botów; akceptuj ryzyko 1102 |
| `Set-Cookie` z sesją Supabase gubione przy redirectach/streamach → losowe wylogowania          | Devil's advocate                    | M          | H      | W middleware twórz odpowiedź przed `getUser()` i zwracaj tę samą odpowiedź z cookies; test sign-in → dashboard → sign-out; nie używaj sesji KV Astro do auth |
| Deploy trafia do Workera `10x-astro-starter` zamiast Warsztatex                                | Unknown unknowns                    | H          | M      | Zmień `name` w `wrangler.jsonc` przed pierwszym deployem; potwierdź `wrangler deployments list`                                                              |
| Supabase Free pauzuje po 7 dniach bezczynności → 500 i utrata zaufania                         | Unknown unknowns / Research finding | M          | H      | Dzienny keep-alive (np. darmowy scheduled workflow) przed przekazaniem właścicielowi; dokumentuj ścieżkę restore; bez Supabase Pro |
| Rozjazd adaptera v14 z betą v15 i CLI `cf` → niepoprawna konfiguracja z poradników             | Devil's advocate                    | M          | M      | Pinuj `@astrojs/cloudflare` 14.x i `wrangler` 4.x; aktualizuj świadomie; nie kopiuj poleceń v15/`cf`                                                         |
| Speech-to-text po polsku: Web Speech API wysyła audio do Google, słabe wsparcie Safari/Firefox | Devil's advocate                    | H          | M      | Fallback tekstowy (jest w PRD); test 9/10 rozpoznań na początku; rozważ zewnętrzny STT z endpointem UE i ujawnij przetwarzanie audio                         |
| Odpowiedź AI > 10 s przy rosnącym kontekście historii                                          | Research finding                    | M          | M      | Mierz end-to-end; ogranicz prompt i liczbę wpisów w kontekście; streamuj odpowiedź; timeout z jawnym komunikatem błędu                                       |
| `imageService`/binding IMAGES auto-provision i billowanie; brak Sharp                          | Unknown unknowns                    | L          | L      | Nie używaj optymalizacji obrazów w MVP lub ustaw tryb jawnie i zweryfikuj binding                                                                            |
| Limity 64 MiB bundle / 1 s startup / 100 MB body po dodaniu SDK AI                             | Research finding                    | L          | M      | Sprawdź rozmiar bundla po dodaniu zależności AI; unikaj ciężkich polyfilli; ładuj SDK dynamicznie                                                            |
| Przekroczenie limitów Free (CPU/invocations/KV) wymusi zmianę architektury                     | Research finding                    | M          | M      | Pozostań na Free: monitoring, optymalizacja, prerender statycznych tras i ograniczanie botów; decyzja właściciela: bez płatnych planów |

## Getting Started

1. **Ustaw nazwę Workera.** W `wrangler.jsonc` zmień `"name": "10x-astro-starter"` na `"name": "warsztatex"`; pozostaw `main: "@astrojs/cloudflare/entrypoints/server"`, `assets.directory: "./dist"`, `compatibility_date` i `nodejs_compat`. Bez tej zmiany `wrangler deploy` wdroży pod nazwę startera.
2. **Zaloguj Wranglera.** `npx wrangler login` lokalnie; w CI użyj `CLOUDFLARE_API_TOKEN` ograniczonego do Workers Scripts:Edit na tym koncie (bez DNS i billing).
3. **Ustaw sekrety Workera.** `npx wrangler secret put SUPABASE_URL` oraz `npx wrangler secret put SUPABASE_KEY` — te same wartości co w `.dev.vars`.
4. **Zbuduj i wdróż.** `npm run build`, następnie `npx wrangler deploy`. Nie używaj `wrangler pages deploy` ani konfiguracji z adaptera v15/`cf` — projekt jest przypięty do `@astrojs/cloudflare` 14.4.3 i Wranglera 4.
5. **Zweryfikuj i zabezpiecz koszt.** Sprawdź `npx wrangler deployments list`, uruchom `npx wrangler tail warsztatex --format pretty` i wykonaj `BASE_URL=https://warsztatex.<subdomain>.workers.dev npm run smoke` (Supabase z wyłączonym potwierdzaniem e-maila). Pozostań na planach Free: monitoruj CPU/1102, ograniczaj ruch botów i utrzymuj lekkie middleware; nie włączaj Workers Paid.

## Out of Scope

The following were not evaluated in this research:

- Docker image configuration
- CI/CD pipeline setup
- Production-scale architecture (multi-region, HA, DR)
