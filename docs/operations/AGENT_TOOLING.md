# Tooling degli Agenti e Portabilità (`AGENT_TOOLING.md`)

Questo è l'unico documento del progetto che descrive gli strumenti specifici dell'ambiente agentico corrente e la loro mappatura verso altri harness. Tutto il resto della governance ([AGENTS.md](../../AGENTS.md), [AGENT_WORKFLOW.md](../delivery/AGENT_WORKFLOW.md), template e checklist) rimane neutrale rispetto a provider, modelli e tool proprietari.

## Contesto attuale e obiettivo di portabilità

- **Ambiente corrente:** il progetto viene sviluppato tramite **Antigravity** con modelli Google.
- **Orizzonte di portabilità:** la struttura documentale è progettata per consentire il passaggio o l'uso parallelo di altri ambienti agentici come **Claude Code** o **Codex** senza riscrivere le regole di progetto.

## Plugin EGM installato

Nel contesto locale è installato il plugin **Elephant-Goldfish Model (`egm`)**, versione `0.1.1` (licenza `Apache-2.0`, repository `https://github.com/google/elephant-goldfish-model`), collocato tipicamente su Antigravity nella directory globale dei plugin (`~/.gemini/config/plugins/egm/`).

Il modello EGM separa due ruoli cognitivi:
- **Elephant (contesto completo):** l'agente principale che mantiene la memoria del lavoro, raccoglie requisiti, redige documenti e applica le modifiche.
- **Goldfish (contesto pulito):** subagent indipendenti che operano senza cronologia della conversazione madre per individuare omissioni, assunzioni implicite, incongruenze e rischi.

## Skill EGM disponibili

Tutte le skill del plugin dichiarano `disable-model-invocation: true` nei rispettivi `SKILL.md`: **non si attivano automaticamente**, ma richiedono invocazione esplicita dell'utente.

| Skill | Scopo | Quando usarla |
| :--- | :--- | :--- |
| `egm-bootstrap` | Genera o aggiorna i contratti di directory (`README.md` o `EGM.md`) con formato *Peanuts* (foglie) e *Hay* (blueprint di radice/intermedi). | Per mappare interfacce, invarianti e side effect reali del codice. |
| `egm-brainstorm` | Ideazione interattiva che trasforma idee grezze in ipotesi strutturate e produce un *concepts brief* / RFC. | All'inizio della definizione di prodotto o di una nuova macro-feature. |
| `egm-draft` | Stesura guidata sezione-per-sezione di un documento di design a partire dal brief approvato. | Dopo l'allineamento sui requisiti, prima dell'implementazione. |
| `egm-review` | Esegue il protocollo di revisione multi-fase con reviewer Goldfish su documenti di design. | Per validare un design doc o un piano prima dell'approvazione. |
| `egm-review-loop` | Esegue un ciclo automatizzato di revisione antagonistica rispetto a standard qualitativi e template, applicando i fix approvati. | Per audit iterativi su design doc, specifiche, piani o README. |
| `egm-resolve` | Ingestione strutturata dei report di deficienza Goldfish con gestione interattiva dei fix e dei punti aperti. | Dopo una revisione Goldfish per risolvere i rilievi in modo tracciabile. |
| `egm-drift-report` | Confronta documenti di design o contratti `README.md` con il codice reale per individuare scostamenti e allucinazioni doc-to-code. | Dopo refactor, modifiche architetturali o per verifiche periodiche di coerenza. |
| `egm-lite` | Protocollo leggero in 5 passi per iterazioni rapide, revisioni circoscritte di specifiche, bug fix e refactor. | Per interventi piccoli che non richiedono un design doc completo. |

### Modalità di invocazione esplicita

Poiché le skill hanno `disable-model-invocation: true`, la modalità di attivazione varia per ambiente:
1. **Antigravity App e Antigravity for IDEs:** la forma slash `/egm-*` non è verificata ufficialmente dal plugin (`docs/harnesses.md` del plugin EGM). Come **convenzione operativa adottata dal progetto** (non regola canonica upstream), si richiede esplicitamente all'agente di leggere integralmente il file `SKILL.md` sotto `~/.gemini/config/plugins/egm/skills/<nome-skill>/SKILL.md` (nota: Antigravity IDE standalone non espone la delega in contesto isolato richiesta per i reviewer Goldfish).
2. **Claude Code e Antigravity CLI (`agy`):** si utilizza il comando con prefisso di namespace `/egm:egm-<nome>` (es. `/egm:egm-brainstorm`, `/egm:egm-draft`, `/egm:egm-review`).
3. **Codex:** si seleziona la skill corrispondente tramite lo *skill picker* dell'ambiente.
4. **ChatGPT workspace:** per le importazioni a livello di workspace, le skill vengono invocate tramite `@egm`.

Finché una skill non viene richiesta esplicitamente dall'utente, l'agente non deve applicarla di propria iniziativa.

