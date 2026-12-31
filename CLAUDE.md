# Beyblade X Combo Finder

## Progetto

Sito web per trovare le migliori combo Beyblade X in base alle parti possedute. Database aggiornato tramite pipeline agentica Claude Code.

## Sottoprogetti

Tracking di backlog/issue/changelog per area in [`projects/`](projects/INDEX.md).

| Area | Cosa copre |
|---|---|
| [parts-database](projects/parts-database.md) | DB parti master multilingua: scrape wiki, derivazione, update, verify, Over Blade |
| [combo-pipeline](projects/combo-pipeline.md) | Raccolta fonti → estrazione IA → scoring CAS → scheduling |
| [web-frontend](projects/web-frontend.md) | Sito Astro/Preact (redesign "Arena"): ricerca unica parti, ranking unico BX+CX per score, top cut o vittorie, vista per lama, temi chiaro/scuro, badge CAS. Home con H1, intro e link alle pagine «Best <lama> combos». Header a quattro voci (Home, Meta, Guides, How scoring works). Monolingua EN su root |

## Tech Stack

- **Framework**: Astro (SSG) + Preact (island interattiva)
- **Styling**: Tailwind CSS v4 — design system "Arena" a doppio tema (token CSS in `src/styles/global.css`,
  toggle chiaro/scuro persistito in `localStorage`, anti-FOUC inline in `base-layout.astro`). Spec design
  in `docs/redesign-arena.md`. Font: Anton (display) / Saira (body) / JetBrains Mono (mono).
- **Hosting**: GitHub Pages (deploy automatico via Actions)
- **SEO/social**: `@astrojs/sitemap` (solo pagine HTML), `src/pages/robots.txt.ts` generato a build,
  canonical + Open Graph/Twitter card nel layout con `public/og.png` (1200×630, generata da `node scripts/gen-og.mjs`).
- **Monitoraggio SEO** (dal 01/10/2026): Google Search Console, proprietà di dominio `sc-domain:beybladexcombos.com`
  (account `cinquequarti@gmail.com`), verificata da un record TXT `google-site-verification` nel DNS Tophost: non
  rimuoverlo. Bing Webmaster Tools importato da Search Console. Sitemap inviata a entrambi.
- **Dashboard unica** in PostHog: «beybladexcombos.com: traffico e SEO» (dashboard 988880). Search Console vi entra come
  fonte del data warehouse (tabelle `googlesearchconsole.search_analytics_by_*`, sync ogni 6 ore fatta da PostHog). Gli
  insight si creano anche via API interna dalla scheda loggata (`/api/environments/272532/insights/`, header `X-CSRFToken`).
- **Analytics**: PostHog cloud EU cookieless (`src/lib/analytics.ts`, chiave in `analytics-config.ts`;
  placeholder = spenta). Eventi elencati in `projects/web-frontend.md` (Changelog 11/09/2026).
- Progetto PostHog id 272532. Nel progetto serve `cookieless_server_hash_mode` = 2 (stateful): a 0 l'ingest
  risponde 200 e scarta ogni evento cookieless. Non sta nella UI delle impostazioni: si legge e si imposta con
  GET/PATCH su `/api/environments/272532/` dalla scheda PostHog loggata.
- posthog-js scarta gli eventi da browser headless/webdriver: un probe sul sito vero va fatto con UA normale e
  `navigator.webdriver=false` (`tmp/ph-probe3.mjs`). Nel Chrome dell'utente un'estensione blocca le POST a
  `eu.i.posthog.com` («Failed to fetch»): il suo traffico non compare in PostHog.
