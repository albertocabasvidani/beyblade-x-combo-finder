/**
 * score-combos.ts — Applica l'evidenza ai combo e ricalcola lo score CAS (deterministico).
 *
 * Sorgenti di evidenza:
 *  - data/metabeys-evidence.json (parser deterministico, placements + usage) → struttura il meta.
 *  - sources[] legacy di combos.json → ripiegati in `mentions` (solo corroboration, nessun
 *    placement inventato), per non perdere i combo non coperti dai dati torneo correnti.
 *
 * Ricalcola TUTTI i combo così lo scoreBreakdown è uniforme (nuovo schema) su tutto il DB.
 * Lo scoring NON lo fa l'IA: questa è la trasformazione evidence→numero, in src/lib/scoring.ts.
 *
 * Esegui: npx tsx scripts/score-combos.ts
 */
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';
import { scoreCombo, WINDOW_DAYS, WINDOW_KEYS, windowCutoff, windowTags, evidenceInWindow, qualifiesForWindow, windowThresholds, retagTiers } from '../src/lib/scoring';
import { isFresh, cutoffISO, CUTOFF_DAYS } from './lib/freshness';
import { segnalaAllarme } from './lib/allarme-step';
import { GENERIC_LOCK_CHIP, canonicalLockChip, metalLockChipIds } from '../src/lib/lock-chip';
import type {
  Combo, CombosDatabase, ComboEvidence, ComboWindows, MentionEvidence, PlacementEvidence, TierThresholds,
  UsageEvidence, WindowKey,
} from '../src/lib/types';

const ROOT = join(import.meta.dirname, '..');
const DATA = join(ROOT, 'data');
const combosPath = join(DATA, 'combos.json');
const evidencePath = join(DATA, 'metabeys-evidence.json');
const wboPath = join(DATA, 'wbo-evidence.json');
const partsPath = join(DATA, 'parts.json');

const today = () => new Date().toISOString().slice(0, 10);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// Tag gestiti dallo scoring: vengono rigenerati, gli altri (manuali) si preservano.
const MANAGED_TAGS = new Set(['meta', 'top-tier', 'tournament-proven', 'theory-only', 'rising']);

function legacyMentions(combo: Combo): MentionEvidence[] {
  const out: MentionEvidence[] = [];
  const seen = new Set<string>();
  for (const s of combo.sources ?? []) {
    if (/metabeys/i.test(s.name)) continue;        // già coperto dall'evidenza parsata
    const id = slug(s.name);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ source: id, date: s.date || today(), kind: 'recommendation', lang: 'en', url: s.url });
  }
  return out;
}

