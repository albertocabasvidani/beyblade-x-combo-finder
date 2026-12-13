/**
 * editorial-wiki.ts — Estratti dal wiki (Beyblade Fandom) per le schede del dossier editoriale.
 * Fonte esterna: il testo serve a capire la parte, va riformulato e mai copiato.
 *
 * Solo API MediaWiki (le pagine /wiki/ rispondono 403), una richiesta alla volta con pausa di 300 ms,
 * cache per pagina in tmp/editorial/wiki-cache/. Prefissi dei titoli come scripts/sync-part-images.ts.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { apiGet, sleep, sanitizeFilename } from './wiki';
import { parseInfobox, pulisciValore, sezione, campo } from './wiki-infobox';
import { OUT_DIR, type MasterPart } from './editorial-data';

export const WIKI_CACHE = join(OUT_DIR, 'wiki-cache');
const PAUSE_MS = 300;

/** Prefissi delle pagine wiki per categoria (stessi di sync-part-images.ts). */
export const WIKI_PREFIXES: Record<string, string[]> = {
  blade: ['Blade - ', 'Ratchet-Integrated Blade - '],
  lockChip: ['Lock Chip - '],
  // Sul wiki le Main Blade CX stanno quasi tutte sotto «Metal Blade - » (Delta, Rage, Blitz, Tread).
  mainBlade: ['Main Blade - ', 'Metal Blade - '],
  assistBlade: ['Assist Blade - '],
  overBlade: ['Over Blade - '],
  ratchet: ['Ratchet - '],
  bit: ['Bit - ', 'Ratchet-Integrated Bit - '],
};

interface CacheEntry { title: string; missing: boolean; resolvedTitle?: string; wikitext?: string }

/** Wikitext di un titolo (con cache). null se la pagina non esiste; solleva solo su errore di rete. */
export async function fetchPage(title: string, opts: { offline?: boolean } = {}): Promise<CacheEntry | null> {
  mkdirSync(WIKI_CACHE, { recursive: true });
  const file = join(WIKI_CACHE, sanitizeFilename(title) + '.json');
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as CacheEntry;
  if (opts.offline) return null;
  const j = await apiGet({ action: 'parse', page: title, prop: 'wikitext', redirects: '1' });
  await sleep(PAUSE_MS);
  const wt: unknown = j.parse?.wikitext?.['*'];
  const entry: CacheEntry = typeof wt === 'string'
    ? { title, missing: false, resolvedTitle: j.parse?.title, wikitext: wt }
    : { title, missing: true };
  writeFileSync(file, JSON.stringify(entry), 'utf8');
  return entry;
}

const titleCase = (id: string) => id.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

/** Titoli candidati della pagina di una parte: prefissi della categoria x (nome TT, nome Hasbro, id). */
export function candidateTitles(part: MasterPart): string[] {
  const names = [part.names.tt, part.names.hasbro, titleCase(part.id)].filter((n): n is string => !!n);
  // Forme senza spazi come le scrive il wiki («LusterDragoon»)
  const forms = [...names, ...names.map((n) => n.replace(/\s+/g, ''))];
  const out: string[] = [];
  for (const prefix of WIKI_PREFIXES[part.category] ?? []) for (const n of forms) out.push(prefix + n);
  return [...new Set(out)];
}

/** Classification dell'infobox attesa per categoria (verifica che la pagina sia davvero di quel tipo di parte). */
const CLASSIFICATION: Record<string, RegExp> = {
  blade: /^(ratchet-integrated )?blade$/i, mainBlade: /^(main|metal) blade$/i, lockChip: /^lock chip$/i,
  assistBlade: /^assist blade$/i, overBlade: /^over blade$/i, ratchet: /^ratchet$/i, bit: /^(ratchet-integrated )?bit$/i,
};
const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** true se l'infobox dichiara una Classification coerente con la categoria (o non ne dichiara nessuna). */
export function classificationOk(part: MasterPart, wikitext: string): boolean {
  const c = campo(parseInfobox(wikitext), 'Classification');
  if (!c) return true;
  return (CLASSIFICATION[part.category] ?? /./).test(cleanWikitext(pulisciValore(c)).trim());
}

