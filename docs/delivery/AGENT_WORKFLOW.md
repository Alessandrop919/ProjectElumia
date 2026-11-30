# Workflow Collaborativo Multi-Agente (`AGENT_WORKFLOW.md`)

Questo documento definisce come più agenti AI collaborano con l'utente su `ProjectElumia`. È indipendente dal provider, dal modello e dall'harness utilizzato. La mappatura sugli strumenti concreti dell'ambiente corrente è mantenuta separatamente in [AGENT_TOOLING.md](../operations/AGENT_TOOLING.md).

## Ruoli logici

| Ruolo | Responsabilità principali | Output tipici |
| :--- | :--- | :--- |
| **Product / Requirements Analyst** | Trasforma requisiti approvati dall'utente in user story chiare, con criteri di accettazione e *Out of Scope*. | File in `docs/product/`, `docs/requirements/user-stories/` |
| **Architecture / Design Author** | Definisce brief/design tecnici e prepara ADR per scelte architetturali rilevanti. | File in `docs/designs/`, `docs/designs/features/`, `docs/architecture/adr/` |
| **Area Implementer** | Implementa modifiche circoscritte dentro la propria area (`apps/mobile`, `apps/api`, `supabase`, `packages/api-client`). | Codice sorgente, migrazioni, test locali |
| **Independent Reviewer** | Esegue revisione critica in contesto isolato rispetto all'autore, verificando semplicità, sicurezza, aderenza e completezza. | Report di revisione strutturato |
| **Verification / QA Agent** | Esegue test, typecheck, lint e controlli sui riferimenti; riporta solo esiti osservati dopo l'ultima modifica. | Report di verifica |
| **Orchestrator** | Coordina task paralleli su aree non sovrapposte, verifica i handoff e consolida i risultati per l'utente. | Piano di coordinamento e riepilogo |

**Autorità finale:** l'utente umano è l'unico decisore su obiettivi di prodotto, accettazione delle ADR, introduzione di dipendenze/servizi, modifiche di sicurezza/DB e operazioni Git (`commit`, `push`, branch).

## Ciclo di vita del lavoro

### Fase 1 — Definizione e analisi (Input umano obbligatorio)
1. L'utente fornisce o approva l'obiettivo funzionale.
2. Il ruolo *Product / Requirements Analyst* formalizza il requisito in `docs/product/` o in una User Story in `docs/requirements/user-stories/` usando [USER_STORY_TEMPLATE.md](../templates/USER_STORY_TEMPLATE.md).
3. **Human Gate:** l'utente approva requisiti e perimetro prima che inizi il design o la codifica.

### Fase 2 — Design tecnico e ADR
1. Per modifiche non banali o trasversali a più aree (`mobile`, `api`, `supabase`), il ruolo *Architecture / Design Author* redige un documento di design in `docs/designs/` (per scelte di sistema trasversali) o in `docs/designs/features/` (per singole feature) e le eventuali ADR in stato `Proposed` in `docs/architecture/adr/` usando [ADR_TEMPLATE.md](../templates/ADR_TEMPLATE.md).
2. Un *Independent Reviewer* (in contesto isolato) revisiona il design e segnala lacune, assunzioni nascoste o violazioni dei confini iniziali.
3. **Human Gate:** l'utente approva il design e l'eventuale passaggio della ADR a `Accepted`.

### Fase 3 — Scomposizione in Task e controllo DoR
1. La User Story approvata viene scomposta in task atomici in `docs/delivery/tasks/` usando [TASK_TEMPLATE.md](../templates/TASK_TEMPLATE.md), evitando che due agenti modifichino gli stessi file in parallelo.
2. Ogni task viene verificato rispetto a [DEFINITION_OF_READY.md](DEFINITION_OF_READY.md) prima di passare a `In Progress`.

### Fase 4 — Implementazione delimitata per area
1. L'agente assegnato verifica `git status` e legge [AGENTS.md](../../AGENTS.md) più l'eventuale `AGENTS.md` locale (es. [apps/mobile/AGENTS.md](../../apps/mobile/AGENTS.md)) e i contratti `README.md` dell'area interessata.
2. Applica esclusivamente le modifiche necessarie al task, usando i gestori dipendenze corretti (`pnpm`, `npx expo install` in `apps/mobile/`, `uv` in `apps/api/`).
3. Il ruolo *Area Implementer* **non può modificare autonomamente** documenti approvati in `docs/product/`, `docs/requirements/`, `docs/designs/` o `docs/architecture/`: se emerge un conflitto di istruzioni, un requisito mancante o la necessità di modificare documenti approvati, si ferma, segnala la modifica richiesta e attende approvazione umana.

### Fase 5 — Verifica tecnica
1. Il ruolo *Area Implementer* o *Verification / QA Agent* esegue i controlli dell'area toccata (`tsc`, lint quando configurato, `pytest`, `ruff`, controlli migrazioni) dopo l'ultima modifica, senza avviare né accettare installazioni automatiche di dipendenze mancanti.
2. Vengono riportati esclusivamente comandi realmente eseguiti ed esiti osservati; se manca una suite di test o un linter, viene dichiarato apertamente.

### Fase 6 — Revisione indipendente
1. Prima della chiusura, un *Independent Reviewer* privo della cronologia dell'autore esamina il diff, i test eseguiti e l'allineamento con i requisiti e le regole di sicurezza.
2. I rilievi bloccanti tornano all'autore per la risoluzione e vengono nuovamente verificati.

### Fase 7 — Chiusura (DoD) e Human Gate finale
1. Verifica integrale di [DEFINITION_OF_DONE.md](DEFINITION_OF_DONE.md) e aggiornamento di [docs/INDEX.md](../INDEX.md) se sono stati creati documenti permanenti.
2. Consegna all'utente del riepilogo finale con file modificati, verifiche eseguite ed eventuali punti aperti.
3. **Human Gate:** revisione finale e gestione Git (`git add`, `git commit`, `git push`) restano a carico o su comando esplicito dell'utente.

## Regole di passaggio di consegne (Handoff)

Ogni passaggio tra agenti deve essere auto-contenuto e basato su file nel repository, non sulla memoria implicita di una sessione. Un handoff valido specifica sempre:

- **Identificativo:** User Story / Task di riferimento.
- **Stato dei file:** elenco esatto dei file letti, creati o modificati.
- **Decisioni e assunzioni verificate:** cosa è stato confermato da codice o documenti approvati.
- **Verifiche eseguite:** comandi eseguiti ed esito esatto (o assenza dichiarata della suite).
- **Rischi o blocchi aperti:** eventuali discrepanze, conflitti di configurazione o decisioni che richiedono intervento umano.

## Gestione di conflitti e scostamenti (Drift)

- Se un agente rileva discrepanze tra codice e documentazione, **non inventa** la risposta corretta: documenta la discrepanza, indica la fonte di verità prioritaria secondo [AGENTS.md](../../AGENTS.md) e chiede conferma quando serve una modifica di contratto o architettura.
- Per la guida pratica all'uso di workflow strutturati, revisioni in contesto isolato e report di drift nell'ambiente corrente, consultare [AGENT_TOOLING.md](../operations/AGENT_TOOLING.md).
