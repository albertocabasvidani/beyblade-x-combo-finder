/**
 * foto-da-cercare.ts — Le parti senza foto: cosa cercare sul sito Takara Tomy, quali foto caricate a
 * mano controllare, e la lista pubblica di quelle che deve caricare l'utente.
 *
 * Il wiki non da' la foto di ogni parte (CDN in 403, varianti senza foto, foto mai caricate). Due
 * strade, in quest'ordine:
 * 1. il sito Takara Tomy ha le foto di ogni pezzo dei prodotti giapponesi: quale immagine e' quale
 *    parte lo decide il modello (passo 0 di /update-parts), che scrive l'URL negli override;
 * 2. per il resto (prodotti solo Hasbro, foto che nessuno ha) l'utente carica la foto su GitHub in
 *    data/foto-caricate/, seguendo docs/foto-da-caricare.md. Il modello la guarda e conferma che sia
 *    il pezzo giusto prima che vada online (scripts/lib/foto-caricate.ts).
 * Download, scontorno e miniature restano a sync-part-images e build:thumbs.
 *
 * Questo script decide in codice chi cercare e chi verificare:
 * - parti elencate in tmp/foto-mancanti.json (scritto da sync-part-images a ogni giro), non generiche
 *   (il lock chip «Normal» non e' un prodotto);
 * - sul sito Takara Tomy: senza override e senza foto caricata, con almeno un codice prodotto Takara
 *   Tomy (BX-, UX-, CX-), non cercate negli ultimi GIORNI_ATTESA giorni (data/foto-cercate.json);
 * - da verificare: ogni foto caricata la cui impronta non ha ancora un verdetto, per le parti ancora
 *   senza foto su disco.
 *
 * Uso:
 *   npx tsx scripts/foto-da-cercare.ts [--no-pull]
 *       git pull (porta le foto caricate da GitHub), poi tmp/foto-da-cercare.json e
 *       tmp/foto-da-verificare.json; stampa DA CERCARE e DA VERIFICARE
 *   npx tsx scripts/foto-da-cercare.ts registra <id> "<esito>"
 *       segna la ricerca di oggi sul sito Takara Tomy
 *   npx tsx scripts/foto-da-cercare.ts verifica <id> ok tolto|originale "<motivo>"
 *   npx tsx scripts/foto-da-cercare.ts verifica <id> no "<motivo>"
 *       verdetto del modello sulla foto caricata (tolto = va online lo scontorno dell'anteprima)
 *   npx tsx scripts/foto-da-cercare.ts lista
 *       riscrive docs/foto-da-caricare.md (lo lancia foto-parti.ts dopo sync-part-images)
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { today } from './lib/wiki';
import {
  fileSconosciuti, impronta, leggiVerifiche, provaScontorno, scriviVerifiche, statoCaricata,
  fotoCaricata, ESTENSIONI,
} from './lib/foto-caricate';

const ROOT = join(import.meta.dirname, '..');
const MANCANTI = join(ROOT, 'tmp', 'foto-mancanti.json');
const USCITA = join(ROOT, 'tmp', 'foto-da-cercare.json');
const DA_VERIFICARE = join(ROOT, 'tmp', 'foto-da-verificare.json');
const ANTEPRIME = join(ROOT, 'tmp', 'foto-caricate-anteprima');
const MASTER = join(ROOT, 'data', 'parts-master.json');
const OVERRIDES = join(ROOT, 'data', 'image-overrides.json');
const REGISTRO = join(ROOT, 'data', 'foto-cercate.json');
const LISTA = join(ROOT, 'docs', 'foto-da-caricare.md');
const IMMAGINI = join(ROOT, 'public', 'images', 'parts');
const GIORNI_ATTESA = 30;
const CODICE_TT = /^(BX|UX|CX)-\d+/i;
const WIKI = 'https://beyblade.fandom.com/wiki/';

const CATEGORIE: Record<string, string> = {
  blades: 'Blade', lockChips: 'Lock chip', mainBlades: 'Main blade', assistBlades: 'Assist blade',
  overBlades: 'Over blade', ratchets: 'Ratchet', bits: 'Bit',
};

type Registro = Record<string, { data: string; esito: string }>;
interface Mancante { id: string; category: string; motivo: string; url?: string; pagina?: string }
const leggi = <T>(p: string, vuoto: T): T => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : vuoto);

/** Le parti del master per id, con la categoria (chiave dell'array) in `_categoria`. */
function caricaMaster(): Map<string, any> {
  const master = JSON.parse(readFileSync(MASTER, 'utf8')) as Record<string, unknown>;
  const parti = new Map<string, any>();
  for (const [k, v] of Object.entries(master)) if (Array.isArray(v)) for (const p of v) if (p?.id) parti.set(p.id, { ...p, _categoria: k });
  return parti;
}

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