export interface WikiPage { title: string; wikitext: string }
export interface WikiLookup {
  page: WikiPage | null;
  tried: string[];
  error?: string;
  /** Come e' stata trovata: titolo diretto, nome della parte base (V2), ricerca dell'API. */
  how?: 'titolo' | 'parte-base' | 'ricerca';
  note?: string;
}

/** Risultati di list=search per un testo (cache come le pagine). */
async function searchTitles(q: string, opts: { offline?: boolean }): Promise<string[]> {
  mkdirSync(WIKI_CACHE, { recursive: true });
  const file = join(WIKI_CACHE, '_search_' + sanitizeFilename(q) + '.json');
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as string[];
  if (opts.offline) return [];
  const j = await apiGet({ action: 'query', list: 'search', srsearch: q, srlimit: '10' });
  await sleep(PAUSE_MS);
  const titles = ((j.query?.search ?? []) as { title: string }[]).map((x) => x.title);
  writeFileSync(file, JSON.stringify(titles), 'utf8');
  return titles;
}

export async function findPartPage(part: MasterPart, opts: { offline?: boolean } = {}): Promise<WikiLookup> {
  const tried: string[] = [];
  const prefixes = WIKI_PREFIXES[part.category] ?? [];
  try {
    // 1. Titoli indovinati: prefisso x nome (TT, Hasbro, id, senza spazi)
    for (const t of candidateTitles(part)) {
      tried.push(t);
      const e = await fetchPage(t, opts);
      if (e && !e.missing && e.wikitext && classificationOk(part, e.wikitext)) return { page: { title: e.resolvedTitle ?? t, wikitext: e.wikitext }, tried, how: 'titolo' };
    }
    // 2. Versione («Knight Shield V2»): la pagina e' quella della parte base, se cita davvero la versione
    const names = [part.names.tt, part.names.hasbro].filter((n): n is string => !!n);
    for (const n of names) {
      const m = n.match(/^(.*\S)\s+(V\d+)$/i);
      if (!m) continue;
      for (const prefix of prefixes) for (const base of [m[1], m[1].replace(/\s+/g, '')]) {
        const t = prefix + base;
        if (tried.includes(t)) continue;
        tried.push(t);
        const e = await fetchPage(t, opts);
        if (e && !e.missing && e.wikitext && classificationOk(part, e.wikitext) && new RegExp(`\\b${m[2]}\\b`, 'i').test(e.wikitext)) {
          return { page: { title: e.resolvedTitle ?? t, wikitext: e.wikitext }, tried, how: 'parte-base', note: `pagina della parte base: la versione ${m[2]} è citata lì, non ha una pagina propria` };
        }
      }
    }
    // 3. Ricerca dell'API: accetta solo un titolo col prefisso della categoria il cui nome coincide
    // (senza spazi e maiuscole) con un nome della parte, e la cui infobox ha la Classification giusta.
    const want = new Set([...names, titleCase(part.id)].map(normName));
    for (const q of [...new Set([...names, titleCase(part.id)])]) {
      tried.push(`ricerca: ${q}`);
      for (const t of await searchTitles(q, opts)) {
        const pre = prefixes.find((p) => t.startsWith(p));
        if (!pre || !want.has(normName(t.slice(pre.length)))) continue;
        const e = await fetchPage(t, opts);
        if (e && !e.missing && e.wikitext && classificationOk(part, e.wikitext)) return { page: { title: e.resolvedTitle ?? t, wikitext: e.wikitext }, tried, how: 'ricerca' };
      }
    }
  } catch (err) {
    return { page: null, tried, error: String((err as Error).message ?? err) };
  }
  return { page: null, tried };
}

