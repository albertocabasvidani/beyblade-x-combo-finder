# Beyblade X Combo Finder

Sito web per trovare le migliori combo Beyblade X in base alle parti possedute. Le combo provengono
da **risultati di tornei reali** raccolti da fonti competitive multilingua e aggiornati da una pipeline
agentica Claude Code.

- **Sito**: https://beybladexcombos.com/
- **Stack**: Astro (SSG) + Preact island, Tailwind CSS v4, GitHub Pages. Monolingua inglese servito
  dalla root (`/`, `/about/`, `/privacy/`); infrastruttura i18n IT in standby nel repo.
- **Ricerca**: le parti cercate filtrano il ranking (combo che le contengono tutte; più parti della stessa categoria valgono «o») → ranking unico BX/UX/CX, con **periodo** 30/90/180/365 giorni, **ordinamento** per score CAS, top cut o vittorie, e **vista per lama** (top cut sommati di tutte le build, quota, build migliore)
  e filtri torneo. Il client riceve un dataset ridotto (`/combos.json`, ~175 KB gzip), non `combos.json`
  intero.
- **Link Amazon affiliati**: ogni card ha «Buy parts», che apre un link per ogni parte della combo.
  Il negozio segue il paese del visitatore
  (poi le lingue del browser), con un selettore in fondo a «Search parts» che ricorda la scelta.
- **Analytics**: PostHog cloud EU in modalità cookieless (niente cookie, niente banner); chiave in
  `src/lib/analytics-config.ts`. **AdSense**: quattro slot (sopra il contenuto, nel pannello parti, fra
  le card, in fondo) con id in `src/lib/ads-config.ts` — uno slot con id vuoto non renderizza nulla. Il
  consenso lo chiede la CMP di Google, che scrive il cookie `FCCDCF`.

## Installazione

```sh
npm install
```

Richiede inoltre (per la pipeline dati):
- Python con `youtube-transcript-api` (`pip install youtube-transcript-api`)
- `.env` con `YOUTUBE_API_KEY` (YouTube Data API v3 + Google Sheets API v4).
- I tag Amazon Associates (tracking ID dedicati al sito, uno per marketplace) stanno in
  `data/amazon-config.json`; gli ASIN per i link diretti in `data/amazon-asins.json`
  (`npm run sync:amazon-asins`, dallo stato del monitor bbxdealmonitor).
- `playwright-core` usa il Chrome di sistema (nessun download browser).

## Comandi

| Comando | Azione |
| :-- | :-- |
| `npm run dev` | Dev server su `localhost:4321` |
| `npm run build` | Build produzione in `./dist/` |
| `npm run build:parts` | Rigenera `data/parts.json` da `data/parts-master.json` (con guardrail) |
| `npm run build:cx-sigle` | Rigenera `data/cx-sigle.json`, le sigle CX ufficiali (una lettera per over e assist, es. «PH» = Peak + Heavy) lette dai nomi dei bey in `data/products-wiki.json` |
| `npm run collect:sources` | Raccoglie le cache grezze (Reddit, YouTube, Sheets, MetaBeys, WBO) |
| `npm run parse:metabeys` | Parser deterministico MetaBeys (eventi+leaderboard, **BX e CX**) → `data/metabeys-evidence.json` |
| `npm run parse:wbo` | Parser deterministico WBO (segmentazione regex + risoluzione **BX e CX**) → `data/wbo-evidence.json`; residuo nel ledger `data/wbo-unresolved.json` |
| `npm run score:combos` | Ricalcola lo score CAS (deterministico) da `evidence`, scrive `combos.json` (materializza anche le CX; filtra il cutoff 365 giorni) |
| `npm run prune:combos` | Pruning: archivia in `combos-archive.json` le combo senza evidenza fresca. **Dry-run** di default; `-- --apply` scrive |
| `npm run typo:candidates` / `npm run typo:apply` | Bordo deterministico del recupero typo dal ledger (dump candidati per il subagent; gate + merge in `wbo-corrections.json`) |
| `npm run test:scoring` | Golden test dell'algoritmo di scoring |
| `npm run test:wbo` / `npm run test:wbo-unresolved` | Golden test del parser WBO (BX/CX) e del ledger |
| `npm run test:wbo-site` | Golden test dell'estrazione dalle pagine evento del sito WBO nuovo: podio, combo della fase finale, elenco tornei |
| `npm run ig:generate` | Caroselli Instagram candidati (JPEG 1080×1350 + didascalia) in `out/ig/`; li pubblica il progetto contenuti alle 12:00 |
| `npm run test:ig` | Golden test dei candidati Instagram (settimanali, lama nuova, nuovo ingresso, riempitivi) |
| `npm run test:freshness` | Golden test del cutoff condiviso (`scripts/lib/freshness.ts`) |
| `npm run test:prune` | Golden test della partizione del pruning |
| `npm run test:amazon` | Golden test dei link affiliati e della scelta del marketplace |
| `npm run test:e2e` | Percorso utente nel browser (Chrome headless) sulla preview: `npm run build && npm run preview` prima |
| `npm run sync:amazon-asins` | Aggiorna `data/amazon-asins.json` dallo stato di bbxdealmonitor (`BBX_SEEN_PATH`) |
| `npm run test:links` | Verifica che ogni link e risorsa interna delle pagine di `dist/` esista nella build (gira nel deploy) |
| `npm run test:app-promo` | Verifica che ogni pagina di `dist/` abbia il blocco che invita a scaricare l'app BeyMate, coi due link agli store |
| `npm run editorial:coverage` | Classifica delle parti a 365 e 30 giorni con «ha pagina» e uscite recenti: da qui si sceglie quali pagine scrivere |
| `npm run editorial:dossier -- <id...>` | Scheda di fatti per pagina in `tmp/editorial/dossier/`, unica fonte di chi scrive |
| `npm run editorial:lint -- <file...>` | Controlli sul testo di una pagina parte (frasi vietate, numeri che invecchiano, lunghezze, link, somiglianza); `--all` per tutte |
| `npm run test:editorial` | Test degli strumenti editoriali |