- **AdSense**: account `pub-7303361297226779`, si apre con `cinquequarti@gmail.com`; non è collegato a nessun canale
  YouTube (verificato il 31/12/2026). `src/lib/ads-config.ts` ha il client
  (script in head) e i quattro id slot; uno slot con id vuoto non renderizza nulla. `public/ads.txt`
  pubblicato. Google ha **respinto il sito due volte per «Low value content»** (date e revisioni in
  `projects/web-frontend.md`): gli id slot in `AD_SLOTS` sono vuoti dal 26/09/2026 (restano nel commento, da
  rimettere all'approvazione), lo script in head resta. Messaggio GDPR = CMP di Google a 3 scelte
  gestito da AdSense (scrive `google_*` in localStorage: previsto, il test e2e lo ammette).
- Quattro unità annuncio display responsive create il 12/09/2026 (`bxcombos-top` 2893429591, `-rail`
  8552950383, `-infeed` 7497432742, `-bottom` 1580347920): `top` e `bottom` fuori dall'isola
  (`ad-slot.astro` in `index.astro`), `rail` in fondo al pannello parti e `infeed` fra le card
  (`ad-unit.tsx`, Preact). L'in-feed compare dopo la `INFEED_AFTER`-esima card (6) e poi ogni
  `INFEED_EVERY` (20), mai come ultimo elemento. Dimensioni per slot: `AD_KIND` dà la classe CSS
  (`ad-banner` 320x100 → 468x60 → 728x90, `ad-box` 300x250), le misure stanno in `global.css`.
- La prop di `ad-slot.astro` si chiama `name`, non `slot`: in Astro `slot` è riservato ai named slot, e
  `<AdSlot slot="top" />` non renderizzava nulla (difetto invisibile finché gli id erano vuoti).
- Tre trappole misurate il 12/09/2026, tutte con lo script AdSense caricato e il sito ancora in revisione:
  il push su `adsbygoogle` va fatto **una volta per istanza** (`useRef`) o si ottiene «already have ads in
  them», e la lista si ri-renderizza a ogni filtro — per lo stesso motivo la key dello slot in-feed dipende
  dalla **posizione**, non dalla combo; gli `<ins>` dell'isola si rendono **solo dopo il mount**, perché uno
  slot reso lato server e poi rimpiazzato dall'idratazione lascia push senza contenitore (`no_div`); e con
  `data-ad-format="auto"` uno slot vuoto riserva ~390 px su mobile, cioè una schermata bianca in cima.
- Contro l'ultima gli slot hanno **dimensioni fisse** (niente `data-ad-format`/`data-full-width-responsive`):
  il collasso su `data-ad-status="unfilled"` in `global.css` c'è ancora ma non basta da solo, perché Google
  marca `unfilled` solo dopo aver risposto — e non risponde affatto prima che il visitatore scelga nel
  messaggio di consenso, con un adblocker attivo, o mentre il sito è in revisione. Misurato sul dominio
  vero il 12/09/2026: slot `auto` fermi a 390 px su mobile, prima schermata bianca.
- Sul dominio (non in locale: la CMP vive solo sul sito registrato in AdSense) compare il cookie `FCCDCF`
  di Google Funding Choices, che ricorda la scelta sul consenso: dichiarato nella privacy policy e ammesso
  dal test e2e, che per il resto pretende zero cookie. Privacy policy in `/privacy/`
  (`src/pages/privacy.astro`, testi `privacy.*` in i18n).
- **i18n**: sito **monolingua inglese** servito dalla root (`/`, `/about/`), nessun redirect.
  L'infrastruttura i18n resta in repo (`src/i18n/{en,it}.json`, `ui.ts`, tipo `Locale`): `it.json` è
  dormiente, riattivabile ricreando le route `/it/` e il selettore lingua nell'header.
- **Database**: JSON nel repo (`data/combos.json`, `data/parts.json`). Il sito NON riceve `combos.json` intero:
  `src/lib/slim-combos.ts` lo proietta sui soli campi che la UI legge (niente `evidence`), l'endpoint
  `src/pages/combos.json.ts` lo serve come asset separato (`/combos.json`, ~2,5 MB, ~175 KB gzip) e
  l'isola parte con 30 combo inline (`INITIAL_COMBOS`) e pagina i risultati a 60 («Show more»).
  Prima (fino al 11/09/2026) il dataset intero passava come prop dell'isola e la home pesava 38,5 MB.
- **Pipeline**: Claude Code agentico via comando `/update-combos`

## Struttura Dati

### Combo Beyblade X
- **BX/UX Line** (3 parti): Blade + Ratchet + Bit
- **CX Line** (5 parti): Lock Chip + Main Blade + Assist Blade + Ratchet + Bit
- **CX Expand** (6 parti): Lock Chip + **Over Blade** + Main Blade + Assist Blade + Ratchet + Bit. Il "Metal Blade" del wiki È modellato come Main Blade; l'Over Blade (Break/Guard/Flow/Peak/Outer) è la categoria `overBlade` a sé (combo `overBlade` nullable, opzionale).
- Ratchet e Bit sono condivisi tra le linee

### File Dati
- `data/parts-master.json` — **file canonico** parti multilingua (names.tt/hasbro/ja/romaji + aliases per lingua, **`shortName` = codice ufficiale dei bit** es. H/FB/LR, stats, products, source, **`image`** = `{file, wikiFile, fetchedAt}` scritto da `npm run sync:part-images`). Fonte di verità del registro parti.
- `data/parts.json` — **derivato** da parts-master via `npm run build:parts` (schema consumato dal sito). NON editare a mano: si rigenera. Il campo `image` (se presente) è il solo filename PNG, relativo a `public/images/parts/`.
- `stats: {atk,def,sta}` è il **primo stato** di una parte. Le parti a due stati portano accanto `statsAlt: {kind: 'mode'|'shift', stats, labels?}` (tipo `PartStatsAlt`, `src/lib/types.ts`), mai al posto di `stats`: le app già installate scartano l'intero catalogo se `stats` cambia forma
- `data/parts-due-stati.json` — elenco chiuso delle parti a due stati (lista, id, kind, labels opzionali). Una parte ci entra a mano, dopo aver letto sul wiki se è un modo scelto dal giocatore (`mode`) o un cambio durante lo scontro (`shift`)
- `data/image-overrides.json` — override `{ "<id>": "<File:...>|<url assoluto>" }` per le parti che `sync:part-images` non risolve da sé (vince su tutta la catena di fallback dello script). Oggi sono foto del sito Takara Tomy scelte dal passo 0 di `/update-parts`
- `data/foto-cercate.json` — registro delle ricerche di foto sul sito Takara Tomy (`id → {data, esito}`), scritto da `scripts/foto-da-cercare.ts registra`: una parte cercata non torna in elenco prima di 30 giorni
- `data/foto-caricate/` — foto delle parti caricate a mano dall'utente su GitHub, una per parte (`<id>.png|jpg|jpeg|webp`), per le parti che nessuna fonte scaricabile dà. Quali servono lo dice `docs/foto-da-caricare.md`, riscritta ogni giorno dallo step `foto-parti` (non si modifica a mano)
- `data/foto-caricate.json` — verdetto del modello su ogni foto caricata (`id → {file, sha256, esito ok|no, sfondo tolto|originale, motivo, data}`), scritto da `scripts/foto-da-cercare.ts verifica`. Una foto si usa solo con `esito: ok` e la stessa impronta: un file sostituito torna in verifica
- `data/parts-master-conflicts.json` — casi ambigui dell'import per revisione umana (type_mismatch = rumore; gli over_blade ora sono categoria `overBlades` a sé, non più conflitti)
- `data/combos.json` — database combo con `evidence` (placements/usage/mentions; `usage` è uno **storico** di snapshot per il trend), `scoreBreakdown` CAS (con `lastPlacementDate`, `stadiums`, `usageTrend`) e fonti. Contiene **solo evidenza entro il cutoff di 365 giorni e mai datata nel futuro** (filtrata da `score:combos`)
- In ogni combo anche **`windows`**: score/breakdown/tag per finestra **30/90/180/365 giorni** (non mesi), filtro periodo del sito; `windows["365"]` coincide con lo score. In testa al file `windowsRef` (data delle finestre) e `windowThresholds`. Spec: `docs/scoring-algorithm.md` §8
- `data/combos-archive.json` — combo rimaste **senza evidenza fresca** dopo il pruning (`prune:combos`): archiviate (non eliminate) con `archivedReason`/`archivedDate`, fuori dal sito e dal ranking. Reversibile: se la combo ri-piazza, `score:combos` la ricrea e `prune:combos` la toglie dall'archivio
- `data/metabeys-evidence.json` — evidenza torneo parsata in modo deterministico da MetaBeys (placements + usage, **BX e CX**), input dello scoring
- `data/wbo-evidence.json` — evidenza torneo da WBO (placements BX **e CX**, con `stadium` xtreme/infinity), parser deterministico; input dello scoring. Le CX portano `lockChip/mainBlade/assistBlade/overBlade`
- `data/wbo-unresolved.json` — **ledger persistente** delle righe-combo WBO non risolte (chiave stabile = hash della forma normalizzata, `status` new/triaged/ignored, `category`, `occurrences`). Idempotente: ogni run di `parse:wbo` aggiorna lo stato e segnala solo il **delta nuovo**; nessun unresolved si perde. Esclude gli avvisi a livello evento (oltre-cutoff, no-podio)
- `data/wbo-corrections.json` — mappa `norm(riga) → riga corretta` per i refusi, curata dal subagent typo di `/update-combos` (proposte gated: la riga corretta DEVE risolvere). `parse:wbo` la applica PRIMA del parsing, così i refusi risolvono in contesto e spariscono dal ledger
- `data/arca-cache.json` — cache post arca.live KR (Playwright; estrazione combo via IA in `/update-combos`)
- `data/bbx-weekly-cache.json` / `data/bbx-weekly-evidence.json` — BBX Weekly: raw + usage per-parte. **Cross-check, NON entra nel CAS**
- `data/products.json` — catalogo prodotti TT+Hasbro (link Amazon); referenzia gli id parte. **File statico**: nessuno script lo scrive, l'ultima modifica è del 14/08/2026. Chi cerca il catalogo aggiornato guardi `products-wiki.json`
- `data/cx-sigle.json` — **generato** da `build:cx-sigle`: sigle CX ufficiali, una lettera per l'over e una per l'assist, con i bey da cui sono lette. Non si edita a mano
- `data/products-wiki.json` — catalogo prodotti **generato** dalle pagine-prodotto del wiki
  (`npm run build:products-wiki`, parser in `scripts/lib/wiki-infobox.ts`). Esiste perché l'infobox
  dichiara i codici ufficiali dei due produttori sulla stessa riga (`ProductCode=BX-03 (Takara
  Tomy)<br>F9582 (Hasbro)`): è l'unico posto dove la corrispondenza TT↔Hasbro è **scritta** invece
  che dedotta dai nomi, che Hasbro traduce e inverte. Un codice dentro un commento HTML
  (`BX-52<!-- (Takara Tomy)<br>TBA (Hasbro)-->`) è un dato e non rumore: dice che quel codice
  esiste ma non è ancora annunciato, e va tenuto separato dai codici visibili. Tre identificatori per prodotto: codice TT,
  codice Hasbro, titolo della pagina canonica. Sezioni: `beys` (una per pagina-bey, con parti, date
  per mercato, prezzi per valuta e la sezione `==Releases==`), `contenitori` (set, random booster,
  multipack, accessori), `products` (uno per produttore×codice, derivato), `unresolved` (quello che
  il parser non risolve, **accumulato** fra i run) e `pagine` (cache per revid).
  Misurato il 22/09/2026 contro `products.json`: **+63 codici, 0 persi** sui codici; sulle
  **righe** (codice × contenuto, che è la forma vera di `products.json`) 256 su 299 ritrovate,
  21 non ritrovate solo perché il catalogo accorcia il nome («Iron Man» contro «Iron Man 4-80B»)
  e **22 davvero assenti**, quasi tutte combinazioni che le due fonti dichiarano diverse dentro
  i multipack (il catalogo mette nel `BX-08` 3on3 Deck Set le configurazioni degli starter, la
  wiki altre tre che hanno una pagina propria ciascuna). Più 2 disaccordi sulle parti in cui il
  catalogo vecchio ha torto (`BX-46` punta a `tackle-goat` invece di `goat-tackle`, `G3392` a
  `tricera-press` invece di `tricera-spiky`) e 80 coppie TT↔Hasbro.
  **Il possessore di un codice lo decide il nome della pagina-lista**, non la forma della pagina:
  «String Launcher L» dichiara `BX-34` perché ci è incluso, e senza arbitro quel codice valeva
  990 ¥ invece dei 2321 ¥ del CobaltDragoon che è. L'arbitro decide in 81 casi su 81 e ha
  azzerato i 9 codici contesi.
  Verifica: `npm run test:products-wiki` (`--esegui` rigenera e controlla isolamento, cache e
  determinismo). **Non è ancora agganciato a `/update-parts` né a `releases.json`**: si lancia a mano
- `data/sources.json` — fonti configurabili (con `lang`, `manualVerification`); editabile dall'utente
- `data/source-candidates.json` — staging dei candidati-fonte scoperti da `/discover-sources` (`status` proposed/accepted/rejected + `knownNegatives`): dedup persistente tra run. NON è una fonte attiva — la promozione a `sources.json` è manuale
- `data/youtube-cache.json`, `data/youtube-transcripts.json`, `data/reddit-cache.json`, `data/sheets-cache.json` — cache grezze fonti
- `data/metabeys-cache.json` — cache eventi+leaderboard MetaBeys (Playwright headless); eventi potati per data (entro 12 mesi)
- `data/wbo-cache.json` — cache del thread WBO, **archivio fermo** (thread chiuso il 03/11/2026; eventi fino al 25/10); `threads[key].pages` per pagina + `raw` concatenato
- `data/wbo-events-cache.json` — eventi WBO dal sito nuovo (dal 26/10/2026), uno per slug con podio e combo, più `cursor`/`lastRun`; gitignorata, scritta da `fetch:wbo`
- `data/scan-history.json` — dedup: scannedVideos/Sheets/RedditPosts/Pages(+revid)/Events(+`eventDate`)/Posts; cursori di backfill `metabeysBackfill`/`wboBackfill` (`nextPage`/`done`). Le pagine **wiki** non stanno più qui: `scannedPages` resta solo per le fonti web di `/update-combos` (dedup per `contentHash`)
- `scannedVideos` di scan-history lo scrive `fetch-youtube.ts` alla **scoperta** del video: non dice quali transcript sono stati letti
- `data/youtube-mined.json` — video il cui transcript è già stato letto da `/mine-youtube` (`sourceId`, `minedDate`, `combosFound`), scritto solo da `scripts/youtube-mine-batch.ts`
- `data/web-cache.json` (gitignorato) — testo e sha256 delle pagine web con combo, scritto da `fetch-web.ts`; `data/web-mined.json` — impronta dell'ultima lettura di ogni pagina, scritto solo da `scripts/web-mine-batch.ts`
- `data/wiki-scan.json` — stato del diff wiki per `/update-parts`, scritto **solo** da `scripts/scan-wiki-updates.ts`: una voce per pagina canonica (`revid`, `timestamp`, `kind`, i titoli-redirect assorbiti in `redirects[]`). File separato da scan-history apposta: quello lo riscrivono per intero anche i job delle 07:30, e due read-modify-write da 900 KB sovrapposti si perdono a vicenda
- `data/releases.json` — date di uscita per prodotto, estratte dalla colonna Release Date delle
  stesse due pagine-lista lette per scoprire le parti. Scritto dallo stesso `scan-wiki-updates.ts`,
  nello stesso giro di rete (nessun fetch separato). `byCode` = Takara Tomy per codice prodotto,
  `byName` = Hasbro per nome normalizzato (niente codice affidabile in comune con le chiavi Amazon)
  Consumato dal progetto sorella `bbxdealmonitor` per le sue "riproposte": prodotti recenti fatti
  riaffiorare sul canale WhatsApp nei momenti di silenzio. Una riga tutta TBA resta nel file senza
  `date`, non sparisce

## Comandi

- `npm run dev` — server sviluppo
- `npm run build` — build produzione
- `npm run build:parts` — rigenera `parts.json` da `parts-master.json` (guardrail: aborta se rompe i riferimenti di combos.json)
- `npm run build:cx-sigle` — rigenera `data/cx-sigle.json`, la tabella delle sigle CX (lettera → overBlade/assistBlade), dai nomi ufficiali dei bey in `products-wiki.json` («UnicornDelta PO3-60GU» = Peak + Odd). La usa `scripts/lib/cx-resolve.ts` per le righe «EmperorDelta PH3-60LR»; esce 1 se una lettera porta a due parti. Gira anche in coda a `build:products-wiki`
- `npm run enrich:stats` — stat ATK/DEF/STA dalle pagine dedicate del wiki (Blades, Bits, Ratchets, Main Blades, Metal Blades, Ratchet-Integrated Blades/Bits) nel master; `-- --dry` non scrive e elenca guadagni, cambi, `statsAlt` e i formati non applicati. Gira da `daily-pipeline.bat` prima di `/update-parts`; test `npm run test:enrich-stats`
- Formati dell'infobox: intero (`25`) → `stats`. Due valori (`50/70`, `30 > 55`) → solo per le parti di `parts-due-stati.json`: primo in `stats`, secondo in `statsAlt`; se sul wiki non sono più due valori lo script esce 1 prima di scrivere. Le altre con due valori restano in «due valori, non in elenco»
- `55<br>60 (2.0)` sono due prodotti, non due stati: `stats` prende il primo valore, niente `statsAlt`. Decimali e altri formati non si applicano
- `npm run sync:part-images` — scarica da Fandom Wiki (API MediaWiki) l'immagine di ogni parte senza `image` in `public/images/parts/<id>.png` (idempotente, resize 512×512 via sharp, report a stampa con i mancanti e il motivo, scritti anche in `tmp/foto-mancanti.json`). `--force <id>` forza il ri-download di una parte sola
- `npm run foto:cerca` — `git pull` (porta le foto caricate; `--no-pull` lo salta), poi due elenchi per il passo 0 di `/update-parts`: le parti da cercare sul sito Takara Tomy (`tmp/foto-da-cercare.json`) e le foto caricate senza verdetto (`tmp/foto-da-verificare.json`, anteprime dello scontorno in `tmp/foto-caricate-anteprima/`)
- Da cercare: niente generiche, override, foto caricate, prodotti solo Hasbro o parti cercate negli ultimi 30 giorni
- Sottocomandi di `scripts/foto-da-cercare.ts`: `registra <id> "<esito>"` segna la ricerca; `verifica <id> ok tolto|originale "<motivo>"` o `verifica <id> no "<motivo>"` il verdetto sulla foto caricata; `lista` riscrive `docs/foto-da-caricare.md`
- `npm run test:scontorno` — golden test dello scontorno delle foto ufficiali su un'immagine sintetica (pannello, ombra, alone, foro)
- `npm run verify:wiki` — verifica completezza del master contro la fonte affidabile (category per-tipo del Fandom Wiki, X-pure; blade filtrati su `Category:Beyblade X` perché `Category:Blades` è mista X+Burst). Riporta mancanti/extra. Obiettivo: 0 mancanti.
- `npm run collect:sources` — raccoglie le cache grezze (Reddit, arca.live, YouTube, Sheets, MetaBeys, WBO, BBX Weekly)
- `npm run discover:youtube` — ricerca deterministica di NUOVI canali YouTube (search API multilingua, dedup vs `sources.json` + `source-candidates.json`) → `tmp/discover-youtube.json`; input di `/discover-sources`
- `npm run scrape:arca` — scraper arca.live KR (`ARCA_HEADED=1` se Cloudflare; headless = no-op non distruttivo)
- `npm run fetch:bbx-weekly` + `npm run parse:bbx-weekly` — BBX Weekly: cattura raw + estrae usage per-parte (ancorato al registro). Cross-check di freschezza/usage, **fuori dal CAS** (no doppioni)
- `/scrape-parts-master` — import iniziale parti da Fandom (one-shot, subagent)
- `/verify-parts-master` — verifica qualità del master parti
- `/update-parts` — aggiornamento giornaliero parti (diff revid)
- `/update-combos` — aggiorna database combo dalle cache (master multilingua, X-filter, dedup id-set)
- `/mine-reddit` — mina la cache Reddit **a blocchi** (idempotente via scan-history): legge tutta la cache, non la skimma. Per backfill e marcia normale
- `/judge-youtube` — giudica la rilevanza dei video YouTube **a blocchi** (idempotente, flag in cache): per ogni video `prefilter:"pass"` decide `relevant` (combo/meta/torneo competitivo Beyblade X? Burst/unboxing/casual → false) e `lang` (lingua reale del parlato), leggendo titolo+descrizione+tag multilingua. I transcript si scaricano solo dei `relevant`
- `npm run youtube:judge -- next|done|count` — batcher deterministico per `/judge-youtube` (serve un blocco / fonde i verdetti IA da `tmp/youtube-judge-extracted.json` nella cache); `count` stampa i video da giudicare e a 0 i `.bat` saltano lo step
- `/mine-youtube` — estrae le combo da **un blocco** di transcript YouTube (solo `mentions`, mai `placements`); il ciclo sui blocchi lo fanno i `.bat`
- `npm run youtube:mine -- next|done|count|letti|stats` — batcher di `/mine-youtube`: `done` rifiuta una risposta che non copre il blocco servito e fonde col merge di Reddit; `stats` dice per canale quanti video letti e quante combo trovate
- `npm run fetch:web` — scarica le pagine web elencate nel campo `mine.pages` delle fonti `website` di `sources.json` (opzioni `startAfter`, `maxChars`, `parser`); dentro `collect:sources`
- `/mine-web` + `npm run web:mine -- next|done|count|letti|stats` — estrae le combo dalle pagine la cui impronta è cambiata (solo `mentions`); stesso schema di `/mine-youtube`
- Una fonte web nuova entra nella pipeline solo col campo `mine`: prima si guarda la pagina e si verifica che riporti combo complete (blade + ratchet + bit), non classifiche di giocatori o punteggi per parte
- `/discover-sources` — cerca NUOVE fonti tornei (YouTube/siti/blog/forum/social), le valuta, esclude le note (dedup vs `sources.json` + `source-candidates.json`) e manda una proposta motivata via email (corpo leggibile, no allegati). Loop di feedback: rispondi all'email in linguaggio naturale (approva/scarta) e il **run successivo** promuove gli approvati in `sources.json` (o `manualVerification` per i social) e marca i rifiutati. Staging in `data/source-candidates.json` (campo `lastProposal` per ritrovare il thread del feedback)
- `npm run reddit:batch -- next|done|count` — batcher deterministico per `/mine-reddit` (serve/marca blocchi); `count` stampa i post non scansionati e a 0 i `.bat` saltano lo step
- `npx tsx scripts/reddit-merge.ts` — merge deterministico dei combo estratti da `/mine-reddit` (`tmp/reddit-extracted.json`, prodotto dall'IA) in `combos.json`: deriva id/line/type/displayName da `parts.json`, X-filter su blade/mainBlade, dedup dell'evidence per chiave stabile (idempotente). Lo score lo ricalcola poi `score:combos`
- `npm run parse:metabeys` — parser deterministico MetaBeys (eventi+leaderboard) → `metabeys-evidence.json`. Risolve **BX (3 segmenti) e CX (4 segmenti** `lockChip mainBlade [over] / assist / ratchet / bit`, via `cx-resolve.ts`); solo typo/incompleti restano in `unresolved` (placements+usage)
- `npm run parse:wbo` — parser deterministico WBO (segmentazione regex + risoluzione **BX e CX**) → `wbo-evidence.json`. Risolve le CX (lockChip+mainBlade+assist[+over], order-agnostic + Western) via `scripts/lib/cx-resolve.ts`; il residuo va nel ledger `wbo-unresolved.json` (delta nuovo segnalato). Applica `wbo-corrections.json` (refusi) prima del parsing
- `npm run score:combos` — ricalcola gli score CAS deterministici da `evidence` (algoritmo in `src/lib/scoring.ts`, spec in `docs/scoring-algorithm.md`); filtra l'evidenza per il **cutoff 365 giorni** (`scripts/lib/freshness.ts`). Materializza anche le **combo CX** dall'evidenza WBO (copia `lockChip/mainBlade/assistBlade/overBlade`)
- Sempre `score:combos`: **unisce le combo con lo stesso id** (le crea `/mine-reddit` per sbaglio), scarta l'evidenza datata nel futuro e calcola le **finestre** `windows` 30/90/180/365 giorni (invariante `windows["365"] == score`, violazioni stampate a fine run)
- `npm run typo:candidates` / `npm run typo:apply` — bordo deterministico del recupero typo: dump del sottoinsieme `typo` del ledger + nomi registro (`tmp/typo-candidates.json`) per il subagent; gate (ri-parsa) + merge delle correzioni accettate in `wbo-corrections.json`
- `npm run prune:combos` — pruning deterministico: archivia in `combos-archive.json` le combo senza evidenza fresca (cutoff 365 giorni). **Default dry-run**; `-- --apply` scrive. Guardrail: aborta se le orfane superano `PRUNE_GUARD_PCT` (60%) o se l'evidenza torneo è a 0
- `npm run test:scoring` — golden test dell'algoritmo CAS
- `npm run test:wbo` — golden test del parser WBO (BX, CX order-agnostic/Western, hardening BX, casi che restano unresolved)
- `npm run test:wbo-unresolved` — golden test del ledger (idempotenza, preservazione `status`, categorizzazione)
- `npm run test:wbo-site` — golden test dell'estrazione dalle pagine del sito WBO nuovo (podio, fase finale, elenco tornei)
- `npm run test:freshness` / `npm run test:prune` — golden test del cutoff condiviso e della partizione del pruning
- `npm run ig:generate` — caroselli Instagram candidati da `combos.json` in `out/ig/` (gitignorato):
  slide JPEG 1080×1350 (Chrome headless via playwright-core), `caption.txt`, `post.json`, `queue.json`.
  Gira nel giro notturno dopo `build` (dentro `/update-combos`). Regole in `scripts/lib/ig-posts.ts`,
  template in `scripts/lib/ig-render.ts`, golden test `npm run test:ig`. I conteggi top cut
  (`src/lib/top-cut.ts`) usano le finestre della home da `windowsRef`: `top-build` = home a `30D · Top
  cuts`, `top-lame` = `30D · Top cuts · Blades` (BX e CX insieme, lama di una CX = Main Blade); il run
  stampa la parità con `windows["30"]`. Ogni post porta `immaginiMancanti`: le parti mostrate nelle slide
  senza foto su disco (le generiche come il lock chip «Normal» escluse). Un post con l'elenco non vuoto non
  si pubblica: `caroselli.py` lo salta e avvisa su WhatsApp. Chi sceglie e pubblica il post
  del giorno è `tools/caroselli.py` del progetto **contenuti** (job `contenuti-caroselli`, 12:00 sul
  server): un contenuto al giorno, mai nei giorni con un Reel; `top-build` il lunedì e `top-lame` il
  giovedì con scarto massimo di un giorno; poi eventi (`build-lama-nuova` a 40 piazzamenti,
  `nuovo-ingresso` ≥ 15 top cut e crescita ≥ ×2) e riempitivi `build-lama` a rotazione. Disegno e
  soglie in `docs/ig-caroselli.md`. Gli id sono stabili (`top-build-2026-W40`,
  `build-lama-shark-scale`): rigenerare aggiorna i numeri, il registro del pubblicatore decide cosa
  è già uscito. Le immagini non vanno in git: vivono sul server e su una release temporanea
- `npm run test:e2e` — percorso utente nel browser (`scripts/e2e-smoke.ts`, playwright-core + Chrome di sistema, headless) sulla preview locale: prima `npm run build && npm run preview` (porta 4321). La preview serve `dist/`: dopo ogni modifica rifare `npm run build`, o si guarda e si testa la versione vecchia; `E2E_URL` per puntarlo al sito pubblicato
- Cosa controlla: peso della home (< 400 KB), fetch di `/combos.json`, foto delle parti nella prima card, ricerca parti come filtro, periodo 30/90/180/365, filtri, Show more, Buy parts, marketplace, tema, about/privacy, `/guides/` e menu, mobile 390 px senza scroll orizzontale; screenshot in `tmp/e2e/`
- Blocco [16]: le casistiche d'uso del ranking (Sort by, vista lame, click su una lama anche CX, ricerca per lama + ratchet + bit, assenza dei filtri linea/stadio e dei suggeriti, nomi UX). Blocco [17]: dataset in arrivo (controlli disabilitati) e dataset bloccato
- `npm run test:i18n` — inglese e italiano con le stesse chiavi, nessun valore vuoto, ogni chiave usata nei sorgenti presente; gira nel workflow di deploy prima della build
- `npm run editorial:coverage [-- --category bit|ratchet]` — classifica delle parti a 365 e 30 giorni con «ha pagina», uscita e parti recenti: da qui si sceglie cosa scrivere. Scrive `tmp/editorial/coverage*.json`
- `npm run editorial:dossier -- <id...> [--also <id,id>] [--offline]` — scheda di fatti per pagina in `tmp/editorial/dossier/<id>.md` (identità, prodotti, risultati, estratti dal wiki, link interni possibili): è l'unica fonte dei fatti di chi scrive. `--also` elenca le pagine dello stesso lotto, collegabili fra loro
- `npm run editorial:lint -- <file...> | --all` — controlli sul testo di una pagina parte: frasi vietate (`scripts/lib/editorial-blacklist.json`), numeri che invecchiano, lunghezze, frontmatter, link interni, `<AmazonLink>`, somiglianza fra pagine. I file di uno stesso lotto si passano insieme, così i link fra loro contano come esistenti
- `npm run test:links [cartella]` — ogni href e src interno delle pagine di `dist/` porta a un file della build; gira nel deploy. Una tabella delle pagine parte linka una build solo se ha una pagina `/combos/<id>/` scritta: stare in `combos.json` non basta
- `npm run test:editorial` — test dei tre strumenti sopra (offline, dalla cache del wiki); `npm run test:app-promo` — blocco dell'app su ogni pagina di `dist/`

## Pipeline Dati

### Confine IA / codice (principio architetturale)
Le routine (import parti, update giornalieri, analisi combo) le esegue **Claude**. Tutto ciò che è
**non deterministico — leggere/interpretare pagine, riconoscere e matchare i nomi delle parti in
qualsiasi lingua — lo fa l'IA** (comandi + subagent). Il **codice** fa solo ciò che è deterministico:
accesso/fetch grezzo, **parsing delle fonti strutturate** (MetaBeys eventi+leaderboard), dedup
(id/revid/hash), derivazione di formato, validazione referenziale, e il **calcolo dello score CAS**
(da `evidence` a numero — `src/lib/scoring.ts`). L'IA estrae l'evidenza dalle fonti narrative e dai
casi `unresolved`; non calcola mai lo score né ri-parsa ciò che il parser deterministico ha risolto.

**WBO**: il thread-forum è eterogeneo (token incollati, marcatori di piazzamento misti, quote/ads da
scartare), ma `parse:wbo` lo gestisce **interamente a codice deterministico**
(`scripts/lib/wbo-parse.ts`): segmentazione del layout via regex + risoluzione parti/sigle/id, dedup,
stats. La **data** evento: "Date: MM/DD/YYYY" → timestamp del post "Mon. GG, AAAA" (formato MyBB, es.
"Jun. 09, 2026") → MM/DD/YYYY → fallback `fetchedAt`, ogni candidato **validato** (scarta non-date di
calendario tipo `2026-06-31`).

Il parser risolve **sia BX sia CX** in modo deterministico. Le **CX** (lockChip+mainBlade glued CamelCase,
assist come sigla/nome, eventuale over-blade gluato all'assist) le scompone `scripts/lib/cx-resolve.ts`:
**order-agnostic** (lockChip/mainBlade in qualsiasi ordine) e **Western-aware** (match anche sui nomi
Hasbro, es. "Courage"=Brave), **conservativo** (risolve solo su assegnazione univoca; ambiguo → ledger,
niente combo inventate). Hardening BX: i nomi Western che inglobano ratchet+bit ("Rock Golem 1-60UN")
vengono indicizzati anche nudi; prefisso-username ("Beezo PhoenixWing") strippato se la coda risolve.
I nomi di blade di due parole si riconoscono anche **in ordine inverso e senza spazio** ("BisonValor" =
Valor Bison, ordine Takara Tomy contro Hasbro: `scripts/lib/nomi-parti.ts`, usato da WBO e MetaBeys;
un ordine inverso che porterebbe a due blade diversi non entra). Ratchet anche **M-65/M-85** (di
metallo). Lock chip **«Normal»** (`generic` nel master): non è un prodotto, nelle fonti torneo indica un
qualsiasi lock chip **non di metallo**; quelli di metallo hanno `metal: true` (oggi Valkyrie ed Emperor).
Ogni combo CX con un lock chip non di metallo è **una combo «Normal»**: «DranDelta PH3-60LR» e «NormalDelta
PH3-60LR» danno `normal-peak-delta-heavy-3-60-low-rush`. Lo fanno `cx-resolve.ts` alla risoluzione e
`score-combos.ts` (`normalizeLockChips`, prima di `dedupById`) sulle combo già in `combos.json`; la regola
sta in `src/lib/lock-chip.ts`. Sul sito una combo Normal non mostra foto né link d'acquisto del lock chip, e
il filtro per un lock chip non di metallo (Dran, Pegasus…) trova le combo Normal.
Le **versioni 2.0** (KnightShield, WizardArrow, HellsScythe, DranSword) sono blade a sé (`*-v2`), con
gli alias «(Version 2.0)». Ogni bit e ogni assist deve avere la sigla: `build:parts` avvisa se manca.
Recupero misurato: ~87% delle righe prima `unresolved`. Le CX entrano nello scoring come le BX (id-set
`lockChip-[overBlade]-mainBlade-assistBlade-ratchet-bit`). `cx-resolve.ts` è **condiviso con
`parse:metabeys`**, che risolve le CX a 4 segmenti (`core / assist / ratchet / bit`) componendo
`seg[0]+' '+seg[1]` e passandolo allo stesso resolver.

Il **residuo irrisolvibile** (refusi, dato mancante "?", BK/OW senza assist, varianti ambigue) non si
perde né ricompare come lavoro nuovo: vive nel **ledger** `wbo-unresolved.json` (idempotente, delta
nuovo segnalato). I **refusi** li recupera un subagent economico in `/update-combos` (proposte gated +
giudice → `wbo-corrections.json`, applicate al parsing successivo), **sull'abbonamento Claude Code** —
mai via API a pagamento. L'IA non calcola mai lo score né ri-parsa ciò che il parser ha già risolto.

### Database parti (master multilingua → derivati)
- Fonte: pagine prodotto Beyblade Fandom Wiki via **API MediaWiki** (`api.php?action=parse&...&prop=wikitext`;
  la pagina `/wiki/` dà 403 a `curl`, **402 a `WebFetch`** — mai usarlo su queste pagine, nemmeno per
  un controllo al volo). Corrispondenze TT↔Hasbro dall'AKA; per CX leggere le pagine parte
  (`Main Blade - X`, `Lock Chip - X`, `Assist Blade - X`); nomi JP da JPName/RomajiName.
- `/scrape-parts-master` (one-shot, subagent) popola `parts-master.json`; `scripts/build-parts.ts`
  deriva `parts.json` e valida i riferimenti (guardrail combos: aborta se rotti). `/update-parts`
  aggiorna via diff `revid`. Script deterministici: `bootstrap-master.ts`, `merge-master.ts`, `build-parts.ts`.
- **Immagini dei componenti**: `scripts/sync-part-images.ts` (`npm run sync:part-images`) scarica da
  Fandom l'immagine di ogni parte in `public/images/parts/<id>.png` (idempotente, mai un blocco della
  pipeline: le parti senza immagine restano nel report a stampa). Lo lancia **ogni giorno, in codice**,
  lo step `foto-parti` di `daily-pipeline.bat` (`scripts/foto-parti.ts`: sync, miniature, `build:parts`
  se il master cambia, commit per path), dopo `/update-parts` e prima di `/update-combos`. Non sta più
  dentro `/update-parts`: nei giorni senza novità sul wiki il comando si ferma prima e le foto non partivano.
- Una **variante senza pagina propria** (le versioni 2.0) ha come `source.page` la pagina della parte base: la
  sua foto è fra le immagini di quella pagina col nome della variante nel file («KnightShield (BX-53;
  KnightShield V2).png»). Se non c'è, la parte resta senza foto: mai la foto principale, che è della parte base. Match parte→pagina per prefisso titolo (`Blade - `, `Bit - `, ecc. +
  varianti `Ratchet-Integrated`) e chiavi normalizzate (nome TT/Hasbro/id/alias); catena di fallback
  sull'URL immagine (pageimages → infobox wikitext → lista immagini pagina → pagina prodotto →
  `data/image-overrides.json`, che vince su tutto). Il campo immagine dell'infobox compare anche come
  `|Image=` (maiuscolo), non solo `|image=`: il parsing va fatto case-insensitive, altrimenti si perdono
  pagine che hanno comunque il file. Foto reali del prodotto (non stile comic), una
  sola per parte.
