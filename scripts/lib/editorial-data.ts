/**
 * editorial-data.ts — Caricamento dati e calcoli condivisi dagli script del workflow editoriale
 * (editorial-coverage, editorial-dossier, editorial-lint). Funzioni su dati gia' in memoria dove
 * possibile, cosi' i test le provano senza rete.
 *
 * Statistiche: stesse funzioni della home e dei caroselli (src/lib/top-cut.ts, finestre di
 * src/lib/scoring.ts), data di riferimento = windowsRef di combos.json come scripts/ig-generate.ts.
 */
import { readFileSync, readdirSync, existsSync } from 'fs';
import { join, extname } from 'path';
import { bladeStats, bladeOf, comboStats, partStats, isoDate, daysBefore, type TopCutCombo, type ComboStat, type PartStat } from '../../src/lib/top-cut';
import { WINDOW_DAYS, windowCutoff } from '../../src/lib/scoring';

export const ROOT = join(import.meta.dirname, '..', '..');
export const OUT_DIR = join(ROOT, 'tmp', 'editorial');

// ---------- Tipi ----------
export interface MasterPart {
  id: string;
  category: string;
  line?: string;
  type?: string;
  names: { tt: string | null; hasbro: string | null; ja?: string | null; romaji?: string | null };
  aliases?: { value: string; lang?: string; kind?: string }[];
  firstReleaseSet?: string | null;
  products?: string[];
  stats?: { atk: number; def: number; sta: number };
  statsAlt?: { kind: string; stats: { atk: number; def: number; sta: number }; labels?: Record<string, string> | string[] };
  shortName?: string;
}
export interface Placement { date?: string; placement?: number; eventName?: string; players?: number; topCutSize?: number; url?: string }
export interface Combo extends TopCutCombo {
  displayName: string;
  evidence?: { placements?: Placement[] };
}
export interface Bey {
  id: string;
  page?: { title?: string; url?: string };
  codes: { tt: string | null; hasbro: string | null };
  codesAnnunciati?: { tt?: string[]; hasbro?: string[] };
  names: { tt: string | null; hasbro: string | null; ja?: string | null };
  system?: string | null;
  beyType?: string | null;
  spinDirection?: string | null;
  series?: string | null;
  parts: Record<string, string | null>;
  release?: Record<string, string | null>;
  releases?: { manufacturer: string; code: string; variant: string | null; tipo: string | null; nota: string | null; dentro: string | null }[];
}
export interface Contenitore {
  id: string;
  kind?: string;
  codes: { tt: string | null; hasbro: string | null };
  names: { tt: string | null; hasbro: string | null };
  productType?: string | null;
  release?: Record<string, string | null>;
  contenuto?: { titolo: string }[];
}

export interface Db {
  combos: Combo[];
  ref: Date;
  refIso: string;
  parts: Map<string, MasterPart>;
  master: Record<string, MasterPart[]>;
  beys: Bey[];
  contenitori: Contenitore[];
  beysByPart: Map<string, Bey[]>;
  combosByBlade: Map<string, Combo[]>;
  cache: Map<string, unknown>;
}

const readJ = (...p: string[]) => JSON.parse(readFileSync(join(ROOT, ...p), 'utf8'));

export const CATEGORY_KEY: Record<string, string> = {
  blade: 'blades', lockChip: 'lockChips', mainBlade: 'mainBlades', assistBlade: 'assistBlades',
  overBlade: 'overBlades', ratchet: 'ratchets', bit: 'bits',
};

export function loadDb(): Db {
  const cdb = readJ('data', 'combos.json') as { lastUpdated?: string; windowsRef?: string; combos: Combo[] };
  const master = readJ('data', 'parts-master.json') as Record<string, any>;
  const wiki = readJ('data', 'products-wiki.json') as { beys: Bey[]; contenitori: Contenitore[] };
  const ref = new Date(cdb.windowsRef ?? cdb.lastUpdated ?? Date.now());
  const parts = new Map<string, MasterPart>();
  const masterByKey: Record<string, MasterPart[]> = {};
  for (const key of Object.values(CATEGORY_KEY)) {
    masterByKey[key] = master[key] ?? [];
    for (const p of master[key] ?? []) parts.set(p.id, p as MasterPart);
  }
  const beysByPart = new Map<string, Bey[]>();
  for (const b of wiki.beys) {
    for (const v of new Set(Object.values(b.parts ?? {}))) {
      if (!v) continue;
      beysByPart.set(v, [...(beysByPart.get(v) ?? []), b]);
    }
  }
  const combosByBlade = new Map<string, Combo[]>();
  for (const c of cdb.combos) {
    const b = bladeOf(c);
    if (!b) continue;
    combosByBlade.set(b, [...(combosByBlade.get(b) ?? []), c]);
  }
  return {
    combos: cdb.combos, ref, refIso: isoDate(ref), parts, master: masterByKey,
    beys: wiki.beys, contenitori: wiki.contenitori ?? [], beysByPart, combosByBlade, cache: new Map(),
  };
}

