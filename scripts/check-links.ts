/**
 * check-links.ts — ogni link e ogni risorsa interna citata dalle pagine HTML di dist/ (href e src che
 * cominciano con «/» o con l'indirizzo del sito) esiste in dist/. Un link interno rotto risponde 404 a
 * chi clicca e a Google, e una build non se ne accorge: lo si controlla qui, prima della pubblicazione.
 * Esegui dopo la build: npm run test:links [cartella] (esce 1 se trova un link rotto).
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'fs';
import { join, relative, sep } from 'path';

const ROOT = join(import.meta.dirname, '..');
const DIST = process.argv[2] ?? join(ROOT, 'dist');
const SITE = 'https://beybladexcombos.com';

if (!existsSync(DIST)) { console.error('dist/ non esiste: lanciare prima npm run build'); process.exit(1); }

function htmlFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return htmlFiles(p);
    return name.endsWith('.html') ? [p] : [];
  });
}

/** Il file di dist/ che serve quel percorso, o null se non c'è. */
function resolve(urlPath: string): string | null {
  const clean = decodeURI(urlPath.split(/[?#]/)[0]);
  const candidates = clean.endsWith('/')
    ? [join(DIST, clean, 'index.html')]
    : [join(DIST, clean), join(DIST, clean, 'index.html'), join(DIST, `${clean}.html`)];
  return candidates.find((c) => existsSync(c) && statSync(c).isFile()) ?? null;
}

const pages = htmlFiles(DIST);
const broken = new Map<string, Set<string>>(); // link -> pagine che lo citano
let checked = 0;
for (const file of pages) {
  const html = readFileSync(file, 'utf8');
  const page = '/' + relative(DIST, file).split(sep).join('/').replace(/index\.html$/, '');
  for (const m of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    let u = m[1].replace(/&amp;/g, '&');
    if (u.startsWith(SITE)) u = u.slice(SITE.length) || '/';
    if (!u.startsWith('/') || u.startsWith('//')) continue;
    checked++;
    if (resolve(u)) continue;
    const key = u.split(/[?#]/)[0];
    if (!broken.has(key)) broken.set(key, new Set());
    broken.get(key)!.add(page);
  }
}

console.log(`${pages.length} pagine, ${checked} link e risorse interne controllati`);
if (broken.size) {
  for (const [u, from] of broken) console.error(`  KO ${u} non esiste in dist/ (citato da ${[...from].slice(0, 3).join(', ')}${from.size > 3 ? ` e altre ${from.size - 3}` : ''})`);
  console.error(`${broken.size} link interni rotti`);
  process.exit(1);
}
console.log('OK: ogni link interno porta a una pagina o a un file di dist/');