function main() {
  if (!existsSync(combosPath)) { console.error('combos.json mancante.'); process.exit(1); }
  const db: CombosDatabase = JSON.parse(readFileSync(combosPath, 'utf8'));
  const normalized = normalizeLockChips(db);
  if (normalized > 0) console.log(`score-combos: ${normalized} combo CX con lock chip non di metallo passate sotto «Normal».`);
  const mergedIds = dedupById(db);
  if (mergedIds.length > 0) console.log(`score-combos: ${mergedIds.length} id duplicati uniti: ${mergedIds.join(', ')}`);
  const evidence = existsSync(evidencePath) ? JSON.parse(readFileSync(evidencePath, 'utf8')) : { combos: {} };
  const wboEvidence = existsSync(wboPath) ? JSON.parse(readFileSync(wboPath, 'utf8')) : { combos: {} };
  const parsed: Record<string, any> = evidence.combos ?? {};
  const wboParsed: Record<string, any> = wboEvidence.combos ?? {};

  const byId = new Map<string, Combo>(db.combos.map((c) => [c.id, c]));

  // 1) Crea i combo nuovi trovati dai parser (non ancora in combos.json). I record MetaBeys e WBO
  //    hanno la stessa forma (line/blade/ratchet/bit/displayName/type); MetaBeys ha priorità sui
  //    metadati quando un id è in entrambe le evidenze.
  const allParsed: Record<string, any> = { ...wboParsed, ...parsed };
  let created = 0;
  for (const [id, ev] of Object.entries(allParsed)) {
    if (byId.has(id)) continue;
    const c: Combo = {
      id, line: ev.line, blade: ev.blade ?? null, ratchet: ev.ratchet, bit: ev.bit,
      // Campi CX dall'evidenza (il parser WBO ora risolve anche le CX). Per le BX restano null.
      lockChip: ev.lockChip ?? null, mainBlade: ev.mainBlade ?? null,
      assistBlade: ev.assistBlade ?? null, overBlade: ev.overBlade ?? null,
      displayName: ev.displayName, type: ev.type,
      score: 0, scoreBreakdown: { performance: 0, presence: 0, corroboration: 0, tournamentEvents: 0, wins: 0, topCutAppearances: 0 },
      tags: [], notes: '', sources: [],
      dateAdded: today(), dateUpdated: today(),
    };
    db.combos.push(c);
    byId.set(id, c);
    created++;
  }

  // 2) Costruisci evidence per OGNI combo e ricalcola lo score.
  const ref = new Date();
  // La finestra più lunga del sito deve coincidere col cutoff della pipeline: è su questo che regge
  // l'invariante windows["365"] == score. Un COMBO_CUTOFF_DAYS diverso da 365 la romperebbe in silenzio.
  const maxWindow = Math.max(...Object.values(WINDOW_DAYS)) as 365;
  if (CUTOFF_DAYS !== maxWindow || windowCutoff(ref, maxWindow) !== cutoffISO(ref)) {
    throw new Error(`cutoff ${CUTOFF_DAYS} giorni (${cutoffISO(ref)}) diverso dalla finestra più lunga ${maxWindow} (${windowCutoff(ref, maxWindow)})`);
  }
  // Cutoff condiviso: filtra l'evidenza unita per freschezza (12 mesi). Copre anche i placement
  // narrative preservati da combos.json e le usage/mentions storiche. Così combos.json contiene solo
  // evidenza fresca e i breakdown (conteggi eventi) sono coerenti. Le combo che restano a evidenza
  // vuota (score 0) le archivia poi `prune:combos`.
  // Nessuna evidenza può essere datata nel futuro: daysBetween() tratta le date future come 0 giorni
  // (peso pieno nel decay) e lastPlacementDate finiva a dicembre. Difesa in profondità oltre al fix di
  // parseDate (wbo-parse.ts): copre anche i placement già salvati in combos.json.
  const todayISO = today();
  const fresh = <T extends { date: string }>(arr: T[]): T[] =>
    arr.filter((x) => isFresh(x.date, ref) && (!x.date || x.date <= todayISO));
  let rescored = 0;
  for (const combo of db.combos) {
    const p = parsed[combo.id];
    const w = wboParsed[combo.id];
    const hasFresh = !!(p || w);
    const prevMentions = combo.evidence?.mentions ?? [];
    const prevPlacements = combo.evidence?.placements ?? [];
    const prevUsage = combo.evidence?.usage ?? [];
    const ev: ComboEvidence = {
      // Unione dei placement MetaBeys + WBO, deduplicati per evento fisico (data + posizione + nome
      // evento): evita il doppio conteggio quando MetaBeys indicizza lo stesso evento WBO. Si
      // preservano anche i placement narrative già raccolti (es. report Reddit, tier ≠ structured),
      // che le sole fonti strutturate non riproducono. Se nessuna fonte fresca copre il combo, si
      // tengono i placement salvati in combos.json.
      placements: fresh(hasFresh
        ? dedupPlacements([
            ...prevPlacements.filter((pl) => pl.tier !== 'structured'),
            ...(p?.placements ?? []),
            ...(w?.placements ?? []),
          ])
        : prevPlacements),
      // Storico usage: accumula gli snapshot datati (per il trend), dedup per (source|date|window),
      // tieni gli ultimi N. Lo scoring usa comunque solo lo snapshot più recente (vedi scoring.ts);
      // lo storico serve unicamente al calcolo del trend.
      usage: fresh(hasFresh ? mergeUsageHistory(prevUsage, p?.usage ?? []) : prevUsage),
      mentions: fresh(dedupMentions([...prevMentions, ...legacyMentions(combo)])),
    };
    combo.evidence = ev;

    // useConfidence attivo: 117/148 combo poggiano su un solo evento; lo shrinkage low-sample
    // penalizza l'evidenza da campione unico (condizione documentata in scoring-algorithm.md).
    const { score, breakdown, tags } = scoreCombo(ev, { ref, useConfidence: true });
    const manualTags = (combo.tags ?? []).filter((t) => !MANAGED_TAGS.has(t));
    combo.score = score;
    combo.scoreBreakdown = breakdown;
    combo.tags = [...new Set([...tags, ...manualTags])];
    combo.dateUpdated = today();

    // sources[] per i combo nuovi: derivali dall'evidenza (per i link in UI).
    if ((combo.sources ?? []).length === 0) combo.sources = sourcesFromEvidence(ev);
    rescored++;
  }

  // 3) Score per finestra temporale (filtro periodo in UI). Passata A: stesso `ref` e stesse opzioni
  //    dello score base, cambia SOLO l'evidenza ammessa. La finestra 365 riusa l'evidenza già filtrata
  //    dal cutoff, quindi windows["365"].score è per costruzione identico a combo.score.
  //    Il tag rising non si assegna nelle finestre corte (windowTags in scoring.ts).
  //    Mappa per oggetto e non per id: un id duplicato (già capitato, v. projects/combo-pipeline.md
  //    25/07/2026) farebbe ereditare a una combo le finestre dell'altra.
  const rawWindows = new Map<Combo, ComboWindows>();
  const scoresByWindow = Object.fromEntries(WINDOW_KEYS.map((k) => [k, [] as number[]])) as Record<WindowKey, number[]>;
  for (const combo of db.combos) {
    const ev = combo.evidence ?? { placements: [], usage: [], mentions: [] };
    const w: ComboWindows = {};
    for (const key of WINDOW_KEYS) {
      const days = WINDOW_DAYS[key];
      const sub = days >= CUTOFF_DAYS ? ev : evidenceInWindow(ev, ref, days);
      if (!qualifiesForWindow(sub)) continue;
      const r = scoreCombo(sub, { ref, useConfidence: true });
      w[key] = { ...r.breakdown, score: r.score, tags: windowTags(r.tags, days) };
      scoresByWindow[key].push(r.score);
    }
    rawWindows.set(combo, w);
  }
  //    Passata B: soglie di fascia per finestra (oggi assolute per tutte, vedi windowThresholds) e
  //    riscrittura dei soli tag meta/top-tier della finestra.
  const thresholds = Object.fromEntries(
    WINDOW_KEYS.map((k) => [k, windowThresholds(scoresByWindow[k], WINDOW_DAYS[k])]),
  ) as Record<WindowKey, TierThresholds>;
  for (const combo of db.combos) {
    const w = rawWindows.get(combo)!;
    for (const [k, win] of Object.entries(w)) {
      if (win) win.tags = retagTiers(win.tags, win.score, thresholds[k as WindowKey]);
    }
    combo.windows = w;
  }
  db.windowThresholds = thresholds;

  db.combos.sort((a, b) => b.score - a.score);
  // Data su cui sono calcolate le finestre: i caroselli Instagram (scripts/ig-generate.ts) contano i
  // loro 30/90 giorni da qui, non da lastUpdated (scritto a fine run: a cavallo della mezzanotte UTC
  // sarebbe il giorno dopo, e i numeri non coinciderebbero più con quelli della home).
  db.windowsRef = ref.toISOString();
  db.lastUpdated = new Date().toISOString();
  writeFileSync(combosPath, JSON.stringify(db, null, 2) + '\n');

  console.log(`score-combos: ${rescored} combo ricalcolati, ${created} nuovi creati.`);
  console.log('\nTop 15 per CAS:');
  for (const c of db.combos.slice(0, 15)) {
    const b = c.scoreBreakdown;
    console.log(`  ${c.score.toFixed(1).padStart(4)}  ${c.displayName.padEnd(34)} perf=${b.performance} pres=${b.presence} corr=${b.corroboration}  [${b.wins}W/${b.tournamentEvents}ev]`);
  }

  const mismatch = db.combos.filter((c) => c.windows?.['365'] && c.windows['365'].score !== c.score).length;
  console.log(`\nFinestre temporali (invariante windows[365]==score: ${mismatch} violazioni):`);
  if (mismatch > 0) segnalaAllarme('score-combos', `invariante windows[365]==score violata su ${mismatch} combo`);
  for (const k of WINDOW_KEYS) {
    const rows = db.combos.filter((c) => c.windows?.[k]).sort((a, b) => b.windows![k]!.score - a.windows![k]!.score);
    const th = thresholds[k];
    console.log(`  ${k.padStart(3)}d (dal ${windowCutoff(ref, WINDOW_DAYS[k])}): ${rows.length} combo, soglie meta=${th.meta} top=${th.top} solid=${th.solid}`);
    for (const c of rows.slice(0, 5)) {
      const w = c.windows![k]!;
      console.log(`       ${w.score.toFixed(1).padStart(4)}  ${c.displayName.padEnd(34)} [${w.wins}W/${w.tournamentEvents}ev] ${w.tags.join(',')}`);
    }
  }
}

