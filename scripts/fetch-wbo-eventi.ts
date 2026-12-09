/**
 * fetch-wbo-eventi.ts — Risultati WBO dal sito nuovo (worldbeyblade.org, dal 04/12/2026), evento per evento.
 *
 * Sostituisce fetch-wbo.ts: il thread "Winning Combinations ... Beyblade X" è chiuso dal 03/11/2026 e
 * il vecchio forum reindirizza a una piattaforma nuova. I risultati stanno ora nella pagina di ogni
 * torneo (podio con le combo). Questo script fa solo navigazione + estrazione e salva gli eventi in
 * data/wbo-events-cache.json; parse-wbo.ts li unisce ai dati del thread (fino al 25/10/2026).
 *
 * Giro:
 *  1. elenco tornei filtrato lato sito: formato X, eventi passati, date_from..ieri, ordine crescente;
 *  2. per ogni evento non ancora letto, la sua pagina → wbo-site-parse.ts (JSON-LD + podio);
 *  3. al massimo WBO_EVENTI_MAX pagine evento per run: il recupero dal 26/10 si fa a tappe.
 *
 * Finestra: date_from = il più vecchio fra il cursore (data dell'ultimo evento letto in ordine, finché
 * nessun errore lo ha preceduto) e oggi-14, mai prima di SITE_START. I 14 giorni servono perché un
 * organizzatore può caricare i risultati giorni dopo: un evento concluso senza podio si rilegge finché
 * resta nella finestra. Gli eventi già letti con podio non si riaprono.
 *
 * Cloudflare: il sito è dietro una verifica che in modalità headed si supera da sola in pochi secondi
 * (WBO_HEADED=1, come per il vecchio fetcher; profilo dedicato .playwright-wbo). In headless non passa.
 * Uscita: 0 se tutto letto; 2 se l'elenco non si legge o una pagina evento fallisce (il cursore resta
 * prima dell'errore, così l'evento si riprova al giro dopo). La cache si scrive comunque con ciò che è
 * stato letto.
 *
 * Env: WBO_HEADED, WBO_EVENTI_MAX (default 80).
 */
import { chromium, type Page } from 'playwright-core';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';
import { parseEventPage, parseListPage, slugFromUrl, SITE_START, type SiteEvent } from './lib/wbo-site-parse';

const ROOT = join(import.meta.dirname, '..');
const cachePath = join(ROOT, 'data', 'wbo-events-cache.json');
const USER_DIR = `${(process.env.USERPROFILE || '').replace(/\\/g, '/')}/.playwright-wbo`;
const HEADLESS = process.env.WBO_HEADED !== '1';
const MAX_EVENTS = Math.max(1, parseInt(process.env.WBO_EVENTI_MAX ?? '80', 10) || 80);
const RESULTS_GRACE_DAYS = 14;
const CHALLENGE = /just a moment|ci siamo quasi|attention required|verify you are human|checking your browser/i;
const CHALLENGE_WAIT_MS = HEADLESS ? 15_000 : 90_000;

interface CachedEvent extends SiteEvent { fetchedAt: string }
interface Cache { cursor: string | null; lastRun?: string; events: Record<string, CachedEvent> }

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return isoDay(d); };
const minIso = (a: string, b: string) => (a < b ? a : b);
const maxIso = (a: string, b: string) => (a > b ? a : b);

const listUrl = (from: string, to: string, page: number) =>
  `https://worldbeyblade.org/tournaments/?include_past=1&format%5B%5D=x&date_from=${from}&date_to=${to}&sort=asc` +
  (page > 1 ? `&paged=${page}` : '');

/** Naviga e restituisce l'HTML quando la verifica Cloudflare è passata e c'è il marcatore atteso. */
async function load(page: Page, url: string, marker: RegExp): Promise<{ html: string; why: string }> {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  const start = Date.now();
  while (CHALLENGE.test(await page.title().catch(() => '')) && Date.now() - start < CHALLENGE_WAIT_MS) {
    await page.waitForTimeout(1_000);
  }
  if (CHALLENGE.test(await page.title().catch(() => ''))) {
    return { html: '', why: `verifica Cloudflare non superata in ${CHALLENGE_WAIT_MS / 1000} s` };
  }
  let html = '';
  const t0 = Date.now();
  while (Date.now() - t0 < 20_000) {
    html = await page.content().catch(() => '');
    if (marker.test(html)) return { html, why: '' };
    await page.waitForTimeout(1_000);
  }
  return { html, why: 'pagina caricata ma senza il contenuto atteso in 20 s' };
}

