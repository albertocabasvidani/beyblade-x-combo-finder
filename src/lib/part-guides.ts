/**
 * part-guides.ts — le pagine parte pubblicate (collection `parts`) con i dati che servono a ordinarle e
 * raggrupparle: tipo, linea e nomi dal registro (parts-master.json), posizione in classifica a 365
 * giorni (build-data.ts, la stessa di top-cut.ts). Lo usano l'indice /parts/, il blocco «More …» in
 * fondo a ogni pagina parte e il blocco «Best combos by blade» della home.
 *
 * SOLO lato build (importa `astro:content` e build-data): da .astro, mai da un componente `client:*`.
 */
import { getCollection } from 'astro:content';
import { partMasterById, partRank365, comboById } from './build-data';
import { fillTopCombo } from './top-combo';

export interface PartGuide {
  id: string;
  category: string;
  title: string;
  description: string;
  /** Nome della parte (Takara Tomy), dal registro; il titolo della pagina come ripiego. */
  name: string;
  /** Nome Hasbro, solo se diverso da `name`. */
  hasbroName?: string;
  /** Linea del registro in maiuscolo (BX, UX, CX), se nota. */
  line?: string;
  /** Piazzamenti nei top cut a 365 giorni (0 = nessuno in finestra). */
  topCut: number;
  /** Posizione nella classifica a 365 giorni; assente se la parte non ha piazzamenti in finestra. */
  position?: number;
  group: GroupKey;
}

export type GroupKey =
  | 'attack' | 'stamina' | 'defense' | 'balance'
  | 'untyped-blade' | 'untyped-mainBlade'
  | 'ratchet' | 'bit' | 'lockChip' | 'assistBlade' | 'overBlade';

/** Ordine di apparizione dei gruppi nell'indice. Un gruppo vuoto non si mostra. */
export const GROUP_ORDER: GroupKey[] = [
  'attack', 'stamina', 'defense', 'balance',
  'untyped-blade', 'untyped-mainBlade',
  'ratchet', 'bit', 'lockChip', 'assistBlade', 'overBlade',
];

const BLADE_TYPES = ['attack', 'stamina', 'defense', 'balance'] as const;

/** Gruppo di una parte: per le lame il tipo del registro; una lama senza tipo sta in un gruppo suo. */
export function groupOf(category: string, type: unknown): GroupKey {
  if (category === 'blade' || category === 'mainBlade') {
    return (BLADE_TYPES as readonly string[]).includes(type as string)
      ? (type as GroupKey)
      : (`untyped-${category}` as GroupKey);
  }
  return category as GroupKey;
}

/**
 * Nome Hasbro di una parte se diverso dal nome Takara Tomy. Alcuni nomi Hasbro del registro portano
 * in coda la combo del prodotto («Meteoroid Dragoon 3-70J»): qui serve solo il nome della parte.
 */
export function hasbroNameOf(master: any, partLabel: string): string | undefined {
  const raw: string | undefined = master?.names?.hasbro?.replace(/\s+\d-\d{2}\S*$/, '');
  return raw && raw !== partLabel ? raw : undefined;
}

/** Ordine di classifica: piazzamenti a 365 giorni, poi posizione (che già contiene vittorie e nome), poi nome. */
export function byRank(a: PartGuide, b: PartGuide): number {
  return b.topCut - a.topCut
    || (a.position ?? Infinity) - (b.position ?? Infinity)
    || a.name.localeCompare(b.name);
}

/** Pagine parte pubblicate (in dev anche le bozze), già in ordine di classifica. */
export async function getPartGuides(): Promise<PartGuide[]> {
  const entries = await getCollection('parts', (e) => import.meta.env.DEV || !e.data.draft);
  return entries.map((e) => {
    const { partId, category, title, description } = e.data;
    const master = partMasterById.get(`${category}:${partId}`);
    const name: string = master?.names?.tt ?? title.split(':')[0].replace(/^Best\s+/i, '').replace(/\s+Combos$/i, '').trim();
    const rank = partRank365.get(`${category}:${partId}`);
    return {
      id: partId,
      category,
      title,
      description: fillTopCombo(description, [...comboById.values()], category, partId),
      name,
      hasbroName: hasbroNameOf(master, name),
      line: master?.line ? String(master.line).toUpperCase() : undefined,
      topCut: rank?.topCut ?? 0,
      position: rank?.position,
      group: groupOf(category, master?.type),
    };
  }).sort(byRank);
}

/** Quante pagine «More …» mostrare al massimo, e sotto quante dello stesso gruppo si completa con altri. */
export const MORE_MAX = 6;
export const MORE_MIN_SAME = 3;

/**
 * Pagine da proporre in fondo a una pagina parte: fino a 6 dello stesso gruppo in ordine di classifica;
 * se ce ne sono meno di 3, si completa fino a 6 con le più piazzate degli altri gruppi (`mixed`).
 * `all` è già ordinato per classifica.
 */
export function moreFor(current: PartGuide, all: PartGuide[]): { items: PartGuide[]; mixed: boolean } {
  const others = all.filter((g) => g.id !== current.id || g.category !== current.category);
  const same = others.filter((g) => g.group === current.group);
  if (same.length >= MORE_MIN_SAME) return { items: same.slice(0, MORE_MAX), mixed: false };
  const rest = others.filter((g) => g.group !== current.group);
  return { items: [...same, ...rest].slice(0, MORE_MAX), mixed: rest.length > 0 && same.length < MORE_MIN_SAME };
}
