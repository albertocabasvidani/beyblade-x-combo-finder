/**
 * editorial-lint.ts — Controlli meccanici sulle pagine parte (src/content/parts/*.mdx).
 * Esegui: npm run editorial:lint -- <file.mdx> [...]   oppure   npm run editorial:lint -- --all
 * Una riga per problema (file:riga regola); exit 1 se c'e' almeno un errore, gli avvisi non fanno fallire.
 * Regole di testo: scripts/lib/editorial-blacklist.json. Logica: scripts/lib/editorial-lint.ts.
 */
import { readFileSync, readdirSync } from 'fs';
import { basename, join, resolve } from 'path';
import { loadDb, loadPages, splitFrontmatter, ROOT } from './lib/editorial-data';
import { lintFiles, formatIssue, type LintFile } from './lib/editorial-lint';

function main() {
  const args = process.argv.slice(2);
  const partsDir = join(ROOT, 'src', 'content', 'parts');
  const all = args.includes('--all');
  const paths = all
    ? readdirSync(partsDir).filter((f) => f.endsWith('.mdx')).sort().map((f) => join(partsDir, f))
    : args.filter((a) => !a.startsWith('--')).map((a) => resolve(a));
  if (!paths.length) {
    console.error('Uso: npm run editorial:lint -- <file.mdx> [...]  |  --all');
    process.exit(1);
  }
  const files: LintFile[] = paths.map((p) => ({ name: basename(p), path: p.replace(ROOT + '\\', '').replace(ROOT + '/', '').replace(/\\/g, '/'), raw: readFileSync(p, 'utf8') }));
  const db = loadDb();
  const pages = loadPages();
  const inBatch = new Set(files.map((f) => f.name));
  const others = readdirSync(partsDir).filter((f) => f.endsWith('.mdx') && !inBatch.has(f))
    .map((f) => ({ name: f, body: splitFrontmatter(readFileSync(join(partsDir, f), 'utf8')).body }));
  const issues = lintFiles(files, { db, pages, others });
  for (const i of issues) console.log(formatIssue(i));
  const errors = issues.filter((i) => i.level === 'error').length;
  const warns = issues.length - errors;
  const byRule = new Map<string, number>();
  for (const i of issues.filter((x) => x.level === 'error')) byRule.set(i.rule, (byRule.get(i.rule) ?? 0) + 1);
  console.log(`\n${files.length} file, ${errors} errori, ${warns} avvisi.${byRule.size ? ' Errori per regola: ' + [...byRule].map(([r, n]) => `${r}=${n}`).join(', ') : ''}`);
  process.exit(errors ? 1 : 0);
}

main();
