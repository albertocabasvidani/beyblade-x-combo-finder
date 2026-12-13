/**
 * test-editorial.ts — Test del workflow editoriale: lint, coverage, dossier. Senza runner, assert nudi.
 * Esegui: npm run test:editorial (esce 1 se un controllo fallisce).
 *
 * Le pagine finte sono costruite in memoria da una pagina base che passa il lint senza errori; ogni
 * regola ha un caso positivo (la mutazione fa scattare la regola) e uno negativo (il falso positivo da evitare).
 * Il dossier gira offline (solo cache del wiki): niente rete nei test.
 */
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { loadDb, loadPages, splitFrontmatter, bladeAgg, windowRange, ROOT } from './lib/editorial-data';
import { lintFiles, h2Sequence, type Issue, type LintFile } from './lib/editorial-lint';
import { cleanWikitext, truncate, candidateTitles, descriptiveText } from './lib/editorial-wiki';
import { buildDossier } from './lib/editorial-dossier';
import { coverage } from './editorial-coverage';

let failed = 0;
function check(name: string, cond: boolean, extra = '') {
  if (cond) console.log(`  OK ${name}`);
  else { console.error(`  KO ${name} ${extra}`); failed++; }
}

const db = loadDb();
const pages = loadPages();
const partsDir = join(ROOT, 'src', 'content', 'parts');
const realOthers = (skip: Set<string>) => readdirSync(partsDir).filter((f) => f.endsWith('.mdx') && !skip.has(f))
  .map((f) => ({ name: f, body: splitFrontmatter(readFileSync(join(partsDir, f), 'utf8')).body }));

// ---------- Pagina base ----------
const FM = {
  partId: '"shark-scale"', category: '"blade"',
  title: '"Best Shark Scale Combos: Low Rush and Rush Attack Builds"',
  description: '"The best Shark Scale (Scale Shark) combos in Beyblade X: the Low Rush and Rush builds that win by impact, what ratchets they run, and what counters them."',
  author: '"Alberto"', publishedAt: '2026-12-01', draft: 'false',
};
const BODY = [
  'Shark Scale, sold by Hasbro as Scale Shark, is an attack blade built around a single idea: hit first and end the match before the opponent settles into a stable spin. The shape is low and wide, the contact edge is thick, and almost every part of the design pushes weight into the opening clash. This page explains which builds make that plan work and what stands in its way.',
  '',
  '## Builds that suit Shark Scale',
  '',
  'The blade pairs best with a bit that keeps the launch angle low and the contact patch small. Low Rush does this, and it is the bit most players reach for. Rush is the nearest alternative, a little more forgiving when the stadium floor is worn. On the ratchet side the choice is mostly about height: a taller ratchet raises the centre of mass and makes the blade easier to knock over, while a shorter one keeps it planted but gives up some reach.',
  '',
  'If you are building your first attack deck, start from the [Wizard Rod](/parts/wizard-rod/) comparison: it shows how a stamina blade answers the same bit. The [Blast page](/parts/blast/) covers the Custom Line side of the same attack plan, and the [Hover Wyvern 9-60 Kick](/combos/hover-wyvern-9-60-kick/) build explains the defensive approach in full.',
  '',
  '## How the blade plays',
  '',
  'Shark Scale wins by impact, so launch quality matters more than with most blades. A clean launch at the right angle lets the blade reach the centre with full speed and trade its energy into the opponent in the first second. A weak launch wastes the only advantage the blade has, because its reserves are small and a long exchange favours the other side. Practice the launch before you practise anything else, and test each ratchet and bit change against a known opponent so you can tell what actually changed.',
  '',
  'Players who like a steadier game sometimes pick a heavier ratchet and accept slower acceleration. That trade can work against opponents who rely on a single big hit, but it rarely beats a stamina build that simply outlasts the attack. Keep the stock parts in your bag so you can switch back when the matchup calls for it.',
  '',
  '## What answers it',
  '',
  'Two kinds of opponent make Shark Scale uncomfortable. Stamina blades avoid the clash and wait for the attack to run out of energy, and defence blades take the hit and send the energy back. Both reward patience, so the usual advice is to change the launch timing and aim for the first contact rather than rewriting the whole build. Against a defence blade a lower launch angle often helps, because it reduces the area the opponent can absorb.',
  '',
  '## Where to get it',
  '',
  'The blade came out in a Deck Set from Takara Tomy and in a booster pack from Hasbro. Neither box includes every part of a tournament build, so expect to buy the bit and the ratchet separately. Check the product code on the box before you order, since the Takara Tomy and Hasbro versions use different names for the same blade.',
  '',
].join('\n');