export const nameTT = (db: Db, id: string) => db.parts.get(id)?.names.tt ?? id;

// ---------- Finestre e aggregati ----------
export const WINDOWS = [365, 90, 30] as const;
export type Win = 365 | 90 | 30 | 180;
export function windowRange(db: Db, days: Win): { from: string; to: string } {
  return { from: windowCutoff(db.ref, days), to: isoDate(db.ref) };
}

export interface Agg { topCut: number; wins: number; events: number; position: number | null; share: number; combos: ComboStat<Combo>[] }
const EMPTY: Agg = { topCut: 0, wins: 0, events: 0, position: null, share: 0, combos: [] };

/** Aggregati per lama su una finestra, in cache sul db: posizione, quota, piazzamenti, vittorie, eventi distinti. */
export function bladeAgg(db: Db, days: Win): Map<string, Agg> {
  const key = `blade:${days}`;
  const hit = db.cache.get(key) as Map<string, Agg> | undefined;
  if (hit) return hit;
  const { from, to } = windowRange(db, days);
  const out = new Map<string, Agg>();
  bladeStats(db.combos, from, to).forEach((b, i) => {
    const ev = new Set<string>();
    let wins = 0;
    for (const s of b.combos) {
      wins += s.wins;
      for (const p of s.combo.evidence?.placements ?? []) {
        if (p.date && p.date >= from && p.date <= to) ev.add(`${p.eventName ?? ''}|${p.date}`);
      }
    }
    out.set(b.blade, { topCut: b.topCut, wins, events: ev.size, position: i + 1, share: b.share, combos: b.combos as ComboStat<Combo>[] });
  });
  db.cache.set(key, out);
  return out;
}

/** Aggregati per ratchet o bit su una finestra. */
export function partAgg(db: Db, category: 'ratchet' | 'bit', days: Win): Map<string, Agg> {
  const key = `${category}:${days}`;
  const hit = db.cache.get(key) as Map<string, Agg> | undefined;
  if (hit) return hit;
  const { from, to } = windowRange(db, days);
  const evs = new Map<string, Set<string>>();
  for (const c of db.combos) {
    if (!bladeOf(c)) continue;
    const id = c[category];
    if (!id) continue;
    for (const p of c.evidence?.placements ?? []) {
      if (p.date && p.date >= from && p.date <= to) {
        if (!evs.has(id)) evs.set(id, new Set());
        evs.get(id)!.add(`${p.eventName ?? ''}|${p.date}`);
      }
    }
  }
  const out = new Map<string, Agg>();
  partStats(db.combos, category, from, to).forEach((s: PartStat, i) => {
    out.set(s.part, { topCut: s.topCut, wins: s.wins, events: evs.get(s.part)?.size ?? 0, position: i + 1, share: s.share, combos: [] });
  });
  db.cache.set(key, out);
  return out;
}

export const aggOf = (m: Map<string, Agg>, id: string): Agg => m.get(id) ?? EMPTY;

/** Combo che montano la parte (qualsiasi slot), per ratchet e bit il solo slot corrispondente. */
export function combosWithPart(db: Db, part: MasterPart): Combo[] {
  const slotOf: Record<string, keyof Combo> = {
    blade: 'blade', mainBlade: 'mainBlade', lockChip: 'lockChip', assistBlade: 'assistBlade',
    overBlade: 'overBlade', ratchet: 'ratchet', bit: 'bit',
  };
  const slot = slotOf[part.category];
  if (part.category === 'blade' || part.category === 'mainBlade') return db.combosByBlade.get(part.id) ?? [];
  return db.combos.filter((c) => (c as any)[slot] === part.id);
}

/** Prima data di piazzamento registrata per le combo date (ISO) o null. */
export function firstPlacement(combos: Combo[]): string | null {
  let first: string | null = null;
  for (const c of combos) for (const p of c.evidence?.placements ?? []) if (p.date && (!first || p.date < first)) first = p.date;
  return first;
}

/** Tutte le lame del master (Blade BX/UX e Main Blade CX): cio' che restituisce bladeOf. */
export function allBlades(db: Db): MasterPart[] {
  return [...db.master.blades, ...db.master.mainBlades];
}

