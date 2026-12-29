/**
 * top-combo.ts — la combo in testa per una parte, dai dati alla build: stesso ordine del ranking della
 * home di default (score a 365 giorni, poi nome) e della tabella «Best combos using …» della pagina parte.
 * La usano i componenti <TopCombo> e <CombosWithout>. Funzioni pure: niente file, niente Astro.
 */
export interface RankableCombo {
  id: string;
  displayName: string;
  score?: number;
  bit: string;
  blade: string | null;
  mainBlade?: string | null;
  ratchet: string | null;
}

export type TopComboCategory = 'blade' | 'mainBlade' | 'ratchet' | 'bit';

/** Le combo di una parte in ordine di classifica; `withoutBit` esclude quelle con quel bit. */
export function rankedCombos<C extends RankableCombo>(
  combos: C[], category: TopComboCategory, partId: string, withoutBit?: string,
): C[] {
  return combos
    .filter((c) => c[category] === partId && c.bit !== withoutBit)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.displayName.localeCompare(b.displayName));
}
