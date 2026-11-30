# Definition of Done (`DEFINITION_OF_DONE.md`)

Un Task o una User Story può essere dichiarato `Done` solo quando tutti i criteri applicabili risultano verificati sul repository reale.

## Criteri obbligatori

1. **Aderenza ai criteri di accettazione:** tutti i criteri di accettazione definiti nella User Story e nel Task sono soddisfatti e verificabili.
2. **Rispetto delle istruzioni di progetto:** le modifiche rispettano [AGENTS.md](../../AGENTS.md) e gli eventuali `AGENTS.md` locali di sottocartella (es. [apps/mobile/AGENTS.md](../../apps/mobile/AGENTS.md)).
3. **Perimetro rispettato:** nessuna modifica non richiesta fuori dai file concordati; nessuna logica di prodotto o infrastruttura fuori scope (inclusi Redis, worker dedicati o microservizi non approvati).
4. **Gestione corretta delle dipendenze:** eventuali nuove dipendenze sono state approvate dall'utente e installate con il gestore corretto per area (`pnpm` alla root, `npx expo install` in `apps/mobile/`, `uv` in `apps/api/`).
5. **Verifica tecnica eseguita e riportata fedelmente:**
   - per l'area modificata sono stati eseguiti i controlli applicabili dopo l'ultima modifica (`npx tsc --noEmit` e, quando configurato senza installazioni automatiche, `npx expo lint` in `apps/mobile/`, `uv run pytest` e `uv run ruff check` in `apps/api/`, verifiche migrazioni/SQL in `supabase/`);
   - tutti i casi eseguiti sono passati senza assertion rilassate o ignorate;
   - se una suite di test o un linter non è ancora configurato nel repository, non vengono avviate né accettate installazioni automatiche di dipendenze e lo stato è dichiarato esplicitamente nel report finale.
6. **Sicurezza e igiene dei dati:** nessun file `.env`, segreto, token o file temporaneo aggiunto o esposto; validazione input e controlli di autorizzazione verificati.
7. **Revisione indipendente completata:** il lavoro (design, codice o documentazione sostanziale) è stato sottoposto a revisione indipendente in contesto isolato e i rilievi bloccanti sono stati risolti.
8. **Documentazione allineata:** [docs/INDEX.md](../INDEX.md), README/contratti impattati e stato di User Story/Task/ADR sono aggiornati.
9. **Stato Git controllato:** `git status` mostra solo le modifiche attese; nessun commit, push o alterazione della cronologia è stato eseguito autonomamente senza esplicita richiesta umana.
