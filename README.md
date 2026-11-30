# ProjectElumia Blueprint

## System Overview

Monorepo di **ProjectElumia**. Il repository contiene attualmente lo scaffold tecnico iniziale e la struttura documentale e operativa per lo sviluppo multi-agente basato su Elephant-Goldfish Model (EGM); **il prodotto e le relative funzionalità di dominio non sono ancora stati definiti**.

Lo stack baseline approvato comprende:
- **Client mobile / web (`apps/mobile/`):** React Native `0.88.1`, Expo SDK `~58.1.0`, TypeScript `~6.0.3`, Expo Router `~58.0.33`.
- **Backend API (`apps/api/`):** Python `>=3.13` (`uv`), FastAPI, Pydantic Settings.
- **Dati, autenticazione e storage (`supabase/`):** Supabase locale/cloud — PostgreSQL `17`, Supabase Auth, Supabase Storage.
- **Package condivisi pianificati (`packages/api-client/`):** directory predisposta nel workspace `pnpm`, attualmente vuota (nessun codice o manifest ancora creato).

**Esclusioni esplicite della prima fase:** Redis, worker asincroni dedicati e microservizi sono esclusi dall'architettura iniziale salvo approvazione esplicita tramite ADR.

## Local Interface & Invariants

- `[package.json:name="ProjectElumia"]` — Manifest root del monorepo (`type = "module"`, `devDependencies.supabase = "^3.4.0"`).
- `[package.json:packageManager="pnpm@12.23.0"]` / `[package.json:devEngines.packageManager]` — Vincolo sul gestore pacchetti JavaScript/TypeScript (`pnpm` `12.23.0`).
- `[pnpm-workspace.yaml:packages]` — Definizione dei workspace monorepo: `"apps/*"` e `"packages/*"`.
- `[AGENTS.md](./AGENTS.md)` — Regole operative permanenti del monorepo per agenti e collaboratori (gerarchia delle fonti di verità, confini di implementazione, sicurezza, dipendenze e gate umani).

## Subdirectories & System Boundaries

- `apps`: [./apps/README.md](./apps/README.md) - Contenitore delle applicazioni del monorepo:
  - `apps/api`: [./apps/api/README.md](./apps/api/README.md) - Backend Python 3.13 / FastAPI gestito con `uv` (espone `GET /health` in `[apps/api/app/main.py:health_check]` e lo stub CLI in `[apps/api/src/api/__init__.py:main]`).
  - `apps/mobile`: [./apps/mobile/README.md](./apps/mobile/README.md) - Client Expo / React Native / TypeScript con regole locali in [./apps/mobile/AGENTS.md](./apps/mobile/AGENTS.md) (le cartelle `src/` e `scripts/` ospitano attualmente solo lo starter temporaneo `create-expo-app`, escluso dai contratti permanenti).
- `packages/api-client` *(pianificato, vuoto)*: workspace predisposto da `[pnpm-workspace.yaml:packages]`, privo di file finché non verranno definiti i contratti API.
- `supabase`: configurazione locale Supabase CLI in [./supabase/config.jsonc](./supabase/config.jsonc) (`project_id = "ProjectElumia"`, PostgreSQL `17`, Auth, Storage); le cartelle `migrations/`, `snippets/` e `tests/` sono attualmente vuote.
- `docs`: documentazione di governance, architettura, requisiti, design, delivery e tooling indicizzata in [./docs/INDEX.md](./docs/INDEX.md) (include [AGENT_WORKFLOW.md](./docs/delivery/AGENT_WORKFLOW.md), [DEFINITION_OF_READY.md](./docs/delivery/DEFINITION_OF_READY.md), [DEFINITION_OF_DONE.md](./docs/delivery/DEFINITION_OF_DONE.md) e [AGENT_TOOLING.md](./docs/operations/AGENT_TOOLING.md)).

## Global Invariants

- `[AGENTS.md]` / `[.gitignore]` — È vietato introdurre `package-lock.json` o `yarn.lock`; usare `pnpm` alla root, `npx expo install <package>` in `apps/mobile/` e `uv` in `apps/api/`, sempre previa approvazione umana per nuove dipendenze o aggiornamenti.
- `[AGENTS.md]` — Gli agenti di implementazione non possono modificare autonomamente documenti approvati in `docs/product/`, `docs/requirements/`, `docs/designs/` o `docs/architecture/`, né inventare requisiti, endpoint o entità di dominio.
- `[AGENTS.md]` / `[.gitignore]` / `[supabase/.gitignore]` — È vietato creare, leggere per esporre, stampare nei log o versionare file `.env`, `.env.*` (eccetto `.env.example`), segreti, chiavi di servizio Supabase o contenuti di `supabase/.temp/`.
- `[AGENTS.md]` — Ogni futura tabella PostgreSQL, bucket Storage o endpoint API che accede a dati utente deve applicare il principio del minimo privilegio (Supabase Auth + RLS + policy Storage + validazione Pydantic/FastAPI).
- `[AGENTS.md]` — Nessun comando `git commit`, `git push` o operazione Git distruttiva può essere eseguito senza istruzione esplicita dell'utente.

## Global Side Effects

- `None` a livello applicativo integrato nello stato corrente dello scaffold (nessuna comunicazione attiva tra `apps/mobile`, `apps/api` e `supabase`, né migrazioni SQL applicate).

## System Verification

- **Root (`package.json`):** `[package.json:scripts.test]` è attualmente un placeholder che termina con errore (`echo "Error: no test specified" && exit 1`).
- **Backend (`apps/api/`):** eseguire `uv run ruff check` e `uv run pytest` dalla directory `apps/api/`.
- **Mobile (`apps/mobile/`):** eseguire `npx tsc --noEmit` dalla directory `apps/mobile/` (non eseguire `npx expo lint` finché ESLint non sarà approvato e configurato in `apps/mobile/package.json`).

### Debito tecnico iniziale rilevato (da valutare successivamente)

1. **Doppio entry point in `apps/api/`:** coesistenza tra l'app FastAPI `[apps/api/app/main.py:app]` e lo stub `[apps/api/src/api/__init__.py:main]` collegato a `[apps/api/pyproject.toml:project.scripts.api]`.
2. **Riferimento a seed SQL mancante in `supabase/`:** `[supabase/config.jsonc:db.seed]` ha `enabled = true` con `sql_paths = ["./seed.sql"]`, ma `supabase/seed.sql` non esiste ancora.
3. **Script `pnpm test` placeholder alla root:** `[package.json:scripts.test]` restituisce exit code `1`.
4. **Configurazioni di lint e test mancanti:** assenza di ESLint e test runner in `apps/mobile/package.json`, assenza della cartella `tests/` in `apps/api/` e `supabase/tests/` vuota.
5. **Residui del manifest root (`package.json`):** `[package.json:main="index.js"]` punta a un file non presente sul disco, manca `"private": true` nel manifest root del workspace e `[package.json:devEngines.packageManager.onFail="download"]` imposta il download automatico del package manager in caso di versione non allineata.
