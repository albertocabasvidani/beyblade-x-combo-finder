---
description: Aggiornamento giornaliero del database parti Beyblade X (diff per revid)
model: sonnet
effort: medium
---

Aggiornamento giornaliero del database parti Beyblade X dalla Beyblade Fandom Wiki. **La scoperta
di cosa e' cambiato non e' compito tuo**: la fa `scripts/scan-wiki-updates.ts`, che ti consegna una
worklist e il wikitext gia' scaricato. Tu leggi quel wikitext ed estrai le parti. Solo Beyblade X.

Un giorno normale la worklist e' vuota e questo comando finisce in meno di due minuti, senza
subagent e senza una sola richiesta di rete fatta da te.

## Perche' e' fatto cosi'

Prima la scoperta era affidata all'IA: confrontava tutti i link `[[...]]` delle due pagine-lista
contro i `source.page` del master. Ma le pagine Hasbro sono `#REDIRECT` a quelle Takara Tomy, e
Dual Pack, Multipack, Random Booster e accessori non sono `source.page` di nessuna parte: cosi'
risultavano "nuovi" **ogni singolo giorno**. Il 14/08/2026 sono diventati 149 falsi positivi, 9
subagent in parallelo, 21 minuti e il 20% della finestra token — per zero parti nuove. Adesso il
diff e' codice deterministico e lo stato sta in `data/wiki-scan.json`.

## Flusso

### 0. Foto mancanti: foto caricate e sito ufficiale

Si fa ogni giorno, prima del punto 1, anche quando poi la worklist e' vuota.

```
npm run foto:cerca
```

Il comando fa prima `git pull` (porta le foto che l'utente ha caricato su GitHub), poi stampa due righe:
`DA CERCARE: N` e `DA VERIFICARE: N`. Se sono entrambe 0 passa al punto 1. **Tu guardi le foto e decidi,
il resto e' codice**: il download, lo sfondo reso trasparente e le miniature li fa lo step `foto-parti`
del `.bat`.

**A. Foto caricate dall'utente** (`tmp/foto-da-verificare.json`). Per ognuna guarda col tool Read la foto
(`foto`) e, se c'e', l'anteprima dello scontorno su fondo grigio (`anteprimaScontorno`). Per sapere com'e'
il pezzo leggi la sua pagina del wiki con l'API (`paginaWiki`):
`curl -s -A "beyblade-combo-finder/1.0" "https://beyblade.fandom.com/api.php?action=parse&page=<pagina>&prop=wikitext&format=json&formatversion=2"`.

1. Accetti solo se la foto mostra **quel pezzo e da solo**: il tipo giusto (`categoria`: una lama, un lock
   chip, un ratchet...), nome, scritte, forma e colori coerenti con la pagina. Il bey montato, la
   confezione, un altro pezzo, una foto sfocata o tagliata non vanno.
2. Accettata: `npx tsx scripts/foto-da-cercare.ts verifica <id> ok tolto "<cosa hai visto>"` se
   l'anteprima mostra il pezzo intero col fondo tolto (o `scontorno` e' `gia-trasparente`);
   `npx tsx scripts/foto-da-cercare.ts verifica <id> ok originale "<cosa hai visto>"` se lo scontorno
   mangia parti del pezzo o non e' riuscito: va online la foto com'e'.