async function diagnose(page: Page, label: string) {
  const title = (await page.title().catch(() => '')) || '(senza titolo)';
  console.warn(`WBO eventi: ${label}: titolo «${title}», URL ${page.url()}`);
  try {
    mkdirSync(join(ROOT, 'logs'), { recursive: true });
    const shot = join(ROOT, 'logs', `wbo-eventi-fallito-${isoDay(new Date())}.png`);
    await page.screenshot({ path: shot });
    console.warn(`WBO eventi: screenshot in ${shot}`);
  } catch { /* lo screenshot è un aiuto, non un requisito */ }
}

async function main() {
  const cache: Cache = existsSync(cachePath)
    ? JSON.parse(readFileSync(cachePath, 'utf8'))
    : { cursor: null, events: {} };
  cache.events = cache.events ?? {};

  const today = isoDay(new Date());
  const yesterday = addDays(today, -1);
  const graceStart = addDays(today, -RESULTS_GRACE_DAYS);
  const from = maxIso(SITE_START, minIso(cache.cursor ?? SITE_START, graceStart));
  console.log(`WBO eventi: finestra ${from} → ${yesterday} (cursore ${cache.cursor ?? 'assente'}, max ${MAX_EVENTS} pagine evento).`);

  const ctx = await chromium.launchPersistentContext(USER_DIR, {
    channel: 'chrome',
    headless: HEADLESS,
    ignoreDefaultArgs: ['--enable-automation'],
    args: ['--disable-blink-features=AutomationControlled'],
  });
  const page = ctx.pages()[0] ?? (await ctx.newPage());

  let opened = 0, read = 0, withPodium = 0, skipped = 0, errors = 0, listed = 0;
  let cursorCandidate: string | null = null;
  let complete = false;
  let listError = '';
  try {
    outer:
    for (let p = 1; ; p++) {
      const { html, why } = await load(page, listUrl(from, yesterday, p), /class="browse-event card"|id="browse-search-form"/);
      const list = why ? null : parseListPage(html);
      if (!list) {
        listError = `elenco pagina ${p} non letto: ${why || 'struttura inattesa'}`;
        await diagnose(page, listError);
        break;
      }
      if (p === 1) console.log(`WBO eventi: ${list.total ?? '?'} eventi X nella finestra, ${list.maxPage} pagine di elenco.`);
      listed += list.links.length;
      for (const url of list.links) {
        const slug = slugFromUrl(url);
        const old = cache.events[slug];
        if (old && old.podium.length) { skipped++; continue; }
        if (old && old.date < graceStart) { skipped++; continue; }   // concluso senza risultati, fuori finestra
        if (opened >= MAX_EVENTS) break outer;
        opened++;
        const got = await load(page, url, /"@type":"SportsEvent"/);
        const res = got.why ? { ok: false as const, reason: got.why } : parseEventPage(got.html, url);
        if (!res.ok) {
          errors++;
          console.warn(`WBO eventi: ${slug}: ${res.reason}`);
          if (errors === 1) await diagnose(page, `evento ${slug} non letto`);
          continue;
        }
        const ev = res.event;
        if (!errors) cursorCandidate = ev.date;   // il cursore avanza solo finché nessun errore lo precede
        if (!ev.completed) continue;              // non ancora concluso: si riprende quando lo sarà
        read++;
        if (ev.podium.length) withPodium++;
        cache.events[ev.slug] = { ...ev, fetchedAt: today };
      }
      if (p >= list.maxPage || list.links.length === 0) { complete = true; break; }
    }
  } finally {
    await ctx.close();
  }

  // Elenco percorso fino in fondo senza errori: tutto ciò che sta nella finestra è letto, il cursore va a ieri.
  if (complete && !errors) cache.cursor = yesterday;
  else if (cursorCandidate && (!cache.cursor || cursorCandidate > cache.cursor)) cache.cursor = cursorCandidate;
  cache.lastRun = today;
  const ordered: Record<string, CachedEvent> = {};
  for (const k of Object.keys(cache.events).sort()) ordered[k] = cache.events[k];
  cache.events = ordered;
  writeFileSync(cachePath, JSON.stringify(cache, null, 2) + '\n');

  const total = Object.keys(cache.events).length;
  const stato = complete ? 'finestra completa' : listError ? 'elenco interrotto' : `tetto di ${MAX_EVENTS} raggiunto, si riprende dal ${cache.cursor}`;
  console.log(`WBO eventi: ${read} letti (${withPodium} con podio), ${skipped} già in cache, ${errors} errori su ${listed} in elenco; ${stato}. In cache: ${total} eventi.`);
  if (listError || errors) process.exitCode = 2;
}

main().catch((e) => { console.error('fetch-wbo-eventi fallito:', e.message); process.exit(1); });
