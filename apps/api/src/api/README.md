# api (`src/api`)

## Overview

Pacchetto Python minimale generato dallo scaffold iniziale `uv init` (`apps/api/src/api/`) e referenziato dallo script CLI `api = "api:main"` in `[../../pyproject.toml:project.scripts.api]`. Contiene esclusivamente una funzione stub dimostrativa e nessuna logica di dominio o servizio HTTP.

## Interface

- `[__init__.py:main]` — Funzione `main() -> None` generata dallo scaffold `uv init`, registrata come entry point CLI del pacchetto.

## Invariants

- `None`

## Side Effects

- `[__init__.py:main]` — Scrive la stringa `"Hello from api!"` sullo standard output tramite `print(...)`.

## Verification

- Run: `uv run ruff check` (dalla directory `apps/api/`)
- Run: `uv run pytest` (dalla directory `apps/api/`; debito tecnico aperto: non è ancora presente una directory `tests/` con casi di test configurati)
