# Definition of Ready (`DEFINITION_OF_READY.md`)

Una User Story o un Task può entrare in fase di implementazione solo quando soddisfa tutti i criteri seguenti. Se manca uno o più punti, l'attività resta in `Draft` o `Blocked` fino a chiarimento con l'utente.

## Requisiti comuni (User Story e Task)

1. **Origine e approvazione:** il requisito o l'obiettivo deriva da una richiesta esplicita o approvazione dell'utente; nessuna funzionalità o entità è stata dedotta o inventata dagli agenti.
2. **Chiarezza e verificabilità:** l'obiettivo è descritto senza ambiguità e dispone di criteri di accettazione oggettivi e testabili.
3. **Perimetro definito:** è indicato esplicitamente sia ciò che rientra nel lavoro sia ciò che è escluso (*Out of Scope*).
4. **Coerenza con lo stack e le esclusioni iniziali:** la soluzione è compatibile con lo stack previsto (React Native/Expo/TypeScript, Python/FastAPI, Supabase PostgreSQL/Auth/Storage) e non richiede Redis, worker dedicati o microservizi salvo ADR già in stato `Accepted`.
5. **Decisioni architetturali risolte:** eventuali scelte di design o vincoli trasversali sono già documentati e approvati (design doc o ADR `Accepted`), senza decisioni aperte lasciate all'implementatore.
6. **Dipendenze sbloccate:** eventuali task propedeutici, contratti API o migrazioni dati necessari sono completati o esplicitamente sequenziati.
7. **Sicurezza e dati valutati:** gli impatti su autenticazione, autorizzazione, RLS PostgreSQL, policy Supabase Storage, validazione input e gestione segreti sono identificati.

## Requisiti aggiuntivi per i Task tecnici

8. **File e confini mappati:** sono stati identificati i file da leggere, i file da modificare/creare e gli eventuali `AGENTS.md` locali applicabili (es. [apps/mobile/AGENTS.md](../../apps/mobile/AGENTS.md)).
9. **Piano di verifica definito:** sono specificati i comandi di test, lint o typecheck attesi (o è esplicitamente annotato quale tooling di verifica andrà predisposto).
10. **Approvazione su eventuali nuove dipendenze:** se il task prevede nuove librerie o modifiche a schemi/sicurezza, la necessità è già stata approvata dall'utente secondo [AGENTS.md](../../AGENTS.md).
