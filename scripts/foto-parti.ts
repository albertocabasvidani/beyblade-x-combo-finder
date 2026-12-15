/**
 * foto-parti.ts — Foto dei componenti, ogni giorno, in codice. Passo `foto-parti` di
 * daily-pipeline.bat, dopo /update-parts (che puo' aver aggiunto parti) e prima di /update-combos
 * (che genera i caroselli Instagram).
 *
 * Prima `sync:part-images` stava dentro /update-parts, al punto 4: nei giorni senza novita' sul
 * wiki il comando si ferma al punto 1 e lo script non partiva. Le parti aggiunte in un altro modo
 * restavano senza foto per sempre: a dicembre 2026 erano 20, e un carosello e' uscito con il
 * riquadro vuoto al posto della lama. Qui gira sempre, qualunque cosa abbia fatto il modello.
 *
 * Passi: sync:part-images (scarica le foto mancanti, usa quelle caricate a mano e verificate, scrive
 * `image` nel master), la lista pubblica delle foto da caricare (docs/foto-da-caricare.md), build:thumbs
 * (miniature 160 px), build:parts se il master e' cambiato, commit per path. Il push lo fa la
 * guardia in coda al .bat.
 *
 * Una parte che resta senza foto non e' un errore della pipeline: la riga «senza foto» del log la
 * elenca, e i caroselli che la mostrerebbero non escono (ig-generate la segna in queue.json,
 * tools/caroselli.py del progetto contenuti non pubblica e avvisa). Esce 1 solo se un comando fallisce.
 *
 * Se master o parts.json avevano gia' modifiche non committate (un /update-parts morto a meta'),
 * committa solo le immagini: il master lo committera' il prossimo /update-parts, che lo trova
 * modificato e lo rideriva (eccezione del suo punto 2).
 *
 * Uso: npx tsx scripts/foto-parti.ts [--no-commit]
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const noCommit = process.argv.includes('--no-commit');
const DATI = ['data/parts-master.json', 'data/parts.json'];
const IMMAGINI = 'public/images/parts';
const LISTA = 'docs/foto-da-caricare.md';

function run(cmd: string, args: string[], echo = true): { code: number; out: string } {
  // La shell serve solo a npx (su Windows e' un .cmd). Per git no: con la shell gli argomenti
  // arrivano incollati senza virgolette, e il messaggio di commit si spezzerebbe agli spazi.
  const shell = cmd === 'npx' && process.platform === 'win32';
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', shell });
  const out = (r.stdout ?? '') + (r.stderr ?? '');
  if (echo) process.stdout.write(out);
  return { code: r.status ?? 1, out };
}

function cambiati(paths: string[]): string[] {
  const r = run('git', ['status', '--porcelain', '--', ...paths], false);
  return r.out.split('\n').map((l) => l.slice(3).trim()).filter(Boolean);
}

function main(): number {
  const sporchiPrima = cambiati(DATI);
  if (sporchiPrima.length) console.log(`foto-parti: AVVISO modifiche gia' presenti in ${sporchiPrima.join(', ')}: committo solo le immagini`);

  const sync = run('npx', ['tsx', 'scripts/sync-part-images.ts']);
  if (sync.code !== 0) { console.log(`foto-parti: sync:part-images fallito (exit ${sync.code})`); return 1; }
  const totale = sync.out.match(/TOTALE: (\d+) parti \/ (\d+) gia' presenti \/ (\d+) scaricate ora \/ (\d+) MANCANTI/);
  if (!totale) { console.log('foto-parti: riepilogo di sync:part-images non trovato'); return 1; }
  const senza = [...sync.out.matchAll(/^ {2}- ([^:]+): (.+)$/gm)].map((m) => `${m[1]} (${m[2]})`);
  console.log(`foto-parti: ${totale[3]} scaricate ora, ${totale[4]} parti senza foto${senza.length ? ': ' + senza.join(', ') : ''}`);

  // La lista si riscrive dopo il sync: contiene solo le parti rimaste senza foto oggi.
  const lista = run('npx', ['tsx', 'scripts/foto-da-cercare.ts', 'lista']);
  if (lista.code !== 0) { console.log(`foto-parti: lista delle foto da caricare fallita (exit ${lista.code})`); return 1; }

  const thumbs = run('npx', ['tsx', 'scripts/build-part-thumbs.ts']);
  if (thumbs.code !== 0) { console.log(`foto-parti: build:thumbs fallito (exit ${thumbs.code})`); return 1; }

  const masterCambiato = !sporchiPrima.length && cambiati(['data/parts-master.json']).length > 0;
  if (masterCambiato) {
    const parts = run('npx', ['tsx', 'scripts/build-parts.ts']);
    if (parts.code !== 0) { console.log(`foto-parti: build:parts fallito (exit ${parts.code})`); return 1; }
  }

  const daCommittare = [...cambiati([IMMAGINI, LISTA]), ...(sporchiPrima.length ? [] : cambiati(DATI))];
  if (!daCommittare.length) { console.log('foto-parti: niente da committare'); return 0; }
  if (noCommit) { console.log(`foto-parti: --no-commit, cambiati: ${daCommittare.length} file`); return 0; }
  const paths = sporchiPrima.length ? [IMMAGINI, LISTA] : [IMMAGINI, LISTA, ...DATI];
  if (run('git', ['add', '--', ...paths]).code !== 0) return 1;
  const oggi = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
  const c = run('git', ['commit', '-m', `part images [${oggi}]`, '--', ...paths]);
  if (c.code !== 0) { console.log('foto-parti: commit fallito'); return 1; }
  console.log(`foto-parti: commit «part images [${oggi}]», ${daCommittare.length} file`);
  return 0;
}

process.exit(main());
