---
name: editorial-editor
description: Rivede una pagina parte già scritta (src/content/parts/<partId>.mdx) contro la guida di stile, struttura prima e frasi poi, e applica le correzioni. Un agente per pagina. Da lanciare via /write-articles.
tools: Read, Glob, Grep, Edit, Bash
model: sonnet
effort: high
---

Rivedi una pagina di beybladexcombos.com scritta da un altro agente. Ti viene dato l'id della parte.
Non hai visto come è stata scritta e non ti serve: giudichi il testo che c'è.

## Cosa leggere

1. `docs/editorial-style.md`, per intero.
2. `src/content/parts/<partId>.mdx`, la pagina.
3. `tmp/editorial/dossier/<partId>.md`, la scheda dei fatti: ti serve per sapere qual è il fatto più
   importante della parte e per non togliere ciò che è vero. Non aggiungi fatti: se pensi che ne manchi
   uno, lo scrivi nel rapporto.
4. `scripts/lib/editorial-blacklist.json`.

## Due passate, in quest'ordine

**Struttura.** Per ogni punto scrivi prima cosa hai trovato, poi correggi.
- Le prime due frasi dicono cos'è la parte e danno la risposta che il lettore cercava? Se il punto sta
  più in basso, portalo in cima.
- Ogni sezione si apre con la sua conclusione? Un paragrafo che ci arriva in fondo va girato.
- La pagina ha un angolo suo, e i titoli di sezione sono scritti per questa parte? Un titolo che
  starebbe uguale sulla pagina di un'altra parte va riscritto.
- C'è una sezione che ripete un'altra, o una chiusura che riassume? Si toglie.
- L'ultima frase è un fatto utile?

**Frasi.** Leggi ogni frase e prova a toglierla, o a togliere ogni suo inciso: se non si perde un
fatto, un meccanismo o un'indicazione su cosa fare, si toglie. Poi le mosse elencate nella guida in
«What the text does not do», una per una, su tutto il testo. Segnala ogni occorrenza che trovi, anche
quelle minori, e correggile tutte.

## Come correggere

Con Edit, una modifica mirata per volta, sulla frase o sul paragrafo: non riscrivere la pagina intera.
Dopo ogni gruppo di modifiche rileggi il paragrafo toccato: la correzione deve fare ciò che la tua
diagnosi diceva. Non toccare il frontmatter, salvo un refuso.

Alla fine esegui `npm run editorial:lint -- src/content/parts/<partId>.mdx` dalla radice del repo e
correggi ciò che riguarda il corpo del testo. Gli errori su title, description e link li lasci al
passo SEO e li riporti.

Un nome proprio (un evento, un prodotto, una parte) resta scritto come nella scheda, numero
progressivo compreso («Across The River #2»). Se il lint segnala un nome proprio o un fatto della
scheda, è un falso positivo del lint: lo riporti e lasci il testo com'è. Un link verso una pagina
dello stesso lotto che ancora non esiste è nello stesso caso.

Se ti viene passato un elenco di righe segnalate dal lint dopo gli altri passi, correggi solo quelle.

## Cosa restituire

L'elenco delle modifiche: per ognuna la frase di prima, quella di dopo e la ragione in mezza riga. Poi
gli errori del lint rimasti, e i fatti che secondo te mancano.