- **Quando il wiki non dà la foto** (il CDN di Fandom risponde 403 dal 03/10/2026 a una sfida anti-bot: non si
  aggira), la fonte è il sito ufficiale Takara Tomy (`beyblade.takaratomy.co.jp/beyblade-x/lineup/`, una foto per
  pezzo in `_image/<COD>_NN@1.png`). Quale foto è quale parte lo decide il modello al passo 0 di `/update-parts`
  e lo scrive negli override; `sync:part-images` la scarica e `scripts/lib/scontorno-tt.ts` toglie pannello,
  ombra e alone del render (port fedele del prototipo, verificato su 80 foto). Limite: un bordo di plastica
  bianca traslucida del colore dell'alone si perde in parte.
- **Le parti che nessuna fonte scaricabile dà** (prodotti solo Hasbro, foto mai caricate sul wiki) le carica
  l'utente dal sito di GitHub in `data/foto-caricate/`, seguendo la lista pubblica `docs/foto-da-caricare.md`
  (nome del file, link alla foto del wiki se esiste, motivo di un rifiuto). Nessun avviso: la lista si guarda
  quando si vuole. Al giro dopo il passo 0 di `/update-parts` fa guardare al modello la foto e l'anteprima dello
  scontorno: la usa solo se è quel pezzo da solo, e sceglie se pubblicarla scontornata o com'è. Le foto
  caricate verificate vincono su tutta la catena di `sync:part-images` (`wikiFile: "caricata:<file>"` nel
  master). Modulo comune `scripts/lib/foto-caricate.ts`. `npm run build:thumbs` (step `foto-parti`, dopo `sync:part-images`) ne ricava le miniature
  160 px a sfondo trasparente in `public/images/parts/160/` con `manifest.json` di hash: le usa sia il sito
  (`src/components/search/part-thumb.tsx`: card, ricerca parti, vista lame) sia l'app mobile, che le scarica
  a runtime via raw.githubusercontent senza metterle nell'APK — vedi `beyblade-x-score`.
