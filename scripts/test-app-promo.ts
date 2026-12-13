/**
 * test-app-promo.ts — ogni pagina HTML di dist/ ha esattamente un blocco di invito all'app BeyMate
 * (src/components/app-promo.astro, montato da base-layout.astro), con i due link giusti.
 * Esegui dopo la build: npm run test:app-promo [cartella] (esce 1 se un controllo fallisce).
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'fs';
import { join, relative } from 'path';
import { appLinks } from '../src/lib/app-links';

const ROOT = join(import.meta.dirname, '..');
const DIST = process.argv[2] ?? join(ROOT, 'dist');
const atteso = appLinks('footer');

let failed = 0;
function ko(msg: string) { console.error(`  KO ${msg}`); failed++; }

if (!existsSync(DIST)) { console.error('dist/ non esiste: lanciare prima npm run build'); process.exit(1); }

function htmlFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return htmlFiles(p);
    return name.endsWith('.html') ? [p] : [];
  });
}

/** Il tag <a …> con quel data-testid, o null. */
function anchor(html: string, testid: string): string | null {
  return html.match(new RegExp(`<a\\b[^>]*data-testid="${testid}"[^>]*>`))?.[0] ?? null;
}

const files = htmlFiles(DIST);
for (const file of files) {
  const rel = relative(DIST, file).replace(/\\/g, '/');
  const html = readFileSync(file, 'utf8');
  const blocchi = (html.match(/data-testid="app-promo"/g) ?? []).length;
  if (blocchi !== 1) { ko(`${rel}: ${blocchi} blocchi app-promo, atteso 1`); continue; }
  for (const [testid, href] of [['app-promo-play', atteso.play], ['app-promo-appstore', atteso.appStore]] as const) {
    const a = anchor(html, testid);
    if (!a) { ko(`${rel}: manca il link ${testid}`); continue; }
    const h = a.match(/href="([^"]*)"/)?.[1]?.replace(/&amp;/g, '&');
    if (h !== href) ko(`${rel}: ${testid} punta a ${h}, atteso ${href}`);
    if (!/rel="[^"]*\bnoopener\b/.test(a)) ko(`${rel}: ${testid} senza rel="noopener"`);
  }
}

for (const f of ['beymate-icon.png', 'google-play-badge.png', 'app-store-badge.svg']) {
  if (!existsSync(join(DIST, 'images', 'app', f))) ko(`images/app/${f} non sta in dist/`);
}

console.log(`${files.length} pagine controllate`);
if (files.length === 0) ko('nessuna pagina HTML in dist/');
if (failed) { console.error(`${failed} controlli falliti`); process.exit(1); }
console.log('OK: ogni pagina ha un solo blocco app-promo coi link attesi');