/**
 * Unisce le combo con lo stesso id (deterministico, idempotente). `/mine-reddit` ne ha create tre
 * volte di già esistenti (25/07, 06/08, 09/09/2026): due voci con lo stesso id ricevono score
 * separati e in UI compaiono entrambe. Si tiene la prima occorrenza (la più vecchia, l'ordine del
 * file è per score) e vi si fondono evidenza, sources, tag e note delle altre; placements e mentions
 * vengono deduplicati con le stesse chiavi del merge normale. Ritorna gli id uniti.
 */
/**
 * Ogni combo CX con un lock chip non di metallo si registra sotto il lock chip generico «Normal»
 * (src/lib/lock-chip.ts): cambiano lockChip, id e nome mostrato, e dedupById unisce poi le combo che
 * diventano uguali (DranDelta PH e PegasusDelta PH sono la stessa combo). Copre le combo arrivate da
 * ogni fonte, anche quelle scritte da /mine-reddit e dagli altri merge, che non passano da cx-resolve.
 * Se parts.json non ha il lock chip «Normal» non tocca niente.
 */
function normalizeLockChips(db: CombosDatabase): number {
  const parts = JSON.parse(readFileSync(partsPath, 'utf8'));
  const lockChips: Array<{ id: string; name: string; metal?: boolean }> = parts.lockChips ?? [];
  const generic = lockChips.find((l) => l.id === GENERIC_LOCK_CHIP);
  if (!generic) return 0;
  const metal = metalLockChipIds(lockChips);
  const nameOf = new Map(lockChips.map((l) => [l.id, l.name]));
  let n = 0;
  for (const c of db.combos) {
    if (c.line !== 'cx' || !c.lockChip) continue;
    const target = canonicalLockChip(c.lockChip, metal);
    if (target === c.lockChip) continue;
    const prefix = `${c.lockChip}-`;
    if (!c.id.startsWith(prefix)) throw new Error(`score-combos: l'id ${c.id} non comincia col lock chip ${c.lockChip}`);
    const oldName = nameOf.get(c.lockChip);
    c.id = `${target}-${c.id.slice(prefix.length)}`;
    if (oldName && c.displayName.startsWith(`${oldName} `)) c.displayName = `${generic.name} ${c.displayName.slice(oldName.length + 1)}`;
    c.lockChip = target;
    n++;
  }
  return n;
}

