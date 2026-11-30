# US-NNNN: [Titolo breve della User Story]

- **ID:** `US-NNNN`
- **Stato:** `Draft` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Priorità:** `[Alta | Media | Bassa]`
- **Aree impattate:** `[mobile | api | supabase | api-client]`
- **Origine / Documento di prodotto:** `[Link a documento approvato in docs/product/ o conferma umana]`
- **Design / ADR collegati:** `[Link a docs/designs/..., docs/designs/features/... e docs/architecture/adr/...]`

## Dichiarazione

**Come** `[ruolo dell'utente o attore]`
**Voglio** `[capacità o azione richiesta]`
**Affinché** `[valore o risultato atteso]`

## Contesto

[Breve contesto funzionale basato esclusivamente su requisiti approvati. Non introdurre dettagli implementativi speculativi.]

## Criteri di accettazione

Ogni criterio deve essere verificabile oggettivamente tramite test o ispezione:

1. **CA-1:** Dato `[precondizione]`, quando `[azione]`, allora `[risultato osservabile]`.
2. **CA-2:** Dato `[precondizione]`, quando `[azione]`, allora `[risultato osservabile]`.

## Fuori perimetro (Out of Scope)

- [Cosa NON è incluso in questa user story.]
- [Eventuali componenti esclusi dallo scope iniziale (es. Redis, worker dedicati, microservizi).]

## Dipendenze e vincoli

- **Dipendenze da altre story/ADR:** `[nessuna | elenco]`
- **Vincoli tecnici e di sicurezza:** `[autenticazione, RLS, validazione payload, policy Storage, compatibilità offline/mobile]`

## Task derivati

- `[ ]` `[TASK-NNNN]` — `[Titolo]` (vedi [TASK_TEMPLATE.md](TASK_TEMPLATE.md))

## Verifica Definition of Ready

Prima di passare allo stato `Ready`, verificare tutti i punti in [DEFINITION_OF_READY.md](../delivery/DEFINITION_OF_READY.md):

- `[ ]` Requisito approvato dall'utente e privo di ambiguità bloccanti.
- `[ ]` Criteri di accettazione verificabili e *Out of Scope* esplicito.
- `[ ]` Dipendenze, contratti API/dati e aspetti di sicurezza chiariti.