if (cmd === 'verifica') {
  const [esito, ...dopo] = resto;
  const sfondo = esito === 'ok' ? dopo.shift() : undefined;
  const motivo = dopo.join(' ').trim();
  const uso = 'Uso: foto-da-cercare.ts verifica <id> ok tolto|originale "<motivo>"  |  verifica <id> no "<motivo>"';
  if (!id || !motivo || !['ok', 'no'].includes(esito) || (esito === 'ok' && !['tolto', 'originale'].includes(sfondo ?? ''))) {
    console.error(uso); process.exit(1);
  }
  if (!caricaMaster().has(id)) { console.error(`${id}: non e' una parte del master`); process.exit(1); }
  const foto = fotoCaricata(id);
  if (!foto) { console.error(`${id}: nessuna foto caricata in data/foto-caricate/`); process.exit(1); }
  const v = leggiVerifiche();
  v[id] = {
    file: foto.nome, sha256: impronta(foto.percorso), esito: esito as 'ok' | 'no',
    ...(sfondo ? { sfondo: sfondo as 'tolto' | 'originale' } : {}), motivo, data: today(),
  };
  scriviVerifiche(v);
  console.log(`verificata la foto caricata di ${id} (${foto.nome}): ${esito}${sfondo ? ', sfondo ' + sfondo : ''} — ${motivo}`);
  process.exit(0);
}

const mancanti = leggi<{ data?: string; mancanti: Mancante[] }>(MANCANTI, { mancanti: [] });

if (cmd === 'lista') {
  scriviLista();
  process.exit(0);
}

if (cmd && cmd !== '--no-pull') { console.error(`comando sconosciuto: ${cmd}`); process.exit(1); }
await giroGiornaliero(!process.argv.includes('--no-pull'));

// ---------- giro di /update-parts ----------
async function giroGiornaliero(pull: boolean): Promise<void> {
  if (pull) {
    // Le foto caricate arrivano su GitHub: senza pull il server le vedrebbe solo dopo il push
    // della pipeline, un giorno dopo.
    const r = spawnSync('git', ['pull', '--rebase', '--autostash'], { cwd: ROOT, encoding: 'utf8' });
    console.log(r.status === 0 ? 'git pull: ok' : `AVVISO git pull non riuscito (exit ${r.status}): ${(r.stderr || r.stdout).trim().split('\n')[0]}`);
  }
  const parti = caricaMaster();
  const overrides = leggi<Record<string, string>>(OVERRIDES, {});
  const registro = leggi<Registro>(REGISTRO, {});
  const verifiche = leggiVerifiche();
  const oggi = new Date(today());

  const elenco = [];
  const saltate: string[] = [];
  for (const m of mancanti.mancanti) {
    const p = parti.get(m.id);
    if (!p) { saltate.push(`${m.id}: non piu' nel master`); continue; }
    if (p.generic) { saltate.push(`${m.id}: generica`); continue; }
    if (overrides[m.id]) { saltate.push(`${m.id}: ha gia' un override`); continue; }
    const caricata = statoCaricata(m.id, verifiche).stato;
    if (caricata === 'da-verificare' || caricata === 'ok') { saltate.push(`${m.id}: ha una foto caricata`); continue; }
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

  // Foto caricate ancora senza verdetto, per le parti che non hanno una foto su disco.
  const daVerificare = [];
  mkdirSync(ANTEPRIME, { recursive: true });
  for (const [pid, p] of parti) {
    if (existsSync(join(IMMAGINI, `${pid}.png`))) continue;
    const s = statoCaricata(pid, verifiche);
    if (s.stato !== 'da-verificare') continue;
    const scontorno = await provaScontorno(readFileSync(s.foto!.percorso)).catch(() => null);
    let anteprima: string | null = null;
    if (scontorno) {
      // Su fondo grigio scuro: le parti tolte si vedono, i buchi nel pezzo anche.
      anteprima = join(ANTEPRIME, `${pid}-scontorno.png`);
      const { width, height } = await sharp(scontorno.buffer).metadata();
      await sharp({ create: { width: width!, height: height!, channels: 4, background: '#3a3a3a' } })
        .composite([{ input: scontorno.buffer }]).png().toFile(anteprima);
    }
    const m = mancanti.mancanti.find((x) => x.id === pid);
    daVerificare.push({
      id: pid, categoria: CATEGORIE[p._categoria] ?? p._categoria, nomi: p.names,
      prodotti: p.products ?? [], paginaWiki: m?.pagina ?? p.source?.page ?? null,
      foto: s.foto!.percorso, anteprimaScontorno: anteprima,
      scontorno: scontorno ? scontorno.come : `non riuscito: il fondo non e' uniforme`,
    });
  }
  writeFileSync(DA_VERIFICARE, JSON.stringify(daVerificare, null, 2) + '\n');
  console.log(`DA VERIFICARE: ${daVerificare.length}${daVerificare.length ? ' (' + daVerificare.map((d) => d.id).join(', ') + ')' : ''}`);

}

// ---------- lista pubblica ----------
function repoGithub(): string {
  const r = spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: ROOT, encoding: 'utf8' });
  const m = /[:/]([^/:]+\/[^/]+?)(?:\.git)?\s*$/.exec(r.stdout ?? '');
  return m ? m[1] : 'albertocabasvidani/beyblade-x-combo-finder';
}