- Il markup della miniatura è minimo e lo stile sta in `global.css` (`.part-thumb`): la home ne rende ~180 lato
  server e con le utility Tailwind superava il tetto di 400 KB del test e2e.

### Script raccolta combo (`npm run collect:sources`)
- `scrape:reddit` (**via Bright Data**, non contatta Reddit: chiede gli ultimi `REDDIT_BD_LIMIT` post di r/Beyblade,
  default 70, e li riceve con i commenti. In due tempi, uno per notte: ritira la richiesta del giro prima e ne lancia
  una nuova, stato in `data/reddit-bd-state.json` (gitignorato, vive solo sul server). Filtro sulle parole di torneo nel codice. Serve
  `BRIGHTDATA_API_KEY` nel `.env`: senza, «fonte spenta» ed exit 0. Golden test `npm run test:reddit-bd`),
  `fetch:youtube` (API key; discovery + **arricchimento** via `videos?part=snippet`: tags, descrizione
  completa, `defaultAudioLanguage` → cache **cumulativa** + **pre-filtro deterministico**
  `scripts/lib/youtube-relevance.ts` che scarta off-topic/franchise estranei), `fetch:sheets`,
  `fetch:metabeys` (Playwright headless; **paginazione storica** `?page=N`, ~9 eventi/pagina, capped a
  `META_MAX_PAGES`/run, cursore `metabeysBackfill`, stop al cutoff),
  `fetch:wbo` (`scripts/fetch-wbo-eventi.ts`, Playwright headed `WBO_HEADED=1`: in headless la verifica
  Cloudflare non passa). Il thread «Winning Combinations» è **chiuso dal 03/11/2026** e il sito è migrato
  il 04/12/2026 (WordPress + Discourse): `wbo-cache.json` è un archivio fermo, valido fino al 25/10/2026.
  Dal 26/10 si leggono le **pagine evento** di worldbeyblade.org: elenco filtrato formato X dal cursore
  (o da oggi-14, il più vecchio: i risultati arrivano anche giorni dopo) a ieri, poi la pagina di ogni
  evento concluso non ancora letto con podio, al massimo `WBO_EVENTI_MAX` (80) per giro, ~4 s l'una.
  Cache `data/wbo-events-cache.json` (gitignorata, cursore dentro). Per ogni posto si prendono le combo
  della fase finale (`t-res-pod-final`), che contengono quelle valide in entrambe le fasi. Estrazione
  pura in `scripts/lib/wbo-site-parse.ts`, golden test `npm run test:wbo-site` su HTML salvato in
  `scripts/fixtures/wbo-site/`. Un run che non legge l'elenco o una pagina esce 2; il cursore non supera
  il primo errore. L'API REST del sito (`/wp-json/wbo/v1/winning-combos`) dà solo aggregati, non eventi.
  **Profilo dedicato `.playwright-wbo`**, non condiviso: quando usava `.playwright-beyblade` insieme a
  Reddit/arca, un Chrome lasciato aperto da Reddit in ETIMEDOUT lo faceva fallire con *"Target page,
  context or browser has been closed"* — in **tutti** i run dal 29/06, mentre da solo completa in ~30s.
  Il profilo serve solo ai cookie Cloudflare, nessun login condiviso.
  `fetch:transcripts` gira SEPARATO (ogni 5 min, `--batch 1`):
  scarica solo i video `relevant:true` (giudicati da `/judge-youtube`), nella lingua reale del video
  (`youtube_transcript_api.list()` + `.translate('en')` se non-EN e traducibile).
