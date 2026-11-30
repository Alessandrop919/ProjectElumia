# ProjectElumia — Istruzioni Permanenti per Agenti

Questo documento definisce le regole operative permanenti del repository `ProjectElumia`. È neutrale rispetto a provider, modelli AI e harness di esecuzione. I dettagli sugli strumenti operativi dell'ambiente corrente sono isolati in [docs/operations/AGENT_TOOLING.md](docs/operations/AGENT_TOOLING.md).

## Scopo e gerarchia delle istruzioni

- Le presenti regole si applicano all'intero monorepo.
- File `AGENTS.md` locali (attualmente [apps/mobile/AGENTS.md](apps/mobile/AGENTS.md)) specializzano queste istruzioni per la propria area senza contraddirle.
- Se rilevi un conflitto tra istruzioni o documenti, **fermati**, non improvvisare e chiedi risoluzione all'utente prima di modificare file.

## Fonti di verità

In caso di discrepanza tra informazioni, vale il seguente ordine di priorità:

1. **Codice sorgente, manifest, configurazioni e migrazioni verificate** nel repository.
2. **Documentazione approvata** indicizzata in [docs/INDEX.md](docs/INDEX.md) (specifiche in `docs/product/`, `docs/requirements/`, `docs/designs/`, `docs/architecture/` e ADR in stato `Accepted`).
3. **Istruzioni operative** in questo file e negli `AGENTS.md` locali.
4. **Bozze, note temporanee o cronologia di conversazione** non ancora approvate.

## Stack previsto e confini iniziali

- **Client mobile/web:** React Native, Expo, TypeScript (`apps/mobile/`).
- **Backend API:** Python, FastAPI (`apps/api/`).
- **Dati, autenticazione e storage:** Supabase — PostgreSQL, Supabase Auth, Supabase Storage (`supabase/`).
- **Package condivisi:** `packages/api-client/` (workspace predisposto, attualmente vuoto).
- **Esclusi dallo scope iniziale:** Redis, worker asincroni dedicati e microservizi. Non introdurli né progettarli salvo approvazione esplicita di una ADR.
- **Stato attuale del prodotto:** il prodotto non è ancora stato definito. È vietato inventare funzionalità, entità di dominio, endpoint, user story o decisioni architetturali non approvate.

## Ruoli degli agenti

La collaborazione multi-agente è organizzata per ruoli logici indipendenti dall'infrastruttura AI usata (definiti in [docs/delivery/AGENT_WORKFLOW.md](docs/delivery/AGENT_WORKFLOW.md)):

- **Analisi e Prodotto:** struttura requisiti approvati dall'utente in user story senza inventare ambito.
- **Architettura e Design:** redige design tecnici e ADR in stato `Proposed` prima dell'implementazione.
- **Implementazione per area:** interviene in modo mirato su `apps/mobile`, `apps/api`, `supabase` o `packages/api-client`.
- **Revisione indipendente:** esamina documenti, piani e diff in contesto isolato prima della chiusura.
- **Verifica e QA:** esegue e documenta in modo veritiero test, lint, typecheck e controlli di sicurezza.
- **Coordinamento:** scompone il lavoro e gestisce i passaggi di consegna tra agenti.

## Regole di implementazione

- Leggi i file interessati, i manifest locali e l'eventuale `AGENTS.md` di area prima di proporre o applicare modifiche.
- Rispetta [docs/delivery/DEFINITION_OF_READY.md](docs/delivery/DEFINITION_OF_READY.md) prima di avviare qualsiasi attività implementativa.
- Mantieni ogni intervento strettamente dentro il perimetro del task assegnato; evita refactor opportunistici non richiesti.
- Gli agenti di implementazione non possono modificare autonomamente documenti approvati di prodotto (`docs/product/`), requisiti (`docs/requirements/`), design (`docs/designs/`) o architettura (`docs/architecture/`): devono segnalare le modifiche necessarie e attendere approvazione umana.
- Non duplicare configurazioni o logica applicativa già presente nel repository.
- In `apps/mobile/` rispetta integralmente [apps/mobile/AGENTS.md](apps/mobile/AGENTS.md):
  - usa Expo Router in `src/app/` tenendo componenti, hook e utility fuori da `src/app/`;
  - non creare o modificare manualmente `ios/` o `android/` (Continuous Native Generation tramite `app.json` e config plugin);
  - verifica sempre la versione dell'SDK Expo in [apps/mobile/package.json](apps/mobile/package.json) e consulta la documentazione versionata prima di usare API Expo/React Native.

## Regole di documentazione

- Non duplicare in questo file dettagli architetturali, guide di setup o specifiche di dominio: rimanda ai documenti dedicati tramite [docs/INDEX.md](docs/INDEX.md).
- Usa esclusivamente i template in `docs/templates/` per nuove ADR ([ADR_TEMPLATE.md](docs/templates/ADR_TEMPLATE.md)), user story ([USER_STORY_TEMPLATE.md](docs/templates/USER_STORY_TEMPLATE.md)) e task ([TASK_TEMPLATE.md](docs/templates/TASK_TEMPLATE.md)); per i documenti in `docs/designs/` segui il workflow e gli standard indicati in [docs/operations/AGENT_TOOLING.md](docs/operations/AGENT_TOOLING.md).
- Aggiorna [docs/INDEX.md](docs/INDEX.md) ogni volta che crei, sposti o deprechi un documento permanente.
- Tratta i `README.md` di root, area e pacchetto come contratti verificati sul codice effettivamente esistente (`Interface`, `Invariants`, `Side Effects`, `Verification`): non descrivere come implementati componenti futuri o codice dimostrativo non permanente, e aggiornali quando cambi interfacce pubbliche, invarianti o confini tra moduli senza sovrascrivere note umane valide senza motivo.