### Raccordo tra ciclo di delivery (`AGENT_WORKFLOW.md`), template nativi e rubriche di revisione EGM

Non è presente un `DESIGN_TEMPLATE.md` statico in `docs/templates/` perché le skill di ideazione e stesura del plugin EGM dispongono già dei propri template nativi:
- `egm-brainstorm` struttura il brief tramite il template inline `concepts_brief.md` definito in `skills/egm-brainstorm/SKILL.md`;
- `egm-draft` redige il documento di design seguendo il template nativo `skills/egm-draft/references/design_doc.md` (senza valutare la bozza contro `zoom-out-standard.md` durante la stesura).

I **cinque** file presenti in `~/.gemini/config/plugins/egm/resources/document_standards/` **non sono template di stesura**, bensì **rubriche qualitative utilizzate in fase di revisione** da `egm-review` ed `egm-review-loop`:
- `zoom-out-standard.md` — semplicità architetturale, minimalismo e riuso (`egm-review` Stage 5 e Stage 8; `egm-review-loop`);
- `feature-spec-standard.md` — qualità e completezza della specifica funzionale/architetturale (`egm-review` Stage 7; `egm-review-loop`);
- `implementation-readiness-standard.md` — eseguibilità senza ambiguità del piano implementativo (`egm-review` Stage 9; `egm-review-loop`);
- `heilmeier-standard.md` — chiarezza di problema, obiettivi, rischi e criteri di successo per proposte/RFC (`egm-review-loop`);
- `re-implementation-standard.md` — accuratezza zero-assumption nella documentazione dello stato reale del codice (`egm-review-loop`).

| Fase in `AGENT_WORKFLOW.md` | Skill e Template di stesura | Rubriche di revisione (`egm-review` / `egm-review-loop`) | Destinazione approvata nel repository |
| :--- | :--- | :--- | :--- |
| **Fase 1 — Analisi e concept** | `egm-brainstorm` (template inline `concepts_brief.md`) + `USER_STORY_TEMPLATE.md` | Opzionale: `heilmeier-standard.md` via `egm-review-loop` | Brief/visione in `docs/product/` o `docs/designs/`; user story in `docs/requirements/user-stories/` |
| **Fase 2 — Design tecnico e ADR** | `egm-draft` (`skills/egm-draft/references/design_doc.md`) + `ADR_TEMPLATE.md` | `egm-review` (`zoom-out-standard.md`, `feature-spec-standard.md`, `implementation-readiness-standard.md`) + `egm-resolve` | Design trasversali in `docs/designs/`, design di feature in `docs/designs/features/`, ADR in `docs/architecture/adr/` |
| **Fase 3 — Readiness e Task** | `TASK_TEMPLATE.md` | Verifica su `implementation-readiness-standard.md` (completata nello Stage 9 di `egm-review` o via `egm-review-loop`) | Task atomici in `docs/delivery/tasks/` |
| **Fase 4–6 — Iterazioni rapide / Review** | `egm-lite` | `egm-review-loop` (con rubrica pertinente al target) | Codice di area + report/bozze temporanee fuori repo o in `.dev/docs/` (ignorata da `.gitignore`) |
| **Allineamento contratti codice** | `egm-bootstrap` (`skills/egm-bootstrap/references/templates.md`) | `egm-drift-report` / `re-implementation-standard.md` via `egm-review-loop` | Contratti `README.md` (*Peanuts* e *Hay*) solo sulle directory di codice stabili incluse nello scope approvato |

## Reviewer Goldfish (8 persone di revisione)

Il plugin `egm` mette a disposizione 8 reviewer specializzati, ciascuno focalizzato su una dimensione critica distinta:

| Nome agente | File persona (`agents/`) | Ruolo | Focus della revisione |
| :--- | :--- | :--- | :--- |
| `egm-zoom-out` | `agents/zoom_out.md` | Skeptical Architect | Semplicità ad alta quota, minimalismo, YAGNI, riuso di codice esistente. |
| `egm-comprehension` | `agents/comprehension.md` | Naive Reader | Zero conoscenza implicita presupposta; segnala acronimi, termini non definiti e salti logici. |
| `egm-design` | `agents/design_critic.md` | Hostile Design Critic | Architettura, scalabilità, costi infrastrutturali e rischi non mitigati. |
| `egm-codebase-details` | `agents/codebase_details.md` | Pedantic Technical Quality Auditor | Verifica puntuale rispetto al codice reale del repository e alle librerie già disponibili. |
| `egm-implementation-readiness` | `agents/implementation_readiness.md` | Pragmatic Tech Lead | Verifica che i piani siano eseguibili senza ambiguità e non lascino scelte aperte all'implementatore. |
| `egm-inventive-catalyst` | `agents/inventive_catalyst.md` | Inventive Problem-Solver | Applicazione di principi TRIZ per eliminare contraddizioni di sistema senza compromessi. |
| `egm-structural` | `agents/structural.md` | Structural Layout Validator | Gerarchia dei titoli, simmetria, formattazione Markdown e conformità ai template. |
| `egm-style` | `agents/style.md` | Technical Copy Editor | Chiarezza, precisione, concisione, tono oggettivo e rimozione di testo superfluo. |

