# Workflow editoriale

Come nasce una pagina scritta del sito (`src/content/parts/*.mdx` e le altre collection): chi fa cosa,
con quale modello, e quali controlli deve passare prima di essere pubblicata. Lo stile del testo sta in
`docs/editorial-style.md`. Il comando che esegue il workflow è `/write-articles`.

## Principio

Il codice prepara i fatti e controlla le regole meccaniche; gli agenti scrivono, rivedono e verificano,
ognuno con un solo compito e senza leggere il ragionamento degli altri. Nessun agente ricava fatti dalla
memoria: l'unica fonte è la scheda prodotta da `npm run editorial:dossier`.

Una pagina si pubblica solo se ha qualcosa che le altre non hanno: le tabelle calcolate dai tornei per
quella parte e un testo con un angolo suo. Due pagine che differiscono solo per il nome della parte sono
il caso che la policy di Google sullo «scaled content abuse» descrive
(`C:\Users\cinqu\.claude\references\seo-standards\seo-google-search-central.md` §6, solo sul portatile):
il controllo di somiglianza di `editorial:lint` esiste per questo.

## Quali pagine scrivere

`npm run editorial:coverage` elenca le lame (Blade BX/UX e Main Blade CX) per piazzamenti a 365 e a 30
giorni, dice quali hanno già una pagina e segna le uscite recenti. Con `--category bit` o
`--category ratchet` fa lo stesso per bit e ratchet. È la stessa classifica dei caroselli Instagram
(`top-lame`, `src/lib/top-cut.ts`).

Ordine di copertura:

1. le lame più piazzate a 365 giorni che non hanno una pagina;
2. le lame che compaiono nella classifica a 30 giorni senza essere fra le prime dell'anno;
3. le uscite degli ultimi 150 giorni, anche con pochi risultati: la pagina dice che i risultati sono
   pochi e descrive la parte;
4. bit e ratchet più usati.

Una lama senza piazzamenti e senza uscita recente non ha una pagina: non c'è niente da dire che le
tabelle non lascino vuoto.

## I passi

| Passo | Chi | Modello ed effort | Cosa riceve | Cosa produce |
|---|---|---|---|---|
| 1. Scheda dei fatti | codice: `npm run editorial:dossier -- <partId> --also <id del lotto>` | nessuno | i dati di `data/` e il wiki | `tmp/editorial/dossier/<partId>.md` |
| 2. Stesura | agente `editorial-writer` | `opus`, `high` | scheda, guida di stile, tre pagine d'esempio | `src/content/parts/<partId>.mdx` |
| 3. Revisione | agente `editorial-editor` | `sonnet`, `high` | la pagina, la guida di stile, la scheda | la pagina corretta e l'elenco delle modifiche |
| 4. SEO | agente `editorial-seo` | `sonnet`, `medium` | la pagina, i titoli già pubblicati, i suggerimenti di ricerca | title, description, titoli di sezione, link interni, «Quick answers» |
| 5. Verifica dei fatti | agente `editorial-fact-checker` | `sonnet`, `medium` | la pagina finita e la scheda | una riga per affermazione con la fonte; toglie o corregge ciò che la scheda non sostiene |
| 6. Controlli meccanici | codice: `npm run editorial:lint -- <file>` e `npm run test:content` | nessuno | la pagina | errori con file, riga e regola |
| 7. Lettura finale | chi ha lanciato il workflow | — | la pagina e i rapporti dei passi 3-6 | via libera o ritorno al passo 3 |

Il verificatore dei fatti passa per ultimo fra gli agenti, perché revisione e SEO possono introdurre
un'affermazione nuova: dopo di lui il testo non cambia più, salvo le correzioni chieste dal lint. Se il
lint fallisce, la correzione la fa l'agente di revisione sulle sole righe segnalate, e i passi 5 e 6 si
ripetono su quelle righe.

Ogni agente lavora su una pagina sola. Più pagine si scrivono in parallelo, un agente per pagina e per
passo; ogni scheda riceve con `--also` gli id delle altre pagine del lotto, così i link fra pagine nuove
sono possibili.

## Perché questi ruoli e questi modelli

Le indicazioni vengono da fonti pubblicate fra settembre e dicembre 2026, rilette sul testo il
13/12/2026. Dove una scelta è una deduzione, è scritto.

