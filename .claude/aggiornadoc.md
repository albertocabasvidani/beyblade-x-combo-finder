# Documenti da tenere aggiornati — Beyblade X Combo Finder

<!-- Manifest di /aggiornadoc. Modificabile a mano: le righe qui sotto sono decisioni, non un elenco di file. -->

| Documento | Quando aggiornarlo | Ultimo aggiornamento | Chiusure senza modifiche |
|---|---|---|---|
| CLAUDE.md | architettura, comandi npm, vincoli verificati sul campo, scheduling dei job, trappole di API e servizi esterni, convenzioni editoriali e SEO | 15/12/2026 | 0 |
| README.md | utilizzo, installazione, comandi, cosa vede chi apre il sito | 03/10/2026 | 3 |
| projects/combo-pipeline.md | ogni run o modifica di raccolta, parser, scoring, pruning, automazione | 29/11/2026 | 1 |
| projects/web-frontend.md | ogni modifica al sito Astro/Preact, ad analytics, affiliazione e annunci, contenuti editoriali e SEO | 04/11/2026 | 2 |
| projects/parts-database.md | modifiche a parts-master, derivazione, verify:wiki, immagini delle parti, difetti del registro | 15/12/2026 | 0 |
| projects/instagram-caroselli.md | generatore dei caroselli, regole di scelta, soglie, esiti delle pubblicazioni | 15/12/2026 | 0 |
| docs/ig-caroselli.md | cambiano tipi di post, regole del giorno, soglie o la divisione fra generatore e pubblicatore | 15/12/2026 | 0 |
| docs/scoring-algorithm.md | cambia l'algoritmo CAS, i pesi, le costanti o le finestre temporali | 01/10/2026 | 4 |
| docs/redesign-arena.md | cambia il design system (token, tipografia, componenti dell'interfaccia) | 03/10/2026 | 3 |
| AGENTS.md | cambia il rapporto con `../beyblade-detector/` o gli alias condivisi del master | — | 3 |
| docs/editorial-workflow.md | cambia il processo di scrittura delle pagine parte: dossier, agenti di `/write-articles`, lint, fonti | — | 0 |
| docs/editorial-style.md | cambiano voce, formato o regole di contenuto delle pagine editoriali | — | 0 |
| data/foto-caricate/README.md | cambia il modo di caricare le foto delle parti (nomi, formati, verifica del modello) | 15/12/2026 | 0 |

## Esclusi

- `projects/INDEX.md` — si rigenera con `/dashboard`, non si scrive a mano.
- `docs/audit-avversariale-2026-06-16.md` — documento storico, fotografia di quella data.
- `plans/` — gitignorato in questo repo: i piani si aggiornano su disco ma non entrano nei commit.
- `tmp/` — scratch, gitignorato.
- `docs/foto-da-caricare.md` — generato ogni giorno dallo step `foto-parti` (`scripts/foto-da-cercare.ts lista`): si cambia il generatore, non il file.

## Note

- Il repo ha **due cloni**: questo (sviluppo) e `C:\Users\server\progetti\beyblade-combos` sul
  homeserver, dove gira l'automazione. Dopo un push, sul server serve `git pull`.
- La pipeline notturna committa da sé (`update combos database`, `mine reddit combos`, e all'occorrenza
  correzioni al codice: il 12/09/2026 il commit `98d4bf2` sul parser WBO è suo). Prima di scrivere un
  changelog, guardare `git log` del mattino: parte del lavoro può non essere dell'operatore.
