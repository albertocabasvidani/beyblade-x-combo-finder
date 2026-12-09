/**
 * build-cx-sigle.ts — Tabella delle sigle CX (lettera → overBlade / assistBlade), ricavata dai nomi
 * ufficiali dei prodotti.
 *
 * Perché: nelle combo CX la coda prima del ratchet si scrive spesso in sigla, una lettera per l'over
 * e una per l'assist ("EmperorDelta PH3-60LR" = Peak + Heavy). Il sito WBO nuovo (dal 26/10/2026)
 * scrive così tutte le CX; parts-master ha lo shortName solo per una parte degli assist e per nessun
 * over, quindi quelle righe restavano non risolte.
 *
 * Fonte: data/products-wiki.json, cioè i nomi ufficiali dei bey ("UnicornDelta PO3-60GU") con le
 * parti che il wiki elenca per ciascuno (overBlade: peak, assistBlade: odd). La sigla si legge dal
 * nome e si attribuisce alle parti del record: nessuna lettera è indovinata dal nome della parte.
 *
 * Output: data/cx-sigle.json, letto da scripts/lib/cx-resolve.ts. Esce 1 senza scrivere se la stessa
 * lettera porta a due parti diverse (la tabella non sarebbe più univoca).
 *
 * Esegui: npm run build:cx-sigle
 */
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

const ROOT = join(import.meta.dirname, '..');
const wikiPath = join(ROOT, 'data', 'products-wiki.json');
const outPath = join(ROOT, 'data', 'cx-sigle.json');

/**
 * Lettere della sigla nel nome di un bey CX, o null. La sigla è il token prima del ratchet
 * ("PO3-60GU" → "PO", "IS 7-55T" → "IS", "BK1-50I" → "BK"). Se dopo le maiuscole c'è una minuscola,
 * l'ultima maiuscola apre il nome del bit con ratchet integrato ("HOp" = H + Operate, "ATr" = A + Turbo).
 */
export function letterePrimaDelRatchet(nome: string): string | null {
  for (const tok of nome.split(/\s+/).slice(1)) {
    const m = tok.match(/^([A-Z]+)([a-z]+)?(?:\d?-\d{2}.*)?$/);  // "WHM-65MT": ratchet M-65
    if (!m) continue;
    if (/^\d/.test(tok)) continue;
    const maiuscole = m[1];
    const lettere = m[2] ? maiuscole.slice(0, -1) : maiuscole;
    if (lettere.length >= 1 && lettere.length <= 3) return lettere;
  }
  return null;
}

interface Voce { id: string; esempi: string[] }
type Tabella = Record<string, Voce>;

function main() {
  const wiki = JSON.parse(readFileSync(wikiPath, 'utf8'));
  const over: Tabella = {};
  const assist: Tabella = {};
  const conflitti: string[] = [];
  const aggiungi = (t: Tabella, lettera: string, id: string, esempio: string, cosa: string) => {
    const v = t[lettera];
    if (!v) { t[lettera] = { id, esempi: [esempio] }; return; }
    if (v.id !== id) conflitti.push(`${cosa} "${lettera}": ${v.id} (${v.esempi[0]}) contro ${id} (${esempio})`);
    else if (!v.esempi.includes(esempio)) v.esempi.push(esempio);
  };

  let letti = 0;
  for (const b of wiki.beys ?? []) {
    const p = b.parts ?? {};
    if (!p.assistBlade) continue;           // non è una CX
    const lettere = letterePrimaDelRatchet(String(b.id));
    if (!lettere) continue;                 // nome senza sigla ("Fang Leon T 4-60U" ha la T staccata: preso sotto)
    letti++;
    if (p.overBlade) {
      if (lettere.length < 2) { conflitti.push(`${b.id}: ha un over ma la sigla "${lettere}" ha una lettera sola`); continue; }
      aggiungi(over, lettere[0], p.overBlade, b.id, 'over');
      aggiungi(assist, lettere[1], p.assistBlade, b.id, 'assist');
    } else {
      aggiungi(assist, lettere[0], p.assistBlade, b.id, 'assist');
    }
  }

  if (conflitti.length) {
    console.error(`build-cx-sigle: ${conflitti.length} conflitti, tabella NON scritta:\n  ${conflitti.join('\n  ')}`);
    process.exit(1);
  }
  const ordina = (t: Tabella) => Object.fromEntries(Object.keys(t).sort().map((k) => [k, t[k]]));
  const out = {
    fonte: 'data/products-wiki.json (nomi ufficiali dei bey CX e parti del record wiki)',
    generatore: 'scripts/build-cx-sigle.ts',
    nota: 'Sigla CX = lettera dell’over (se c’è) + lettera dell’assist, prima del ratchet.',
    over: ordina(over),
    assist: ordina(assist),
  };
  writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n');
  console.log(`build-cx-sigle: ${letti} bey CX con sigla; over ${Object.keys(over).length} (${Object.keys(over).sort().join(' ')}), assist ${Object.keys(assist).length} (${Object.keys(assist).sort().join(' ')}) → ${outPath}`);
}

if (process.argv[1] && process.argv[1].endsWith('build-cx-sigle.ts')) main();