## Gestione dei task

- Ogni unità di lavoro deve derivare da un requisito approvato ed essere tracciata tramite User Story e Task conformi ai relativi template.
- Segui le fasi, i passaggi di consegna e i criteri di blocco definiti in [docs/delivery/AGENT_WORKFLOW.md](docs/delivery/AGENT_WORKFLOW.md).
- Prima di dichiarare concluso un lavoro, verifica ogni punto di [docs/delivery/DEFINITION_OF_DONE.md](docs/delivery/DEFINITION_OF_DONE.md).

## Gestione delle dipendenze

- **Root monorepo JS/TS:** usa `pnpm` (vincolato in [package.json](package.json) e [pnpm-workspace.yaml](pnpm-workspace.yaml)); non introdurre `package-lock.json` o `yarn.lock`.
- **Eccezione obbligatoria per `apps/mobile/` (coerente con [apps/mobile/AGENTS.md](apps/mobile/AGENTS.md)):** per installare pacchetti compatibili con l'SDK Expo usa `npx expo install <package>` al posto di un bare `pnpm add`, `npm install` o `yarn add`.
- **Backend `apps/api/`:** gestisci le dipendenze Python esclusivamente con `uv` tramite [apps/api/pyproject.toml](apps/api/pyproject.toml) e `apps/api/uv.lock`.
- Non aggiungere nuove librerie, plugin o servizi esterni senza motivazione tecnica documentata e approvazione umana.

## Regole di sicurezza

- **Segreti e variabili d'ambiente:** è vietato creare, leggere per esporre, stampare nei log o includere nel repository file `.env`, `.env.*` (eccetto `.env.example`), chiavi API, token, password o contenuti di `supabase/.temp/`.
- **Confini di fiducia:** valida sempre input e payload ai confini API (FastAPI / Pydantic) e database; non esporre chiavi di servizio Supabase nei client.
- **Autorizzazione e dati:** ogni tabella, bucket o endpoint che accede a dati utente deve rispettare il principio del minimo privilegio (Supabase Auth + Row Level Security su PostgreSQL + policy su Supabase Storage).
- Non aggirare controlli di sicurezza, policy di accesso o regole di `.gitignore`.

## Regole Git

- Prima di qualsiasi modifica ai file, verifica `git status` e controlla che [`.gitignore`](.gitignore) (e quelli locali) coprano eventuali file generati o sensibili.
- **Divieti assoluti senza istruzione esplicita dell'utente:** non eseguire `git commit`, `git push`, `git rebase`, `git reset --hard`, `git checkout`/`switch` distruttivi o altre alterazioni della cronologia Git.
- Non lasciare file temporanei o di scratch nella working tree del repository.

## Testing

- Esegui sempre i controlli pertinenti all'area modificata prima di chiudere un task:
  - `apps/mobile/`: `npx tsc --noEmit` e, quando configurato, `npx expo lint` (come richiesto da [apps/mobile/AGENTS.md](apps/mobile/AGENTS.md)).
  - `apps/api/`: `uv run pytest` e `uv run ruff check` nella directory `apps/api/`.
  - `supabase/`: verifica lint/migrazioni locali quando presenti schemi o migrazioni SQL.
- **Divieto di installazioni automatiche nei controlli:** non eseguire né accettare installazioni interattive o automatiche di dipendenze durante comandi di lint o test non ancora configurati (es. `npx expo lint` in assenza di ESLint in `package.json`); interrompi il comando e richiedi approvazione umana.
- **Veridicità assoluta:** se una suite di test o un linter non è ancora configurato o non produce casi eseguiti, dichiaralo esplicitamente nel report; non riportare mai come superato un controllo non eseguito o fallito.

## Code review

- Ogni modifica sostanziale al codice, allo schema dati o ai documenti di design richiede una revisione indipendente prima di essere considerata pronta.
- La revisione deve verificare: aderenza ai requisiti, assenza di codice o dipendenze fuori perimetro, sicurezza, copertura dei test e coerenza documentale.
- Le modalità operative per eseguire la revisione in contesto isolato sono descritte in [docs/operations/AGENT_TOOLING.md](docs/operations/AGENT_TOOLING.md).

## Approvazioni umane

È obbligatorio fermarsi e attendere conferma esplicita dell'utente prima di:

1. Definire o modificare obiettivi di prodotto, requisiti, user story o perimetro.
2. Accettare una ADR (`Accepted`) o introdurre componenti fuori dallo stack iniziale (es. Redis, worker dedicati, microservizi).
3. Aggiungere o aggiornare dipendenze di produzione o strumenti di infrastruttura.
4. Modificare schemi PostgreSQL, policy RLS, configurazioni Supabase Auth/Storage o regole di sicurezza.
5. Eseguire `git commit`, `git push`, operazioni di branching o comandi distruttivi sul repository.
