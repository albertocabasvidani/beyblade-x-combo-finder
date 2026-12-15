/**
 * editorial-dossier.ts — Costruisce la scheda di fatti (Markdown) per chi scrive la pagina di una parte.
 * Ogni sezione dichiara in intestazione da quale file e campo vengono i dati.
 * La scheda e' l'unica fonte di fatti dell'articolo: niente prezzi, niente numeri non ricavati dai dati.
 */
import { bladeOf } from '../../src/lib/top-cut';
import { WINDOW_DAYS } from '../../src/lib/scoring';
import {
  type Db, type MasterPart, type Combo, type Placement, type Bey, type Page,
  bladeAgg, partAgg, aggOf, windowRange, combosWithPart, firstPlacement, loadPages, nameTT, CATEGORY_KEY, allBlades,
} from './editorial-data';
import { findPartPage, infoboxLines, descriptiveText, truncate, type WikiLookup } from './editorial-wiki';

export interface DossierOptions {
  also?: string[];
  offline?: boolean;
  /** Pagine pubblicate: se omesso si leggono da src/content. */
  pages?: Page[];
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const label = (db: Db, id: string) => {
  const p = db.parts.get(id);
  return p ? `${p.names.tt ?? id} (${id})` : id;
};

function topCounts(items: (string | null | undefined)[], n: number): [string, number][] {
  return topWeighted(items.map((i) => [i, 1] as [string | null | undefined, number]), n);
}
function topWeighted(items: [string | null | undefined, number][], n: number): [string, number][] {
  const m = new Map<string, number>();
  for (const [k, w] of items) if (k) m.set(k, (m.get(k) ?? 0) + w);
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);
}

const inWin = (p: Placement, from: string, to: string) => !!p.date && p.date >= from && p.date <= to;

const CAT_LABEL: Record<string, string> = {
  blade: 'Blade', mainBlade: 'Main Blade', lockChip: 'Lock Chip', assistBlade: 'Assist Blade',
  overBlade: 'Over Blade', ratchet: 'Ratchet', bit: 'Bit',
};
/** Sigle dei mercati sciolte in chiaro; ne compaiono solo quelle che risultano dai dati. */
const MARKETS: Record<string, string> = {
  JP: 'Giappone', US: 'Stati Uniti', CA: 'Canada', EU: 'Europa', AU: 'Australia', UK: 'Regno Unito', GB: 'Regno Unito',
  KR: 'Corea del Sud', CN: 'Cina', HK: 'Hong Kong', TW: 'Taiwan', SG: 'Singapore', MY: 'Malesia', TH: 'Thailandia',
  DE: 'Germania', FR: 'Francia', IT: 'Italia', ES: 'Spagna', MX: 'Messico', BR: 'Brasile', NZ: 'Nuova Zelanda', LATAM: 'America Latina',
};

/** Parti più usate con una lama (piazzamenti a 365 giorni), in ordine: stessi ordinamenti delle liste della scheda. */
export interface TopParts { ratchet: string[]; bit: string[]; lockChip: string[]; assistBlade: string[]; overBlade: string[] }
function topParts(db: Db, p: MasterPart, n = 6): TopParts | null {
  if (p.category !== 'blade' && p.category !== 'mainBlade') return null;
  const a = aggOf(bladeAgg(db, 365), p.id);
  const top = (f: (c: Combo) => string | null | undefined) => topWeighted(a.combos.map((s) => [f(s.combo), s.topCut]), n).map(([id]) => id);
  return {
    ratchet: top((c) => c.ratchet), bit: top((c) => c.bit),
    lockChip: top((c) => c.lockChip), assistBlade: top((c) => c.assistBlade), overBlade: top((c) => c.overBlade),
  };
}

const beyMinDate = (b: Bey) => Object.values(b.release ?? {}).filter((d): d is string => !!d).sort()[0] ?? null;

