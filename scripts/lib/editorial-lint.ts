/**
 * editorial-lint.ts — Controlli meccanici sulle pagine parte scritte dagli agenti.
 * Le regole di testo (frasi e pattern vietati) vivono in editorial-blacklist.json, unica fonte:
 * lo stesso file viene dato agli agenti che scrivono. Funzioni pure sul testo: nessuna rete.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { fillTopCombo } from '../../src/lib/top-combo';
import { splitFrontmatter, wordCount, shingles, jaccard, type Db, type Page, type MasterPart } from './editorial-data';

export type Level = 'error' | 'warn';
export interface Issue { file: string; line: number; level: Level; rule: string; message: string }
export interface LintFile { name: string; path: string; raw: string }
export interface OtherPage { name: string; body: string }
export interface LintCtx { db: Db; pages: Page[]; others: OtherPage[] }

interface Blacklist { phrases: string[]; patterns: { id: string; regex: string; flags: string; why: string }[] }
export const BLACKLIST_PATH = join(import.meta.dirname, 'editorial-blacklist.json');
export const loadBlacklist = (): Blacklist => JSON.parse(readFileSync(BLACKLIST_PATH, 'utf8'));

const MONTHS = 'january|february|march|april|may|june|july|august|september|october|november|december';
const WORD_UNITS = 'placements?|placing|top[- ]cuts?|wins?|events?|tournaments?|podiums?|points?';
const NUM = String.raw`(?<![\w.#-])\d[\d,]*(?:\.\d+)?(?![\w-])`;
const AGING_UNIT_RE = new RegExp(`${NUM}(?:(?:\\s+[A-Za-z'-]+){0,3}?\\s+(?:${WORD_UNITS})\\b|\\s*%|(?:\\s+[A-Za-z'-]+){0,3}?\\s+percent\\b)`, 'gi');
const AGING_PREFIX: { re: RegExp; what: string }[] = [
  { re: /\b(?:score of|scored)\s+\d/gi, what: 'score' },
  { re: /\brank(?:ed)?\s+#/gi, what: 'posizione in classifica' },
  { re: /(?<![\w&])#\d/g, what: 'posizione in classifica (#N)' },
  { re: new RegExp(`\\bas of (?:${MONTHS}|\\d{4})`, 'gi'), what: '«as of ...»' },
  { re: /\bthis month\b/gi, what: '«this month»' },
  { re: /\blast month\b/gi, what: '«last month»' },
  { re: /\bcurrently ranked\b/gi, what: '«currently ranked»' },
  { re: /\bright now\b/gi, what: '«right now»' },
  { re: /\bso far\b/gi, what: '«so far»' },
  { re: /\b(?:updated|recalculated|refreshed) (?:every day|daily)\b/gi, what: 'frequenza di aggiornamento delle tabelle' },
  { re: /\b(?:on|in) this (?:site|page) yet\b/gi, what: '«... yet»' },
];

const STATIC_ROUTES = new Set(['/', '/about/', '/parts/', '/combos/', '/buy/', '/meta/', '/guides/', '/privacy/']);
const CONTENT_URL_RE = /^\/(parts|combos|buy|meta)\/([^/]+)\/$/;

const norm = (s: string) => s.replace(/[‘’]/g, "'");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Riga ripulita per le regole di testo: via commenti HTML, destinazioni dei link e tag (restano le etichette). */
function cleanLine(l: string): string {
  return norm(l).replace(/<!--.*?-->/g, ' ').replace(/\]\([^)]*\)/g, ']').replace(/<\/?[A-Za-z][^>]*>/g, ' ');
}

