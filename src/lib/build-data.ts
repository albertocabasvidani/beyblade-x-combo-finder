/**
 * build-data.ts — indici sui dati grezzi (data/combos.json, parts-master.json, releases.json)
 * per le pagine editoriali statiche. SOLO lato build: nessuna pagina che importa questo modulo
 * deve avere `client:*`, e nessun file sotto src/components/**\/*.tsx deve importarlo (verificato
 * da scripts/test-content.ts) — altrimenti Vite lo segue nel bundle client, che è l'esatto guasto
 * che slim-combos.ts esiste per evitare sulla home (19 MB in un attributo HTML).
 *
 * Gli indici sono costruiti una volta a module scope: Vite condivide l'istanza del modulo fra tutte
 * le pagine di una build, quindi 30+ pagine parte non ripetono la scansione di 4.925 combo ciascuna.
 */
import combosData from '../../data/combos.json';
import partsMasterData from '../../data/parts-master.json';
import releasesData from '../../data/releases.json';
import type { Combo, CombosDatabase, PlacementEvidence } from './types';
import { bladeStats, partStats, isoDate, type TopCutCombo } from './top-cut';
import { windowCutoff } from './scoring';

const db = combosData as unknown as CombosDatabase;
const releases = releasesData as {
  products: Array<{
    code: string;
    manufacturer: string;
    name: string;
    type: string;
    bladeNames?: string[];
    ratchet?: string;
    bitShort?: string;
    date?: string;
    listino?: { amount: number; currency: string };
    listinoEur?: number;
  }>;
};

/** Tutte le combo, indicizzate per id. */
export const comboById = new Map<string, Combo>(db.combos.map((c) => [c.id, c]));

/** Combo per parte, categoria per categoria (blade/mainBlade/ratchet/bit), ordinate per score decrescente.
 *  Una CX ha `blade` null: la sua lama è la Main Blade, indicizzata a parte. */
function buildCombosByPart(category: 'blade' | 'mainBlade' | 'ratchet' | 'bit'): Map<string, Combo[]> {
  const map = new Map<string, Combo[]>();
  for (const c of db.combos) {
    const id = c[category];
    if (!id) continue;
    const arr = map.get(id) ?? [];
    arr.push(c);
    map.set(id, arr);
  }
  for (const arr of map.values()) arr.sort((a, b) => b.score - a.score);
  return map;
}
export const combosByBlade = buildCombosByPart('blade');
export const combosByMainBlade = buildCombosByPart('mainBlade');
export const combosByRatchet = buildCombosByPart('ratchet');
export const combosByBit = buildCombosByPart('bit');

/** Placement aggregati per parte (categoria + id): eventi totali, vittorie, combo distinte. */
export interface PartAggregate {
  events: number;
  wins: number;
  combos: number;
  /** Top cut nella finestra di 30 giorni (`windows['30']`): cambia a ogni build, a differenza del testo. */
  recentTopCuts: number;
  placements: PlacementEvidence[];
}
function buildPlacementsByPart(category: 'blade' | 'mainBlade' | 'ratchet' | 'bit'): Map<string, PartAggregate> {
  const map = new Map<string, PartAggregate>();
  for (const c of db.combos) {
    const id = c[category];
    if (!id) continue;
    const agg = map.get(id) ?? { events: 0, wins: 0, combos: 0, recentTopCuts: 0, placements: [] };
    agg.events += c.scoreBreakdown?.tournamentEvents ?? 0;
    agg.recentTopCuts += c.windows?.['30']?.topCutAppearances ?? 0;
    agg.wins += c.scoreBreakdown?.wins ?? 0;
    agg.combos += 1;
    agg.placements.push(...(c.evidence?.placements ?? []));
    map.set(id, agg);
  }
  return map;
}
export const placementsByBlade = buildPlacementsByPart('blade');
export const placementsByMainBlade = buildPlacementsByPart('mainBlade');
export const placementsByRatchet = buildPlacementsByPart('ratchet');
export const placementsByBit = buildPlacementsByPart('bit');