> **Nota di portabilità verso Codex (`egm-design` $\rightarrow$ `agents/design_critic.md`):** negli harness che non registrano *named personas* (come **Codex**), il subagent generico deve leggere direttamente il file Markdown in `agents/`. Mentre gli altri agenti seguono la conversione diretta del nome senza prefisso `egm-`, l'agente `egm-design` mappa al file **`agents/design_critic.md`** (e non `agents/design.md`, come documentato in `docs/codex.md` del plugin EGM).

## Orchestratori EGM (2 agenti di coordinamento)

| Nome agente | File persona (`agents/`) | Ruolo | Responsabilità |
| :--- | :--- | :--- | :--- |
| `egm-bootstrap-orchestrator` | `agents/bootstrap_orchestrator.md` | Bootstrap Orchestrator | Analizza alberi di directory, partiziona i sotto-alberi, coordina i worker e compila contratti Peanuts/Hay conformi al codice. |
| `egm-synthesizer` | `agents/synthesizer.md` | Swarm Compiler & Aggregator | Coordina in parallelo i reviewer Goldfish, deduplica i rilievi e compila il report aggregato per l'agente principale o per l'utente. |

## Regole per l'utilizzo dei subagent

1. **Isolamento del contesto (Goldfish Isolation):** ogni subagent di revisione deve avviarsi in un contesto nuovo, privo della cronologia della conversazione madre. Se l'harness attivo non dispone di uno strumento per lanciare subagent isolati, la revisione Goldfish va interrotta e segnalata all'utente anziché essere simulata nello stesso contesto.
2. **Scope chiaro e verificabile:** ogni delega a subagent deve dichiarare obiettivo, file o directory di pertinenza, vincoli non negoziabili e formato dell'output atteso.
3. **Limiti di parallelismo e gate su scope ampi:** durante workflow di bootstrap o review su alberi estesi (es. `egm-bootstrap` oltre 15 sottodirectory o cap di 5 worker/scout paralleli), richiedere conferma esplicita all'utente prima di lanciare fan-out massivi.
4. **Gestione dell'annidamento (nesting):** dove l'harness supporta subagent annidati (es. Antigravity con `invoke_subagent` o Claude Code con il tool Agent fino ai limiti del runtime), è possibile usare `egm-synthesizer`; dove il nesting non è supportato, l'agente principale deve lanciare direttamente i singoli reviewer senza passare dall'orchestratore intermedio.
5. **Esposizione dei file di istruzioni host:** in alcuni harness (tra cui Antigravity e Codex), i file `AGENTS.md` di progetto possono essere inclusi nel contesto iniziale anche dei subagent isolati. Pertanto [AGENTS.md](../../AGENTS.md) deve contenere solo regole stabili del workspace, mai assunzioni di prodotto o scelte architetturali che i reviewer Goldfish devono poter contestare liberamente.

## Principi di portabilità tra Antigravity, Claude Code e Codex

1. **Unica fonte di regole in `AGENTS.md`:** mantenere le regole di progetto in [AGENTS.md](../../AGENTS.md) (e nei file `AGENTS.md` di sottocartella come [apps/mobile/AGENTS.md](../../apps/mobile/AGENTS.md)). Se in futuro si introduce **Claude Code**, tenere presente che legge `AGENTS.md` di progetto solo in assenza di `CLAUDE.md`; un eventuale `CLAUDE.md` futuro dovrebbe limitarsi a richiamare `AGENTS.md` senza duplicarne le regole.
2. **Nessun nome di tool proprietario nei documenti di progetto:** non citare `invoke_subagent`, `Agent`, `spawn_agent`, nomi di modelli o comandi specifici di un IDE dentro `AGENTS.md`, `docs/delivery/*` o `docs/templates/*`. In quei documenti si descrive sempre la capacità astratta (es. "revisione indipendente in contesto isolato").
3. **Separazione tra bozze e documenti approvati:** conservare le bozze temporanee fuori dal repository, nella directory artefatti dell'harness o in `.dev/docs/` (esclusa tramite [`.gitignore`](../../.gitignore) per un eventuale uso locale di `EGM artifact directory: .dev/docs`); spostare sotto `docs/` esclusivamente i documenti approvati dall'utente.
4. **Comandi verificabili da shell standard:** nei documenti operativi e nei template preferire sempre comandi CLI riproducibili (`pnpm`, `npx`, `uv`, `git`) piuttosto che azioni legate alla UI di un singolo editor.
5. **Cartelle di personalizzazione e automazione predisposte:** le directory `.agents/agents/`, `.agents/rules/`, `.agents/skills/` e `.github/workflows/` alla root sono attualmente vuote e riservate a eventuali estensioni locali o pipeline CI future, da introdurre solo previa approvazione umana.
