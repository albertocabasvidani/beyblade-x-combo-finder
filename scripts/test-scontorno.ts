/**
 * test-scontorno.ts — golden test dello scontorno delle foto ufficiali (scripts/lib/scontorno-tt.ts).
 *
 * Immagine sintetica con le stesse caratteristiche di una foto del sito Takara Tomy: pannello uniforme,
 * ombra neutra graduale in basso a destra, alone che sale fino al bianco attorno al pezzo, pezzo rosso ad
 * anello con un foro centrale che mostra il pannello. Il pezzo deve restare intero e opaco; pannello,
 * ombra, alone e foro devono diventare fondo. Poi i casi che devono fallire o restare fuori.
 */
import sharp from 'sharp';
import { isFotoUfficiale, mascheraFondo, scontornaFoto } from './lib/scontorno-tt';

let falliti = 0;
function check(nome: string, ok: boolean, dettaglio = '') {
  console.log(`${ok ? 'OK ' : 'KO '} ${nome}${dettaglio ? ` (${dettaglio})` : ''}`);
  if (!ok) falliti++;
}

// foro di raggio 30: tolta la fascia d'alone resta pannello piatto per ~1250 px, sopra BUCO_MIN
const W = 300, H = 300, CX = 140, CY = 140, R_EST = 60, R_INT = 30;
const P = [241, 240, 245];
const rgb = new Uint8Array(W * H * 3);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const d = Math.hypot(x - CX, y - CY);
  let c: number[];
  if (d <= R_EST && d >= R_INT) {
    c = [200, 30, 40]; // pezzo
  } else {
    let k = 1;
    // ombra: spostata di (12,12), scurisce fino a 0,93 sul bordo e sfuma in 25 px
    const ds = Math.hypot(x - CX - 12, y - CY - 12) - R_EST;
    if (d > R_EST && ds < 25) k = Math.min(k, 0.93 + 0.07 * Math.max(0, ds) / 25);
    c = P.map((v) => v * k);
    // alone: dal pannello al bianco negli ultimi 10 px prima del pezzo, solo dove non c'e' ombra
    // (come nelle foto vere: dalla parte dell'ombra il pezzo confina con l'ombra)
    const dalBordo = d > R_EST ? d - R_EST : R_INT - d;
    if (dalBordo < 10 && k === 1) {
      const t = 1 - dalBordo / 10;
      c = c.map((v) => v + (255 - v) * t);
    }
  }
  const i = (y * W + x) * 3;
  rgb[i] = Math.round(c[0]); rgb[i + 1] = Math.round(c[1]); rgb[i + 2] = Math.round(c[2]);
}

const fondo = mascheraFondo(rgb, W, H);
const at = (x: number, y: number) => fondo[y * W + x] === 1;
check('angolo del pannello = fondo', at(2, 2) && at(W - 3, H - 3));
check('foro centrale = fondo', at(CX, CY));
check('ombra (sotto a destra del pezzo) = fondo', at(CX + 50, CY + 50) && at(CX + 70, CY + 20));
check('alone appena fuori dal pezzo = fondo', at(CX - R_EST - 2, CY) && at(CX, CY - R_EST - 2));
check('alone nel foro = fondo', at(CX + R_INT - 2, CY));
check('ombra a ridosso del pezzo = fondo', at(CX + 46, CY + 46));
let pezzoPieno = true;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const d = Math.hypot(x - CX, y - CY);
  if (d <= R_EST - 1.5 && d >= R_INT + 1.5 && at(x, y)) pezzoPieno = false;
}
check('anello intero, nessun pixel del pezzo nel fondo', pezzoPieno);

const png = await scontornaFoto(await sharp(Buffer.from(rgb), { raw: { width: W, height: H, channels: 3 } }).png().toBuffer());
const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
check('ritaglio sul pezzo', Math.abs(info.width - (2 * R_EST + 1)) <= 2 && Math.abs(info.height - (2 * R_EST + 1)) <= 2,
  `${info.width}x${info.height}`);
const alpha = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];
const c0 = Math.floor(info.width / 2);
check('foro trasparente nel PNG', alpha(c0, c0) === 0);
check('pezzo opaco nel PNG', alpha(c0 + 40, c0) === 255 && alpha(c0, c0 - 40) === 255);

// Senza pannello piatto (rumore) lo scontorno si rifiuta invece di inventare un fondo
const rumore = new Uint8Array(64 * 64 * 3);
let seme = 7;
for (let i = 0; i < rumore.length; i++) {
  seme ^= seme << 13; seme ^= seme >>> 17; seme ^= seme << 5; // xorshift32, interi esatti
  rumore[i] = seme & 255;
}
let errore = '';
try { mascheraFondo(rumore, 64, 64); } catch (e) { errore = String(e); }
check('foto senza pannello: errore', errore.includes('pannello non riconosciuto'));

check('URL del sito ufficiale riconosciuto',
  isFotoUfficiale('https://beyblade.takaratomy.co.jp/beyblade-x/lineup/_image/BX53_06@1.png'));
check('URL del wiki escluso', !isFotoUfficiale('https://static.wikia.nocookie.net/beyblade/images/a/ab/x.png'));

console.log(falliti ? `\n${falliti} controlli falliti` : '\nTutti i controlli passati');
process.exit(falliti ? 1 : 0);
