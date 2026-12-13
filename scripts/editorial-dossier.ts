/**
 * editorial-dossier.ts — Scheda di fatti per chi scrive la pagina di una parte.
 * Esegui: npm run editorial:dossier -- <partId> [<partId>...] [--also id,id,...] [--offline]
 * Scrive tmp/editorial/dossier/<partId>.md. --also elenca come collegabili le pagine parte dello stesso lotto;
 * --offline usa solo la cache del wiki (tmp/editorial/wiki-cache/).
 */
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { loadDb, loadPages, OUT_DIR } from './lib/editorial-data';
import { buildDossier } from './lib/editorial-dossier';

async function main() {
  const args = process.argv.slice(2);
  const ids: string[] = [];
  let also: string[] = [];
  let offline = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--also') also = (args[++i] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (args[i] === '--offline') offline = true;
    else ids.push(args[i]);
  }
  if (!ids.length) {
    console.error('Uso: npm run editorial:dossier -- <partId> [<partId>...] [--also id,id,...] [--offline]');
    process.exit(1);
  }
  const db = loadDb();
  const pages = loadPages();
  const dir = join(OUT_DIR, 'dossier');
  mkdirSync(dir, { recursive: true });
  let failed = 0;
  for (const id of ids) {
    try {
      const md = await buildDossier(db, id, { also, offline, pages });
      const file = join(dir, `${id}.md`);
      writeFileSync(file, md, 'utf8');
      console.log(`OK ${id}: ${file} (${md.length} caratteri)`);
    } catch (e) {
      failed++;
      console.error(`KO ${id}: ${(e as Error).message}`);
    }
  }
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('editorial-dossier.ts')) main();