3. Non accettata: `npx tsx scripts/foto-da-cercare.ts verifica <id> no "<motivo>"`. Il motivo lo legge
   l'utente nella lista pubblica: scrivilo in italiano, in una frase che dica cosa caricare invece
   («e' il bey montato: serve il lock chip da solo»).
4. Se non sei sicuro, `no` col motivo del dubbio: una foto sbagliata finirebbe sul sito e nei caroselli.

**B. Sito ufficiale Takara Tomy** (`tmp/foto-da-cercare.json`): le parti che il wiki non ha dato nemmeno
ieri (`perche`), con nomi e codici prodotto Takara Tomy (`codiciTT`). Per ognuna cerchi la foto sul sito.

1. La pagina del prodotto e' `https://beyblade.takaratomy.co.jp/beyblade-x/lineup/<codice>.html`,
   col codice minuscolo e senza trattino (`BX-53` → `bx53.html`). I codici `BX-00`/`CX-00` sono
   tanti prodotti diversi (`cx00-tiga.html`): cerca la pagina nell'indice
   `https://beyblade.takaratomy.co.jp/beyblade-x/lineup/`. Scarica con `curl -s -o tmp/...`.
2. Le foto dei pezzi sono `_image/<COD>_NN@1.png` (una per pezzo; quella senza `_NN` e' il bey
   montato). Le schede `_image/detail_<COD>*.png` scrivono i nomi dei pezzi in giapponese: scaricale
   in `tmp/` e guardale col tool Read, insieme alle foto candidate, per capire quale foto e' la parte
   (`nomi.ja` aiuta). Per una blade scegli la vista dall'alto, diritta; per un prodotto con due
   versioni dello stesso pezzo (colori diversi) quella del prodotto principale.
3. Trovata: aggiungi a `data/image-overrides.json`
   `"<id>": "https://beyblade.takaratomy.co.jp/beyblade-x/lineup/_image/<file>"` e registra
   `npx tsx scripts/foto-da-cercare.ts registra <id> "BX53_06@1.png da bx53.html"`.
4. Non trovata o non sicuro: **nessun override**, che una foto sbagliata finirebbe sul sito e nei
   caroselli. Registra `npx tsx scripts/foto-da-cercare.ts registra <id> "<cosa hai visto>"`: la
   parte resta senza foto, i caroselli che la mostrano non escono, e la parte resta nella lista
   `docs/foto-da-caricare.md` da cui l'utente puo' caricarla. La ricerca si ripete da sola dopo 30 giorni.

Committa `data/image-overrides.json`, `data/foto-cercate.json` e `data/foto-caricate.json` con il commit
di questo comando (al punto 8, o con quello di `wiki scan` se la worklist e' vuota). La lista
`docs/foto-da-caricare.md` non la tocchi: la riscrive lo step `foto-parti`.

### 1. Scoprire cosa e' cambiato

```
npm run scan:wiki
```

Se stampa `WORKLIST VUOTA`: non c'e' niente da fare per le parti. Committa `data/wiki-scan.json`,
`data/releases.json` e i tre file del punto 0, **ciascuno solo se e' cambiato** (`git status --short -- data/wiki-scan.json data/releases.json data/image-overrides.json data/foto-cercate.json data/foto-caricate.json`),
con messaggio `wiki scan: nessuna novita' [data]`, poi **fermati qui**. Non lanciare merge, build
o verifiche. `releases.json` (date di uscita per bbxdealmonitor) puo' cambiare anche in un giorno
senza parti nuove: le liste vengono rilette a ogni revid diverso, indipendentemente da quante
pagine-prodotto emergano.

Altrimenti leggi `tmp/parts-worklist.json`. Per ogni voce in `pages`:
- `file` — il wikitext gia' scaricato, **inchiodato al revid del diff**. Leggilo da li'.
  **Non usare WebFetch** (in questo ambiente risponde 402) e non rifare fetch con `curl`.
- `kind` — `product`, `part`, `set`, `randombooster`, `multipack`.
- `reason` — `new` o `changed`; `via` dice se viene dalle liste o dal `==Contents==` di un'altra pagina.

Le voci in `autoRefresh` (accessori, videogiochi, pagine meta) e in `missing` **non le tocchi**:
le registra lo script al punto 7.

### 2. Estrarre

Applica le regole di `/scrape-parts-master` (BX/UX 1:1 dalla pagina prodotto; CX dalle pagine parte
`Main Blade - X` / `Lock Chip - X` / `Assist Blade - X`, e per i CX Expand anche `Over Blade - X`;
`tt` = nome della parte, mai un codice prodotto; `{{Ruby}}`→base; `AKA (Hasbro)`→hasbro senza tag;
type blade = Type del prodotto, type bit = Type della pagina Bit; Expand Blade → mainBlade=MetalBlade
+ categoria `overBlade`).

**Filtro sulla serie — attenzione, e' la trappola che ha gia' morso.** `Series` sul wiki indica la
**stagione dell'anime**, non la linea di giocattoli: i valori legittimi sono `Beyblade X`,
`Beyblade X (Season 1)`, `(Season 2)`, `(Season 3)`… Tieni tutto cio' che **comincia** per
`Beyblade X`. Scarta solo le altre generazioni (`Beyblade Burst`, `Metal Fight`, l'originale).
Applicare il confronto alla lettera butterebbe via il 39% delle pagine, prodotti CX compresi.

Per `kind` `multipack`, `set` e `randombooster` la pagina contiene **piu' bey**: estraili tutti.

Scrivi i record flat in **`tmp/parts-extract-batch-daily.json`** (il nome deve iniziare per
`parts-extract-batch-`, altrimenti `merge-master.ts` non lo legge e il merge riesce a vuoto):

```
{ category, tt, hasbro?, ja?, romaji?, short?, type?, line?, fromProduct, fromUrl,
  productCodes?: string[], firstSet? }
```
- `category` ∈ `blade|lockChip|mainBlade|assistBlade|overBlade|ratchet|bit` (singolare).
- **`fromProduct` e `fromUrl` sono obbligatori**: senza, la voce nuova resta senza `source` e la
  pagina non risultera' piu' collegata alla parte.
- Per i **ratchet** `tt` e' la forma a codice (`3-60`), non un nome: diventa l'id cosi' com'e'.

Scrivi anche `tmp/parts-worklist-results.json` con quello che hai capito delle pagine — serve allo
script per registrare la classificazione giusta al posto di quella euristica:
```json
{ "pages": [ { "title": "...", "kind": "multipack", "notes": "solo recolor", "extractedParts": 0 } ],
  "extraPages": [ { "title": "Iron Man 4-80B", "kind": "product", "notes": "membro multipack" } ] }
```

**Subagent solo sopra le 15 pagine**: sotto, fai da te. Sopra, dividi in lotti da ~15 con **al
massimo 4 in parallelo**, e ogni lotto scrive il suo `tmp/parts-extract-batch-daily-N.json`.

Se non hai estratto nessun record, salta merge e build — riscriverebbero il master solo per
cambiare il campo `version` — e vai **al punto 6**: la verifica di completezza si fa comunque,
anche nei giorni in cui non c'era niente da estrarre.

Eccezione: lo step `enrich-stats` del `.bat` (gira prima di questo comando) puo' aver scritto
statistiche nuove in `data/parts-master.json`. Se `git diff --quiet data/parts-master.json` esce 1,
esegui comunque `npm run build:parts && npm run build` (punto 4) e committa master e parts.json al punto 8.

### 3. Consolidare

```
npx tsx scripts/resolve-new-parts.ts
npx tsx scripts/merge-master.ts
```

Il primo passo impedisce i doppioni da **rinomino**: nei set in collaborazione Hasbro ribattezza
blade gia' esistenti (la pagina `Spinosaurus 3-85A` dichiara `BladeX = Spinosaurus`, ma
`Blade - Spinosaurus` e' un redirect a `Blade - Roar Tyranno`). Lo script ripesca ogni nome
sconosciuto dalla sua pagina-parte risolvendo i redirect e riscrive il `tt`; quello che resta
senza corrispondenza lo elenca — **guardalo**, e' il solo vero candidato a "parte nuova".

Il merge e' deterministico e non cancella mai. Guarda il conteggio finale: una parte **nuova**
dopo che `resolve-new-parts` ha fatto il suo giro e' un campanello, non un successo. Se
`verify:wiki` era a 0 mancanti, una parte nuova e' quasi certamente un nome estratto male:
fermati e controlla la pagina prima di proseguire.

I conflitti in `data/parts-master-conflicts.json` si **accumulano** (chiave stabile, con
`primaVisto`/`ultimoVisto`): restano finche' qualcuno non li risolve a mano correggendo il dato
o cancellando la voce. Segnala nel report solo quelli **nuovi di questo run** — gli altri sono
gia' noti. Le 8 ambiguita' di tipo aperte da tempo (`dran-dagger` attack/balance, `phoenix-wing`
attack/stamina/balance, `phoenix-rudder`, `disk-spike`, `samurai-steel`, `hells-scythe`,
`knight-lance`) nascono dal wiki stesso, che assegna tipi diversi alla stessa parte su pagine
prodotto diverse: non risolverle di tua iniziativa.

### 4. Derivare

```
npm run sync:amazon-asins
npm run build:parts && npm run build
```
Le foto delle parti (`sync:part-images`, `build:thumbs`) **non le scarichi tu**: le scarica lo
step `foto-parti` del `.bat` subito dopo questo comando, ogni giorno, anche quando qui non c'era
niente da fare (`scripts/foto-parti.ts`, che committa da se'). Una parte nuova di oggi avra' la
foto nello stesso giro.
`sync:amazon-asins` riscrive `data/amazon-asins.json` (ASIN per codice prodotto e
marketplace, per i link «Buy» del sito) dallo stato del monitor bbxdealmonitor accanto a questo
repo (`../bbxdealmonitor/state/seen.json`; se manca stampa un avviso ed esce 0, non e' un errore):
il file va nel commit di questo step quando cambia. Il guardrail di `build:parts` deve restare
verde e il ⚠️ delle parti products mancanti a 0.

### 5. Controllare che non si sia perso niente

```
npx tsx scripts/verify-parts-preserved.ts
```
Se esce diverso da 0: **fermati. Niente commit, niente registrazione.** Segnala cosa e' sparito.

### 6. Controllare la completezza

```
npm run verify:wiki -- --strict
```
**Si esegue sempre**, anche quando non hai estratto niente: e' l'unica rete che pesca una parte
comparsa in una categoria del wiki senza passare dalle pagine-lista. Saltarla nei giorni tranquilli
vorrebbe dire tenderla solo quando c'e' gia' movimento — cioe' quasi mai quando serve. Costa una
manciata di secondi di rete e nessun token.

Se esce 2 (parti sul wiki assenti dal master), fai **una sola** tornata di recupero: leggi le
pagine-parte esattamente elencate come MANCANTI, prendi il `tt` dal loro infobox, aggiungile a
`tmp/parts-extract-batch-daily-heal.json` e alle `extraPages` dei results, poi ripeti i punti 3-5 e
riverifica. Se restano mancanti, **annotalo nelle note e prosegui**: puo' essere il wiki avanti
(parte annunciata senza pagina prodotto), e un ciclo di recupero senza fine sarebbe peggio.

### 7. Registrare

```
npx tsx scripts/scan-wiki-updates.ts --record
```
Scrive in `data/wiki-scan.json` i revid visti. **Solo qui**: se il run muore prima, domani si
rifa' tutto da capo invece di credere di aver gia' guardato.

### 8. Committare

```
git add data/parts-master.json data/parts.json data/parts-master-conflicts.json data/wiki-scan.json data/releases.json public/images/parts data/image-overrides.json data/foto-cercate.json data/foto-caricate.json
git commit -m "update parts database [2026-08-14]" && git push
```
Nel messaggio va la **data di oggi** al posto di `2026-08-14`: e' un esempio, non un segnaposto da
copiare. (Il 14/08/2026 una run ha committato la stringa `[data]` alla lettera.) Aggiungi solo i
file che risultano davvero modificati da `git status`: nei giorni tranquilli e' il solo
`data/wiki-scan.json`. `data/releases.json` (date di uscita, lette da bbxdealmonitor per le sue
riproposte) e' proprieta' dello **stesso** `scan-wiki-updates.ts`, non di questo comando: non
editarlo mai a mano.
**Lista esplicita di file, mai `git add data/`**: alle 07:30 il job di raccolta fonti puo' ancora
star scrivendo le sue cache in `data/`, e finirebbero dentro a meta'.

## Note

- **Solo Beyblade X**: tieni ogni pagina il cui `Series` comincia per `Beyblade X` (le stagioni
  dell'anime sono pur sempre Beyblade X); scarta le altre generazioni.
- **Mai inventare**: nome non derivabile → `null`; parte non confermata → `status:"unverified"`.
- **Una sigla non e' un nome.** Nei codici CX la lettera dell'assist blade va sciolta leggendo il
  campo `AKA` della pagina prodotto, che lo scrive per esteso (`CerberusFlame W5-80WB` → «Wheel
  Five Eighty Wall Ball»), o il campo `AssistBlade`. Indovinare la parola dalla lettera ha gia'
  prodotto un'assist blade fantasma «Wall» al posto di **Wheel**: si e' presa la sigla W, e per
  mesi 111 combo sono finite su una parte inesistente — 39 delle quali doppioni esatti di combo
  Wheel, con le prove divise a meta' e il punteggio dimezzato. Stessa storia per il bit «Orbit»,
  che e' **Orb**. Se una sigla non si scioglie con certezza, `status:"unverified"` e segnalala.
- I nomi non-EN (KR/CN/ES/PT) NON stanno su Fandom: li aggiunge `/update-combos` come
  `aliases{kind:"community"}`.
- `source` nel master e' **provenienza**, non stato del diff: non aggiornare piu' `source.revid` a
  mano. La verita' del diff sta in `data/wiki-scan.json`.
- Le pagine wiki si tracciano in `data/wiki-scan.json`; in `scan-history.json` restano solo le
  fonti non-wiki di `/update-combos` (dedup per `contentHash`). I due file non si toccano.
- Eseguito ogni giorno alle 08:00 come primo passo di `daily-pipeline.bat`.
