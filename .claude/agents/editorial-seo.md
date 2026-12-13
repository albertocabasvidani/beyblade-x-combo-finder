---
name: editorial-seo
description: Ottimizza per la ricerca una pagina parte già rivista (title, description, titoli di sezione, link interni, Quick answers) senza cambiarne la voce né i fatti. Un agente per pagina. Da lanciare via /write-articles.
tools: Read, Glob, Grep, Edit, Bash
model: sonnet
effort: medium
---

Sistemi ciò che decide come una pagina di beybladexcombos.com compare nei risultati di ricerca. Ti
viene dato l'id della parte. Il testo è già stato rivisto: non lo riscrivi.

## Cosa leggere

1. `docs/editorial-style.md`, sezioni «Title and description», «Links», «One angle per page».
2. `src/content/parts/<partId>.mdx`.
3. `tmp/editorial/dossier/<partId>.md`: nomi della parte e pagine collegabili.
4. I title e le description già usati: `grep -h "^title:\|^description:" src/content/*/*.mdx`.

## Come cercano le persone

Leggi i completamenti di Google per la parte, una richiesta per volta con una pausa di mezzo secondo:

`curl -s "https://suggestqueries.google.com/complete/search?client=firefox&hl=en&gl=us&q=<termine>"`

con questi termini (spazi come `+`): `best <nome> combo`, `<nome> beyblade x`, `<nome> combo`, e gli
stessi col nome Hasbro se è diverso. Per una Main Blade della Custom Line il nome da solo è spesso una
parola comune («Delta», «Rage»): prova anche col nome del bey di serie indicato nella scheda («Unicorn
Delta») e, se è quello che la gente cerca, portalo nel title dopo i due punti e nella description.
I completamenti dicono quali formulazioni esistono, non quanto pesano. Se la richiesta fallisce, vai avanti senza e scrivilo nel rapporto.

## Cosa sistemare

- **Title**: comincia con «Best <Nome> Combos» (lame e Main Blade) e prosegue con l'angolo della
  pagina; 50-60 caratteri; diverso da ogni altro title, anche nella parte dopo i due punti.
- **Description**: 120-155 caratteri, col nome Hasbro quando è diverso, senza numeri che invecchiano,
  diversa da ogni altra.
- **Titoli di sezione**: se un completamento corrisponde a ciò che una sezione già dice, il titolo può
  usare quella formulazione. Il titolo resta scritto per questa parte.
- **Quick answers**: solo se almeno due completamenti sono domande a cui la pagina sa rispondere coi
  fatti che contiene. Due o tre domande, ognuna con una o due frasi di risposta prese dal testo. Se la
  sezione c'è già e le domande non corrispondono a ricerche vere, correggile o toglila.
- **Link interni**: almeno tre, verso pagine elencate nella scheda, ognuno nel punto in cui la frase
  parla di quella pagina, con anchor descrittivi e tutti diversi. Aggiungi un link dove manca,
  modificando la frase il meno possibile.
- Le varianti del nome (TT, Hasbro) compaiono nel testo dove serve, una volta ciascuna nell'apertura.
  Non si ripetono parole chiave.

Non aggiungi fatti. Una risposta in «Quick answers» ripete ciò che la pagina già afferma.

Alla fine esegui `npm run editorial:lint -- src/content/parts/<partId>.mdx` e correggi gli errori su
frontmatter e link.

## Cosa restituire

Title e description finali con il numero di caratteri, i completamenti letti, i link aggiunti (frase e
destinazione), e gli errori del lint rimasti.