// ---------- Uscite (products-wiki) ----------
/** Prima uscita (data piu' vecchia fra i mercati di tutti i bey che contengono la parte) o null. */
export function firstReleaseDate(db: Db, partId: string): string | null {
  let first: string | null = null;
  for (const b of db.beysByPart.get(partId) ?? []) {
    for (const d of Object.values(b.release ?? {})) if (d && (!first || d < first)) first = d;
  }
  return first;
}

export interface ReleaseFlags { recent: boolean; announced: boolean }
/** recent = prima uscita negli ultimi 150 giorni e non nel futuro; announced = prima uscita nel futuro. */
export function releaseFlags(db: Db, first: string | null): ReleaseFlags {
  if (!first) return { recent: false, announced: false };
  const ref = db.refIso;
  return { recent: first >= daysBefore(db.ref, 150) && first <= ref, announced: first > ref };
}

// ---------- Pagine editoriali ----------
export interface Page {
  collection: string;
  file: string;
  id: string;
  url: string;
  title: string;
  draft: boolean;
  fm: Record<string, any>;
  body: string;
}
const KEY: Record<string, string> = { parts: 'partId', combos: 'comboId', 'buying-guides': 'setCode', 'meta-reports': 'month' };
const URL_OF: Record<string, (id: string) => string> = {
  parts: (id) => `/parts/${id}/`, combos: (id) => `/combos/${id}/`,
  'buying-guides': (id) => `/buy/${id}/`, 'meta-reports': (id) => `/meta/${id}/`,
};
export const COLLECTIONS = Object.keys(KEY);

function unquote(s: string): any {
  const t = s.trim();
  if (/^".*"$/.test(t) || /^'.*'$/.test(t)) return t.slice(1, -1);
  if (t === 'true') return true;
  if (t === 'false') return false;
  return t;
}

/** Frontmatter minimale come scripts/test-content.ts; il body resta com'e' (nessun trim) e si riporta la riga di partenza. */
export function splitFrontmatter(raw: string): { fm: Record<string, any>; body: string; bodyStartLine: number } {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { fm: {}, body: raw, bodyStartLine: 1 };
  const [, yaml, body] = m;
  const fm: Record<string, any> = {};
  let currentKey: string | null = null;
  for (const lineRaw of yaml.split(/\r?\n/)) {
    const line = lineRaw.trimEnd();
    if (!line.trim()) continue;
    const arrayItem = line.match(/^\s*-\s*(.*)$/);
    if (arrayItem && currentKey) {
      fm[currentKey] = fm[currentKey] ?? [];
      fm[currentKey].push(unquote(arrayItem[1]));
      continue;
    }
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (!kv) continue;
    const [, key, valueRaw] = kv;
    currentKey = key;
    if (valueRaw === '' || valueRaw === '[]') { fm[key] = valueRaw === '[]' ? [] : undefined; continue; }
    const arrInline = valueRaw.match(/^\[(.*)\]$/);
    if (arrInline) { fm[key] = arrInline[1].split(',').map((s) => unquote(s.trim())).filter(Boolean); continue; }
    fm[key] = unquote(valueRaw);
  }
  const bodyStartLine = raw.slice(0, raw.length - body.length).split(/\r?\n/).length;
  return { fm, body, bodyStartLine };
}

export function loadPages(includeDraft = false): Page[] {
  const out: Page[] = [];
  for (const collection of COLLECTIONS) {
    const dir = join(ROOT, 'src', 'content', collection);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir)) {
      if (extname(file) !== '.mdx') continue;
      const { fm, body } = splitFrontmatter(readFileSync(join(dir, file), 'utf8'));
      const id = String(fm[KEY[collection]] ?? '');
      if (!id) continue;
      const draft = fm.draft !== false;
      if (draft && !includeDraft) continue;
      out.push({ collection, file, id, url: URL_OF[collection](id), title: String(fm.title ?? ''), draft, fm, body });
    }
  }
  return out;
}

/** Parole del body come scripts/test-content.ts. */
export const wordCount = (body: string) => body.trim().split(/\s+/).filter(Boolean).length;

/** Shingle e Jaccard identici a scripts/test-content.ts (sezione 3). */
export function shingles(text: string, n = 8): Set<string> {
  const words = text.toLowerCase().replace(/[^\w\s]/g, '').split(/\s+/).filter(Boolean);
  const s = new Set<string>();
  for (let i = 0; i + n <= words.length; i++) s.add(words.slice(i, i + n).join(' '));
  return s;
}
export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

export { WINDOW_DAYS, comboStats, isoDate, daysBefore };