Comandi Claude Code (in `.claude/commands/`):
- `/scrape-parts-master` — import iniziale del database parti da Beyblade Fandom Wiki (one-shot)
- `/update-parts` — aggiornamento giornaliero parti (diff per revisione)
- `/update-combos` — estrae e aggiorna le combo dalle cache, riconoscendo i nomi parte multilingua
- `/write-articles [partId ...] | --next N` — scrive pagine «Best <lama> combos» con quattro agenti separati (scrittura, editing, SEO, verifica dei fatti); processo in `docs/editorial-workflow.md`

## Architettura dati

- **`data/parts-master.json`** — file canonico delle parti, multilingua (nomi Takara Tomy / Hasbro /
  giapponese + alias per lingua). Da qui `build:parts` deriva `data/parts.json` (consumato dal sito),
  preservando gli id e con un guardrail che aborta se romperebbe i riferimenti di `combos.json`.
- **`data/combos.json`** — combo con `evidence` (placements/usage/mentions), `scoreBreakdown` CAS, `windows` (score, top cut e vittorie per finestra 30/90/180/365 giorni), tag e fonti. Solo evidenza entro il **cutoff di 365 giorni**.
- **`data/combos-archive.json`** — combo archiviate dal pruning (senza evidenza fresca): fuori dal sito, reversibili.
- **`data/metabeys-evidence.json`** — evidenza torneo parsata in modo deterministico da MetaBeys (input dello scoring).
- **`data/wbo-evidence.json`** — evidenza torneo da WBO (parser deterministico, BX **e CX** con campi `lockChip/mainBlade/assistBlade/overBlade`).
- **`data/wbo-unresolved.json`** — ledger persistente delle righe WBO non risolte (chiave stabile, `status`, `category`): idempotente, segnala solo il delta nuovo, nulla si perde.
- **`data/wbo-corrections.json`** — mappa refuso→riga corretta (curata dal subagent typo, applicata da `parse:wbo`).
- **`data/products.json`** — catalogo prodotti TT+Hasbro per i link Amazon.
- **`data/sources.json`** — fonti configurabili (con `lang`); social non scrappabili in `manualVerification`.

## Scoring (Competitive Authority Score)

Lo score (0–10) misura l'**autorevolezza competitiva** di una combo ed è calcolato **dal codice** in
modo deterministico (`src/lib/scoring.ts`), non stimato dall'IA. Combina tre pilastri con rendimenti
decrescenti: **performance** nei tornei (piazzamento × dimensione evento × affidabilità fonte ×
decadimento temporale), **presenza** nel meta (usage share + eventi indipendenti) e **corroborazione**
(fonti distinte). L'IA estrae l'`evidence` dalle fonti; il codice la trasforma in numero. Algoritmo,
pesi e costanti documentati in [`docs/scoring-algorithm.md`](docs/scoring-algorithm.md).

## Pipeline (confine IA / codice)

Le routine le esegue Claude. La parte **non deterministica** (leggere le pagine narrative, riconoscere/
matchare i nomi delle parti in qualsiasi lingua) la fa l'**IA**; il **codice** fa accesso/fetch grezzo,
**parsing delle fonti strutturate** (MetaBeys), dedup, derivazione, validazione e il **calcolo dello
score CAS**. Le pagine wiki si leggono via **API MediaWiki** (`api.php`, la `/wiki/` dà 403);
MetaBeys via **Playwright headless**, WBO via Playwright **headed** (`WBO_HEADED=1`: il sito è dietro una
verifica Cloudflare che in headless non passa). Il thread WBO è chiuso dal 03/11/2026: `data/wbo-cache.json`
resta come archivio fino al 25/10/2026, e dal 26/10 si leggono le pagine evento di worldbeyblade.org
(`scripts/fetch-wbo-eventi.ts`, al più 80 eventi per giro). Il thread WBO usa un parser **deterministico**
(segmentazione regex + risoluzione parti/sigle/id, dedup, stats); i casi non segmentabili li rifinisce
l'IA in `/update-combos` (abbonamento Claude Code, mai via API a pagamento). MetaBeys e WBO **paginano
lo storico fino a un cutoff di 365 giorni** (capped + resumable via cursori in `scan-history.json`); un
**pruning** deterministico (`prune:combos`, dry-run di default + guardrail) archivia le combo senza
evidenza fresca in `combos-archive.json`. Dettagli completi e scheduling in `CLAUDE.md`.

## Riconoscimento prodotti da foto

Il riconoscimento dei prodotti è un progetto autonomo nella cartella sorella
`../beyblade-detector/`, con codice, template, conferme e preview propri.
Cataloghi e immagini delle parti restano unici in questo repository e vengono letti
direttamente dal detector, senza copie da sincronizzare. Anche l’importer resta condiviso.

## Deploy

Push su `master` → GitHub Actions builda e pubblica su GitHub Pages. Origine e base path del sito
vengono da `astro.config.mjs` (`SITE_ORIGIN`/`SITE_BASE`, default GitHub Pages): la procedura per il
passaggio al dominio beybladexcombos.com è in `CLAUDE.md`, sezione «GitHub e dominio».
