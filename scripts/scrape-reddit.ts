/**
 * scrape-reddit.ts — Raccoglie i post r/Beyblade su combo competitive (cache grezza), via Bright Data.
 *
 * Lo script non contatta Reddit. Chiede a Bright Data (Reddit Scraper API, «Posts, Discover by
 * subreddit URL») gli ultimi post del subreddit e li riceve già strutturati, commenti compresi.
 * Reddit ha negato l'accesso alla propria API il 12/11/2026 e le sue regole vietano la raccolta
 * diretta: un browser pilotato o un'app OAuth non sono più strade di questo script.
 *
 * Una raccolta dura decine di minuti (misurato il 13/11/2026: 47 minuti per 100 post), quindi il
 * lavoro è in due tempi, uno per notte:
 *   1. si ritira il risultato della richiesta lanciata nel giro precedente e lo si fonde in cache;
 *   2. si lancia la richiesta nuova, che verrà ritirata al giro dopo.
 * I post entrano quindi in cache con un giorno di ritardo. Lo stato fra i due tempi sta in
 * `data/reddit-bd-state.json`.
 *
 * Bright Data non sa cercare dentro un solo subreddit, quindi arrivano tutti i post e il filtro
 * sulle parole di torneo lo fa questo script, su titolo e testo. È lo stesso filtro che prima
 * faceva la ricerca di Reddit: decide solo cosa mettere in cache, il giudizio su cosa è una combo
 * resta a /mine-reddit. Misurato il 13/11/2026: 7 post su 100 lo passano.
 *
 * Costo: un credito per post (i commenti stanno nello stesso record). La quota gratuita è di 5.000
 * crediti al mese; r/Beyblade ha circa 52 post al giorno, e con 70 post per notte sono 2.100
 * crediti. `TETTO_MENSILE` ferma i lanci prima della quota, perché un account con fondi caricati
 * oltre la quota paga.
 *
 * Senza BRIGHTDATA_API_KEY (nel `.env` o nell'ambiente) la fonte è spenta: lo script lo dice ed
 * esce 0. Non distruttivo: la cache si riscrive solo quando ci sono post nuovi, uniti agli
 * esistenti per id.
 *
 * Uscita 2 (job in errore, e quindi un avviso all'utente) solo quando serve un intervento:
 *   - un rifiuto che dipende da noi: HTTP 4xx diverso da 429 (chiave, permessi, pagamento);
 *   - nessun post ricevuto da più di GIORNI_SENZA_POST giorni, qualunque sia la causa.
 * Gli altri fallimenti stanno dal lato di Bright Data e si ritentano da soli la notte dopo: una
 * richiesta finita vuota (codici `proxy` e `rate_limit`), uno stato «failed», una richiesta ferma,
 * un 5xx, un 429, la rete. Una richiesta finita vuota si ritenta subito, nello stesso giro, fino a
 * 6 controlli a 5 minuti l'uno dall'altro (`ritenta`); se nessun ritentativo porta post, il giro
 * esce 0 con la riga «Reddit: AVVISO». Dal 20 al 26/11/2026 sette
 * notti di fila sono finite vuote per i proxy di Bright Data, ognuna con un errore del job, poi la
 * raccolta è ripresa da sola senza nessun intervento.
 */
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';