// ---------- Pulizia del wikitext ----------
/**
 * Taglia a un massimo di caratteri sull'ultimo punto fermo entro il tetto (mai a meta' frase).
 * Se nel tetto non c'e' nessun punto fermo oltre il primo terzo, ripiega sull'ultima parola.
 */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  let end = -1;
  for (const m of cut.matchAll(/[.!?](?=\s|$)/g)) end = m.index!;
  if (end >= max / 3) return cut.slice(0, end + 1).trimEnd();
  const sp = cut.lastIndexOf(' ');
  return cut.slice(0, sp > 0 ? sp : max).trimEnd() + ' [...]';
}

/** Wikitext -> testo semplice: via template, riferimenti, file, tabelle, link ridotti alla loro etichetta. */
export function cleanWikitext(wt: string): string {
  let s = wt.replace(/<!--[\s\S]*?-->/g, ' ');
  s = s.replace(/<ref[^>]*\/>/gi, ' ').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, ' ');
  s = s.replace(/<gallery[\s\S]*?<\/gallery>/gi, ' ');
  // Tabelle {| ... |}
  s = s.replace(/\{\|[\s\S]*?\|\}/g, ' ');
  // Template annidati: dal piu' interno, finche' ce ne sono
  for (let i = 0; i < 12 && /\{\{[^{}]*\}\}/.test(s); i++) s = s.replace(/\{\{[^{}]*\}\}/g, ' ');
  // File e immagini (la didascalia puo' contenere link)
  for (let i = 0; i < 3; i++) s = s.replace(/\[\[(?:File|Image):[^\[\]]*(?:\[\[[^\[\]]*\]\][^\[\]]*)*\]\]/gi, ' ');
  s = s.replace(/\[\[Category:[^\]]*\]\]/gi, ' ');
  s = s.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1');
  s = s.replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, '$1').replace(/\[https?:\/\/\S+\]/g, ' ');
  s = s.replace(/'''?/g, '');
  s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ');
  s = s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'");
  s = s.replace(/^=+\s*(.*?)\s*=+\s*$/gm, '$1:');
  s = s.replace(/^[*#:;]+\s*/gm, '- ');
  s = s.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').replace(/ ?\n ?/g, '\n');
  return s.trim();
}

const DESCRIPTIVE = ['Description', 'Overview', 'Design', 'Gimmick', 'Gimmicks', 'Appearance', 'Features', 'Characteristics', 'Performance', 'Usage', 'Strategy', 'Analysis'];

/** Campi dell'infobox come righe `campo: valore`, senza i campi di immagine. */
export function infoboxLines(wikitext: string): string[] {
  const box = parseInfobox(wikitext);
  if (!box) return [];
  const out: string[] = [];
  for (const [k, raw] of box.campi) {
    const nome = box.nomiOriginali.get(k) ?? k;
    if (/image|gallery|caption|file|^name/i.test(nome)) continue;
    const v = cleanWikitext(pulisciValore(raw)).replace(/\s*\n\s*/g, ' / ');
    if (!v) continue;
    out.push(`${nome}: ${truncate(v, 200)}`);
  }
  return out;
}

/** Introduzione + sezioni descrittive ripulite, fino a `max` caratteri. */
export function descriptiveText(wikitext: string, max: number): string {
  const parts: string[] = [];
  const lead = cleanWikitext(wikitext.split(/^==/m)[0] ?? '');
  if (lead) parts.push(lead);
  for (const name of DESCRIPTIVE) {
    const body = sezione(wikitext, name);
    if (!body) continue;
    const t = cleanWikitext(body);
    if (!t) continue;
    // Segnaposto del wiki («will be placed here», «Please be patient»): non e' un fatto sulla parte.
    if (/will be placed here|please be patient|under construction|drafting has been completed/i.test(t)) { parts.push(`[${name}] (segnaposto sul wiki, nessun testo)`); continue; }
    parts.push(`[${name}] ${t}`);
  }
  return truncate(parts.join('\n'), max);
}
