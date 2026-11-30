# Indice della Documentazione (`docs/INDEX.md`)

Questo indice è la mappa centrale della documentazione di `ProjectElumia`. Ogni agente e collaboratore deve consultarlo per individuare i documenti vigenti e mantenerlo aggiornato quando vengono aggiunti, spostati o deprecati file permanenti.

## Documenti attivi

| Documento | Percorso | Responsabilità | Stato |
| :--- | :--- | :--- | :--- |
| Istruzioni centrali | [AGENTS.md](../AGENTS.md) | Regole permanenti del monorepo per agenti AI e collaboratori | Attivo |
| Root Blueprint (Hay) | [README.md](../README.md) | Panoramica del monorepo, confini tra sottosistemi, invarianti globali e stato verifiche | Attivo |
| Blueprint Applicazioni | [apps/README.md](../apps/README.md) | Indice intermedio EGM delle applicazioni eseguibili (`api`, `mobile`) | Attivo |
| Contratto Backend API | [apps/api/README.md](../apps/api/README.md) | Contratto EGM del workspace `apps/api` (manifest `uv`, invarianti, verifica, debito tecnico) | Attivo |
| Contratto Modulo FastAPI | [apps/api/app/README.md](../apps/api/app/README.md) | Contratto EGM (*Peanuts*) dell'app ASGI FastAPI (`GET /health`) | Attivo |
| Blueprint Layout `src` API | [apps/api/src/README.md](../apps/api/src/README.md) | Indice intermedio EGM del layout `apps/api/src/` | Attivo |
| Contratto Stub CLI `api` | [apps/api/src/api/README.md](../apps/api/src/api/README.md) | Contratto EGM (*Peanuts*) dello stub `uv init` (`src/api/__init__.py`) | Attivo |
| Istruzioni locali Mobile | [apps/mobile/AGENTS.md](../apps/mobile/AGENTS.md) | Regole specifiche per Expo SDK 58, React Native, Expo Router ed EAS allineate alla root | Attivo |
| Contratto Client Mobile | [apps/mobile/README.md](../apps/mobile/README.md) | Contratto EGM (*Peanuts*) del pacchetto `mobile` (escluso lo starter demo temporaneo) | Attivo |
| Indice documentazione | [INDEX.md](INDEX.md) | Mappa centrale dei documenti e delle cartelle `docs/` | Attivo |
| Workflow multi-agente | [AGENT_WORKFLOW.md](delivery/AGENT_WORKFLOW.md) | Ruoli, fasi operative, handoff, vincoli sugli agenti e gate di approvazione | Attivo |
| Definition of Ready | [DEFINITION_OF_READY.md](delivery/DEFINITION_OF_READY.md) | Criteri minimi per avviare l'implementazione di story/task | Attivo |
| Definition of Done | [DEFINITION_OF_DONE.md](delivery/DEFINITION_OF_DONE.md) | Criteri di completamento e verifica prima della chiusura | Attivo |
| Tooling degli agenti | [AGENT_TOOLING.md](operations/AGENT_TOOLING.md) | Plugin EGM, raccordo con il workflow, reviewer Goldfish, subagent e portabilità | Attivo |
| Template ADR | [ADR_TEMPLATE.md](templates/ADR_TEMPLATE.md) | Modello standard per le Architectural Decision Records | Attivo (template) |
| Template User Story | [USER_STORY_TEMPLATE.md](templates/USER_STORY_TEMPLATE.md) | Modello standard per la stesura delle user story | Attivo (template) |
| Template Task | [TASK_TEMPLATE.md](templates/TASK_TEMPLATE.md) | Modello standard per la scomposizione in task tecnici | Attivo (template) |

## Mappa delle cartelle `docs/`

| Cartella | Scopo previsto | Stato attuale |
| :--- | :--- | :--- |
| `docs/product/` | Visione, obiettivi di prodotto e perimetro approvato | Vuota (prodotto non ancora definito) |
| `docs/requirements/` | Documentazione dei requisiti approvati e contenitore delle user story | Contiene `user-stories/` |
| `docs/requirements/user-stories/` | User story approvate derivate dal template [USER_STORY_TEMPLATE.md](templates/USER_STORY_TEMPLATE.md) | Vuota (nessuna user story generata) |
| `docs/designs/` | Brief architetturali e design tecnici trasversali approvati (standard EGM) | Popolata solo dalla sottocartella `features/` (nessun design ancora creato) |
| `docs/designs/features/` | Specifiche e design tecnici approvati per singole feature | Vuota |
| `docs/architecture/` | Documentazione architetturale approvata e contenitore delle ADR | Contiene `adr/` |
| `docs/architecture/adr/` | Architectural Decision Records generate con [ADR_TEMPLATE.md](templates/ADR_TEMPLATE.md) | Vuota (nessuna ADR creata) |
| `docs/delivery/` | Regole del ciclo di delivery (`AGENT_WORKFLOW`, `DoR`, `DoD`) | Popolata |
| `docs/delivery/tasks/` | Task operativi derivati dalle user story con [TASK_TEMPLATE.md](templates/TASK_TEMPLATE.md) | Vuota (nessun task generato) |
| `docs/operations/` | Documentazione operativa, runbook e tooling agenti | Popolata ([AGENT_TOOLING.md](operations/AGENT_TOOLING.md)) |
| `docs/templates/` | Modelli standard riutilizzabili per ADR, user story e task | Popolata |

## Esclusioni temporanee dal bootstrap EGM

Le directory `apps/mobile/scripts/` e `apps/mobile/src/**` contengono attualmente solo il codice dimostrativo di `create-expo-app` e sono temporaneamente escluse dai contratti `README.md` permanenti finché lo starter non verrà resettato e sostituito da codice di prodotto approvato.

## Regole di manutenzione

1. Ogni nuovo documento permanente in `docs/` o contratto `README.md` deve essere registrato nella tabella *Documenti attivi* all'interno della stessa modifica che lo introduce.
2. Le bozze temporanee di lavoro (es. in `.dev/docs/` o nella directory artefatti dell'harness) non vanno indicizzate qui finché non sono approvate dall'utente.
3. I documenti superati devono essere marcati esplicitamente come `Deprecated` o `Superseded` con link al documento sostitutivo, senza lasciare riferimenti ambigui.
