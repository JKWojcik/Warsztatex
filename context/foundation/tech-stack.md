---
starter_id: 10x-astro-starter
package_manager: npm
project_name: warsztatex
hints:
  language_family: js
  team_size: solo
  deployment_target: cloudflare-pages
  ci_provider: github-actions
  ci_default_flow: auto-deploy-on-merge
  bootstrapper_confidence: first-class
  path_taken: standard
  quality_override: false
  self_check_answers: null
  has_auth: true
  has_payments: false
  has_realtime: false
  has_ai: true
  has_background_jobs: false
---

## Why this stack

Jednoosobowy projekt web-app o średniej skali i 4-tygodniowym MVP z auth i AI w zakresie. Rekomendowany domyślny starter dla `(web-app, js)` to 10x Astro Starter: Astro + React + TypeScript + Supabase (PostgreSQL, auth, storage) + Cloudflare Pages. Daje gotowe konto i logowanie, bazę oraz edge deploy od pierwszego dnia, przechodzi wszystkie cztery bramki agent-friendly i ma first-class scaffolding — zarejestrowany, poprawny CLI, choć nieprzetestowany end-to-end. Integracja AI nie jest częścią startera i nie ma w zestawie startera z AI pierwszorzędnie, więc dodajemy ją ręcznie: wywołania LLM z API route/Workera, a speech-to-text po polsku przez Web Speech API albo Whisper. Deployment na Cloudflare Pages, CI na GitHub Actions z auto-deployem po merge do main.
