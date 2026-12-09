/**
 * test-wbo-site.ts — Golden test della lettura del sito WBO nuovo (scripts/lib/wbo-site-parse.ts) su
 * ritagli di pagine vere (scripts/fixtures/wbo-site/), più la risoluzione delle combo nel formato del
 * sito ("WizardRod 1-60H") col resolver esistente.
 *
 * Esegui: npx tsx scripts/test-wbo-site.ts
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { parseEventPage, parseListPage, parsePodium, siteToNormEvents, decodeEntities, slugFromUrl, SITE_START, type SiteEvent } from './lib/wbo-site-parse';
import { buildResolver, parseComboLine } from './lib/wbo-parse';

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, extra = '') {
  if (cond) pass++;
  else { fail++; console.error(`  FAIL: ${name}${extra ? ' — ' + extra : ''}`); }
}
const FIX = join(import.meta.dirname, 'fixtures', 'wbo-site');
const URL_IZMIR = 'https://worldbeyblade.org/tournaments/beyblade-izmir-unranked-x-1-reaper-blader-special/';

// --- pagina evento ---
const res = parseEventPage(readFileSync(join(FIX, 'evento-izmir.html'), 'utf8'), URL_IZMIR);
check('evento letto', res.ok, res.ok ? '' : res.reason);
if (res.ok) {
  const e = res.event;
  check('slug', e.slug === 'beyblade-izmir-unranked-x-1-reaper-blader-special', e.slug);
  check('nome con caratteri non ASCII', e.name === 'Beyblade İzmir – Unranked X #1 | Reaper Blader Special', e.name);
  check('data da JSON-LD', e.date === '2026-12-06', e.date);
  check('giocatori', e.players === 31, String(e.players));
  check('stadio', e.stadium === 'xtreme', String(e.stadium));
  check('formato', e.format === 'X Format', e.format);
  check('concluso', e.completed);
  check('podio a tre', e.podium.map((p) => p.rank).join(',') === '1,2,3', JSON.stringify(e.podium));
  // 1° nell'ordine della pagina è il 2°: il podio si ordina per posizione, non per posizione nell'HTML.
  check('1° posto, combo della fase finale', e.podium[0].combos.join(' / ') === 'HellsNether P / CobaltDragoon 5-50E / WizardRod 1-60H', e.podium[0].combos.join(' / '));
  // Il 2° ha un deck di 4 (GolemRock solo in prima fase): si prendono le 3 della fase finale.
  check('2° posto senza la combo della sola prima fase', e.podium[1].combos.join(' / ') === 'SharkScale 1-70LR / DranStrike 3-60K / WizardRod 9-60FB', e.podium[1].combos.join(' / '));
  check('3° posto', e.podium[2].combos.length === 3, e.podium[2].combos.join(' / '));
}

check('pagina senza JSON-LD → errore', !parseEventPage('<html><body>Just a moment...</body></html>', URL_IZMIR).ok);
check('pagina senza risultati → podio vuoto', parsePodium('<section class="t-res"></section>').length === 0);

// Torneo a fase unica: niente t-res-pod-final, si prendono le combo del deck.
const soloDeck = '<ol class="t-res-podium"><li class="t-res-pod is-1st"><div class="t-res-pod-deck"><ul class="t-res-pod-combos">'
  + '<li class="t-res-combo">AeroPegasus <span class="t-res-combo-rest">1-50R</span></li></ul></div></li></ol>';
check('fase unica → combo del deck', parsePodium(soloDeck)[0]?.combos.join() === 'AeroPegasus 1-50R');

// --- elenco ---
const list = parseListPage(readFileSync(join(FIX, 'elenco-x.html'), 'utf8'));
check('elenco letto', !!list);
if (list) {
  check('3 link nel ritaglio', list.links.length === 3, String(list.links.length));
  check('primo link', list.links[0] === 'https://worldbeyblade.org/tournaments/okanagan-monthly-2/', list.links[0]);
  check('totale eventi', list.total === 381, String(list.total));
  check('ultima pagina', list.maxPage === 13, String(list.maxPage));
}
check('pagina Cloudflare non è un elenco', parseListPage('<title>Just a moment...</title>') === null);

// --- utilità ---
check('entità', decodeEntities('Pok&eacute; &amp; &#8211; &#x2019;') === 'Pok&eacute; & – ’');
check('slug da URL', slugFromUrl('https://worldbeyblade.org/tournaments/abc-1/?x=1') === 'abc-1');

// --- verso l'assemblaggio ---
const base: SiteEvent = { slug: 's', url: 'u', name: 'N', date: '2026-11-01', format: 'X Format', completed: true, podium: [{ rank: 1, combos: ['WizardRod 1-60H'] }] };
const norm = siteToNormEvents([
  base,
  { ...base, slug: 'prima', date: '2026-10-25' },
  { ...base, slug: 'aperto', completed: false },
  { ...base, slug: 'senza-podio', podium: [] },
]);
check('fuori: prima di SITE_START, non concluso, senza podio', norm.length === 1 && norm[0].eventId === 'wbo-site-s', JSON.stringify(norm.map((n) => n.eventId)));
check('SITE_START', SITE_START === '2026-10-26');

// --- combo nel formato del sito, col resolver esistente ---
const r = buildResolver();
const id = (l: string) => { const x = parseComboLine(r, l); return x.ok ? x.combo.id : null; };
check('WizardRod 1-60H', id('WizardRod 1-60H') === 'wizard-rod-1-60-hexa', String(id('WizardRod 1-60H')));
check('SharkScale 1-70LR', id('SharkScale 1-70LR') === 'shark-scale-1-70-low-rush', String(id('SharkScale 1-70LR')));
check('SharkScale 3-60Nr', id('SharkScale 3-60Nr') === 'shark-scale-3-60-narrow', String(id('SharkScale 3-60Nr')));
check('HellsNether P (senza ratchet)', id('HellsNether P') === 'hellsnether-point', String(id('HellsNether P')));
check('SiegSuperion 1-60R (nome occidentale)', id('SiegSuperion 1-60R') === 'suppress-superion-1-60-rush', String(id('SiegSuperion 1-60R')));
// Versione 2.0 = prodotto nuovo (BX-53), id a parte rispetto all'originale.
check('KnightShield (Version 2.0) = knight-shield-v2', id('KnightShield (Version 2.0) 9-60H') === 'knight-shield-v2-9-60-hexa', String(id('KnightShield (Version 2.0) 9-60H')));
check('KnightShield 9-60H resta l\u2019originale', id('KnightShield 9-60H') === 'knight-shield-9-60-hexa', String(id('KnightShield 9-60H')));
// Nome con le parole invertite (Takara Tomy contro Hasbro) e senza spazio.
check('BisonValor FB = Valor Bison a ratchet integrato', id('BisonValor FB') === 'valor-bison-free-ball', String(id('BisonValor FB')));
check('HorusShatter 5-60U = Shatter Horus', id('HorusShatter 5-60U') === 'shatter-horus-5-60-unite', String(id('HorusShatter 5-60U')));
// Ratchet di metallo M-NN e bit in sigla MT.
check('HeavensRing M-85FB (ratchet di metallo)', id('HeavensRing M-85FB') === 'heavens-ring-M-85-free-ball', String(id('HeavensRing M-85FB')));
check('SharkScale 3-60MT (Metal Taper)', id('SharkScale 3-60MT') === 'shark-scale-3-60-metal-taper', String(id('SharkScale 3-60MT')));
// Lock chip generico "Normal" = qualsiasi lock chip non di metallo.
check('NormalDelta PH3-60LR: lock chip generico', id('NormalDelta PH3-60LR') === 'normal-peak-delta-heavy-3-60-low-rush', String(id('NormalDelta PH3-60LR')));


console.log(`\n${pass} passed, ${fail} failed.`);
if (fail) process.exit(1);