- `collect-sources-task.bat` restituisce l'exit code di `collect:sources`: una fonte in errore fa fallire il job `beyblade-collect`. Con `BRIGHTDATA_API_KEY` presente `scrape-reddit.ts` esce 2 solo su un rifiuto nostro (HTTP 4xx tranne 429: chiave, pagamento) o se non arrivano post da più di 7 giorni; un guasto dal lato di Bright Data (richiesta vuota per `proxy`/`rate_limit`, 5xx, rete) esce 0 con la riga «Reddit: AVVISO». Una richiesta finita vuota si ritenta nello stesso giro: un controllo ogni 5 minuti, al più 6, una richiesta per volta (timeout dello script in `collect-sources` 35 minuti); dopo l'ultimo controllo resta lanciata una richiesta per la notte dopo
- WBO gira headed (`WBO_HEADED=1` nei bat della raccolta): in headless la verifica Cloudflare non passa e il run esce 2.
- Bright Data: quota gratuita di 5.000 crediti al mese, un credito per post; lo script si ferma a 4.500 (`TETTO_MENSILE`).
  Non caricare fondi sull'account: senza fondi, a quota finita arriva un errore e nessun addebito.
- Reddit ha negato l'accesso alla sua API il 12/11/2026 e vieta la raccolta diretta: niente browser pilotato né app OAuth.
- Le cache grezze le interpreta `/update-combos` (estrazione, match multilingua, dedup id-set, scoring).

### Cutoff temporale e pruning (deterministici)
Cutoff condiviso **365 giorni** in `scripts/lib/freshness.ts` (`CUTOFF_DAYS`, override `COMBO_CUTOFF_DAYS`):
unica fonte di verità applicata in **fetch** (stop paginazione storica), **parse** (scarto dei placement
oltre cutoff) e **score** (filtro dell'evidenza unita). Coerente col decay (emivita 75gg: a 365 giorni il
peso è già ~0.03). Deve coincidere con la finestra più lunga del sito: `score:combos` si ferma se no. I fetcher paginano lo storico in modo **capped + resumable** (cursori in
`scan-history.json`; default 3 pagine/run, backfill profondo one-off con `META_MAX_PAGES`/`WBO_MAX_PAGES`
alti). Il **pruning** (`prune:combos`) archivia in `combos-archive.json` le combo senza evidenza fresca:
deterministico, **dry-run di default** (`-- --apply` scrive), guardrail (aborta se orfane > `PRUNE_GUARD_PCT`
60% o evidenza torneo a 0), idempotente, riconcilia gli id tornati attivi. Gira dentro `/update-combos`
dopo `score:combos`, prima di `build`.

### Scoring combo (CAS, deterministico)
Lo scoring NON è più una stima inline dell'IA: è il **Competitive Authority Score** calcolato dal
codice. `/update-combos` (IA) popola il blocco `evidence` di ogni combo distinguendo **risultati**
(`placements`/`usage`) da **opinioni** (`mentions`); `parse:metabeys` e `parse:wbo` producono
l'evidenza torneo in `metabeys-evidence.json` e `wbo-evidence.json` (entrambi parser deterministici);
`score:combos` le **unisce** (placements deduplicati per evento fisico — data+posizione+nome evento —
per non doppiare gli eventi che MetaBeys e WBO indicizzano entrambi; preserva anche i placement
narrative già raccolti, es. Reddit), applica `src/lib/scoring.ts` e scrive `scoreBreakdown` + tag
gestiti (`meta` ≥8.5, `top-tier` ≥7.0, `tournament-proven`, `theory-only`, `rising` implementato:
momentum recente>storico). Algoritmo, pesi e costanti in `docs/scoring-algorithm.md`.
- **`useConfidence` ATTIVO**: shrinkage low-sample — col backfill 12 mesi (~2027 eventi, ~3285 combo)
  la coda è dominata da combo a evento singolo, penalizzate dal confidence. `score:combos` chiama
  `scoreCombo(ev, { ref, useConfidence: true })`.
- **Stadio**: i placement WBO portano `stadium` (xtreme/infinity, da `Stadium:` del thread); MetaBeys no.
  Resta nel dato (`scoreBreakdown.stadiums`) ma il sito non lo mostra né lo filtra, e NON è pesato nello score. Lo storico `usage` alimenta il `usageTrend`.
- Peso per **tipologia** di fonte (`TIER_WEIGHT`: structured 1.0 / narrative 0.6 / theory 0.3), non
  per singola fonte: WBO è scorato 1.0, il `weight` di sources.json serve solo ai link UI.
- Limite residuo dedup: senza id-evento condiviso cross-fonte, nomi del tutto diversi restano doppi
  (mitigato: eventName WBO ora è il titolo torneo, non lo username; `normName` togle date/parentesi).

### Dipendenze
- Node: `tsx`, `playwright-core` (usa il Chrome di sistema). Python: `youtube_transcript_api`.
- `.env`: `YOUTUBE_API_KEY` (YouTube Data API v3 + Sheets API v4), `AMAZON_TAG_IT/US`.

### Fonti torneo (in `data/sources.json`, con `lang`)
Strutturate: **MetaBeys** (1.0, podio+deck+usage%), **WBO Winning Combos** (0.95). Web: **SBBL** (es,
win-rate), **PBI/probladers** (it), **okuyama3093** (ja), **arca.live** (ko, forum pubblico scrappato
via Playwright). **kamen_a** (`wbo-overseas-note`, ja): prize-score WBO **aggregato per-parte**, usato
come segnale soft/mention — MAI promosso a placements (duplicherebbe WBO). YouTube multilingua: Bulgari
Cult Bistrot (it), BeyMac/Beybreakr/Casual Beyblader X (en), LBP/Galaxy (pt), Flowbeyblade/BladerUlis
(es), PoKSmon (id), Leonerd/BEYBLADE X KOREA (ko), namaste 阿土 (zh), MBBC (en).
**Declassate** a `parts-theory` (0.3): BeyBase, BeyXDB (tier list teoriche). **Cross-check fuori dal
CAS**: BBX Weekly (`parts-usage`, ranking per-parte). **BBX.gg escluso** (championship/belt + eventi
sovrapposti a WBO senza id condiviso → rischio doppioni). Facebook PH/MY e Instagram restano in
`manualVerification` (non automatizzabili senza login/API).
Web lette da `/mine-web` (campo `mine`): SBBL, okuyama3093, BEYWATCH.GG (solo eventi
senza slug `wbo-`/`metabeys-`). Web **non lette** perché senza combo complete: probladers (classifica e
podi per giocatore), `wbo-overseas-note` (punteggi per parte), `note-bey-bee` (notizie di prodotto).
Polish Bladers non si legge più: la pagina si leggeva una notte su cinque (pagina-filtro, poi `HTTP 429`).
Le sue menzioni già raccolte restano, col peso della fonte.

## Automazione (job del dispatcher generale)

Il PC è spento di notte → tutto gira di mattina, in **due job distinti**. Gli orari sono
**soglie**, non appuntamenti (vedi in fondo alla sezione).