function dedupById(db: CombosDatabase): string[] {
  const first = new Map<string, Combo>();
  const merged: string[] = [];
  const out: Combo[] = [];
  for (const c of db.combos) {
    const keep = first.get(c.id);
    if (!keep) { first.set(c.id, c); out.push(c); continue; }
    if (!merged.includes(c.id)) merged.push(c.id);
    const a = keep.evidence ?? { placements: [], usage: [], mentions: [] };
    const b = c.evidence ?? { placements: [], usage: [], mentions: [] };
    keep.evidence = {
      placements: dedupPlacements([...(a.placements ?? []), ...(b.placements ?? [])]),
      usage: mergeUsageHistory(a.usage ?? [], b.usage ?? []),
      mentions: dedupMentions([...(a.mentions ?? []), ...(b.mentions ?? [])]),
    };
    const srcKeys = new Set((keep.sources ?? []).map((s) => `${s.name}|${s.url}`));
    for (const s of c.sources ?? []) {
      if (!srcKeys.has(`${s.name}|${s.url}`)) { keep.sources = [...(keep.sources ?? []), s]; srcKeys.add(`${s.name}|${s.url}`); }
    }
    keep.tags = [...new Set([...(keep.tags ?? []), ...(c.tags ?? [])])];
    if (!keep.notes && c.notes) keep.notes = c.notes;
    if (c.dateAdded < keep.dateAdded) keep.dateAdded = c.dateAdded;
  }
  db.combos = out;
  return merged;
}

