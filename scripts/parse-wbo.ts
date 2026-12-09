/**
 * parse-wbo.ts — Entry-point del parser WBO deterministico (nessuna IA, nessuna API).
 *
 * Due fonti, stessa strada: data/wbo-cache.json (raw del thread "Winning Combinations", chiuso dal
 * 03/11/2026, usato fino al 25/10) e data/wbo-events-cache.json (pagine evento del sito nuovo, dal
 * 26/10, scritte da fetch-wbo-eventi.ts). Risolve le combo in modo deterministico e scrive
 * data/wbo-evidence.json (placements per comboId), nello stesso schema di metabeys-evidence.json.
 *
 * Esegui: npx tsx scripts/parse-wbo.ts
 */
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';
import { buildResolver, assembleNormEvents, threadToNormEvents, segmentThread, SOURCE_ID, type WboEvidence } from './lib/wbo-parse';
import { siteToNormEvents, type SiteEvent } from './lib/wbo-site-parse';
import { loadLedger, mergeUnresolved, writeLedger } from './lib/wbo-unresolved';

const ROOT = join(import.meta.dirname, '..');
const DATA = join(ROOT, 'data');
const cachePath = join(DATA, 'wbo-cache.json');
const eventsPath = join(DATA, 'wbo-events-cache.json');
const outPath = join(DATA, 'wbo-evidence.json');
const ledgerPath = join(DATA, 'wbo-unresolved.json');
const correctionsPath = join(DATA, 'wbo-corrections.json');
const today = () => new Date().toISOString().slice(0, 10);

/** Mappa correzioni typo (norm(riga) → riga corretta), curata dal subagent di /update-combos. */
function loadCorrections(): Record<string, string> {
  if (!existsSync(correctionsPath)) return {};
  try {
    const c = JSON.parse(readFileSync(correctionsPath, 'utf8'));
    return c.corrections ?? {};
  } catch { return {}; }
}

function writeEvidence(evidence: WboEvidence, generatedAt: string) {
  const out = {
    generatedAt,
    source: SOURCE_ID,
    combos: evidence.combos,
    unresolved: evidence.unresolved,
    stats: evidence.stats,
  };
  writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n');
}

const EMPTY: WboEvidence = {
  combos: {},
  unresolved: [],
  stats: { events: 0, eventsWithPodium: 0, combosResolved: 0, placements: 0, unresolved: 0 },
};

async function main() {
  if (!existsSync(cachePath) && !existsSync(eventsPath)) {
    console.error('wbo-cache.json e wbo-events-cache.json mancanti. Esegui npm run fetch:wbo (o collect:sources).');
    process.exit(1);
  }
  const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};
  const thread = cache.threads?.['bbx-winning'] ?? {};
  const raw: string = thread.raw ?? '';
  const fetchedAt: string = thread.fetchedAt ?? cache.lastFetched ?? '';
  const sourceUrl: string = thread.url ?? 'https://worldbeyblade.org/';
  const site = existsSync(eventsPath) ? JSON.parse(readFileSync(eventsPath, 'utf8')) : { events: {} };
  const siteEvents = Object.values(site.events ?? {}) as SiteEvent[];
  const generatedAt = [fetchedAt, site.lastRun ?? ''].sort().pop() ?? '';

  // No-op pulito se entrambe le fonti sono vuote.
  if ((!raw || thread.blocked) && siteEvents.length === 0) {
    writeEvidence(EMPTY, generatedAt);
    console.log(`parse-wbo: thread ${thread.blocked ? 'bloccato' : 'vuoto'} e nessun evento dal sito → evidence vuota (no-op). → ${outPath}`);
    return;
  }

  const resolver = buildResolver();
  // Thread (post fino al 27/10/2026 in cache) + pagine evento del sito nuovo (dal SITE_START, 26/10):
  // stessa strada da qui. Il thread NON si filtra per data: i suoi eventi datati dopo il 25/10 sono
  // tornei di giugno-ottobre con la data letta male (post con orario relativo "Yesterday", che prende
  // la data di lettura), e filtrarli toglieva 59 piazzamenti veri. Un torneo presente in entrambe le
  // fonti con stessa data, posizione e nome lo collassa dedupPlacements in score-combos.ts.
  const threadEvents = raw && !thread.blocked
    ? threadToNormEvents(segmentThread(raw, resolver), fetchedAt, sourceUrl)
    : [];
  const fromSite = siteToNormEvents(siteEvents);
  const evidence = assembleNormEvents([...threadEvents, ...fromSite], resolver, loadCorrections());
  writeEvidence(evidence, generatedAt);
  console.log(`parse-wbo: eventi dal thread ${threadEvents.length}, dal sito nuovo ${fromSite.length}.`);

  // Ledger persistente degli unresolved: aggiorna lo stato e segnala solo il delta nuovo mai visto.
  const stamp = today();
  const { ledger, added } = mergeUnresolved(loadLedger(ledgerPath, SOURCE_ID), evidence.unresolved, stamp);
  writeLedger(ledgerPath, ledger);

  const s = evidence.stats;
  console.log(
    `parse-wbo: ${s.combosResolved} combo, ${s.placements} piazzamenti, ` +
    `${s.eventsWithPodium}/${s.events} eventi con podio, ${s.unresolved} non risolte.`,
  );
  console.log(
    `ledger unresolved: ${ledger.stats.total} totali ` +
    `(${added} nuovi mai visti, ${ledger.stats.triaged} triaged, ${ledger.stats.ignored} ignored). → ${ledgerPath}`,
  );
  console.log(`→ ${outPath}`);
}

main();