**Soglia 07:30 — `collect-sources-task.bat`** (job `beyblade-collect`): sola raccolta delle
cache grezze, con Reddit/WBO/arca **headed** (`REDDIT_HEADED=1`/`WBO_HEADED=1`/`ARCA_HEADED=1`; BBX
Weekly headless). Reddit riusa il login del profilo `.playwright-beyblade`; WBO ha il **profilo
dedicato** `.playwright-wbo` (vedi sotto) e può chiedere il captcha Cloudflare.

**Soglia 08:00 — `daily-pipeline.bat`** (job `beyblade-pipeline`): `/update-parts` → `foto-parti` (codice) →
`/judge-youtube` → `/mine-youtube` → `/mine-web` → `/update-combos` → `/mine-reddit`. **Nessuno di questi step apre browser**: lavorano
sulle cache raccolte poco prima, di cui il log riporta la data di ultima scrittura.
`/mine-youtube` gira fino a `YT_BLOCCHI` volte per giro (8 nella pipeline, 4 nel recupero), un blocco da
120.000 caratteri per chiamata, dal video più recente. Lo step conta come fallito se dopo la chiamata i
video letti (`youtube:mine -- letti`) non sono aumentati: `claude` esce 0 anche quando non legge niente.
**Modello fissato per ogni comando della pipeline.** Senza vincolo esplicito ogni run ereditava il
default di sessione del momento (Opus a effort variabile, a volte Fable): lavoro meccanico pagato come
lavoro di punta. Il vincolo sta in due posti — flag `--model`/`--effort` in tutti i `.bat` e frontmatter
`model:`/`effort:` nel `.md` del comando:

> **Gotcha (verificato 21/07/2026)**: il frontmatter vale solo con l'invocazione **diretta**
> (`-p "/update-parts"`). Con `-p "Esegui /update-parts"` il comando passa dal tool Skill e il
> frontmatter viene **ignorato**: resta il modello della sessione, più un turno sprecato a decidere di
> invocarlo. Per questo tutti i `.bat` usano la forma diretta `-p "/comando"`, mai `-p "Esegui /comando"`.

| Comando | Modello | Effort | Perché |
|---|---|---|---|
| `/update-parts` | sonnet | medium | diff revid, estrazione strutturata, merge |
| `/judge-youtube` | sonnet | medium | classificazione a blocchi (rilevanza + lingua) |
| `/mine-youtube` | sonnet | medium | estrazione da transcript + match nomi parte, merge deterministico a valle |
| `/mine-web` | sonnet | medium | estrazione da pagine web già scaricate, merge deterministico a valle |
| `/mine-reddit` | sonnet | medium | estrazione + match nomi parte, merge deterministico a valle |
| `/update-combos` | sonnet | medium | scrive `combos.json` da fonti narrative: estrazione, ma delicata |
| `/discover-sources` | opus | medium | giudica fonti nuove e **manda una email** in autonomia |

**Perché separati** (21/07/2026): quando la raccolta stava dentro la pipeline, i browser headed
chiudendosi si portavano dietro il `.bat` — 37 log dal 29/06 con `collect:sources START` e mai `END`,
quindi `/update-combos` non partiva **mai** e `combos.json` restava indietro in silenzio (buco
03/07→18/07 recuperato a mano; anche `recover-combos.bat` moriva lì, rendendo inutile la rete di
sicurezza). La causa esatta non è deterministica (la correlazione con i singoli fetcher regge 30 volte
su 37): la separazione la rende irrilevante, perché una raccolta che muore non impedisce l'elaborazione.

I transcript YouTube girano a parte ogni 5 min (`--batch 1`, rate-limit): scaricano solo i video
`relevant:true` (decisi da `/judge-youtube`), nella lingua reale del video, nelle ore successive
(eventually-consistent).
`/update-parts`, `/update-combos` e `/mine-reddit` fanno **commit/push autonomi su master** — ma il
push lo fa il modello e non è garantito: l'08/09/2026 `/mine-reddit` ha committato senza spingere ed
è uscito 0, e i dati sono rimasti su una macchina sola per 22 ore mentre la verifica delle 09:00
diceva «tutto a posto». In coda a `daily-pipeline.bat` e `recover-combos.bat` c'è ora `:guardia_push`:
conta i commit locali (`git rev-list --count @{u}..HEAD`), se ce ne sono fa `pull --rebase
--autostash` e `push`, e alza `FALLITI` se non riesce. Si guarda il repo, non il racconto dello step.
Ogni step scrive su `logs/pipeline-YYYY-MM-DD.log` (marker `START`/`END` + exit code): se la sequenza si
interrompe (PC sospeso, browser headed appeso, processo abortito), l'ultimo marker dice **dove** è morta.

### Perché i log si fermavano a metà (risolto il 22/07/2026)

**I task giravano con una finestra di console visibile e veniva chiusa a mano.** Chiudere la finestra
manda `CTRL_CLOSE_EVENT` a tutto il gruppo di processi: `cmd.exe` e `claude` morivano insieme, a metà
del lavoro, senza lasciare alcun errore. Da qui i 24 log dal 29/06 fermi a metà, e gli exit code
`0xC000013A` (`STATUS_CONTROL_C_EXIT`, la firma di una console chiusa) su `Recover Combos` e
`BX Deals SEO Monitor`.

La finestra sembrava un residuo da chiudere perché **è vuota**: dalla separazione della raccolta la
pipeline non apre più browser, e ogni step scrive sul file di log, non a schermo.

Prova che il lavoro era sano e che a morire era l'albero di processi: il 22/07 il batch si è fermato
alle 08:27:13, ma `claude` ha continuato a lavorare e ha scritto `youtube-cache.json` alle **08:29:09**,
due minuti dopo, senza mai chiudere il turno.

**Correzione**: i task lanciavano `wscript.exe <wrapper>.vbs`
(`run-pipeline-hidden.vbs`, `run-collect-hidden.vbs`, `run-recover-hidden.vbs`), che eseguono il `.bat`
con finestra nascosta (`Run ..., 0, True`). `True` — non `False` come nel wrapper dei transcript — così
chi lancia aspetta la fine e l'exit code resta significativo. Nascondere la console **non**
nasconde i browser: quelli di `collect:sources` restano visibili, e servono per il captcha Cloudflare
di WBO. Dal passaggio al dispatcher generale i wrapper non servono più alla pianificazione (il
dispatcher gira già nascosto e chiama i `.bat` diretti): restano come **ingresso manuale**.

Cause escluse lungo la strada, tutte con prove: il limite di durata del task (allora `PT72H`), crash di processo
(nessun evento nel log Applicazione), esaurimento risorse (zero eventi in 30 giorni), sospensione del
PC, browser headed (il 22/07 è morta su `judge-youtube`, che non ne apre), la forma di invocazione di
`claude` (`-p "/comando"` con i flag modello e `-p "Esegui /comando"` sopravvivono entrambe) e il
meccanismo `.bat` + `claude` in sé (tre `claude -p` in sequenza sotto Task Scheduler arrivano in fondo).

**Battito cardiaco** (`scripts/heartbeat.ps1`, dal 22/07/2026): `start /b` lo avvia nella **stessa
console** del bat, scrive una riga ogni 30s in `logs/heartbeat-YYYY-MM-DD.log` e si chiude quando il bat
rimuove `tmp/pipeline-alive.flag`. Diagnostica pura, non cambia il comportamento della pipeline. Se il
battito **si ferma nello stesso istante** dell'ultimo marker è stata uccisa l'intera console; se
**prosegue**, la console era viva ed è uscito solo `cmd.exe`. Resta in piedi come rete di controllo: se
i log tornassero a fermarsi a metà nonostante la finestra nascosta, dice subito di quale delle due si
tratta.
La pipeline è interattiva (`/it`) e dura ~1h: se il PC viene sospeso/spento a metà, gli step combo che
committano non completano e `combos.json` resta indietro — per questo c'è il task di recupero (sotto).
`logs/` è gitignorato. All'avvio il bat pulisce i lock del profilo `.playwright-beyblade`.

Durata `/update-combos`: **~20-22 min** a run (misurato 16/06/2026 via `claude -p`: parser
MetaBeys/WBO + scoring CAS + estrazione fonti strutturate + build + commit/push). **Non** mina la
cache Reddit a fondo: la cache (`reddit-cache.json`, migliaia di righe) eccede un singolo Read, quindi
`/update-combos` ne vede solo una fetta. Reddit lo mina `/mine-reddit`, che la legge **a blocchi**
(`reddit:batch`) marcando ogni post in `scan-history` — idempotente, riprende dove era rimasto, e
copre sia un backfill (~900 post → molti blocchi) sia i pochi post nuovi del giorno (1 blocco).
Durata `/mine-reddit`: **~39 min** per un backfill da 934 post (16 blocchi da 60; misurato 16/06/2026,
ha portato i combo da 204 a 457). Nella marcia normale è 1 blocco → pochi minuti.

Recupero combo — job SEPARATO `beyblade-recover`, **giornaliero nel pomeriggio** (soglia 14:00,
utente al PC): `recover-combos.bat`
controlla via `git log --since=midnight` se `update combos database` è già passato **oggi**, e se
manca rifà `/judge-youtube` → `/update-combos`; rifà `/mine-reddit` se `reddit:batch -- count`
dice che restano post non scansionati. **Non rifà la raccolta** (è il job `beyblade-collect`):
elabora la cache presente. **Idempotente**: se la mattina è andata, non fa nulla
(solo log in `logs/recover-YYYY-MM-DD.log`). Rete di sicurezza per le interruzioni della sequenza
mattutina interattiva (caso 25-26/06/2026: pipeline morta a metà, `combos.json` fermo 2 giorni).

Scoperta nuove fonti — job SEPARATO `beyblade-discover`, **settimanale** (lunedì, soglia 09:00): `discover-sources.bat` esegue
`/discover-sources` (ricerca YouTube/siti/forum/social, valutazione, dedup vs fonti note). Manda una **email**
di proposta a `cinquequarti@gmail.com` (via gws, corpo leggibile senza allegati). Loop di feedback: si
risponde all'email in linguaggio naturale e il run successivo legge la risposta e promuove gli approvati
in `sources.json` (social → `manualVerification`), marca i rifiutati. Committa
`source-candidates.json` (+ `sources.json` quando applica feedback).
Per passare a giornaliero: `"days": "daily"` nella sua voce del manifest, mai `schtasks`.

Bat manuali: `collect-social.bat` (solo Reddit+WBO headed), `collect-combos.bat` (solo collect
headless), `update-combos.bat` (collect+analyze), `dev-server.bat` (Astro).

