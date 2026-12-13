---
description: Scrive le pagine parte mancanti col workflow editoriale ad agenti (scheda dei fatti, stesura, revisione, SEO, verifica dei fatti, controlli)
argument-hint: "[partId ...] | --next N"
---

Produci pagine parte (`src/content/parts/<partId>.mdx`) seguendo `docs/editorial-workflow.md`, che va
letto per primo. Tu orchestri: non scrivi né correggi il testo delle pagine, lo fanno gli agenti.

## Quali pagine

- Con degli id come argomento: quelle.
- Con `--next N`: esegui `npm run editorial:coverage` e prendi le prime N parti senza pagina secondo
  «Quali pagine scrivere» del documento del workflow.
- Senza argomenti: esegui `npm run editorial:coverage`, mostra le prime venti senza pagina e chiedi
  quante scriverne.

Una parte che ha già un file in `src/content/parts/` non si riscrive: si salta e si dice.

## Passi

1. `npm run editorial:dossier -- <id del lotto> --also <gli stessi id separati da virgola>`. Controlla
   che ogni scheda esista e che non dichiari una pagina wiki non trovata per la parte stessa: in quel
   caso la parte esce dal lotto e la riporti.
2. Per ogni pagina, in sequenza: `editorial-writer`, poi `editorial-editor`, poi `editorial-seo`, poi
   `editorial-fact-checker`. Pagine diverse vanno in parallelo; i quattro passi di una pagina no. A ogni
   agente passi solo l'id della parte: il resto lo legge dai file. Modello ed effort sono nel
   frontmatter di ogni agente (`opus` `high` per la stesura; `sonnet` per gli altri).
   Se gli agenti `editorial-*` non risultano disponibili (definizioni lette solo all'avvio della
   sessione), usa `general-purpose` con lo stesso modello ed effort e come mandato: «Leggi
   `.claude/agents/<nome>.md` e seguilo. Parte: <partId>».
3. `npm run editorial:lint -- <i file del lotto>`. Per ogni file con errori: `editorial-editor` con
   l'elenco delle righe segnalate, poi `editorial-fact-checker` di nuovo, poi il lint. Al terzo giro
   fallito la pagina torna `draft: true` e la riporti.
4. `npm run test:content` e `npm run test:i18n`.
5. Leggi ogni pagina per intero insieme ai rapporti dei quattro agenti. Rimandi al revisore ciò che non
   va, con la ragione. Una pagina che ripete lo scheletro di un'altra del lotto torna al passo 2.
6. `npm run build`, poi `npm run test:amazon-tags` e `npm run test:app-promo`.
7. Commit per path dei soli file `src/content/parts/<id>.mdx` del lotto, con un messaggio che elenca le
   pagine. Il push pubblica il sito: si fa solo se chi ha lanciato il comando l'ha chiesto.

## Rapporto finale

Pagine scritte, pagine saltate o tornate in bozza con la ragione, e per ogni pagina le affermazioni che
il verificatore ha tolto. Se la lettura ha trovato un vizio che torna in più pagine, proponi la riga da
aggiungere a `scripts/lib/editorial-blacklist.json` o a `docs/editorial-style.md`.