const ROOT = join(import.meta.dirname, '..');
const CACHE_PATH = join(ROOT, 'data', 'reddit-cache.json');
const STATE_PATH = join(ROOT, 'data', 'reddit-bd-state.json');
const DATASET_POSTS = 'gd_lvz8ah06191smkebj4';
const API = 'https://api.brightdata.com/datasets/v3';
const SUBREDDIT_URL = 'https://www.reddit.com/r/Beyblade/';
const KEEP_TOP = 150;
const TETTO_MENSILE = 4500;
const ORE_MASSIME_IN_CORSO = 24;
// Scelta, non misura: il guasto più lungo visto dal lato di Bright Data è durato 7 notti.
const GIORNI_SENZA_POST = 7;
// Ritentativi nello stesso giro dopo una richiesta finita vuota: un controllo ogni 5 minuti, al
// più 6 (mezz'ora, scelta dell'utente). Una raccolta da 70 post è durata da 4 a 11 minuti, una
// fallita da 8 a 19 (pannello Bright Data, 20-29/11/2026). REDDIT_BD_INTERVALLO_SEC lo accorcia
// per una prova a mano.
const TENTATIVI = 6;
const INTERVALLO_MS = (() => {
  const s = parseInt(process.env.REDDIT_BD_INTERVALLO_SEC ?? '', 10);
  return Number.isFinite(s) && s > 0 ? s * 1000 : 5 * 60_000;
})();
const POST_PER_GIRO = (() => {
  const n = parseInt(process.env.REDDIT_BD_LIMIT ?? '', 10);
  // Fino a 1000 per un recupero a mano dopo un guasto (Bright Data non filtra per data: si
  // chiedono più post «New»); il giro normale resta a 70.
  return Number.isFinite(n) && n > 0 && n <= 1000 ? n : 70;
})();

// Le stesse parole delle vecchie ricerche su Reddit (tournament, tourney, won, winning, top cut).
const PAROLE_TORNEO = /\b(tournaments?|tourneys?|won|winning|top[- ]cut)\b/i;

export interface RedditPost { id: string; title: string; body: string; url: string; score: number; date: string; comments: string[]; }
interface RedditCache { lastScraped: string; posts: RedditPost[]; }
interface Stato {
  pending?: { snapshotId: string; triggeredAt: string; limit: number };
  crediti?: Record<string, number>;
  lastOk?: string;
}

const adesso = () => new Date().toISOString();
const mese = () => adesso().slice(0, 7);

function leggiJson<T>(p: string, fb: T): T {
  if (!existsSync(p)) return fb;
  try { return JSON.parse(readFileSync(p, 'utf-8')); } catch { return fb; }
}