**I `.bat` con etichette vanno tenuti a fine riga CRLF** (`daily-pipeline.bat`,
`recover-combos.bat`, `collect-sources-task.bat`). `cmd.exe` li rilegge dal disco cercando per
offset di byte: con fine riga LF un salto può atterrare a metà riga, e il file si esegue a pezzi
senza dare errore. Il 27/07/2026 è bastato aggiungere **una riga di commento** a
`daily-pipeline.bat` perché perdesse la riga di log `1/4 update-parts END` e **rieseguisse metà
pipeline**. Il tool Write scrive LF: dopo ogni modifica riconvertire e **rieseguire il bat** con
`claude`/`npm` sostituiti da stub `.exe`, controllando che il log abbia tutte le righe una volta
sola. Nei messaggi passati a `:log` niente `>`: cmd lo tratta come redirezione (un `-> skip` creava
il file `skip` nella cartella del progetto e troncava la riga di log). Regola generale in
`C:\Users\cinqu\.claude\rules\bash-and-tools.md`.

**Dal 06/08/2026 tutta l'automazione gira sul mini PC homeserver**, non su questo portatile:
la copia attiva del progetto è `C:\Users\server\progetti\beyblade-combos` (accesso:
`ssh homeserver`). Questa copia serve allo sviluppo; dopo un push, sul server va fatto `git pull`.
Le cache gitignorate (`youtube-transcripts.json`, ecc.) e i profili Playwright vivono sul server.

**La cartella locale ha uno spazio nel nome** (`beyblade combos`), quella sul server no
(`beyblade-combos`): rompe in silenzio ogni script che passa un path a una subshell non quotata,
come `test-wiki-scan.ts` che invoca `scan-wiki-updates.ts` via `execFileSync(..., {shell: true})`
— l'argomento `--lists-from` si tronca allo spazio (`…\Beyblade\beyblade\…`, `ENOENT`). Editing va
bene qui in locale; **test ed esecuzione della suite `npm run test:wiki-scan` vanno fatti sul
server**, dove il path non ha lo spazio. Verificato il 17/08/2026.

**Non si registrano Scheduled Task.** Collect, pipeline, discover e recover sono **job del
dispatcher generale** (manifest `jobs.HOMESERVER.json` nel clone del server:
`beyblade-collect`, `beyblade-pipeline`, `beyblade-discover`, `beyblade-recover`), che li esegue
**in sequenza**. Per cambiare orario o timeout si edita il manifest, mai `schtasks`. Stato:
`dispatcher.ps1 -Elenco` sul server; motivazioni nel README del task-dispatcher.

L'ora nel manifest è una **soglia**, non un appuntamento: il dispatcher guarda ogni 15 minuti cosa è
dovuto, quindi la raccolta delle 07:30 può partire alle 07:45; e se il PC si è svegliato da meno di
30 minuti il giro esce e riprova dopo.

Resta un task a sé **solo** `Beyblade Transcripts` (ogni 5 minuti: una coda sequenziale lo
affamerebbe dietro un job da 3 ore), registrato **sul server** ed elencato in `fuoriDispatcher`
del manifest. Il wrapper `run-transcripts-hidden.vbs` ricava il percorso da sé, quindi la stessa
riga vale su qualunque macchina:

    schtasks /create /tn "Beyblade Transcripts" /tr "wscript.exe C:\Users\server\progetti\beyblade-combos\run-transcripts-hidden.vbs" /sc minute /mo 5 /st 00:00 /it /f

I wrapper `run-collect-hidden.vbs`, `run-pipeline-hidden.vbs`, `run-discover-hidden.vbs` e
`run-recover-hidden.vbs` non sono più usati da alcun task (il dispatcher gira già nascosto e chiama
i `.bat` diretti): restano come ingresso manuale, ma prima conviene chiedere `dispatcher.ps1
-Occupato` per non diventare un secondo attore.

Il task transcripts gira **a finestra nascosta**: l'azione lancia `wscript.exe run-transcripts-hidden.vbs`,
che a sua volta avvia `fetch-transcripts.bat` con console nascosta (`WScript.Shell.Run ..., 0`). Necessario
perché ogni 5 min altrimenti compariva una finestra cmd nella sessione utente. Resta nella sessione loggata
(non in background di sistema) perché Python è installato per-utente e serve l'accesso alla rete.

## GitHub e dominio

- Repo: https://github.com/albertocabasvidani/beyblade-x-combo-finder
- Branch: master
- Deploy: GitHub Pages (automatico su push a master)
- URL: https://beybladexcombos.com/ (dal 12/09/2026; il vecchio `albertocabasvidani.github.io/beyblade-x-combo-finder/`
  redirige lì). Dominio su Tophost (registrar Register SPA, DNS Seeweb): pannello da tophost.it → Area cliente →
  icona «Vai al pannello di controllo» del dominio → Utility → Gestione DNS. Il pannello conferma le
  cancellazioni con un `confirm()` nativo che blocca il browser MCP: `window.confirm = () => true` prima del click.