| Scelta | Fonte | Cosa dice |
|---|---|---|
| Stesura con Opus 5.5 a effort alto e con esempi propri | Every, [Vibe Check: Opus 5.5](https://every.to/vibe-check/vibe-check-opus-5-5-is-pulling-our-codex-converts-back-to-claude), Katie Parrott, 22/09/2026 | «So use Opus 5.5 to draft at high effort or above, and give it your own examples.» |
| Revisione affidata a un altro agente, con il compito di portare il punto in cima | stessa fonte | «Its persistent weakness: It still buries the point.»; «As an editor, it ranked behind even Opus 5»; «hand the draft to an editor» |
| Revisione con Sonnet 5.5 | deduzione: la fonte prova Opus 5.5 come editor e lo sconsiglia, non prova Sonnet 5.5. Un modello diverso da quello che ha scritto è la parte sostenuta dalla fonte | da riprovare se le revisioni risultano deboli |
| Titolo, fonti e scheletro prima della stesura; una sola idea per sezione; conclusione da riguardare | Every, [Good Writing With AI Starts Before the Prompt](https://every.to/also-true-for-humans/good-writing-with-ai-starts-before-the-prompt), Mike Taylor, 23/09/2026 | «draft three or four sections with one core idea each»; «Claude's conclusion usually isn't good enough.» |
| Lista dei vizi per mossa retorica, con la prova della cancellazione | Arize, [Anthropic Says It Fixed Claude's Writing. I Ran the Evals.](https://arize.com/blog/anthropic-says-it-fixed-claudes-writing/), Jim Bennett, 29/09/2026 | Opus 5.5 «uses about 2.5 times as many bold lead-in bullets as Opus 5, 35% more three-part lists, and writes 8% longer»; la prova: tolta la frase, se non si perde un'informazione è riempitivo |
| Conteggi dei vizi affidati al codice, non a un agente | deduzione dalla stessa fonte: i conteggi li fa «a simple scan», e in una versione del giudice LLM «only about 40%» delle segnalazioni era un vizio vero | `editorial:lint` |
| Stile chiesto in positivo, guida scritta in prosa | Anthropic, [Prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices) (pagina senza data, letta il 13/12/2026) | esempio della pagina: al posto di «Do not use markdown», «Your response should be composed of smoothly flowing prose paragraphs.» |
| Lunghezza dichiarata nella guida | Anthropic, [Prompting Claude Opus 5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5) (senza data) | «do not pad with filler sections, redundant summaries, or boilerplate.» |
| Chi rivede segnala tutto; il filtro è un passo a parte | stessa pagina | «ask it to report everything and filter in a separate pass instead.» |
| Verifica per citazione: ogni affermazione con la riga della scheda che la sostiene | Anthropic, Prompting best practices | «Ground responses in quotes: For long document tasks, ask Claude to quote relevant parts of the documents first before carrying out its task.» |
| I fatti arrivano nel prompt, non dalla memoria del modello | Anthropic, [Prompting Claude Sonnet 5.5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-5) (senza data) | «gather current sources rather than writing from your training knowledge» |
| Tre-cinque esempi e una lista corta di vizi come base della guida | Every, [AI Style Guides](https://every.to/guides/ai-style-guide), Katie Parrott (pagina senza data: non è provato che sia nella finestra dei tre mesi) | «three to five is a good starting point»; «A blacklist of five to 10 patterns you hate in AI-generated prose» |

Cosa le fonti non dicono: nessuna confronta Sonnet 5.5 e Opus 5.5 sulla scrittura di articoli, e nessuna
riguarda la revisione AdSense. La guida di Google sui contenuti con l'IA chiede di verificare a mano ogni
contenuto generato, metadati compresi: qui la verifica è il passo 5 più la lettura del passo 7.

## La guida di stile si aggiorna dai difetti trovati

Quando la revisione o la lettura finale trovano un vizio che torna in più pagine, entra in
`scripts/lib/editorial-blacklist.json` se è riconoscibile da una stringa o da un'espressione regolare,
altrimenti in `docs/editorial-style.md` come mossa da evitare. Una pagina riuscita particolarmente bene
sostituisce uno dei tre esempi.

## Link Amazon nel testo

Il testo usa `<AmazonLink part="<partId>">…</AmazonLink>`, al massimo due volte per pagina, dove dice
quale set comprare. Tag, negozio del visitatore e attributi li mette il componente; `test:amazon-tags`
controlla l'HTML generato. Un URL Amazon non si scrive mai a mano.

## Dopo la scrittura

`npm run build`, poi `npm run test:amazon-tags`, `npm run test:app-promo`, `npm run test:content`,
`npm run test:i18n`. Le pagine nuove compaiono da sole in home («Best combos by blade»), in `/parts/` e
in `/guides/`: nessun elenco da aggiornare a mano.