interface Block { start: number; lines: string[]; text: string }
function blocks(lines: string[]): Block[] {
  const out: Block[] = [];
  let cur: Block | null = null;
  lines.forEach((l, i) => {
    if (!l.trim()) { cur = null; return; }
    if (!cur) { cur = { start: i, lines: [], text: '' }; out.push(cur); }
    cur.lines.push(l);
    cur.text = cur.lines.join(' ');
  });
  return out;
}
const isProse = (b: Block) => !/^(#|[-*+]\s|\d+[.)]\s|\||<|>|```|import\s|export\s)/.test(b.lines[0].trim());

const slotPartIds = (db: Db) => new Set(db.parts.keys());

/**
 * Nomi propri degli eventi presenti nei dati (combos.json, evidence.placements[].eventName), dal più lungo.
 * Nel testo vanno scritti come nei dati, quindi le regole sul testo non devono leggerli: un «#3», un «1 Year
 * Anniversary Event» o un «INAZUMA!» dentro il nome di un torneo non sono né una posizione in classifica, né un
 * numero che invecchia, né un punto esclamativo dell'autore. Prima delle regole il nome viene sostituito.
 */
function eventNames(db: Db): string[] {
  const k = 'lint:eventNames';
  if (!db.cache.has(k)) {
    const set = new Set<string>();
    for (const c of db.combos) for (const pl of c.evidence?.placements ?? []) {
      const n = norm(pl.eventName ?? '').trim();
      if (n.length >= 6) set.add(n);
    }
    db.cache.set(k, [...set].sort((a, b) => b.length - a.length));
  }
  return db.cache.get(k) as string[];
}
function maskEvents(line: string, names: string[]): string {
  if (!/[#!\d]/.test(line)) return line;
  let out = line;
  for (const n of names) if (out.includes(n)) out = out.split(n).join('Eventname');
  return out;
}

export function lintFile(f: LintFile, ctx: LintCtx, batch: LintFile[], bl: Blacklist = loadBlacklist()): Issue[] {
  const issues: Issue[] = [];
  const add = (line: number, level: Level, rule: string, message: string) => issues.push({ file: f.path, line, level, rule, message });
  const { fm, body, bodyStartLine } = splitFrontmatter(f.raw);
  const name = f.name.replace(/\.mdx$/, '');
  const part: MasterPart | undefined = ctx.db.parts.get(String(fm.partId ?? ''));

  // ---------- Frontmatter ----------
  if (fm.draft !== false) add(1, 'error', 'fm-draft', 'draft deve essere false');
  if (!part) add(1, 'error', 'fm-partid', `partId "${fm.partId ?? ''}" non esiste in parts-master.json`);
  if (fm.partId !== name) add(1, 'error', 'fm-partid-file', `partId "${fm.partId ?? ''}" non coincide col nome del file "${name}"`);
  if (part && fm.category !== part.category) add(1, 'error', 'fm-category', `category "${fm.category ?? ''}" non coincide col master ("${part.category}")`);
  if (part && (part.category === 'blade' || part.category === 'mainBlade')) {
    const title = String(fm.title ?? '');
    const want = `Best ${part.names.tt} Combos`;
    if (!title.startsWith(want)) add(1, 'error', 'fm-title-start', `title deve cominciare con "${want}"`);
    if (title.length < 50 || title.length > 60) add(1, 'error', 'fm-title-length', `title lungo ${title.length} caratteri, ammessi 50-60`);
    const desc = fillTopCombo(String(fm.description ?? ''), ctx.db.combos, part.category, String(fm.partId));
    if (desc.length < 120 || desc.length > 155) add(1, 'error', 'fm-description-length', `description lunga ${desc.length} caratteri, ammessi 120-155`);
    const hb = part.names.hasbro;
    if (hb && hb !== part.names.tt && !desc.includes(hb)) add(1, 'error', 'fm-description-hasbro', `description deve contenere il nome Hasbro "${hb}"`);
  }

  // ---------- Body, riga per riga ----------
  const lines = body.split(/\r?\n/);
  const ln = (i: number) => bodyStartLine + i;
  const fence: boolean[] = [];
  let inFence = false;
  lines.forEach((l, i) => { if (/^\s*```/.test(l)) { inFence = !inFence; fence[i] = true; } else fence[i] = inFence; });

  const phraseRes = bl.phrases.map((p) => ({ p, re: new RegExp(`(?<![\\w])${esc(norm(p).toLowerCase())}(?![\\w])`, 'g') }));
  const patterns = bl.patterns.map((p) => ({ ...p, re: new RegExp(p.regex, p.flags.replace(/g/g, '')) }));
  const stats = new Set<number>();
  for (const s of [part?.stats, part?.statsAlt?.stats]) if (s) { stats.add(s.atk); stats.add(s.def); stats.add(s.sta); }

  const events = eventNames(ctx.db);
  let h2 = '';
  let h2Count = 0;
  const internal: { text: string; url: string; line: number }[] = [];
  let amazonTags = 0;

  lines.forEach((raw, i) => {
    if (fence[i]) return;
    const c = maskEvents(cleanLine(raw), events);
    const lower = c.toLowerCase();
    const L = ln(i);
    if (/^# /.test(raw)) add(L, 'error', 'h1', 'il body non deve contenere un H1 (lo renderizza il layout)');
    if (/^## /.test(raw)) { h2Count++; h2 = raw.slice(3).trim(); }

    for (const { p, re } of phraseRes) {
      re.lastIndex = 0;
      if (re.test(lower)) add(L, 'error', 'phrase', `frase vietata: "${p}"`);
    }
    for (const p of patterns) {
      if (p.id === 'closing-recap') continue;
      if (p.re.test(c)) add(L, 'error', p.id, p.why);
    }
    if (/\p{Extended_Pictographic}/u.test(c.replace(/[©®™]/g, ''))) add(L, 'error', 'emoji', 'emoji nel testo');

    // Numeri che invecchiano
    for (const m of c.matchAll(AGING_UNIT_RE)) {
      const num = parseFloat(m[0].match(/\d[\d,]*(?:\.\d+)?/)![0].replace(/,/g, ''));
      if (/^\d{4}$/.test(m[0].match(/\d[\d,]*/)![0]) && num >= 1900 && num <= 2100) continue;
      const between = m[0].replace(/^\S+\s*/, '').trim().split(/\s+/)[0] ?? '';
      if (/^(attack|defense|defence|stamina)$/i.test(between) && stats.has(num)) continue;
      add(L, 'error', 'aging-number', `numero che invecchia: "${m[0].trim()}"`);
    }
    for (const { re, what } of AGING_PREFIX) for (const m of c.matchAll(re)) {
      // «#N» dopo una parola con l'iniziale maiuscola fa parte del nome proprio di un evento
      // («Neophoenix @ QACL #3», «Game Night #60»): non è una posizione in classifica.
      // Vale anche quando fra il nome e «#N» c'è un numero («LGHS Ranked Season 2 #9»).
      if (m[0].startsWith('#') && /(?:^|\s)[A-Z]\S*(?:\s+\d+)?\s+$/.test(c.slice(0, m.index))) continue;
      add(L, 'error', 'aging-number', `numero o riferimento temporale che invecchia (${what}): "${m[0].trim()}"`);
    }

    // Domanda retorica: riga di prosa che finisce con ?, fuori da «Quick answers»
    if (/\?\s*$/.test(c) && !/^(#|[-*+]\s|\d+[.)]\s|\||<|>)/.test(raw.trim()) && !/quick answers/i.test(h2)) {
      add(L, 'warn', 'rhetorical-question', 'riga di prosa che finisce con "?" fuori da "## Quick answers"');
    }

    // Link
    for (const m of raw.matchAll(/\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      const url = m[2];
      if (url.startsWith('/') && !url.startsWith('//')) internal.push({ text: m[1].replace(/[*_`]/g, '').trim(), url, line: L });
    }
    for (const m of raw.matchAll(/https?:\/\/[^\s)"'<>\]]+/g)) {
      if (/amazon\.|amzn\./i.test(m[0])) add(L, 'error', 'amazon-url', `URL Amazon scritto a mano: "${m[0]}"; usare <AmazonLink part="...">`);
      else add(L, 'error', 'external-link', `link esterno: "${m[0]}"`);
    }
    for (const m of raw.matchAll(/<AmazonLink\b([^>]*)>/g)) {
      amazonTags++;
      const a = m[1].match(/\bpart\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*["']([^"']*)["']\s*\})/);
      const id = a ? (a[1] ?? a[2] ?? a[3]) : null;
      if (!id) add(L, 'error', 'amazon-part', '<AmazonLink> senza attributo part');
      else if (!slotPartIds(ctx.db).has(id)) add(L, 'error', 'amazon-part', `<AmazonLink part="${id}">: id non presente nel master`);
    }
  });
  if (amazonTags > 2) add(bodyStartLine, 'error', 'amazon-count', `${amazonTags} tag <AmazonLink> nel body, massimo 2`);

  // ---------- Body, struttura ----------
  const words = wordCount(body);
  if (words < 380 || words > 750) add(bodyStartLine, 'error', 'word-count', `${words} parole, ammesse 380-750`);
  if (h2Count < 3) add(bodyStartLine, 'error', 'h2-count', `${h2Count} titoli ##, ne servono almeno 3`);

  const bl2 = blocks(lines.map((l, i) => (fence[i] ? '' : l)));
  const prose = bl2.filter(isProse);
  const first = prose[0];
  if (part && first && !norm(first.text).toLowerCase().includes((part.names.tt ?? '').toLowerCase())) {
    add(ln(first.start), 'warn', 'part-name-first-paragraph', `il nome "${part.names.tt}" non compare nel primo paragrafo`);
  }
  const lastBlock = bl2[bl2.length - 1];
  const closing = patterns.find((p) => p.id === 'closing-recap');
  if (closing && lastBlock && isProse(lastBlock) && closing.re.test(lastBlock.text.trim())) {
    add(ln(lastBlock.start), 'error', 'closing-recap', closing.why);
  }

  // Link interni
  const valid = new Set<string>(ctx.pages.map((p) => p.url));
  for (const b of batch) valid.add(`/parts/${b.name.replace(/\.mdx$/, '')}/`);
  if (internal.length < 3) add(bodyStartLine, 'error', 'internal-links', `${internal.length} link interni, ne servono almeno 3`);
  const seen = new Map<string, number>();
  for (const l of internal) {
    const path = l.url.replace(/[?#].*$/, '');
    const withSlash = path.endsWith('/') ? path : path + '/';
    if (CONTENT_URL_RE.test(withSlash)) {
      if (!valid.has(withSlash)) add(l.line, 'error', 'internal-link-missing', `link verso una pagina che non esiste: ${l.url}`);
    } else if (!STATIC_ROUTES.has(withSlash)) add(l.line, 'error', 'internal-link-missing', `link interno verso un percorso sconosciuto: ${l.url}`);
    const k = l.text.toLowerCase();
    if (seen.has(k)) add(l.line, 'error', 'anchor-duplicate', `anchor text "${l.text}" già usato alla riga ${seen.get(k)}`);
    else seen.set(k, l.line);
  }

  // ---------- Somiglianza ----------
  const sh = shingles(body.trim());
  const myIdx = batch.findIndex((b) => b.name === f.name);
  const peers: { name: string; body: string }[] = [
    ...ctx.others.filter((o) => o.name !== f.name),
    ...batch.filter((b, j) => b.name !== f.name && j < myIdx).map((b) => ({ name: b.name, body: splitFrontmatter(b.raw).body })),
  ];
  for (const o of peers) {
    const sim = jaccard(sh, shingles(o.body.trim()));
    if (sim >= 0.35) add(bodyStartLine, 'error', 'similarity', `somiglianza ${sim.toFixed(2)} con ${o.name} (soglia 0.35)`);
  }
  const seq = h2Sequence(body, part, name);
  if (seq.length >= 2) {
    for (const o of peers) {
      const os = h2Sequence(o.body, ctx.db.parts.get(o.name.replace(/\.mdx$/, '')), o.name.replace(/\.mdx$/, ''));
      if (os.length === seq.length && os.every((x, k) => x === seq[k])) add(bodyStartLine, 'warn', 'h2-sequence', `stessa sequenza di titoli ## di ${o.name}`);
    }
  }
  return issues;
}

/** Titoli ## in minuscolo, senza il nome della parte. */
export function h2Sequence(body: string, part: MasterPart | undefined, id: string): string[] {
  const names = [part?.names.tt, part?.names.hasbro, id.replace(/-/g, ' ')].filter((n): n is string => !!n);
  const inFence = { v: false };
  const out: string[] = [];
  for (const l of body.split(/\r?\n/)) {
    if (/^\s*```/.test(l)) inFence.v = !inFence.v;
    if (inFence.v || !/^## /.test(l)) continue;
    let t = norm(l.slice(3)).toLowerCase();
    for (const n of names) t = t.split(norm(n).toLowerCase()).join(' ');
    out.push(t.replace(/\s+/g, ' ').trim());
  }
  return out;
}

export function lintFiles(files: LintFile[], ctx: LintCtx): Issue[] {
  const bl = loadBlacklist();
  return files.flatMap((f) => lintFile(f, ctx, files, bl));
}

export const formatIssue = (i: Issue) => `${i.file}:${i.line}  ${i.level === 'error' ? 'ERRORE' : 'avviso'}  ${i.rule}  ${i.message}`;
