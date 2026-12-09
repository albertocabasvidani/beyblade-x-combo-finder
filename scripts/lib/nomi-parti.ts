/**
 * nomi-parti.ts — Varianti di scrittura del nome di una parte, comuni ai parser delle fonti.
 *
 * Fra Hasbro e Takara Tomy le due parole del nome di un blade si invertono spesso ("Valor Bison" /
 * "BisonValor", "Shatter Horus" / "HorusShatter"), e le fonti scrivono il nome con o senza spazio. Lo
 * spazio lo toglie già la chiave `squash`; qui si genera l'ordine inverso. Solo per i nomi di due
 * parole: con tre o più gli ordini possibili sono troppi e i nomi lunghi non si invertono.
 */

/** Il nome con le due parole in ordine inverso, o null se non ha esattamente due parole. */
export function nomeInvertito(nome: string): string | null {
  const parole = nome.trim().split(/\s+/);
  return parole.length === 2 ? `${parole[1]} ${parole[0]}` : null;
}

/**
 * Aggiunge alla mappa le chiavi degli ordini inversi, dopo che quelle dirette sono già tutte dentro:
 * una chiave diretta non viene mai sostituita, e un ordine inverso che porterebbe a due parti diverse
 * non entra (niente indovinare).
 */
export function aggiungiInvertiti<T extends { id: string }>(
  mappa: Map<string, T>,
  voci: Array<{ nomi: Array<string | null | undefined>; valore: T }>,
  chiave: (s: string) => string,
): void {
  const candidati = new Map<string, Map<string, T>>();
  for (const { nomi, valore } of voci) {
    for (const n of nomi) {
      if (!n) continue;
      const inv = nomeInvertito(n);
      if (!inv) continue;
      const k = chiave(inv);
      if (!k || mappa.has(k)) continue;
      if (!candidati.has(k)) candidati.set(k, new Map());
      candidati.get(k)!.set(valore.id, valore);
    }
  }
  for (const [k, perId] of candidati) {
    if (perId.size === 1) mappa.set(k, [...perId.values()][0]);
  }
}
