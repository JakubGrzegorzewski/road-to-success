# Droga do sukcesu

Aplikacja do planowania i prowadzenia prób na stopnie harcerskie i instruktorskie. Działa na telefonie i komputerze, także offline (PWA). Generuje PDF próby i synchronizuje dane między urządzeniami (np. opiekun ↔ podopieczny) bez przechowywania ich na serwerze.

- Plan architektury: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Co zostało zrobione i czym różni się od planu: [docs/IMPLEMENTATION.md](docs/IMPLEMENTATION.md)
- Komentarze opiekuna i zakładka Pomoc (plan i stan wdrożenia): [docs/COMMENTS-AND-HELP.md](docs/COMMENTS-AND-HELP.md)
- Wygląd: brief, kolory, typografia i zasady („szlak”): [docs/DESIGN.md](docs/DESIGN.md)

## W skrócie

- **Local-first.** Wszystkie dane są w jednym dokumencie [Yjs](https://yjs.dev) zapisanym w IndexedDB przeglądarki (`y-indexeddb`). Każde urządzenie ma pełną kopię.
- **Synchronizacja P2P.** `y-webrtc` łączy urządzenia bezpośrednio przez WebRTC. Ruch jest szyfrowany kluczem z linku do pokoju, a link nie trafia na serwer (klucz jest w części `#…` adresu).
- **Serwer bez danych.** Cloudflare Worker serwuje statyczną aplikację, pomaga urządzeniom się odnaleźć (`/signal`, Durable Object) i wydaje krótkotrwałe poświadczenia TURN (`/api/turn`). Niczego nie zapisuje.
- **Kopie zapasowe.** Plik `.rts` (aktualizacja Yjs i pliki załączników). Import scala dane, niczego nie nadpisuje.
- **PDF z danych.** `pdfmake` (ładowany na żądanie). Na telefonie plik trafia do arkusza udostępniania, na komputerze jest pobierany.
- **Sprawozdania i wersje zadań.** Osobna zakładka Sprawozdanie (otwiera się po zamknięciu wszystkich zadań) z tekstem, zdjęciami i PDF-ami do każdego zadania oraz plikiem PDF lub ZIP. Pliki są poza dokumentem Yjs (IndexedDB adresowane SHA-256) i przechodzą między urządzeniami osobnym kanałem WebRTC. Po otwarciu próby zmiana zadania archiwizuje poprzednią wersję.
- **Komentarze.** Uwagi opiekuna i odpowiedzi podopiecznego przy zadaniach, wymaganiach i całej próbie, z oznaczaniem „Załatwione”. Synchronizują się jak reszta danych.
- **Pomoc.** Poradniki w Markdown (`src/help/<język>/*.md`) kompilowane do HTML przy budowaniu (`vite/helpMarkdown.ts`), z wyszukiwarką i linkami „?” na ekranach. Działają offline.

## Uruchomienie lokalne

```bash
npm install
npm run dev          # Vite, http://localhost:5173 — bez serwera sygnalizacyjnego (sync nie połączy urządzeń)
npm run worker:dev   # build + wrangler dev, http://localhost:8787 — pełna aplikacja z /signal i /api/turn
```

Synchronizacja wymaga bezpiecznego kontekstu (HTTPS albo `localhost`). Żeby używać Vite i Workera jednocześnie, uruchom `npx wrangler dev` w osobnym terminalu i ustaw `VITE_SIGNALING_URL=ws://localhost:8787/signal` (np. w `.env.local`) oraz `ALLOWED_ORIGINS=http://localhost:5173` w `.dev.vars`.

## Testy

```bash
npm run typecheck    # vue-tsc (aplikacja), tsc (configi), tsc (worker)
npm test             # Vitest: fasady na Y.Doc, migracja z Dexie, scalanie, eksport/import, PDF, worker
npm run build
npm run test:worker  # prawdziwy Worker + Durable Object w lokalnym workerd (po buildzie)
npm run test:e2e     # Playwright: telefon 360 px, PDF, kopia zapasowa, synchronizacja dwóch przeglądarek, komentarze, pomoc
npm run verify       # typecheck + test + build + test:worker
npm run help:screens # odświeża zrzuty ekranu do poradników (src/help/img/*.webp)
```

Przed pierwszym `test:e2e`: `npx playwright install chromium`.

## Wdrożenie (Cloudflare)

Jedna ścieżka: statyczna aplikacja i Worker w jednym projekcie (`wrangler.jsonc`).

```bash
npx wrangler login
npm run deploy                     # vite build + wrangler deploy (produkcja)
```

GitHub Actions (`.github/workflows/deploy.yml`) na każdym pushu do `main` i `dev` oraz na każdym PR uruchamia typecheck, testy, build, test Workera i E2E. Po pushu do `main` może też wdrożyć aplikację, jeśli repozytorium ma sekrety `CLOUDFLARE_API_TOKEN` i `CLOUDFLARE_ACCOUNT_ID` (obecnie wdraża Workers Builds, więc tych sekretów nie ma).

### Wersja deweloperska (`dev.grzegorzewski.app`)

Produkcję (`grzegorzewski.app`) wdraża Cloudflare Workers Builds z gałęzi `main` (Worker `road-to-success`). Wersję deweloperską wdraża tak samo osobny Worker `road-to-success-dev` (środowisko `env.dev` w `wrangler.jsonc`) z gałęzi `dev`. Ma własny Durable Object i limit zapytań, więc nie miesza się z produkcją. Domenę `dev.grzegorzewski.app` (rekord DNS i certyfikat) Cloudflare tworzy sam przy wdrożeniu.

Ustawienia Workera `road-to-success-dev` w Cloudflare (Settings → Build): repozytorium to samo co produkcja, gałąź produkcyjna `dev`, polecenie budowania `npm run build`, polecenie wdrożenia `npx wrangler deploy --env dev`, buildy dla innych gałęzi wyłączone.

```bash
npm run deploy:dev                               # ręcznie, z własnego komputera (npx wrangler login)
npx wrangler secret put TURN_KEY_ID --env dev    # sekrety TURN ustawia się osobno dla dev
```

### TURN (łączenie przez sieci komórkowe)

Bez TURN urządzenia łączą się bezpośrednio (STUN). To zwykle działa w jednej sieci Wi-Fi, ale często zawodzi między LTE a Wi-Fi. W produkcji skonfiguruj jednego dostawcę:

| Dostawca | Konfiguracja |
|---|---|
| Cloudflare Realtime TURN | `npx wrangler secret put TURN_KEY_ID` i `npx wrangler secret put TURN_KEY_API_TOKEN` |
| coturn (`use-auth-secret`) | `npx wrangler secret put TURN_SHARED_SECRET` oraz zmienna `TURN_URLS` w `wrangler.jsonc`, np. `turn:turn.example.org:3478,turns:turn.example.org:5349` |

Czas ważności poświadczeń ustawia `TURN_TTL` (sekundy, domyślnie 4 h).

## Dane i prywatność

- Dane (także osobowe podopiecznych) są tylko na urządzeniach użytkowników. Serwer widzi wyłącznie zaszyfrowane wiadomości sygnalizacyjne.
- Link do pokoju daje pełny dostęp (odczyt i zapis). „Zmień pokój” w ekranie Synchronizacja tworzy nowy pokój i klucz, czyli odbiera dostęp urządzeniom ze starym linkiem.
- Dane z wersji 1.x (Dexie, baza `RoadSuccessDB`) są przenoszone automatycznie przy pierwszym uruchomieniu. Stara baza zostaje jako kopia zapasowa.
- Gdy wszystkie urządzenia zginą, dane znikną. Aplikacja przypomina o kopii `.rts` co 14 dni.

## Struktura

```
src/
  scripts/
    store/      Y.Doc, IndexedDB, zdarzenia, migracja z Dexie, synchronizacja kart
    database/   fasady: User, RankInProgress, Task, Comment (Yjs; TaskComment = stara nazwa) oraz Rank, Requirement (statyczny JSON)
    sync/       pokój i link, y-webrtc, serwery ICE, przesyłanie plików (kanał rts-files)
    files/      magazyn plików załączników (IndexedDB, SHA-256), zmniejszanie zdjęć, sprzątanie
    export/     kopie .rts / JSON
    pdf/        widok-model, pdfmake, przekazanie pliku (share/download)
  views/        Próby, Próba, Dodaj osobę, Synchronizacja, Dołącz, Ustawienia, Pomoc, Poradnik
  components/Comments/  wątki komentarzy, kompozytor, panel otwartych uwag
  help/         poradniki: pl/*.md (źródło), en/*.md (tłumaczenia), img/*.webp (zrzuty)
  assets/ranks/ ikony stopni i tła dokumentów A4
vite/           wtyczka Vite: Markdown poradników → moduły JS
worker/         Cloudflare Worker: /signal (Durable Object), /api/turn
tests/          unit, worker, e2e
```