function raw(fm: Record<string, string> = {}, body = BODY): string {
  const f = { ...FM, ...fm };
  return '---\n' + Object.entries(f).filter(([, v]) => v !== '').map(([k, v]) => `${k}: ${v}`).join('\n') + '\n---\n\n' + body;
}
/** Sostituisce un testo del body base, con assert che esista (un replace che non morde non prova niente). */
function mut(from: string, to: string, body = BODY): string {
  if (body.split(from).length !== 2) throw new Error(`mutazione: "${from.slice(0, 40)}" trovato ${body.split(from).length - 1} volte`);
  return body.replace(from, to);
}
const LAST = 'Check the product code on the box before you order, since the Takara Tomy and Hasbro versions use different names for the same blade.';

function run(content: string, name = 'shark-scale.mdx', extra: LintFile[] = []): Issue[] {
  const f: LintFile = { name, path: name, raw: content };
  const batch = [f, ...extra];
  const skip = new Set(batch.map((b) => b.name));
  return lintFiles(batch, { db, pages, others: realOthers(skip) }).filter((i) => i.file === name);
}
const has = (is: Issue[], rule: string, level?: string) => is.some((i) => i.rule === rule && (!level || i.level === level));
function pos(label: string, rule: string, content: string, level = 'error', name?: string, extra?: LintFile[]) {
  const is = run(content, name, extra);
  check(`${label}: scatta ${rule}`, has(is, rule, level), JSON.stringify(is.map((i) => i.rule)));
}
function neg(label: string, rule: string, content: string, name?: string, extra?: LintFile[]) {
  const is = run(content, name, extra);
  check(`${label}: non scatta ${rule}`, !has(is, rule), JSON.stringify(is.filter((i) => i.rule === rule).map((i) => i.message)));
}

console.log('1. Pagina base: nessun errore ne avviso');
const base = run(raw());
check('la pagina base passa il lint', base.length === 0, JSON.stringify(base));

