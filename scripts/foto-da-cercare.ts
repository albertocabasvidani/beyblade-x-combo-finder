/**
 * foto-da-cercare.ts — Le parti senza foto da cercare sul sito ufficiale Takara Tomy, per il passo
 * «foto mancanti» di /update-parts.
 *
 * Il wiki non da' la foto di ogni parte (CDN in 403, varianti senza foto). Il sito Takara Tomy ha le
 * foto di ogni pezzo dei prodotti giapponesi: quale immagine e' quale parte lo decide il modello, che
 * scrive l'URL in data/image-overrides.json; download e scontorno restano a sync-part-images.
 *
 * Questo script decide solo chi cercare, in modo deterministico:
 * - parti elencate in tmp/foto-mancanti.json (scritto da sync-part-images a ogni giro);
 * - non generiche (il lock chip «Normal» non e' un prodotto) e senza override;
 * - con almeno un codice prodotto Takara Tomy (BX-, UX-, CX-): un prodotto solo Hasbro (G3063) sul
 *   sito giapponese non c'e';
 * - non cercate negli ultimi GIORNI_ATTESA giorni (registro data/foto-cercate.json): una parte che il
 *   sito non ha non costa una ricerca ogni mattina.
 *
 * Uso:
 *   npx tsx scripts/foto-da-cercare.ts            elenco in tmp/foto-da-cercare.json, stampa il numero
 *   npx tsx scripts/foto-da-cercare.ts registra <id> "<esito>"   segna la ricerca di oggi
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';
import { today } from './lib/wiki';

const ROOT = join(import.meta.dirname, '..');
const MANCANTI = join(ROOT, 'tmp', 'foto-mancanti.json');
const USCITA = join(ROOT, 'tmp', 'foto-da-cercare.json');
const MASTER = join(ROOT, 'data', 'parts-master.json');
const OVERRIDES = join(ROOT, 'data', 'image-overrides.json');
const REGISTRO = join(ROOT, 'data', 'foto-cercate.json');
const GIORNI_ATTESA = 30;
const CODICE_TT = /^(BX|UX|CX)-\d+/i;

type Registro = Record<string, { data: string; esito: string }>;
const leggi = <T>(p: string, vuoto: T): T => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : vuoto);

const [cmd, id, ...resto] = process.argv.slice(2);
if (cmd === 'registra') {
  const esito = resto.join(' ').trim();
  if (!id || !esito) { console.error('Uso: foto-da-cercare.ts registra <id> "<esito>"'); process.exit(1); }
  const reg = leggi<Registro>(REGISTRO, {});
  reg[id] = { data: today(), esito };
  const ordinato = Object.fromEntries(Object.keys(reg).sort().map((k) => [k, reg[k]]));
  writeFileSync(REGISTRO, JSON.stringify(ordinato, null, 2) + '\n');
  console.log(`registrata la ricerca di ${id}: ${esito}`);
  process.exit(0);
}

const mancanti = leggi<{ data?: string; mancanti: { id: string; category: string; motivo: string }[] }>(MANCANTI, { mancanti: [] });
const master = JSON.parse(readFileSync(MASTER, 'utf8')) as Record<string, unknown>;
const parti = new Map<string, any>();
for (const v of Object.values(master)) if (Array.isArray(v)) for (const p of v) if (p?.id) parti.set(p.id, p);
const overrides = leggi<Record<string, string>>(OVERRIDES, {});
const registro = leggi<Registro>(REGISTRO, {});
const oggi = new Date(today());

const elenco = [];
const saltate: string[] = [];
for (const m of mancanti.mancanti) {
  const p = parti.get(m.id);
  if (!p) { saltate.push(`${m.id}: non piu' nel master`); continue; }
  if (p.generic) { saltate.push(`${m.id}: generica`); continue; }
  if (overrides[m.id]) { saltate.push(`${m.id}: ha gia' un override`); continue; }
  const codici: string[] = (p.products ?? []).filter((c: string) => CODICE_TT.test(c));
  if (!codici.length) { saltate.push(`${m.id}: solo prodotti Hasbro (${(p.products ?? []).join(', ') || 'nessuno'})`); continue; }
  const r = registro[m.id];
  if (r && (oggi.getTime() - new Date(r.data).getTime()) / 86400000 < GIORNI_ATTESA) {
    saltate.push(`${m.id}: cercata il ${r.data} (${r.esito})`); continue;
  }
  elenco.push({
    id: m.id, category: m.category, nomi: p.names, codiciTT: codici, perche: m.motivo,
    ...(r ? { ricercaPrecedente: r } : {}),
  });
}
mkdirSync(join(ROOT, 'tmp'), { recursive: true });
writeFileSync(USCITA, JSON.stringify(elenco, null, 2) + '\n');
for (const s of saltate) console.log(`  saltata ${s}`);
console.log(`DA CERCARE: ${elenco.length}${mancanti.data ? ` (foto mancanti del ${mancanti.data})` : ' (tmp/foto-mancanti.json assente)'}`);