function dedupMentions(ms: MentionEvidence[]): MentionEvidence[] {
  const seen = new Set<string>();
  const out: MentionEvidence[] = [];
  for (const m of ms) { if (seen.has(m.source)) continue; seen.add(m.source); out.push(m); }
  return out;
}

const USAGE_HISTORY_MAX = 12;   // snapshot usage conservati per il trend

// Accumula lo storico degli snapshot usage: dedup per (source|date|window), ordinati per data,
// tenuti gli ultimi N. Serve al trend del meta-share (lo scoring usa solo il più recente).
function mergeUsageHistory(prev: UsageEvidence[], fresh: UsageEvidence[]): UsageEvidence[] {
  const seen = new Set<string>();
  const out: UsageEvidence[] = [];
  for (const u of [...prev, ...fresh]) {
    const key = `${u.source}|${u.date}|${u.window}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(u);
  }
  out.sort((a, b) => a.date.localeCompare(b.date));
  return out.slice(-USAGE_HISTORY_MAX);
}

// Normalizza il nome evento per il confronto cross-fonte: minuscole, via parentetiche
// ("(June 13th)"), ordinali di data, punteggiatura → spazio. Così "Untouchables Locals (June 13th)"
// (MetaBeys) e "Untouchables Locals June 13th" (titolo thread WBO) collassano sulla stessa chiave.
const normName = (s: string) => (s ?? '')
  .toLowerCase()
  .replace(/\([^)]*\)/g, ' ')
  .replace(/\b\d{1,2}(st|nd|rd|th)\b/g, ' ')
  .replace(/[^a-z0-9]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

// Deduplica i placement per evento fisico: MetaBeys e WBO assegnano eventId diversi allo stesso
// torneo, quindi la chiave è (data, posizione, nome evento normalizzato). MetaBeys, passato per
// primo, vince (porta deckScore/topCutSize).
// Limite residuo (documentato): non esiste un id-evento condiviso tra le due fonti, quindi il merge
// cross-fonte si appoggia al nome. Con l'estrazione corretta del nome evento WBO (non più lo
// username del poster) e questa normalizzazione i casi comuni si uniscono; nomi del tutto diversi
// tra le fonti restano doppi (caso raro, impatto bounded per la saturazione del pilastro).
function dedupPlacements(ps: PlacementEvidence[]): PlacementEvidence[] {
  const seen = new Set<string>();
  const out: PlacementEvidence[] = [];
  for (const p of ps) {
    const key = `${p.date}|${p.placement}|${normName(p.eventName)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

function sourcesFromEvidence(ev: ComboEvidence) {
  const out: { name: string; url: string; weight: number; date: string }[] = [];
  const seen = new Set<string>();
  const push = (name: string, url: string, weight: number, date: string) => {
    if (seen.has(name)) return; seen.add(name); out.push({ name, url, weight, date });
  };
  for (const u of ev.usage) push('MetaBeys Leaderboard', 'https://www.metabeys.com/leaderboard', 1, u.date);
  for (const p of ev.placements) {
    const isWbo = p.source === 'wbo-winning-combos';
    push(
      `${isWbo ? 'WBO' : 'MetaBeys'} — ${p.eventName}`,
      p.url ?? (isWbo ? 'https://worldbeyblade.org/' : 'https://www.metabeys.com'),
      isWbo ? 0.95 : 1,
      p.date,
    );
  }
  return out.slice(0, 12);
}

main();