console.log('\n2. Frasi vietate e pattern di testo');
pos('em dash', 'em-dash', raw({}, mut('and what stands in its way.', 'and what stands in its way — plainly.')));
neg('trattino breve', 'em-dash', raw({}, mut('and what stands in its way.', 'and what stands in its way - plainly.')));
pos('doppio trattino', 'double-hyphen', raw({}, mut('and what stands in its way.', 'and what stands in its way -- plainly.')));
neg('trattino in un nome (1-60)', 'double-hyphen', raw({}, mut('and what stands in its way.', 'and what stands in its way, like the 1-60 ratchet.')));
pos('frase vietata game-changer', 'phrase', raw({}, mut('and what stands in its way.', 'and what stands in its way. It is a game-changer.')));
pos('frase vietata a parola intera, maiuscole', 'phrase', raw({}, mut('and what stands in its way.', 'and what stands in its way. Needless To Say, it hits.')));
neg('parola che contiene una frase vietata (robustness no, "delved" no)', 'phrase', raw({}, mut('and what stands in its way.', 'and what stands in its way. The tapestries and the delved edges are not words we use.')));
pos('bullet con grassetto e due punti', 'bold-lead-bullet', raw({}, mut('## Where to get it', '- **Launch:** hit first\n\n## Where to get it')));
pos('bullet con grassetto e punto', 'bold-lead-bullet', raw({}, mut('## Where to get it', '- **Launch.** Hit first\n\n## Where to get it')));
neg('bullet con link in grassetto', 'bold-lead-bullet', raw({}, mut('## Where to get it', '- [**Wizard Rod**](/parts/wizard-rod/) is the stamina answer.\n\n## Where to get it')));
neg('bullet semplice', 'bold-lead-bullet', raw({}, mut('## Where to get it', '- Launch first\n\n## Where to get it')));
pos('not just ... but', 'not-just', raw({}, mut('and what stands in its way.', 'and what stands in its way. It is not just fast, but also heavy.')));
pos('not only ... but also', 'not-just', raw({}, mut('and what stands in its way.', 'and what stands in its way. It is not only fast but also heavy.')));
pos('isn\'t just', 'not-just', raw({}, mut('and what stands in its way.', "and what stands in its way. It isn't just a bit.")));
pos('more than just', 'not-just', raw({}, mut('and what stands in its way.', 'and what stands in its way. It is more than just a bit.')));
neg('"not" senza just', 'not-just', raw({}, mut('and what stands in its way.', 'and what stands in its way. It is not fast but it is heavy.')));
pos('domanda retorica', 'rhetorical-question', raw({}, mut('and what stands in its way.', 'and what stands in its way.\n\nIs it worth running?')), 'warn');
neg('domanda sotto Quick answers', 'rhetorical-question', raw({}, mut('## Where to get it', '## Quick answers\n\nIs it worth running?\n\n## Where to get it')));
pos('paragrafo finale Overall', 'closing-recap', raw({}, BODY + '\nOverall, a strong pick for attackers.\n'));
pos('paragrafo finale So,', 'closing-recap', raw({}, BODY + '\nSo, pick it up and launch.\n'));
neg('Overall a meta pagina', 'closing-recap', raw({}, mut('Rush is the nearest alternative', 'Overall the Rush bit is the nearest alternative') ));
pos('punto esclamativo', 'exclamation', raw({}, mut('and what stands in its way.', 'and what stands in its way. Launch hard!')));
neg('nessun punto esclamativo (immagine markdown)', 'exclamation', raw({}, mut('## Where to get it', '![box](/images/parts/shark-scale.png)\n\n## Where to get it')));
pos('emoji', 'emoji', raw({}, mut('and what stands in its way.', 'and what stands in its way. \u{1F525}')));
neg('simbolo di marchio non e\' emoji', 'emoji', raw({}, mut('and what stands in its way.', 'and what stands in its way. Beyblade™ is a trademark.')));

console.log('\n3. Frontmatter');
pos('title che non comincia con Best <nome> Combos', 'fm-title-start', raw({ title: '"Shark Scale Combos for Attackers: Low Rush and Rush Builds"' }));
pos('title troppo corto', 'fm-title-length', raw({ title: '"Best Shark Scale Combos"' }));
pos('title troppo lungo', 'fm-title-length', raw({ title: '"Best Shark Scale Combos: Low Rush and Rush Attack Builds Explained"' }));
neg('title nei limiti', 'fm-title-length', raw());
pos('description corta', 'fm-description-length', raw({ description: '"Shark Scale (Scale Shark) combos."' }));
pos('description lunga', 'fm-description-length', raw({ description: '"' + 'The best Shark Scale (Scale Shark) combos in Beyblade X. '.repeat(4) + '"' }));
pos('description senza nome Hasbro', 'fm-description-hasbro', raw({ description: '"The best Shark Scale combos in Beyblade X: the Low Rush and Rush builds that win by impact, what ratchets they run, and what counters them in play."' }));
neg('description col nome Hasbro', 'fm-description-hasbro', raw());
pos('draft true', 'fm-draft', raw({ draft: 'true' }));
pos('partId non nel master', 'fm-partid', raw({ partId: '"non-esiste"' }), 'error', 'non-esiste.mdx');
pos('partId diverso dal file', 'fm-partid-file', raw(), 'error', 'altro-nome.mdx');
neg('partId uguale al file', 'fm-partid-file', raw());
pos('category diversa dal master', 'fm-category', raw({ category: '"bit"' }));

