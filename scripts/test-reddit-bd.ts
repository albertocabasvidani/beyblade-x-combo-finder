/**
 * test-reddit-bd.ts — Golden test della conversione dei record Bright Data (scrape-reddit.ts).
 * Nessuna rete: i record sono costruiti sulla forma vista nella risposta vera del 13/11/2026.
 *
 * Uso: npx tsx scripts/test-reddit-bd.ts
 */
import { daRecord, parlaDiTorneo, codiceUscita, rifiutoNostro } from './scrape-reddit';

let falliti = 0;
function check(nome: string, ok: boolean, dettaglio = '') {
  console.log(`${ok ? 'ok  ' : 'KO  '} ${nome}${ok ? '' : ` ${dettaglio}`}`);
  if (!ok) falliti++;
}

const record = {
  post_id: 't3_1xuykn1',
  url: 'https://www.reddit.com/r/Beyblade/comments/1xuykn1/almost_top_cut/',
  title: 'Almost top cut',
  description: 'Went 4-1 with Wizard Rod 1-60 Hexa and missed the cut on tiebreakers. Read more',
  num_upvotes: 8,
  date_posted: '2026-11-13T04:37:45.708Z',
  comments: [
    { comment: 'nice', replies: [{ reply: 'Shark Scale 3-60 Low Rush did great for me this weekend' }] },
    { comment: 'What bit did you run on the Wizard Rod in swiss?', replies: [] },
  ],
};

const p = daRecord(record)!;
check('id senza prefisso t3_', p.id === '1xuykn1', p.id);
check('Read more tolto dal testo', p.body.endsWith('tiebreakers.'), JSON.stringify(p.body.slice(-20)));
check('data a giorno', p.date === '2026-11-13', p.date);
check('voti', p.score === 8);
check('commenti corti scartati, risposte tenute', p.comments.length === 2 && p.comments[0].startsWith('Shark Scale'), JSON.stringify(p.comments));
check('post di torneo riconosciuto dal titolo', parlaDiTorneo(p));

const senzaId = daRecord({ url: 'https://x', title: 'a' });
check('record senza post_id scartato', senzaId === null);

const casi: [string, string, boolean][] = [
  ['BEYBLADE TOURNAMENTS FLORIDA', '', true],
  ['First locals', 'I won with Phoenix Wing', true],
  ['Local tourney report', '', true],
  ['Winning deck', '', true],
  ['Made top-cut', '', true],
  ['When and where can I pre-order this', '', false],
  ['Wonderful custom paint', 'it is wonderful', false],
  ['Is this a good combo', 'thinking of Dran Sword', false],
];
for (const [title, body, atteso] of casi) {
  const post = { id: 'x', title, body, url: 'u', score: 0, date: '', comments: [] };
  check(`filtro: «${title}» ${atteso ? 'passa' : 'resta fuori'}`, parlaDiTorneo(post) === atteso);
}

// Quando il giro fa fallire il job. Ora fissa al 26/11/2026 01:20, settima notte vuota per i proxy
// di Bright Data; l'ultimo giro buono è del 19/11.
const ora = Date.parse('2026-11-26T01:20:00Z');
const T = { transitorio: true }, N = { transitorio: false };
check('uscita: nessun fallimento → 0', codiceUscita([], '2026-11-01T00:00:00Z', ora) === 0);
check('uscita: guasto di Bright Data, post di 3 giorni fa → 0', codiceUscita([T], '2026-11-23T01:00:00Z', ora) === 0);
check('uscita: guasto di Bright Data, post di 6,9 giorni fa → 0', codiceUscita([T], '2026-11-19T03:00:00Z', ora) === 0);
check('uscita: guasto di Bright Data, post di 8 giorni fa → 2', codiceUscita([T], '2026-11-18T01:00:00Z', ora) === 2);
check('uscita: guasto di Bright Data, mai un post → 2', codiceUscita([T], undefined, ora) === 2);
check('uscita: rifiuto nostro anche con post di ieri → 2', codiceUscita([T, N], '2026-11-25T01:00:00Z', ora) === 2);
check('rifiuto nostro: 401 e 402 sì', rifiutoNostro(401) && rifiutoNostro(402));
check('rifiuto nostro: 429, 500, 503 no', !rifiutoNostro(429) && !rifiutoNostro(500) && !rifiutoNostro(503));

console.log(falliti ? `\n${falliti} controlli falliti` : '\nTutti i controlli passati');
process.exit(falliti ? 1 : 0);