/** Dove si trova una parte: debutto (master) e fino a 3 prodotti che la contengono (products-wiki), per data. */
function whereIs(db: Db, id: string): string {
  const x = db.parts.get(id);
  const beys = [...(db.beysByPart.get(id) ?? [])].sort((a, b) => (beyMinDate(a) ?? '9').localeCompare(beyMinDate(b) ?? '9'));
  const prod = beys.slice(0, 3).map((b) => {
    const tipo = (b.releases ?? []).map((r) => r.tipo).find(Boolean);
    return `${b.names.tt ?? b.id} [TT ${b.codes.tt ?? 'n/d'}${b.codes.hasbro ? `, Hasbro ${b.codes.hasbro}` : ''}${tipo ? `, ${tipo}` : ''}${beyMinDate(b) ? `, prima uscita ${beyMinDate(b)}` : ''}]`;
  });
  return `- ${label(db, id)}: debutto (firstReleaseSet): ${x?.firstReleaseSet ?? 'n/d'}; ${prod.length ? `prodotti che la contengono (primi ${prod.length} di ${beys.length}, per data): ${prod.join('; ')}` : 'nessun prodotto in products-wiki.json'}`;
}

/** Sezione «Parti citate»: dove si trovano i ratchet, i bit (e per le Main Blade lock chip, assist e over blade) elencati nella scheda. */
function citedParts(db: Db, p: MasterPart): string {
  const t = topParts(db, p);
  if (!t) return '';
  const L: string[] = [];
  L.push('## Parti citate: dove si trovano (parts-master.json: firstReleaseSet; products-wiki.json: beys[].parts)');
  const groups: [string, string[]][] = [['Ratchet', t.ratchet], ['Bit', t.bit]];
  if (p.category === 'mainBlade') groups.push(['Lock chip', t.lockChip], ['Assist blade', t.assistBlade], ['Over blade (solo build Expand)', t.overBlade]);
  for (const [name, ids] of groups) {
    L.push('');
    L.push(`${name} elencati nella scheda:`);
    for (const id of ids) L.push(whereIs(db, id));
    if (!ids.length) L.push('- nessuno');
  }
  return L.join('\n');
}

function marketsLegend(db: Db, p: MasterPart): string {
  const keys = new Set<string>();
  for (const b of db.beysByPart.get(p.id) ?? []) {
    for (const k of Object.keys(b.release ?? {})) keys.add(k);
    for (const c of db.contenitori) if ((c.contenuto ?? []).some((x) => x.titolo === (b.page?.title ?? b.id))) for (const k of Object.keys(c.release ?? {})) keys.add(k);
  }
  const list = [...keys].sort().map((k) => `${k} = ${MARKETS[k] ?? 'sigla non sciolta nei dati'}`);
  return `- Sigle dei mercati nelle date (products-wiki.json: release): ${list.join(', ') || 'nessuna'}. TT = Takara Tomy.`;
}

function statsLine(s?: { atk: number; def: number; sta: number }) {
  return s ? `atk ${s.atk} / def ${s.def} / sta ${s.sta}` : 'non presenti';
}

// ---------- Sezioni ----------
function identity(db: Db, p: MasterPart, pages: Page[]): string {
  const beys = db.beysByPart.get(p.id) ?? [];
  const spin = [...new Set(beys.map((b) => b.spinDirection).filter(Boolean))];
  const L: string[] = [];
  L.push('## Identity (parts-master.json: id, category, line, type, names, aliases, stats, statsAlt; products-wiki.json: beys[].spinDirection)');
  L.push(`- id: ${p.id}`);
  L.push(`- categoria: ${p.category}`);
  L.push(`- linea: ${p.line ?? 'n/d'}`);
  L.push(`- tipo: ${p.type ?? 'n/d'}`);
  L.push(`- nome TT: ${p.names.tt ?? 'n/d'}`);
  if (p.names.hasbro && p.names.hasbro !== p.names.tt) L.push(`- nome Hasbro: ${p.names.hasbro}`);
  L.push(`- nome giapponese: ${p.names.ja ?? 'n/d'}${p.names.romaji ? ` (${p.names.romaji})` : ''}`);
  const al = (p.aliases ?? []).filter((a) => a.kind !== 'native' && a.kind !== 'romaji').map((a) => `${a.value} [${a.kind}]`);
  L.push(`- alias: ${al.length ? al.join(', ') : 'nessuno'}`);
  L.push(`- verso di rotazione: ${spin.length ? spin.join(', ') : 'non ricavabile da products-wiki.json'}`);
  L.push(`- statistiche (stats): ${statsLine(p.stats)}`);
  if (p.statsAlt) {
    const lab = p.statsAlt.labels ? ` (etichette: ${JSON.stringify(p.statsAlt.labels)})` : '';
    L.push(`- statistiche secondo stato (statsAlt, ${p.statsAlt.kind}): ${statsLine(p.statsAlt.stats)}${lab}`);
  }
  // Confronto: altre parti della stessa categoria e tipo che hanno gia' una pagina
  const withPage = new Set(pages.filter((x) => x.collection === 'parts' && x.id !== p.id).map((x) => x.id));
  const pool = p.category === 'blade' || p.category === 'mainBlade' ? allBlades(db) : (db.master[CATEGORY_KEY[p.category]] ?? []);
  const peers = pool.filter((x) => x.type === p.type && withPage.has(x.id));
  L.push('');
  L.push(`Confronto: parti ${p.category} di tipo ${p.type ?? 'n/d'} che hanno gia' una pagina pubblicata (parts-master.json: stats)`);
  if (peers.length) {
    L.push('');
    L.push('| id | nome | atk | def | sta |');
    L.push('|---|---|---|---|---|');
    for (const x of [p, ...peers]) L.push(`| ${x.id}${x === p ? ' (questa)' : ''} | ${x.names.tt} | ${x.stats?.atk ?? '-'} | ${x.stats?.def ?? '-'} | ${x.stats?.sta ?? '-'} |`);
  } else L.push('- nessuna.');
  return L.join('\n');
}

