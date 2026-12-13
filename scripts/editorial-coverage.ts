/**
 * editorial-coverage.ts — Copertura editoriale delle parti: quali lame (o ratchet/bit) hanno una pagina,
 * quante volte piazzano nei top cut, quando sono uscite.
 * Esegui: npm run editorial:coverage [-- --category ratchet|bit]
 * Scrive tmp/editorial/coverage.json (o coverage-<categoria>.json) e stampa una tabella compatta.
 *
 * Lame = tutto cio' che restituisce bladeOf: categoria `blade` delle linee BX/UX e `mainBlade` delle CX,
 * incluse quelle con zero piazzamenti.
 */
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { loadDb, loadPages, bladeAgg, partAgg, aggOf, allBlades, firstReleaseDate, releaseFlags, firstPlacement, combosWithPart, OUT_DIR, type Db, type MasterPart } from './lib/editorial-data';

export interface CoverageRow {
  id: string; nameTT: string | null; nameHasbro: string | null; category: string; line: string | null; type: string | null;
  position: number | null; topCut365: number; wins365: number; events365: number;
  topCut30: number; wins30: number; events30: number;
  share365: number; firstSeen: string | null; hasPage: boolean;
  firstReleaseSet: string | null; firstRelease: string | null; recent: boolean; announced: boolean;
}

export function coverage(db: Db, category: 'blade' | 'ratchet' | 'bit'): CoverageRow[] {
  const pageIds = new Set(loadPages().filter((p) => p.collection === 'parts').map((p) => p.id));
  const list: MasterPart[] = category === 'blade' ? allBlades(db) : category === 'ratchet' ? db.master.ratchets : db.master.bits;
  const [a365, a30] = category === 'blade'
    ? [bladeAgg(db, 365), bladeAgg(db, 30)]
    : [partAgg(db, category, 365), partAgg(db, category, 30)];
  const rows = list.map((p): CoverageRow => {
    const x = aggOf(a365, p.id), y = aggOf(a30, p.id);
    const first = firstReleaseDate(db, p.id);
    const fl = releaseFlags(db, first);
    return {
      id: p.id, nameTT: p.names.tt, nameHasbro: p.names.hasbro, category: p.category, line: p.line ?? null, type: p.type ?? null,
      position: x.position, topCut365: x.topCut, wins365: x.wins, events365: x.events,
      topCut30: y.topCut, wins30: y.wins, events30: y.events, share365: x.share,
      firstSeen: firstPlacement(combosWithPart(db, p)), hasPage: pageIds.has(p.id),
      firstReleaseSet: p.firstReleaseSet ?? null, firstRelease: first, recent: fl.recent, announced: fl.announced,
    };
  });
  // Ordine di classifica (posizione a 365 giorni, che spareggia per vittorie e id); senza piazzamenti in coda.
  return rows.sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9) || (a.nameTT ?? a.id).localeCompare(b.nameTT ?? b.id));
}

export function formatTable(rows: CoverageRow[], withLine: boolean): string {
  const head = ['#', 'id', 'nome', ...(withLine ? ['linea'] : []), 'tipo', 'p365', 'w365', 'e365', 'p30', 'pag', 'uscita'];
  const lines = [head.join(' | ')];
  for (const r of rows) {
    lines.push([
      r.position ?? '-', r.id, r.nameTT ?? '', ...(withLine ? [r.line ?? ''] : []), r.type ?? '',
      r.topCut365, r.wins365, r.events365, r.topCut30, r.hasPage ? 'si' : 'no',
      (r.firstRelease ?? '-') + (r.recent ? ' R' : r.announced ? ' A' : ''),
    ].join(' | '));
  }
  return lines.join('\n');
}

async function main() {
  const args = process.argv.slice(2);
  const ci = args.indexOf('--category');
  const category = (ci >= 0 ? args[ci + 1] : 'blade') as 'blade' | 'ratchet' | 'bit';
  if (!['blade', 'ratchet', 'bit'].includes(category)) {
    console.error('Uso: npm run editorial:coverage [-- --category ratchet|bit]');
    process.exit(1);
  }
  const db = loadDb();
  const rows = coverage(db, category);
  mkdirSync(OUT_DIR, { recursive: true });
  const file = join(OUT_DIR, category === 'blade' ? 'coverage.json' : `coverage-${category}.json`);
  writeFileSync(file, JSON.stringify({ ref: db.refIso, category, rows }, null, 1) + '\n', 'utf8');

  console.log(`Copertura ${category}, riferimento ${db.refIso}: ${rows.length} parti, ${rows.filter((r) => r.topCut365 > 0).length} con piazzamenti a 365 giorni, ${rows.filter((r) => r.hasPage).length} con pagina`);
  console.log('Colonne: # = posizione a 365 giorni; p/w/e = piazzamenti, vittorie, eventi; pag = ha pagina; uscita = prima uscita (R = recent, A = announced)\n');
  console.log(formatTable(rows, category === 'blade'));
  if (category === 'blade') {
    const recent = rows.filter((r) => r.recent && !r.hasPage);
    const announced = rows.filter((r) => r.announced && !r.hasPage);
    const fmt = (r: CoverageRow) => `  ${r.id} (${r.nameTT}, ${r.line}, ${r.type}) prima uscita ${r.firstRelease}, set ${r.firstReleaseSet}, p365=${r.topCut365}`;
    console.log(`\nRecent senza pagina (${recent.length}):\n${recent.map(fmt).join('\n') || '  nessuna'}`);
    console.log(`\nAnnounced senza pagina (${announced.length}):\n${announced.map(fmt).join('\n') || '  nessuna'}`);
  }
  console.log(`\nScritto ${file}`);
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('editorial-coverage.ts')) main();