/** Parte per categoria e id (nome TT/Hasbro, produttore, set d'uscita, stats). */
export const partMasterById = new Map<string, any>();
/**
 * Massimo di ogni statistica nel catalogo, per categoria (`blade`, `mainBlade`, `ratchet`, `bit`, ...):
 * e' la scala delle barre nella scheda parte. Conta `stats` e `statsAlt` di tutte le parti della
 * categoria, cosi' nessuna barra esce dalla pista. Una categoria senza stat non compare.
 */
export const statMaxByCategory = new Map<string, { atk: number; def: number; sta: number }>();
for (const [key, cat] of [
  ['blades', 'blade'],
  ['ratchets', 'ratchet'],
  ['bits', 'bit'],
  ['lockChips', 'lockChip'],
  ['mainBlades', 'mainBlade'],
  ['assistBlades', 'assistBlade'],
  ['overBlades', 'overBlade'],
] as const) {
  for (const p of (partsMasterData as any)[key] ?? []) {
    partMasterById.set(`${cat}:${p.id}`, p);
    for (const st of [p.stats, p.statsAlt?.stats]) {
      if (!st) continue;
      const max = statMaxByCategory.get(cat) ?? { atk: 0, def: 0, sta: 0 };
      max.atk = Math.max(max.atk, st.atk);
      max.def = Math.max(max.def, st.def);
      max.sta = Math.max(max.sta, st.sta);
      statMaxByCategory.set(cat, max);
    }
  }
}

/**
 * Posizione in classifica a 365 giorni, per `${categoria}:${id}`: la stessa dei caroselli e delle pagine
 * parte (top-cut.ts, finestra di scoring.ts con data di riferimento = windowsRef di combos.json), cioe'
 * piazzamenti nei top cut e, a parita', vittorie. Lame (BX/UX) e Main Blade CX stanno in un'unica
 * classifica, come nella vista lame della home; ratchet e bit ciascuno nella sua. Le parti senza
 * piazzamenti nella finestra non compaiono: chi ordina le mette in coda.
 */
export const RANK_WINDOW_DAYS = 365;
export const partRank365 = new Map<string, { position: number; topCut: number }>();
{
  const ref = new Date(db.windowsRef ?? db.lastUpdated ?? Date.now());
  const from = windowCutoff(ref, RANK_WINDOW_DAYS);
  const to = isoDate(ref);
  const tc = db.combos as unknown as TopCutCombo[];
  bladeStats(tc, from, to).forEach((b, i) => {
    partRank365.set(`${b.line === 'cx' ? 'mainBlade' : 'blade'}:${b.blade}`, { position: i + 1, topCut: b.topCut });
  });
  for (const cat of ['ratchet', 'bit'] as const) {
    partStats(tc, cat, from, to).forEach((p, i) => {
      partRank365.set(`${cat}:${p.part}`, { position: i + 1, topCut: p.topCut });
    });
  }
}

/** Prodotto per codice set (releases.json), con date e listino. */
export const releaseByCode = new Map<string, (typeof releases.products)[number][]>();
for (const p of releases.products) {
  const arr = releaseByCode.get(p.code) ?? [];
  arr.push(p);
  releaseByCode.set(p.code, arr);
}

/** Tutti i placement raggruppati per mese YYYY-MM, per i report mensili. */
export const placementsByMonth = new Map<string, PlacementEvidence[]>();
for (const c of db.combos) {
  for (const p of c.evidence?.placements ?? []) {
    const month = (p.date ?? '').slice(0, 7);
    if (!month) continue;
    const arr = placementsByMonth.get(month) ?? [];
    arr.push(p);
    placementsByMonth.set(month, arr);
  }
}

/** true se esiste una entry combo/parte/set nei dati grezzi con quell'id — usato per non linkare a vuoto. */
export function comboExists(id: string): boolean {
  return comboById.has(id);
}
export function partExists(category: string, id: string): boolean {
  return partMasterById.has(`${category}:${id}`);
}
export function setExists(code: string): boolean {
  return releaseByCode.has(code);
}