function beyLine(db: Db, b: Bey): string[] {
  const rel = Object.entries(b.release ?? {}).filter(([, d]) => d).map(([m, d]) => `${m} ${d}`).join(', ');
  const tipi = [...new Set((b.releases ?? []).map((r) => r.tipo).filter(Boolean))];
  const codes = (b.releases ?? []).map((r) => `${r.manufacturer === 'tt' ? 'TT' : 'Hasbro'} ${r.code}${r.variant ? ` ${r.variant}` : ''}${r.tipo ? ` [${r.tipo}]` : ''}${r.dentro ? ` (dentro: ${r.dentro})` : ''}${r.nota ? ` {${r.nota}}` : ''}`);
  const seriale = Object.entries(b.parts ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}=${label(db, v!)}`).join(', ');
  const L = [
    `- ${b.names.tt ?? b.id}${b.names.hasbro && b.names.hasbro !== b.names.tt ? ` (Hasbro: ${b.names.hasbro})` : ''}`,
    `  - codice TT: ${b.codes.tt ?? 'n/d'}; codice Hasbro: ${b.codes.hasbro ?? 'n/d'}${b.codesAnnunciati?.tt?.length || b.codesAnnunciati?.hasbro?.length ? ` (annunciati: ${[...(b.codesAnnunciati?.tt ?? []), ...(b.codesAnnunciati?.hasbro ?? [])].join(', ')})` : ''}`,
    `  - tipo di prodotto: ${tipi.length ? tipi.join(', ') : 'n/d'}; sistema: ${b.system ?? 'n/d'}; serie: ${b.series ?? 'n/d'}`,
    `  - uscite: ${rel || 'nessuna data'}`,
    `  - voci di uscita: ${codes.length ? codes.join('; ') : 'n/d'}`,
    `  - combo di serie: ${seriale}`,
  ];
  const box = db.contenitori.filter((c) => (c.contenuto ?? []).some((x) => x.titolo === (b.page?.title ?? b.id)));
  for (const c of box) {
    const d = Object.entries(c.release ?? {}).filter(([, v]) => v).map(([m, v]) => `${m} ${v}`).join(', ');
    L.push(`  - venduto anche in: ${c.names.tt ?? c.id} (${c.kind ?? 'n/d'}${c.productType ? `, ${c.productType}` : ''}; TT ${c.codes.tt ?? 'n/d'}, Hasbro ${c.codes.hasbro ?? 'n/d'}; ${d || 'nessuna data'})`);
  }
  return L;
}

function products(db: Db, p: MasterPart): string {
  const beys = db.beysByPart.get(p.id) ?? [];
  const L: string[] = [];
  L.push('## Prodotti (products-wiki.json: beys[], contenitori[]; parts-master.json: firstReleaseSet, products)');
  L.push(marketsLegend(db, p));
  L.push(`- firstReleaseSet (master): ${p.firstReleaseSet ?? 'n/d'}`);
  L.push(`- codici prodotto elencati nel master (products): ${(p.products ?? []).join(', ') || 'nessuno'}`);
  L.push('- Nessun prezzo: non riportare listini.');
  L.push('');
  if (!beys.length) L.push('Nessun prodotto di products-wiki.json contiene questa parte.');
  const sorted = [...beys].sort((a, b) => (minDate(a) ?? '9').localeCompare(minDate(b) ?? '9'));
  for (const b of sorted) L.push(...beyLine(db, b));
  return L.join('\n');
}
const minDate = (b: Bey) => Object.values(b.release ?? {}).filter((d): d is string => !!d).sort()[0] ?? null;

function monthKeys(db: Db): string[] {
  const keys: string[] = [];
  const y = db.ref.getUTCFullYear(), m = db.ref.getUTCMonth();
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - i, 1));
    keys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return keys;
}

function results(db: Db, p: MasterPart): string {
  const isBlade = p.category === 'blade' || p.category === 'mainBlade';
  const cat = p.category as 'ratchet' | 'bit';
  const mine = combosWithPart(db, p);
  const L: string[] = [];
  L.push('## Risultati nei tornei (combos.json: combos[].evidence.placements; finestre di src/lib/scoring.ts, riferimento ' + db.refIso + ')');
  L.push('Questi numeri cambiano ogni giorno: nel testo dell\'articolo non vanno citati; servono a capire quali build e quali parti contano. Le tabelle della pagina li mostrano già, ricalcolati a ogni build.');
  L.push('');
  L.push('| finestra | piazzamenti | vittorie | eventi | posizione | quota |');
  L.push('|---|---|---|---|---|---|');
  for (const d of [365, 90, 30] as const) {
    const a = aggOf(isBlade ? bladeAgg(db, d) : partAgg(db, cat, d), p.id);
    const tot = (isBlade ? bladeAgg(db, d) : partAgg(db, cat, d)).size;
    const { from, to } = windowRange(db, d);
    L.push(`| ${d} giorni (${from}..${to}) | ${a.topCut} | ${a.wins} | ${a.events} | ${a.position ? `${a.position} su ${tot}` : 'fuori classifica'} | ${a.topCut ? pct(a.share) : '0%'} |`);
  }
  L.push('');
  L.push(`Primo piazzamento registrato: ${firstPlacement(mine) ?? 'nessuno'} (combos.json tiene solo l'evidenza degli ultimi 365 giorni: il primo piazzamento reale può essere precedente)`);
  const months = monthKeys(db);
  const perMonth = new Map<string, number>(months.map((m) => [m, 0]));
  for (const c of mine) for (const pl of c.evidence?.placements ?? []) {
    const k = pl.date?.slice(0, 7);
    if (k && perMonth.has(k)) perMonth.set(k, perMonth.get(k)! + 1);
  }
  L.push(`Piazzamenti per mese, ultimi 12 (l'ultimo è parziale): ${months.map((m) => `${m}: ${perMonth.get(m)}`).join(' | ')}`);
  L.push('');

  const a365 = aggOf(isBlade ? bladeAgg(db, 365) : partAgg(db, cat, 365), p.id);
  const { from, to } = windowRange(db, 365);
  if (isBlade) {
    const a30 = aggOf(bladeAgg(db, 30), p.id);
    const c30 = new Map(a30.combos.map((s) => [s.combo.id, s.topCut]));
    L.push('Le 10 build più piazzate a 365 giorni (nome, id combo, eventi, vittorie, piazzamenti, piazzamenti a 30 giorni):');
    L.push('');
    L.push('| build | id combo | eventi | vittorie | top cut 365 | top cut 30 |');
    L.push('|---|---|---|---|---|---|');
    for (const s of a365.combos.slice(0, 10)) L.push(`| ${s.combo.displayName} | ${s.combo.id} | ${s.events} | ${s.wins} | ${s.topCut} | ${c30.get(s.combo.id) ?? 0} |`);
    if (!a365.combos.length) L.push('| nessuna | | | | | |');
    L.push('');
    const w = (f: (c: Combo) => string | null | undefined) => topWeighted(a365.combos.map((s) => [f(s.combo), s.topCut]), 6)
      .map(([id, n]) => `${nameTT(db, id)} (${id}): ${n}`).join('; ') || 'nessuno';
    L.push(`Ratchet più usati con questa lama (piazzamenti a 365 giorni, primi 6): ${w((c) => c.ratchet)}`);
    L.push(`Bit più usati con questa lama (primi 6): ${w((c) => c.bit)}`);
    if (p.category === 'mainBlade') {
      L.push('Come leggere le build CX (combos.json: lockChip, mainBlade, assistBlade, overBlade; ogni campo è un id di parts-master.json): Lock Chip + Main Blade + Assist Blade + Ratchet + Bit; le build Expand (CX Expand) aggiungono una Over Blade (campo overBlade, altrimenti null). Nel nome della build la lettera dopo la Main Blade è la sigla dell\'assist blade (es. «H» = Heavy).');
      L.push(`Lock chip più usati con questa Main Blade (primi 6): ${w((c) => c.lockChip)}`);
      L.push(`Assist blade più usate (primi 6): ${w((c) => c.assistBlade)}`);
      L.push(`Over blade più usate (primi 6; solo le build Expand): ${w((c) => c.overBlade)}`);
    }
  } else {
    const label2 = cat === 'ratchet' ? 'ratchet' : 'bit';
    const cs = mine.map((c) => ({ c, n: (c.evidence?.placements ?? []).filter((pl) => inWin(pl, from, to)).length })).filter((x) => x.n > 0);
    const bl = topWeighted(cs.map((x) => [bladeOf(x.c), x.n]), 8).map(([id, n]) => `${nameTT(db, id)} (${id}): ${n}`).join('; ') || 'nessuna';
    L.push(`Lame con cui questo ${label2} è più usato (piazzamenti a 365 giorni, prime 8): ${bl}`);
    L.push('');
    L.push(`Le 10 combo più piazzate che lo montano (365 giorni):`);
    L.push('');
    L.push('| build | id combo | top cut 365 |');
    L.push('|---|---|---|');
    for (const x of [...cs].sort((a, b) => b.n - a.n || a.c.id.localeCompare(b.c.id)).slice(0, 10)) L.push(`| ${x.c.displayName} | ${x.c.id} | ${x.n} |`);
    if (!cs.length) L.push('| nessuna | | |');
    const all = partAgg(db, cat, 365);
    L.push('');
    L.push(`Quota fra i ${label2} (365 giorni): ${a365.topCut ? pct(a365.share) : '0%'}, posizione ${a365.position ?? 'fuori classifica'} su ${all.size}.`);
  }

  // Risultati piu' importanti: vittorie negli eventi con piu' giocatori, poi i migliori piazzamenti
  const rows: { pl: Placement; c: Combo }[] = [];
  for (const c of mine) for (const pl of c.evidence?.placements ?? []) if (inWin(pl, from, to)) rows.push({ pl, c });
  const byPlayers = (a: { pl: Placement }, b: { pl: Placement }) => (b.pl.players ?? 0) - (a.pl.players ?? 0) || (b.pl.date ?? '').localeCompare(a.pl.date ?? '');
  const wins = rows.filter((r) => r.pl.placement === 1).sort(byPlayers);
  const rest = rows.filter((r) => r.pl.placement !== 1).sort((a, b) => (a.pl.placement ?? 99) - (b.pl.placement ?? 99) || byPlayers(a, b));
  const top5 = [...wins, ...rest].slice(0, 5);
  L.push('');
  L.push('I 5 risultati più importanti a 365 giorni (prima le vittorie negli eventi con più giocatori; se le vittorie sono meno di 5 si completa con i migliori piazzamenti):');
  L.push('');
  for (const r of top5) {
    L.push(`- ${r.pl.placement === 1 ? 'Vittoria' : `${r.pl.placement ?? '?'}° posto`}: ${r.pl.eventName ?? 'evento senza nome'}, ${r.pl.date}, ${r.pl.players ?? 'n/d'} giocatori, build ${r.c.displayName} (${r.c.id})${r.pl.url ? `, ${r.pl.url}` : ''}`);
  }
  if (!top5.length) L.push('- nessun risultato nella finestra.');
  return L.join('\n');
}

async function wikiSection(db: Db, p: MasterPart, opts: DossierOptions): Promise<string> {
  const L: string[] = [];
  L.push('## Estratti dal wiki (fonte esterna: Beyblade Fandom, API MediaWiki; da riformulare, mai copiare)');
  const look: WikiLookup = await findPartPage(p, { offline: opts.offline });
  if (!look.page) {
    L.push(`pagina wiki non trovata: ${look.tried.join(' | ')}${look.error ? ` (errore: ${look.error})` : ''}${opts.offline ? ' (modalità offline: solo cache)' : ''}`);
  } else {
    L.push(`Pagina: ${look.page.title}${look.how && look.how !== 'titolo' ? ` (trovata ${look.how === 'ricerca' ? 'con la ricerca dell\'API' : 'sul nome della parte base'}${look.note ? `; ${look.note}` : ''})` : ''}`);
    const box = infoboxLines(look.page.wikitext);
    L.push('');
    L.push('Infobox:');
    L.push(box.length ? box.map((x) => `- ${x}`).join('\n') : '- infobox non trovato');
    L.push('');
    L.push('Testo descrittivo (fino a 3000 caratteri):');
    L.push('');
    L.push(descriptiveText(look.page.wikitext, 3000) || 'nessuna sezione descrittiva.');
  }
  // Bit e ratchet piu' usati con la lama
  if (p.category === 'blade' || p.category === 'mainBlade') {
    const t = topParts(db, p, 6)!;
    const pick = (ids: string[], n: number) => ids.slice(0, n).map((id) => db.parts.get(id)).filter((x): x is MasterPart => !!x);
    const extra = [...pick(t.bit, 3), ...pick(t.ratchet, 2)];
    // Main Blade CX: anche assist blade e lock chip (primi 3) e over blade (primi 2, solo build Expand)
    if (p.category === 'mainBlade') extra.push(...pick(t.assistBlade, 3), ...pick(t.lockChip, 3), ...pick(t.overBlade, 2));
    for (const x of extra) {
      const lk = await findPartPage(x, { offline: opts.offline });
      L.push('');
      L.push(`### ${CAT_LABEL[x.category] ?? x.category} ${x.names.tt} (${x.id}) (fino a 1200 caratteri)${lk.page && lk.how && lk.how !== 'titolo' ? ` [pagina ${lk.page.title}, trovata ${lk.how === 'ricerca' ? 'con la ricerca' : 'sul nome della parte base'}]` : ''}`);
      if (!lk.page) L.push(`pagina wiki non trovata: ${lk.tried.join(' | ')}${lk.error ? ` (errore: ${lk.error})` : ''}`);
      else L.push(descriptiveText(lk.page.wikitext, 1200) || 'nessuna sezione descrittiva.');
    }
  }
  return L.join('\n');
}

function links(db: Db, p: MasterPart, pages: Page[], opts: DossierOptions): string {
  const mine = combosWithPart(db, p);
  const a365 = p.category === 'blade' || p.category === 'mainBlade' ? aggOf(bladeAgg(db, 365), p.id) : null;
  const comps = new Set<string>();
  for (const s of a365?.combos ?? []) for (const k of ['ratchet', 'bit', 'lockChip', 'assistBlade', 'overBlade'] as const) if (s.combo[k]) comps.add(s.combo[k]!);
  for (const c of mine.slice(0, 40)) for (const k of ['blade', 'mainBlade', 'ratchet', 'bit', 'lockChip', 'assistBlade', 'overBlade'] as const) if ((c as any)[k]) comps.add((c as any)[k]);
  const codes = new Set<string>(p.products ?? []);
  for (const b of db.beysByPart.get(p.id) ?? []) { if (b.codes.tt) codes.add(b.codes.tt); if (b.codes.hasbro) codes.add(b.codes.hasbro); }
  for (const c of db.contenitori) {
    const dentro = (c.contenuto ?? []).some((x) => (db.beysByPart.get(p.id) ?? []).some((b) => (b.page?.title ?? b.id) === x.titolo));
    if (dentro) { if (c.codes.tt) codes.add(c.codes.tt); if (c.codes.hasbro) codes.add(c.codes.hasbro); }
  }
  const comboIds = new Set(mine.map((c) => c.id));
  const comboById = new Map(db.combos.map((c) => [c.id, c]));
  const scored: { page: Page; rank: number; why: string }[] = [];
  for (const pg of pages) {
    if (pg.collection === 'parts' && pg.id === p.id) continue;
    let rank = 6, why = 'altra pagina';
    if (pg.collection === 'combos') {
      const c = comboById.get(pg.id);
      if (comboIds.has(pg.id) || (c && Object.values(c).includes(p.id))) { rank = 0; why = 'build che monta questa parte'; }
    } else if (pg.collection === 'buying-guides') {
      const related: string[] = pg.fm.relatedParts ?? [];
      if (codes.has(pg.id) || related.includes(p.id)) { rank = 1; why = 'guida d\'acquisto di un set che la contiene'; }
    } else if (pg.collection === 'parts') {
      const other = db.parts.get(pg.id);
      if (comps.has(pg.id)) { rank = 2; why = 'parte che compare nelle sue build'; }
      else if (other && other.type === p.type && other.category === p.category) { rank = 3; why = `stesso tipo (${p.type})`; }
      else { rank = 4; why = 'altra pagina parte'; }
    } else if (pg.collection === 'meta-reports') { rank = 5; why = 'report mensile'; }
    scored.push({ page: pg, rank, why });
  }
  scored.sort((a, b) => a.rank - b.rank || a.page.url.localeCompare(b.page.url));
  const L: string[] = [];
  L.push('## Collegamenti interni possibili (src/content/{parts,combos,buying-guides,meta-reports}, solo draft: false; in cima le più pertinenti)');
  L.push('Usare solo questi URL. Un link verso una pagina che non esiste è un errore del lint.');
  L.push('');
  for (const s of scored) L.push(`- ${s.page.url} | ${s.page.title} | ${s.why}`);
  if (!scored.length) L.push('- nessuna pagina pubblicata.');
  if (opts.also?.length) {
    L.push('');
    L.push('Pagine parte dello stesso lotto (verranno pubblicate insieme: collegabili) (opzione --also, titolo ricavato dal nome TT del master):');
    for (const id of opts.also) {
      const x = db.parts.get(id);
      if (!x) { L.push(`- ${id}: id non presente nel master, ignorato`); continue; }
      if (id === p.id || pages.some((pg) => pg.collection === 'parts' && pg.id === id)) continue;
      L.push(`- /parts/${id}/ | Best ${x.names.tt} Combos | pagina del lotto, non ancora pubblicata`);
    }
  }
  return L.join('\n');
}

export async function buildDossier(db: Db, partId: string, opts: DossierOptions = {}): Promise<string> {
  const p = db.parts.get(partId);
  if (!p) throw new Error(`partId "${partId}" non presente in parts-master.json`);
  const pages = opts.pages ?? loadPages();
  const isBlade = p.category === 'blade' || p.category === 'mainBlade';
  const out: string[] = [];
  out.push(`# Scheda di fatti: ${p.names.tt} (${p.id})`);
  out.push(`Riferimento dati: ${db.refIso}. Ogni dato porta tra parentesi la sua provenienza. Chi scrive non aggiunge fatti che non sono in questa scheda.`);
  out.push('');
  out.push(identity(db, p, pages));
  out.push('');
  out.push(products(db, p));
  out.push('');
  out.push(results(db, p));
  out.push('');
  const cited = citedParts(db, p);
  if (cited) { out.push(cited); out.push(''); }
  out.push(await wikiSection(db, p, opts));
  out.push('');
  out.push(links(db, p, pages, opts));
  out.push('');
  out.push('## File da creare');
  out.push(`- slug: src/content/parts/${p.id}.mdx`);
  out.push(`- partId: ${p.id}`);
  out.push(`- category: ${p.category}`);
  if (isBlade) {
    const hbTitle = p.names.hasbro && p.names.hasbro !== p.names.tt ? `, seguito dal nome Hasbro fra parentesi: "Best ${p.names.tt} Combos (${p.names.hasbro}): ..."` : '';
    out.push(`- title: deve cominciare con "Best ${p.names.tt} Combos"${hbTitle} (50-60 caratteri)`);
    out.push(`- description: 120-155 caratteri${p.names.hasbro && p.names.hasbro !== p.names.tt ? `, deve contenere il nome Hasbro "${p.names.hasbro}"` : ''}`);
  }
  return out.join('\n') + '\n';
}

export { WINDOW_DAYS, truncate };