- Dominio separato da trottolebeybladex.it (citato da Amazon nel rifiuto dell'account Associates IT). Serve per
  AdSense, che non accetta i sottodomini `*.github.io`.
- DNS: `A @` → 185.199.108/109/110/111.153, `AAAA @` → 2606:50c0:8000::153, `CNAME www` →
  `albertocabasvidani.github.io`. Custom domain impostato via `gh api -X PUT repos/.../pages -f cname=...`
  (il browser MCP non apre github.com); Enforce HTTPS si abilita quando GitHub ha emesso il certificato.
- `astro.config.mjs` legge `SITE_ORIGIN`/`SITE_BASE` con default dominio; robots.txt, sitemap, canonical e
  Open Graph li seguono. `public/CNAME` contiene il dominio. Per una build sul vecchio path:
  `SITE_ORIGIN=https://albertocabasvidani.github.io SITE_BASE=/beyblade-x-combo-finder npm run build`.

## Convenzioni

- Classifiche e statistiche nuove entrano nella home come periodo, ordinamento o vista del ranking, non come pagine a parte. Le CX sono incluse sempre, in sito e caroselli, mai escluse per semplificare. Le parti cercate sono un filtro di ricerca, non un inventario dell'utente (il sito non ne ha)
- Nomi file minuscoli con trattini
- Componenti Preact in `.tsx`
- Componenti Astro in `.astro`
- Interfacce TypeScript in `src/lib/types.ts`
- Traduzioni in `src/i18n/en.json` (attiva) e `src/i18n/it.json` (dormiente, vedi i18n in Tech Stack): ogni chiave nuova o riscritta va in **tutte e due** nello stesso giro, `npm run test:i18n` controlla le chiavi. Nessun testo visibile cablato nei componenti
- Pagine editoriali in `src/content/{meta-reports,parts,combos,buying-guides}/*.mdx`: il body **non**
  contiene un H1, lo renderizza da solo il layout editoriale (`src/layouts/editorial-layout.astro`)
- Il body di una pagina editoriale non cita numeri che invecchiano (piazzamenti, score, quote, posizioni in
  classifica): i numeri li danno le tabelle di `src/pages/parts/[part].astro`, ricalcolate a ogni build, colonna
  degli ultimi 30 giorni compresa. Il testo porta i fatti stabili: stile, build, matchup, set d'uscita. Ogni fatto
  si ricava da `data/` o da una fonte riletta, mai dalla memoria. Sotto la byline il layout stampa la riga sul
  metodo (`editorial.method`): tabelle dai tornei, testo preparato con l'aiuto dell'IA
- La combo in testa nel testo di una pagina parte non si scrive a mano: `<TopCombo part="<id>" />` la prende dai dati alla build
  (`src/lib/top-combo.ts`), `<CombosWithout part="<id>" bit="<id>" />` elenca le build senza un bit. La description non la nomina (`docs/editorial-style.md`)
- La scheda parte mostra le statistiche in una sezione «Stats» (`src/components/parts/part-stats.astro`, dati da `parts-master.json`): scala = massimo del catalogo per categoria, due righe per statistica se la parte ha `statsAlt`, nessuna sezione se manca `stats`
- Pagine lama («Best <Nome> Combos»): sono le pagine parte `/parts/<id>/`, anche per le Main Blade CX
  (`category: "mainBlade"`, raggruppate per Main Blade come `blast`). Title 50-60 caratteri che comincia con
  «Best <Nome> Combos» e prosegue con un angolo diverso per ogni lama. La home le linka da un blocco statico sotto
  l'H1 e dalle card dell'isola (prop `bladeGuides`); nella vista lame no, perché la riga è un `<button>`.
  Ricerca keyword e metodo: `C:\Users\cinqu\.claude\references\seo-standards\seo-google-search-central.md` §11
- Quali lame hanno una pagina: quelle senza pagina fra le prime 30 a 365 giorni, quelle fra le prime 15 a 30 giorni
  (la finestra dei caroselli Instagram) e le uscite degli ultimi 150 giorni con almeno 10 piazzamenti. L'elenco lo
  dà `npm run editorial:coverage`; sotto i 10 piazzamenti una pagina non ha tabelle da mostrare e non si scrive
- Una pagina parte si scrive con `/write-articles` (`.claude/commands/write-articles.md`), mai a mano in un colpo:
  scheda di fatti dal codice (`npm run editorial:dossier`), poi quattro agenti separati (`.claude/agents/editorial-*`:
  scrittura, editing, SEO, verifica dei fatti), poi `npm run editorial:lint`. Processo e fonti in
  `docs/editorial-workflow.md`, voce e formato in `docs/editorial-style.md`
- Un nome proprio nel testo (evento, prodotto, build) resta come nei dati, numero progressivo compreso
  («Neophoenix @ QACL #3»): il lint lo distingue da una posizione in classifica dall'iniziale maiuscola che lo precede
- L'indice `/parts/` raggruppa le pagine parte per tipo del registro (Attack, Stamina, Defense, Balance; senza tipo
  e altre categorie in gruppi a parte) e in ogni gruppo ordina per la classifica a 365 giorni (`partRank365` in
  `src/lib/build-data.ts`). Lista, gruppi e blocco «More … blades» in fondo a ogni pagina parte vengono da
  `src/lib/part-guides.ts`: una pagina nuova in `src/content/parts/` entra da sola in indice, ItemList, blocchi e home
- La home mostra le prime 12 guide lama per classifica più «All N blade guides» verso `/parts/`
  (`BLADE_GUIDES_SHOWN` in `src/pages/index.astro`); le card dell'isola linkano comunque tutte. Una chiave i18n usata
  solo lato server va tolta dalle traduzioni passate all'isola: la prop finisce nell'HTML della home e pesa sul
  tetto di 400.000 byte controllato da `test:e2e`
- Invito a scaricare l'app BeyMate: `src/components/app-promo.astro`, montato in `base-layout.astro` fra `</main>` e
  footer, quindi su ogni pagina. Link degli store in `src/lib/app-links.ts`, evento PostHog `app_store_click`;
  `npm run test:app-promo` (nel workflow di deploy) fallisce se una pagina di `dist/` non ha il blocco coi due link

## Amazon Affiliate (riattivato l'11/09/2026)

Una superficie in `combo-card.tsx`, con `rel="sponsored noopener nofollow"` ed evento PostHog `amazon_click`:
- **Buy parts** — pulsante su ogni card, sempre visibile: apre un pannello con un link per **ogni** parte
  della combo (`source: 'buy-parts'`, apertura tracciata come `buy_parts_opened`). Chiuso di default per non
  allungare 60 card.
- Non c'è più la seconda (chip `! Nome` delle parti mancanti, `source: 'missing-chip'`): dipendeva da
  «Compare with my parts», tolto il 02/10/2026 con «Buildable». Le parti inserite nella ricerca sono un
  filtro, non un inventario (`matchesSearch` in `src/lib/search-engine.ts`).
Disclosure nel footer e sezione «Affiliate links» in `/about/`.

- **Tag** in `data/amazon-config.json` (committato), uno per marketplace: tracking ID **dedicati al sito**
  creati sui portali Associates (de `bxcombosde-21`, fr `bxcombosfranc-21`, uk `bxcombosuk-21`, jp `bxcombos-22`),
  diversi da quelli del canale WhatsApp di bbxdealmonitor, così il suo report affiliati distingue i due canali.
  `it` = `albertocv0b-21`: account Associates IT nuovo, candidato il 12/09/2026 con il solo beybladexcombos.com
  dopo la chiusura del precedente (rifiuto del 25/08/2026: nessun link taggato sulle proprietà dichiarate). Approvato
  (stato degli account Associates in `projects/web-frontend.md`). `com` = `albertocabasv-20`, account US preesistente trovato il 19/09/2026 (lista
  siti vuota, nomenclatura diversa dai `-21`/`-22`): sito dichiarato lo stesso giorno. `es` =
  `beybladexcomb-21`, account nuovo ri-candidato il 19/09/2026 dopo il rifiuto del precedente (`bxcombos-21`,
  chiuso per contenuto insufficiente e link senza tracking ID) — stessa attesa delle 3 vendite in 180 giorni.
  **Ogni marketplace elencato deve avere un tag**: `withTag()` in `src/lib/amazon.ts` solleva su tag vuoto,
  quindi un link non tracciato rompe la build invece di essere pubblicato.
- **In `amazon-config.json` non si scrivono note: è un dato servito al browser, non un documento.** JSON non
  ha commenti, quindi per annotarlo bisogna inventare un campo — e un campo viaggia con gli altri. Il
  `_comment` che stava lì dall'11/09/2026, ampliato il 19/09 con la cronaca dell'account ES chiuso e del
  nuovo Store ID, è finito **nel sorgente HTML della homepage**: la config viene serializzata per il
  componente che costruisce i link lato client, campo per campo. Trovato e rimosso il 21/09/2026, mentre si
  preparava il ricorso all'account FR — cioè stava per leggerlo un revisore Amazon, sulla pagina che il suo
  rifiuto cita come esempio. Le note su account, rifiuti e policy stanno qui e in `projects/`, che restano
  nel repo; il file di configurazione porta solo i dati che servono a costruire i link.
- **Nei `.astro` i commenti si scrivono `{/* */}`, mai `<!-- -->`**: quelli HTML finiscono nel sorgente di ogni pagina pubblicata, dove li legge anche un revisore. Verifica: in `dist/` l'unico `<!--` ammesso è `<!--astro:end-->`.
- **Lo Store ID richiesto viene troncato a 13 caratteri** (`bxcombosfrance` → `bxcombosfranc-21`): sceglierlo già corto, o leggere quello assegnato dalla pagina di conferma prima di scriverlo in config.
- **Prima di un ricorso Associates, misurare il difetto contestato sull'HTML servito** (`curl` della pagina + grep del tag): un ricorso respinto chiude l'account, e lo Store ID non si riusa.
- I suffissi `-21` sono un unico spazio di nomi fra i marketplace europei: un ID creato su un portale non è
  più disponibile sugli altri (per questo uk/de/fr hanno il paese nel nome). beybladexcombos.com è nella lista
  siti di ogni account (`/home/account/profile/sitelist`) — **da solo**: `trottolebeybladex.it`, che compariva
  insieme su de/fr/uk, è stato rimosso il 19/09/2026 (stesso sito citato nel rifiuto ES per price-caching).
  Portali: afiliados.amazon.es, partnernet.amazon.de, partenaires.amazon.fr, affiliate-program.amazon.co.uk,
  affiliate.amazon.co.jp, affiliate-program.amazon.com.
- **Il negozio lo decide il paese del visitatore** (`src/lib/marketplace.ts`), con questa precedenza:
  scelta manuale salvata (`bxcf-marketplace` in localStorage) → paese rilevato → lingue del browser →
  `defaultMarketplace`. Il paese arriva da `cloudflare.com/cdn-cgi/trace` (riga `loc=XX`, senza chiave,
  CORS aperto, timeout 1,5 s, risposta tenuta in `sessionStorage` per la sessione): il sito è statico su
  GitHub Pages, quindi non esiste un header geografico lato server. Se la richiesta non arriva si scende
  alla lingua, mai a un link senza tag. Il mercato **rilevato** non si salva mai: solo la scelta manuale,
  o al viaggio successivo sovrascriverebbe in silenzio quello che ha scelto l'utente.
- La lingua da sola non bastava: chi arrivava da una ricerca con browser in inglese — il revisore Amazon
  compreso — finiva sul `defaultMarketplace` qualunque fosse il suo paese. È la contestazione del rifiuto
  francese (21/09/2026), e il paese la chiude: da un indirizzo francese i link sono `amazon.fr` col tag
  francese anche con Chrome in `en-US`.
- **Il selettore sta dove ci sono i link Amazon, non nell'header**: in home in fondo a «Search parts»
  («Amazon store for “Buy parts”», nell'isola), nelle pagine guida accanto a ogni «Where to buy»
  (`src/components/market-picker.astro`). Nell'header, col solo «.it», sembrava la scelta della lingua. La
  nota sotto dice **da dove** viene la scelta («detected from your location», «your choice»): senza, chi
  naviga con una VPN vede il negozio sbagliato e non capisce perché. Lo stato è uno per pagina, su
  `window.__bxcfMarket`, con l'evento `bxcf:market`: selettori e card restano allineati.
- **Ogni tag sta nell'HTML di ogni pagina, indipendente dal negozio rilevato.** La localizzazione riscrive
  i link lato client, quindi da sola lascia nell'HTML servito il solo `defaultMarketplace`: fino al
  23/09/2026 le pagine contenevano solo link amazon.com col tag US, e Amazon Francia ha respinto candidatura
  e ricorso perché non trovava il tag francese — il revisore non era in Francia, o leggeva l'HTML senza
  eseguire lo script. Ora il footer ha una ricerca «Beyblade X» per ogni negozio della config, e ogni riga
  «Where to buy» (`buy-row.astro`) ha sotto il link principale il link allo stesso prodotto su tutti i
  negozi (`storeLinks` in `src/lib/amazon.ts`, con `creatorsDisableRedirect`: chi clicca amazon.fr ha
  scelto amazon.fr). Il pannello «Buy parts» delle card in home mostra solo il negozio scelto: l'elenco di
  tutti i negozi lì era illeggibile (21 link per tre parti) e, costruito dall'isola, non stava nell'HTML
  che `test:amazon-tags` controlla; dalla home i tag di ogni negozio restano nel footer. Sotto i
  640 px l'header ha due righe: logo e tema; poi le quattro voci in `mobile-nav`. **`npm run test:amazon-tags`** legge `dist/` file per file e fallisce se una pagina
  non contiene un tag, se un link ha il tag di un altro negozio o se una riga «Where to buy» non ha tutti i
  negozi; gira nel workflow di deploy fra build e pubblicazione. Con un argomento controlla un'altra
  cartella, per esempio pagine scaricate dal sito pubblicato.
- **Un link Amazon dentro il testo di una pagina editoriale si scrive solo con `<AmazonLink part="<id>">testo</AmazonLink>`**
  (`src/components/buy/amazon-link.astro`, senza import: lo forniscono le rotte parts, combos e buy), al massimo due
  per pagina. Usa tag, negozio, attributi e riscrittura lato browser del riquadro «Where to buy»
  (`src/lib/amazon-links-client.ts`) ed emette `amazon_click` con `source: 'inline'`. Un id inesistente ferma la build;
  `test:content` rifiuta un URL Amazon scritto a mano e il componente nei meta report; `test:amazon-tags` pretende
  nella stessa pagina riquadro, disclosure e selettore del negozio
- **Quando il negozio lo sceglie l'utente, i link portano `creatorsDisableRedirect=true`** (`KEEP_STORE_PARAM`
  in `src/lib/amazon.ts`): senza, OneLink lo sposterebbe da sé sul negozio del suo paese e la scelta appena
  fatta non varrebbe nulla. Sui link scelti dal sito il parametro non si mette, così Amazon resta libero di
  correggere un rilevamento sbagliato. Verificato dalla Germania il 21/09/2026: col parametro il link
  amazon.com resta su amazon.com, senza finisce su amazon.de.
- **Link diretti** `/dp/{ASIN}` quando `data/amazon-asins.json` conosce il set su quel mercato; il file
  lo scrive `npm run sync:amazon-asins` leggendo `state/seen.json` di bbxdealmonitor (`BBX_SEEN_PATH`,
  default `../bbxdealmonitor/state/seen.json`; assente → avviso, exit 0). Va eseguito **sul server**,
  dove il monitor è aggiornato (copia locale del 05/08: 52 codici, 136 parti coperte). Altrimenti
  **ricerca**: blade/lock chip/main/assist/over blade per **nome** («Beyblade X Phoenix Wing»); ratchet
  e bit per nome danno 0 risultati, quindi per **codice del set** («Beyblade X BX-01»).
- `buildPartLookup` (`src/lib/amazon.ts`) preferisce i codici Takara Tomy (BX/UX/CX-NN) a quelli Hasbro
  (G1536…), che sui marketplace europei non esistono: prima `localeCompare` faceva vincere Hasbro per
  10 ratchet/bit (`accel → G1536`). Golden test: `npm run test:amazon`.
- **OneLink non sostituisce la localizzazione del sito, e non va dato per funzionante.** Dal 21/09/2026
  l'account IT ha i quattro store collegabili collegati (DE `bxcombosde-21`, ES `beybladexcomb-21`,
  UK `bxcombosuk-21`, US `albertocabasv-20`; Francia e Giappone non sono fra i collegabili). Misurato lo
  stesso giorno con Chrome da un indirizzo tedesco: un link `amazon.com` col tag US viene spostato su
  amazon.de, un link `amazon.it` col tag IT **no**, per sei prove in 25 minuti — e lo strumento «Controlla
  prodotti corrispondenti» di Amazon nel frattempo dichiarava il contrario. Il redirect avviene nella
  pagina Amazon, non come 30x: con `curl` non si vede. Quindi il paese lo deve rilevare il sito.
