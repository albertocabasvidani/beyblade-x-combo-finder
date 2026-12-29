/**
 * top-combo.ts — la combo in testa per una parte, dai dati alla build: stesso ordine del ranking della
 * home di default (score a 365 giorni, poi nome) e della tabella «Best combos using …» della pagina parte.
 * La usano il componente <TopCombo>, la meta description col segnaposto {topCombo} e i controlli
 * editoriali. Funzioni pure: niente file, niente Astro.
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

export const TOP_COMBO_PLACEHOLDER = '{topCombo}';

/** Le combo di una parte in ordine di classifica; `withoutBit` esclude quelle con quel bit. */
export function rankedCombos<C extends RankableCombo>(
  combos: C[], category: TopComboCategory, partId: string, withoutBit?: string,
): C[] {
  return combos
    .filter((c) => c[category] === partId && c.bit !== withoutBit)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.displayName.localeCompare(b.displayName));
}

/** Sostituisce {topCombo} col nome della combo in testa. Senza segnaposto il testo resta com'è. */
export function fillTopCombo<C extends RankableCombo>(
  text: string, combos: C[], category: string, partId: string,
): string {
  if (!text.includes(TOP_COMBO_PLACEHOLDER)) return text;
  const top = rankedCombos(combos, category as TopComboCategory, partId)[0];
  if (!top) throw new Error(`{topCombo}: nessuna combo per ${category} «${partId}»`);
  return text.split(TOP_COMBO_PLACEHOLDER).join(top.displayName);
}
