/**
 * lock-chip.ts — Il lock chip generico «Normal».
 *
 * Nelle fonti torneo (WBO) «Normal» indica un qualsiasi lock chip non di metallo: quale dei tanti
 * (Dran, Pegasus, Wizard…) non cambia la combo, conta solo se il lock chip è di metallo (oggi
 * Valkyrie ed Emperor, `metal: true` in parts.json), che pesa di più. Per questo ogni combo CX con un
 * lock chip non di metallo si registra sotto «Normal»: la pipeline lo fa in cx-resolve.ts (parser) e
 * in score-combos.ts (combo già nel database), il sito lo usa per i filtri e la card.
 */
export const GENERIC_LOCK_CHIP = 'normal';

/** Id del lock chip sotto cui si registra la combo: invariato se di metallo, altrimenti «normal». */
export function canonicalLockChip(id: string, metalLockChips: ReadonlySet<string>): string {
  return metalLockChips.has(id) ? id : GENERIC_LOCK_CHIP;
}

/** Ids dei lock chip di metallo, dall'elenco lockChips di parts.json. */
export function metalLockChipIds(lockChips: ReadonlyArray<{ id: string; metal?: boolean }>): Set<string> {
  return new Set(lockChips.filter((l) => l.metal).map((l) => l.id));
}