console.log('\n4. Body: struttura e link');
pos('H1 nel body', 'h1', raw({}, '# Titolo\n\n' + BODY));
neg('niente H1', 'h1', raw());
pos('troppo corto', 'word-count', raw({}, BODY.split('\n\n').slice(0, 5).join('\n\n')));
pos('troppo lungo', 'word-count', raw({}, BODY + '\n' + BODY.split('\n\n').slice(4, 12).join('\n\n').repeat(3)));
neg('lunghezza giusta', 'word-count', raw());
pos('meno di 3 titoli ##', 'h2-count', raw({}, BODY.replace(/^## What answers it$/m, 'What answers it').replace(/^## Where to get it$/m, 'Where to get it')));
neg('titoli ## sufficienti', 'h2-count', raw());
pos('meno di 3 link interni', 'internal-links', raw({}, mut('[Wizard Rod](/parts/wizard-rod/)', 'Wizard Rod')));
neg('3 link interni', 'internal-links', raw());
pos('link a pagina che non esiste', 'internal-link-missing', raw({}, mut('/parts/blast/', '/parts/non-esiste/')));
neg('link a pagine che esistono', 'internal-link-missing', raw());
// Una lama del master senza pagina su disco: il test non dipende da quali pagine sono già state scritte.
const NO_PAGE = (db.master.blades ?? []).map((p) => p.id).find((id) => !readdirSync(partsDir).includes(`${id}.mdx`))!;
check('esiste una lama del master senza pagina, per i test sul lotto', !!NO_PAGE);
pos('link a una pagina del lotto non ancora pubblicata, da sola', 'internal-link-missing', raw({}, mut('/parts/blast/', `/parts/${NO_PAGE}/`)));
neg('link a una pagina del lotto passata nella stessa chiamata', 'internal-link-missing', raw({}, mut('/parts/blast/', `/parts/${NO_PAGE}/`)), 'shark-scale.mdx',
  [{ name: `${NO_PAGE}.mdx`, path: `${NO_PAGE}.mdx`, raw: raw({ partId: `"${NO_PAGE}"` }, 'Un testo del tutto diverso e corto per il lotto.') }]);
pos('link esterno', 'external-link', raw({}, mut('and what stands in its way.', 'and what stands in its way (see https://example.com/page).')));
neg('nessun link esterno', 'external-link', raw());
pos('anchor text ripetuto', 'anchor-duplicate', raw({}, mut('[Blast page]', '[Wizard Rod]')));
neg('anchor text diversi', 'anchor-duplicate', raw());
pos('nome della parte assente dal primo paragrafo', 'part-name-first-paragraph', raw({}, mut('Shark Scale, sold by Hasbro as Scale Shark, is an attack blade', 'This attack blade')), 'warn');
neg('nome della parte nel primo paragrafo', 'part-name-first-paragraph', raw());

console.log('\n5. Numeri che invecchiano');
const aging = (s: string) => raw({}, mut('and what stands in its way.', `and what stands in its way. ${s}`));
for (const s of ['It collected 12 placements last week.', 'It took 5 events in a row.', 'It holds 40% of the top cuts.', 'It has 30 top cuts.', 'It scored 8 in the model.', 'It is ranked #2 overall.', 'It sits at #1.', 'As of September 2026 it is common.', 'It is common this month.', 'It was weaker last month.', 'It is currently ranked high.', 'It is everywhere right now.', 'It reached 25 percent of the field.', 'It has 14 wins on the board.', 'It has one source so far.', 'The tables are recalculated every day.', 'It has no stat line on this site yet.']) {
  pos(`invecchia: "${s}"`, 'aging-number', aging(s));
}
for (const s of ['The 1-60 ratchet wins most builds.', 'The UX-15 set has it.', 'Look at BX-48 and CX-11 too.', 'Hasbro sells it as G2731 or F9580.', 'The M-85 ratchet is rare.', 'It has 70 attack and 15 defense with 15 stamina.', 'It weighs 47.5 grams.', 'The 2025 World Championship used it.', 'The 9-70 ratchet events are not counted here.', 'It won Neophoenix @ QACL #3 in November 2026.', 'It won DFW Beyblades Weekly Tournament #183.', 'It won Heavens Piercer #5: SPIRAL WARS.', 'It won LGHS Ranked Season 2 #9 in June.']) {
  neg(`non invecchia: "${s}"`, 'aging-number', aging(s));
}

// Il nome proprio di un evento presente nei dati non fa scattare le regole sul testo, qualunque cosa contenga.
const eventWith = (re: RegExp) => { for (const c of db.combos) for (const p of c.evidence?.placements ?? []) if (p.eventName && re.test(p.eventName)) return p.eventName; return ''; };
for (const [what, re, rule] of [['«(#N)»', /\(#\d+\)/, 'aging-number'], ['un numero con «Year»', /\d+ Year /, 'aging-number'], ['un punto esclamativo', /!/, 'exclamation']] as const) {
  const ev = eventWith(re);
  check(`i dati hanno un evento con ${what}`, !!ev);
  if (ev) neg(`nome di evento dei dati con ${what}: "${ev}"`, rule, aging(`It won ${ev} with 40 players.`));
}

console.log('\n6. Componente AmazonLink');
const az = (n: number, part = 'low-rush') => raw({}, mut(LAST, LAST + ' ' + Array.from({ length: n }, () => `<AmazonLink part="${part}">Low Rush</AmazonLink>`).join(' ')));
neg('2 tag validi', 'amazon-count', az(2));
neg('2 tag validi: part valido', 'amazon-part', az(2));
pos('3 tag', 'amazon-count', az(3));
pos('part non nel master', 'amazon-part', az(1, 'non-esiste'));
pos('tag senza part', 'amazon-part', raw({}, mut(LAST, LAST + ' <AmazonLink>Low Rush</AmazonLink>')));
pos('URL amazon a mano', 'amazon-url', raw({}, mut(LAST, LAST + ' See https://www.amazon.com/dp/B0TEST1234 for the box.')));
neg('URL amazon a mano non conta come link esterno generico', 'external-link', raw({}, mut(LAST, LAST + ' See https://www.amazon.com/dp/B0TEST1234 for the box.')));

console.log('\n7. Somiglianza');
const copy: LintFile = { name: 'wizard-rod.mdx', path: 'wizard-rod.mdx', raw: raw({ partId: '"wizard-rod"', title: '"Best Wizard Rod Combos: Low Rush and Rush Attack Builds"' }) };
/** Lint di un lotto di due file: i problemi del secondo, confrontato col primo. */
function second(a: LintFile, b: LintFile): Issue[] {
  return lintFiles([a, b], { db, pages, others: realOthers(new Set([a.name, b.name])) }).filter((i) => i.file === b.path);
}
const sharkFile: LintFile = { name: 'shark-scale.mdx', path: 'shark-scale.mdx', raw: raw() };
check('stesso body in due pagine del lotto: scatta similarity', has(second(sharkFile, copy), 'similarity'));
neg('body diversi', 'similarity', raw(), 'shark-scale.mdx', [{ name: 'clock-mirage.mdx', path: 'clock-mirage.mdx', raw: raw({ partId: '"clock-mirage"' }, 'Un testo del tutto diverso e corto per il lotto, con parole che non stanno in nessun altro body del sito.') }]);
check('sequenza di titoli ## senza il nome della parte', JSON.stringify(h2Sequence('## Best Shark Scale builds\n\n## Counters\n', db.parts.get('shark-scale'), 'shark-scale')) === JSON.stringify(['best builds', 'counters']));
{
  const a = raw({}, '## Best Shark Scale builds\n\ntesto uno\n\n## Counters\n\ntesto\n\n## Buying\n\ntesto');
  const b: LintFile = { name: 'wizard-rod.mdx', path: 'wizard-rod.mdx', raw: raw({ partId: '"wizard-rod"' }, '## Best Wizard Rod builds\n\naltro scritto qui\n\n## Counters\n\naltro\n\n## Buying\n\naltro') };
  const aF: LintFile = { name: 'shark-scale.mdx', path: 'shark-scale.mdx', raw: a };
  check('stessa sequenza di titoli: scatta h2-sequence', has(second(aF, b), 'h2-sequence', 'warn'));
  const c: LintFile = { name: 'wizard-rod.mdx', path: 'wizard-rod.mdx', raw: raw({ partId: '"wizard-rod"' }, '## Best Wizard Rod builds\n\naltro scritto qui\n\n## Matchups\n\naltro\n\n## Buying\n\naltro') };
  check('sequenza di titoli diversa: non scatta h2-sequence', !has(second(aF, c), 'h2-sequence'));
}

console.log('\n8. Coverage');
const rows = coverage(db, 'blade');
const masterBlades = db.master.blades.length + db.master.mainBlades.length;
check(`tutte le lame del master (${masterBlades}) compaiono, anche con zero piazzamenti`, rows.length === masterBlades && rows.some((r) => r.topCut365 === 0));
const ss = rows.find((r) => r.id === 'shark-scale');
const bl = rows.find((r) => r.id === 'blast');
check('shark-scale: lama BX con pagina, piazzamenti e prima uscita', !!ss && ss.hasPage && ss.topCut365 > 0 && ss.category === 'blade' && !!ss.firstRelease);
check('blast: Main Blade CX con pagina', !!bl && bl.hasPage && bl.category === 'mainBlade' && bl.line === 'cx');
{
  const { from, to } = windowRange(db, 365);
  let n = 0;
  for (const c of db.combos) if (c.blade === 'shark-scale') for (const p of c.evidence?.placements ?? []) if (p.date && p.date >= from && p.date <= to) n++;
  check(`shark-scale: piazzamenti a 365 giorni ricontati dai dati (${n}) = coverage (${ss?.topCut365})`, n === ss?.topCut365 && n === bladeAgg(db, 365).get('shark-scale')?.topCut);
  const { from: f30, to: t30 } = windowRange(db, 30);
  let w = 0;
  for (const c of db.combos) if (c.mainBlade === 'blast' && c.line === 'cx') for (const p of c.evidence?.placements ?? []) if (p.date && p.date >= f30 && p.date <= t30 && p.placement === 1) w++;
  check(`blast: vittorie a 30 giorni ricontate dai dati (${w}) = coverage (${bl?.wins30})`, w === bl?.wins30);
}
check('recent e announced sono mutuamente esclusivi', rows.every((r) => !(r.recent && r.announced)));
const bits = coverage(db, 'bit');
check('bit: low-rush presente con piazzamenti', bits.some((r) => r.id === 'low-rush' && r.topCut365 > 0) && bits.length === db.master.bits.length);
const ratchets = coverage(db, 'ratchet');
check('ratchet: 1-60 presente con piazzamenti', ratchets.some((r) => r.id === '1-60' && r.topCut365 > 0) && ratchets.length === db.master.ratchets.length);

console.log('\n9. Dossier (offline)');
const sections = ['## Identity', '## Prodotti', '## Risultati nei tornei', '## Estratti dal wiki', '## Collegamenti interni possibili', '## File da creare'];
const NOTICE = "Questi numeri cambiano ogni giorno: nel testo dell'articolo non vanno citati; servono a capire quali build e quali parti contano.";
async function dossiers() {
  const dSS = await buildDossier(db, 'shark-scale', { offline: true, also: ['clock-mirage'], pages });
  check('shark-scale: tutte le sezioni', sections.every((s) => dSS.includes(s)));
  check('shark-scale: avviso sui numeri che cambiano', dSS.includes(NOTICE));
  check('shark-scale: lo slug da creare, partId e category', dSS.includes('src/content/parts/shark-scale.mdx') && dSS.includes('- partId: shark-scale') && dSS.includes('- category: blade'));
  check('shark-scale: nome Hasbro e prodotto UX-15', dSS.includes('Scale Shark') && dSS.includes('UX-15'));
  check('shark-scale: nessun prezzo riportato', !/\$\d|USD|JPY \d|listino/i.test(dSS.replace('Nessun prezzo: non riportare listini.', '')));
  check('shark-scale: pagina del lotto (--also) elencata', dSS.includes('/parts/clock-mirage/ | Best Clock Mirage Combos'));
  const row365 = dSS.split('\n').find((l) => l.startsWith('| 365 giorni'));
  const a365 = bladeAgg(db, 365).get('shark-scale');
  check(`shark-scale: riga 365 giorni del dossier coincide coi dati (${a365?.topCut} piazzamenti, ${a365?.wins} vittorie)`, !!row365 && !!a365 && row365.includes(`| ${a365.topCut} | ${a365.wins} | ${a365.events} |`), row365);
  check('shark-scale: wiki trovato in cache o dichiarato assente', dSS.includes('Pagina: ') || dSS.includes('pagina wiki non trovata'));

  const dBL = await buildDossier(db, 'blast', { offline: true, pages });
  check('blast (Main Blade CX): sezioni e lock chip, assist e over blade', sections.every((s) => dBL.includes(s)) && dBL.includes('Lock chip più usati') && dBL.includes('Assist blade più usate') && dBL.includes('Over blade più usate'));
  check('blast: categoria mainBlade', dBL.includes('- category: mainBlade'));
  check('blast: estratti wiki di assist blade e lock chip, e come leggere le build CX', dBL.includes('### Assist Blade ') && dBL.includes('### Lock Chip ') && dBL.includes('Come leggere le build CX'));
  check('blast: sezione Parti citate con debutto e prodotti di ratchet, bit, lock chip, assist', dBL.includes('## Parti citate') && dBL.includes('Lock chip elencati nella scheda') && dBL.includes('Assist blade elencati nella scheda') && dBL.includes('prodotti che la contengono'));
  check('blast: sigle dei mercati sciolte in testa ai Prodotti', /## Prodotti[^\n]*\n- Sigle dei mercati[^\n]*JP = Giappone/.test(dBL));

  const dLR = await buildDossier(db, 'low-rush', { offline: true, pages });
  check('low-rush (bit): sezioni, lame con cui e\' usato, quota fra i bit', sections.every((s) => dLR.includes(s)) && dLR.includes('Lame con cui questo bit è più usato') && dLR.includes('Quota fra i bit'));
  check('low-rush: nessuna sezione di build per lama', !dLR.includes('Lock chip più usati'));

  let threw = false;
  try { await buildDossier(db, 'non-esiste', { offline: true, pages }); } catch { threw = true; }
  check('partId inesistente: errore chiaro', threw);
}

console.log('\n10. Pulizia del wikitext');
const wt = "{{Infobox|a=b}}'''Foo''' is a [[Blade|blade]] with<ref>nota</ref> [[File:a.png|thumb|didascalia [[link]]]] <!-- x --> more text.\n\n==Description==\nFoo has [[Bit]]s.{{Note|x}}\n";
const cl = cleanWikitext(wt);
check('template, ref, file e commenti rimossi, link ridotti all\'etichetta', cl.includes('Foo is a blade with') && !/[{}\[\]<>]/.test(cl), cl);
check('truncate rispetta il massimo', truncate('parola '.repeat(100), 50).length <= 60);
{
  const t = 'Prima frase lunga abbastanza. Seconda frase con 5.5 millimetri di altezza. Terza frase che non entra nel tetto e si interrompe a meta';
  const r = truncate(t, 90);
  check('truncate taglia sull\'ultimo punto fermo entro il tetto', r === 'Prima frase lunga abbastanza. Seconda frase con 5.5 millimetri di altezza.', r);
  check('truncate non spezza un decimale (5.5) come fine frase', truncate('Altezza 5.5 millimetri e altro ancora senza punti fermi per un bel po di parole', 20).endsWith('[...]'));
  check('truncate lascia intero un testo sotto il tetto', truncate('Breve.', 50) === 'Breve.');
}
{
  const ct = (id: string) => candidateTitles(db.parts.get(id)!);
  check('titoli candidati: Metal Blade per le Main Blade (delta, tread)', ct('delta').includes('Metal Blade - Delta') && ct('tread').includes('Metal Blade - Tread'));
  check('titoli candidati: nome senza spazi (LusterDragoon)', ct('luster-dragoon').includes('Blade - LusterDragoon'));
}
check('descriptiveText prende la sezione Description', descriptiveText(wt, 500).includes('[Description] Foo has Bits.'));
check('titoli candidati con i prefissi della categoria', candidateTitles(db.parts.get('shark-scale')!).includes('Blade - Scale Shark') && candidateTitles(db.parts.get('low-rush')!).includes('Bit - Low Rush'));

dossiers().then(() => {
  console.log(failed === 0 ? '\nTutti i controlli passati.' : `\n${failed} controlli FALLITI.`);
  process.exit(failed === 0 ? 0 : 1);
});
