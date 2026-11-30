# ADR-NNNN: [Titolo breve della decisione]

- **ID:** `ADR-NNNN`
- **Stato:** `Proposed` <!-- Proposed | Accepted | Deprecated | Superseded by ADR-XXXX -->
- **Data:** `YYYY-MM-DD`
- **Autore / Proponente:** `[Ruolo o nome]`
- **Decisore umano:** `[In attesa di approvazione | Nome]`
- **Documenti correlati:** `[Link a design doc, user story o altre ADR]`

## Contesto e problema

[Descrivi il problema tecnico o architetturale concreto, il contesto attuale del repository e il motivo per cui è necessaria una decisione esplicita.]

## Vincoli e criteri decisionali

- **Coerenza con lo stack iniziale:** verifica di compatibilità con React Native/Expo/TypeScript (`apps/mobile/`), Python/FastAPI (`apps/api/`) e Supabase PostgreSQL/Auth/Storage (`supabase/`).
- **Esclusioni iniziali:** verifica che la proposta non introduca Redis, worker asincroni dedicati o microservizi, oppure motiva esplicitamente la necessità di derogare allo scope iniziale.
- **Altri vincoli:** [prestazioni, sicurezza, costi, portabilità, manutenibilità, vincoli di piattaforma mobile/web].

## Opzioni considerate

### Opzione A: [Nome opzione]

- **Descrizione:** [Come funziona in concreto.]
- **Pro:** [Vantaggi oggettivi.]
- **Contro:** [Svantaggi, complessità o costi.]

### Opzione B: [Nome opzione]

- **Descrizione:** [Come funziona in concreto.]
- **Pro:** [Vantaggi oggettivi.]
- **Contro:** [Svantaggi, complessità o costi.]

## Decisione

[Indica l'opzione scelta e le motivazioni tecniche principali. Compilare solo dopo allineamento e approvazione umana per passare allo stato `Accepted`.]

## Conseguenze

- **Positive:** [Effetti desiderati.]
- **Negative / Trade-off:** [Debito tecnico, limiti accettati o complessità aggiunta.]
- **Rischi e mitigazioni:** [Rischi residui e come vengono contenuti.]

## Impatti sul repository

- **Codice / Package coinvolti:** `[percorsi]`
- **Schema dati / Auth / Storage:** `[nessuno | dettagli]`
- **Sicurezza:** `[controlli richiesti]`
- **Documentazione da aggiornare:** `[docs/INDEX.md, README, design doc]`

## Criteri di revisione

[Condizioni oggettive che richiederebbero di rivedere o sostituire questa ADR in futuro.]