function chiave(): string {
  if (process.env.BRIGHTDATA_API_KEY) return process.env.BRIGHTDATA_API_KEY.trim();
  const envPath = join(ROOT, '.env');
  if (!existsSync(envPath)) return '';
  const m = readFileSync(envPath, 'utf-8').match(/^\s*BRIGHTDATA_API_KEY\s*=\s*(.*?)\s*$/m);
  return m ? m[1].replace(/^["']|["']$/g, '').trim() : '';
}

/** Un record Bright Data nel formato della cache. `null` se non è un post utilizzabile. */
export function daRecord(x: any): RedditPost | null {
  const id = String(x?.post_id ?? '').replace(/^t3_/, '');
  if (!id || !x?.url) return null;
  // La pagina di Reddit lascia l'etichetta «Read more» in coda al testo: non fa parte del post.
  const body = String(x.description ?? '').replace(/\s*Read more\s*$/, '').trim();
  const comments: string[] = [];
  const aggiungi = (t: unknown) => { const s = String(t ?? '').trim(); if (s.length > 20) comments.push(s.slice(0, 500)); };
  for (const c of Array.isArray(x.comments) ? x.comments : []) {
    aggiungi(c?.comment);
    for (const r of Array.isArray(c?.replies) ? c.replies : []) aggiungi(r?.reply);
  }
  return {
    id,
    title: String(x.title ?? ''),
    body,
    url: String(x.url),
    score: Number(x.num_upvotes) || 0,
    date: String(x.date_posted ?? '').slice(0, 10),
    comments: comments.slice(0, 80),
  };
}

export const parlaDiTorneo = (p: RedditPost): boolean => PAROLE_TORNEO.test(`${p.title}\n${p.body}`);

/** Fonde in cache i post che passano il filtro. Ritorna i conteggi per il riepilogo. */
export function fondi(records: any[]): { ricevuti: number; rilevanti: number; nuovi: number; inCache: number } {
  const cache = leggiJson<RedditCache>(CACHE_PATH, { lastScraped: '', posts: [] });
  const merged = new Map<string, RedditPost>((cache.posts ?? []).map((p) => [p.id, p]));
  let ricevuti = 0, rilevanti = 0, nuovi = 0;
  for (const x of records) {
    const p = daRecord(x);
    if (!p) continue;
    ricevuti++;
    if (!parlaDiTorneo(p)) continue;
    rilevanti++;
    if (!merged.has(p.id)) nuovi++;
    merged.set(p.id, p);   // un post già in cache si aggiorna: nel frattempo ha raccolto commenti
  }
  const top = [...merged.values()].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, KEEP_TOP);
  if (rilevanti > 0) writeFileSync(CACHE_PATH, JSON.stringify({ lastScraped: adesso().slice(0, 10), posts: top }, null, 2));
  return { ricevuti, rilevanti, nuovi, inCache: top.length };
}

/** `transitorio`: il guasto sta dal lato di Bright Data e il giro dopo riprova da solo. */
export class Fallimento extends Error {
  constructor(msg: string, readonly transitorio = true) { super(msg); }
}

/** Un rifiuto HTTP è nostro (chiave, permessi, pagamento) se è un 4xx diverso da 429. */
export const rifiutoNostro = (status: number): boolean => status >= 400 && status < 500 && status !== 429;

/**
 * Exit code del giro. 2 se un fallimento chiede un intervento, o se da più di GIORNI_SENZA_POST
 * giorni non arriva nessun post; altrimenti 0, anche con un fallimento transitorio.
 */
export function codiceUscita(fallimenti: { transitorio: boolean }[], lastOk: string | undefined, ora = Date.now()): 0 | 2 {
  if (fallimenti.length === 0) return 0;
  if (fallimenti.some((f) => !f.transitorio)) return 2;
  const ok = lastOk ? Date.parse(lastOk) : NaN;
  if (!Number.isFinite(ok)) return 2;
  return (ora - ok) / 864e5 > GIORNI_SENZA_POST ? 2 : 0;
}

async function chiama(key: string, url: string, init: RequestInit = {}): Promise<{ status: number; text: string }> {
  let r: Response;
  try {
    r = await fetch(url, { ...init, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', ...(init.headers ?? {}) } });
  } catch (e: any) {
    throw new Fallimento(`Bright Data non raggiungibile: ${e?.message ?? e}`);
  }
  // La risposta non contiene la chiave, ma si toglie comunque prima di poterla stampare.
  return { status: r.status, text: (await r.text()).split(key).join('<chiave>') };
}

/** Primo tempo: ritira la richiesta del giro precedente. Ritorna la frase per il riepilogo. */
async function ritira(key: string, stato: Stato): Promise<string> {
  const pend = stato.pending;
  if (!pend) return 'nessuna richiesta da ritirare';
  const p = await chiama(key, `${API}/progress/${pend.snapshotId}`);
  let j: any = {};
  try { j = JSON.parse(p.text); } catch { /* non JSON */ }
  if (p.status !== 200 || !j.status) throw new Fallimento(`stato della richiesta ${pend.snapshotId} illeggibile: HTTP ${p.status} ${p.text.slice(0, 200)}`, !rifiutoNostro(p.status));
  if (j.status === 'running') {
    const ore = (Date.now() - Date.parse(pend.triggeredAt)) / 36e5;
    if (ore > ORE_MASSIME_IN_CORSO) {
      delete stato.pending;
      throw new Fallimento(`la richiesta ${pend.snapshotId} è in corso da ${ore.toFixed(0)} ore: abbandonata`);
    }
    return `richiesta del ${pend.triggeredAt.slice(0, 16)} ancora in corso`;
  }
  if (j.status !== 'ready') {
    delete stato.pending;
    throw new Fallimento(`la richiesta ${pend.snapshotId} è finita con stato «${j.status}»`);
  }
  const s = await chiama(key, `${API}/snapshot/${pend.snapshotId}?format=json`);
  let records: any[];
  try { records = JSON.parse(s.text); } catch { throw new Fallimento(`risultato non leggibile: HTTP ${s.status} ${s.text.slice(0, 200)}`); }
  if (!Array.isArray(records)) throw new Fallimento(`risultato inatteso: ${s.text.slice(0, 200)}`);
  const esito = fondi(records);
  stato.crediti = stato.crediti ?? {};
  const m = pend.triggeredAt.slice(0, 7);
  stato.crediti[m] = (stato.crediti[m] ?? 0) + records.length;
  delete stato.pending;
  if (esito.ricevuti === 0) {
    // Il perché lo dice Bright Data nello stato della richiesta (errors, error_codes): senza,
    // il log dice solo che la risposta è vuota.
    const codici = j.error_codes && typeof j.error_codes === 'object' ? Object.keys(j.error_codes).join(', ') : '';
    const perche = j.errors || codici ? ` (Bright Data: ${j.errors ?? '?'} errori${codici ? `, codice ${codici}` : ''}, ${j.records ?? '?'} record)` : '';
    throw new Fallimento(`la richiesta ${pend.snapshotId} non ha restituito post${perche}`);
  }
  stato.lastOk = adesso();
  return `${esito.ricevuti} post ricevuti, ${esito.rilevanti} di torneo, ${esito.nuovi} nuovi, ${esito.inCache} in cache`;
}

/** Secondo tempo: lancia la richiesta che verrà ritirata al giro dopo. */
async function lancia(key: string, stato: Stato): Promise<string> {
  if (stato.pending) return 'nessun lancio nuovo';
  const usati = stato.crediti?.[mese()] ?? 0;
  if (usati + POST_PER_GIRO > TETTO_MENSILE) return `tetto mensile raggiunto (${usati} crediti su ${TETTO_MENSILE}), nessun lancio`;
  const url = `${API}/trigger?dataset_id=${DATASET_POSTS}&type=discover_new&discover_by=subreddit_url&limit_per_input=${POST_PER_GIRO}`;
  const r = await chiama(key, url, { method: 'POST', body: JSON.stringify([{ url: SUBREDDIT_URL, sort_by: 'New' }]) });
  let j: any = {};
  try { j = JSON.parse(r.text); } catch { /* non JSON */ }
  if (r.status !== 200 || !j.snapshot_id) throw new Fallimento(`lancio rifiutato: HTTP ${r.status} ${r.text.slice(0, 200)}`, !rifiutoNostro(r.status));
  stato.pending = { snapshotId: j.snapshot_id, triggeredAt: adesso(), limit: POST_PER_GIRO };
  return `lanciata la richiesta di ${POST_PER_GIRO} post (${usati} crediti usati nel mese)`;
}

const comeFallimento = (e: any): Fallimento => (e instanceof Fallimento ? e : new Fallimento(String(e?.message ?? e), false));

export interface PassiGiro {
  ritira: () => Promise<string>;
  lancia: () => Promise<string>;
  /** C'è una richiesta lanciata e non ancora ritirata. */
  inCorso: () => boolean;
  attendi: (ms: number) => Promise<void>;
}

/**
 * Ritentativi nello stesso giro. Si entra solo se il ritiro è fallito per un guasto di Bright Data
 * ed è partita la richiesta sostitutiva: ogni INTERVALLO_MS se ne controlla lo stato, al più
 * TENTATIVI volte. Se è ancora in corso si aspetta il controllo dopo; se è finita vuota se ne lancia
 * un'altra; se è arrivata coi post, i post entrano in cache, si lancia la richiesta per la notte
 * dopo e il giro è riuscito. Una sola richiesta per volta: due raccolte riuscite insieme
 * costerebbero crediti doppi. Allo scadere una richiesta ancora in corso resta per la notte dopo.
 */
export async function ritenta(passi: PassiGiro, fallimenti: Fallimento[], parti: string[], tentativi = TENTATIVI, intervallo = INTERVALLO_MS): Promise<void> {
  if (fallimenti.length === 0 || fallimenti.some((f) => !f.transitorio) || !passi.inCorso()) return;
  const primo = fallimenti.map((f) => f.message).join(' | ');
  for (let i = 1; i <= tentativi; i++) {
    await passi.attendi(intervallo);
    let esito: string;
    try {
      esito = await passi.ritira();
    } catch (e: any) {
      const f = comeFallimento(e);
      fallimenti.push(f);
      if (!f.transitorio) return;
      // Si lancia anche dopo l'ultimo controllo: quella richiesta la ritira la notte dopo.
      try { parti.push(await passi.lancia()); } catch (e2: any) { fallimenti.push(comeFallimento(e2)); return; }
      if (!passi.inCorso()) return;   // tetto mensile: nessuna richiesta partita
      continue;
    }
    if (passi.inCorso()) continue;    // la richiesta sta ancora raccogliendo
    fallimenti.length = 0;
    parti.length = 0;
    parti.push(`riuscito al ritentativo ${i} di ${tentativi} (prima: ${primo})`, esito);
    try { parti.push(await passi.lancia()); } catch (e2: any) { fallimenti.push(comeFallimento(e2)); }
    return;
  }
}

async function main() {
  const key = chiave();
  if (!key) {
    console.log('Reddit: fonte spenta, manca BRIGHTDATA_API_KEY. Cache invariata.');
    return;
  }
  const stato = leggiJson<Stato>(STATE_PATH, {});
  const salva = () => writeFileSync(STATE_PATH, JSON.stringify(stato, null, 2));
  const parti: string[] = [];
  const fallimenti: Fallimento[] = [];
  try {
    parti.push(await ritira(key, stato));
    parti.push(await lancia(key, stato));
  } catch (e: any) {
    if (!(e instanceof Fallimento)) throw e;
    fallimenti.push(e);
    // Un ritiro fallito non deve fermare il lancio: altrimenti un guasto costa due notti.
    if (!stato.pending) {
      try { parti.push(await lancia(key, stato)); } catch (e2: any) {
        fallimenti.push(comeFallimento(e2));
      }
    }
  } finally {
    salva();
  }
  try {
    await ritenta({
      ritira: () => ritira(key, stato),
      lancia: () => lancia(key, stato),
      inCorso: () => Boolean(stato.pending),
      attendi: async (ms) => { salva(); await new Promise((r) => setTimeout(r, ms)); },
    }, fallimenti, parti);
  } finally {
    salva();
  }
  // Una sola riga che comincia per «Reddit:»: è quella che collect-sources ristampa nel riepilogo.
  if (fallimenti.length === 0) {
    console.log(`Reddit: ${parti.join(' | ')}`);
    return;
  }
  const codice = codiceUscita(fallimenti, stato.lastOk);
  const ultimo = stato.lastOk ? `ultimi post ricevuti il ${stato.lastOk.slice(0, 16)}` : 'nessun post mai ricevuto';
  const testo = `${fallimenti.map((f) => f.message).join(' | ')}${parti.length ? ` | ${parti.join(' | ')}` : ''} | ${ultimo}`;
  if (codice === 2) {
    console.error(`Reddit: FALLITO: ${testo}`);
    process.exitCode = 2;
  } else {
    console.log(`Reddit: AVVISO, guasto di Bright Data, si riprova al giro dopo: ${testo}`);
  }
}

if (process.argv[1] && /scrape-reddit\.ts$/.test(process.argv[1])) {
  main().catch((e) => { console.error('scrape-reddit fallito:', e?.message ?? e); process.exitCode = 2; });
}