function linkFoto(url: string): string {
  if (/static\.wikia\.nocookie\.net/.test(url)) {
    const nome = decodeURIComponent(url.split('/revision/')[0].split('/').pop() ?? '');
    return `[${nome}](${WIKI}File:${encodeURIComponent(nome.replace(/ /g, '_'))})`;
  }
  return `[${url.split('/').pop()}](${url})`;
}

function dataIt(d: string): string {
  const [a, m, g] = d.split('-');
  return `${g}/${m}/${a}`;
}

function scriviLista(): void {
  const parti = caricaMaster();
  const verifiche = leggiVerifiche();
  const repo = repoGithub();
  const carica = `https://github.com/${repo}/upload/master/data/foto-caricate`;
  const daCaricare: string[] = [];
  const inVerifica: string[] = [];
  for (const m of mancanti.mancanti) {
    const p = parti.get(m.id);
    if (!p || p.generic) continue;
    const s = statoCaricata(m.id, verifiche);
    const nome = p.names?.hasbro && p.names.hasbro !== p.names.tt ? `${p.names.tt} (Hasbro: ${p.names.hasbro})` : (p.names?.tt ?? m.id);
    const titolo = `### ${nome} — ${CATEGORIE[m.category] ?? m.category}`;
    if (s.stato === 'da-verificare' || s.stato === 'ok') {
      inVerifica.push(`- ${nome}: \`${s.foto!.nome}\``);
      continue;
    }
    const righe = [titolo, '', `- File da caricare: \`${m.id}.png\``];
    righe.push(m.url ? `- Foto sul wiki: ${linkFoto(m.url)}` : '- Foto nota: nessuna. Serve il pezzo da solo, meglio su fondo uniforme');
    if (m.pagina) righe.push(`- Pagina del wiki: [${m.pagina}](${WIKI}${encodeURIComponent(m.pagina.replace(/ /g, '_'))})`);
    if (p.products?.length) righe.push(`- Prodotti: ${p.products.join(', ')}`);
    if (s.stato === 'rifiutata') {
      righe.push(`- Foto caricata il ${dataIt(s.verifica!.data)} non accettata: ${s.verifica!.motivo}. Caricane un'altra con lo stesso nome`);
    }
    daCaricare.push(righe.join('\n'));
  }
  const sconosciuti = fileSconosciuti(new Set(parti.keys()));
  const testo = [
    '# Foto da caricare',
    '',
    `Le parti del catalogo che nessuna fonte scaricabile da' con la foto. Il file lo riscrive ogni giorno la`,
    'pipeline (`scripts/foto-da-cercare.ts lista`): non si modifica a mano.',
    '',
    '## Come si carica',
    '',
    `1. Salva la foto e rinominala col nome indicato sotto (formati: ${ESTENSIONI.map((e) => e.slice(1)).join(', ')}).`,
    `2. Caricala in [data/foto-caricate](${carica}) con «Commit changes».`,
    '3. Al giro successivo il modello controlla che sia il pezzo giusto e la foto va sul sito e nei caroselli.',
    '   Se non la accetta, il motivo compare qui sotto.',
    '',
    `## Da caricare (${daCaricare.length})`,
    '',
    daCaricare.length ? daCaricare.join('\n\n') : 'Nessuna.',
    '',
    ...(inVerifica.length ? [`## Caricate, in verifica (${inVerifica.length})`, '', ...inVerifica, ''] : []),
    ...(sconosciuti.length ? [
      `## File con un nome che non corrisponde a nessuna parte (${sconosciuti.length})`, '',
      ...sconosciuti.map((n) => `- \`${n}\``), '',
      'Il nome deve essere quello indicato sopra, con una delle estensioni accettate.', '',
    ] : []),
    'Non compaiono le parti generiche (il lock chip «Normal»), che non sono un prodotto.',
    '',
  ].join('\n');
  mkdirSync(join(ROOT, 'docs'), { recursive: true });
  const prima = existsSync(LISTA) ? readFileSync(LISTA, 'utf8') : '';
  if (prima !== testo) writeFileSync(LISTA, testo);
  console.log(`lista foto da caricare: ${daCaricare.length} da caricare, ${inVerifica.length} in verifica, ${sconosciuti.length} file sconosciuti${prima === testo ? ' (invariata)' : ''}`);
}
