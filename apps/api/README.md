# api (`apps/api`)

## Overview

Workspace del backend Python/FastAPI del monorepo `ProjectElumia`, configurato tramite `[pyproject.toml:project]` e gestito con `uv` su Python 3.13 (`[.python-version:3.13]`). Lo stato corrente corrisponde allo scheletro iniziale del servizio senza logica di dominio né persistenza implementata; le regole operative globali sono definite in [../../AGENTS.md](../../AGENTS.md).

**Debito tecnico aperto:** nel workspace coesistono attualmente due entry point distinti da valutare e riallineare successivamente: il servizio ASGI FastAPI in `app/main.py` (`[app/main.py:app]`) e lo stub CLI `src/api/__init__.py` (`[src/api/__init__.py:main]`) associato a `[pyproject.toml:project.scripts.api]`.

## Interface

- `[pyproject.toml:project]` — Manifest del pacchetto Python `api` (`version = "0.1.0"`, `requires-python = ">=3.13"`, dipendenze runtime `fastapi[standard]>=0.165.0` e `pydantic-settings>=2.16.3`).
- `[pyproject.toml:project.scripts.api]` — Entry point CLI registrato come `api = "api:main"` (risolto su `src/api/__init__.py`).
- `[pyproject.toml:build-system]` — Build backend `uv_build` (`uv_build>=0.13.10,<0.14.0`).
- `[pyproject.toml:dependency-groups.dev]` — Dipendenze di sviluppo e verifica (`httpx>=0.29.0`, `pytest>=9.2.0`, `pytest-asyncio>=1.5.0`, `ruff>=0.17.6`).
- `[.python-version:3.13]` — Versione Python fissata a `3.13` per l'ambiente locale.
- `app`: [./app/README.md](./app/README.md) — Modulo applicativo HTTP FastAPI con istanza `app` e rotta `GET /health`.
- `src`: [./src/README.md](./src/README.md) — Layout `src/` contenente il pacchetto stub `src/api` generato da `uv init`.

## Invariants

- `[pyproject.toml:project.requires-python]` — L'ambiente di esecuzione richiede Python `>=3.13` (coerente con `[.python-version:3.13]`).
- `[../../AGENTS.md]` — Le dipendenze Python devono essere gestite esclusivamente con `uv` tramite `pyproject.toml` e `uv.lock`; l'aggiunta o l'aggiornamento di librerie richiede motivazione tecnica e approvazione umana esplicita.
- `[../../AGENTS.md]` — Redis, worker asincroni dedicati e microservizi sono esclusi dallo scope iniziale salvo ADR in stato `Accepted`; è vietato introdurre endpoint o entità di dominio non approvati.
- `[../../AGENTS.md]` — Validazione obbligatoria di input e payload ai confini API (FastAPI / Pydantic) e divieto assoluto di creare, leggere per esporre, stampare nei log o versionare file `.env` (eccetto `.env.example`) o segreti.

## Side Effects

- `[src/api/__init__.py:main]` — L'invocazione dello script CLI `[pyproject.toml:project.scripts.api]` scrive `"Hello from api!"` su `stdout`; non sono presenti accessi a database, filesystem o rete esterna.

## Verification

- Run: `uv run ruff check` (dalla directory `apps/api/`)
- Run: `uv run pytest` (dalla directory `apps/api/`; debito tecnico aperto: non esiste ancora una directory `tests/` né casi di test configurati nel workspace)
