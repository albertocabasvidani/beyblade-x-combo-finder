/**
 * scontorno-tt.ts — Sfondo trasparente per le foto ufficiali Takara Tomy delle parti.
 *
 * Le foto di beyblade.takaratomy.co.jp/beyblade-x/lineup/_image/ hanno la parte su un pannello di
 * colore uniforme (due livelli: bordo sfumato e centro piatto) con attorno due effetti del render,
 * entrambi graduali: l'ombra (pannello scurito in modo neutro) e un alone (pannello schiarito fino al
 * bianco pieno, fascia di ~13 px). La parte comincia dove c'e' un salto di luminosita'.
 *
 * Il fondo cresce a passi piccoli fra pixel vicini, partendo dai bordi dell'immagine e dai fori chiusi
 * che mostrano il pannello (anello di un metal blade); un pixel piu' chiaro del pannello vale come
 * fondo solo entro ALONE_PX dal pannello vero. Poi: pezzi staccati piccoli tolti, due pixel di bordo
 * con trasparenza intermedia e colore ripulito dal fondo, ritaglio sul pezzo.
 *
 * Limite noto: una plastica bianca traslucida il cui bordo ha esattamente il colore dell'alone (il
 * ratchet blu col bordo bianco del BX-53) perde parte di quel bordo, perche' li' non c'e' nessun salto.
 * Soglie misurate il 14/12/2026 su 80 foto di sei prodotti (BX-53, CX-20, UX-22, BX-55, BX-00 DranSword
 * 2.0, CX-00 Tiga): il pannello e' piatto (variazione 0), ombra e alone cambiano al piu' ~0,005 a pixel,
 * il bordo di un pezzo salta di 0,02-0,4. Golden test: `npm run test:scontorno`.
 */
import sharp from 'sharp';

const PASSO_MAX = 0.010; // variazione massima di luminosita' relativa fra due pixel vicini del fondo
const K_MIN = 0.80;      // l'ombra piu' scura ammessa, rispetto al pannello
const C_MAX = 0.03;      // neutralita': scarto massimo fra i rapporti dei tre canali col pannello
const ALONE_PX = 16;     // larghezza massima dell'alone
const BUCO_MIN = 400;    // area minima (px) di una zona chiusa di pannello per diventare un foro
const ISOLA_MIN = 0.02;  // un pezzo staccato sotto il 2% del pezzo principale e' un residuo
const BANDA = 2;         // pixel di bordo con trasparenza intermedia
const T_ALPHA = 0.12;    // distanza di colore oltre la quale il pixel di bordo e' pieno

/** Le foto da scontornare: quelle del sito ufficiale (le foto del wiki sono gia' trasparenti). */
export const isFotoUfficiale = (url: string) => /^https?:\/\/beyblade\.takaratomy\.co\.jp\//i.test(url);

/** Indice con riflessione ai bordi, come scipy.ndimage mode='reflect' (d c b a | a b c d | d c b a). */
function rifletti(i: number, n: number): number {
  if (n === 1) return 0;
  const p = 2 * n;
  let j = ((i % p) + p) % p;
  return j < n ? j : p - 1 - j;
}

/** Distanza euclidea esatta dal piu' vicino pixel `true` (Felzenszwalb-Huttenlocher, due passate). */
function distanzaDa(mask: Uint8Array, w: number, h: number): Float64Array {
  const INF = 1e20;
  const f = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) f[i] = mask[i] ? 0 : INF;
  const n = Math.max(w, h);
  const d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1), riga = new Float64Array(n);
  // inviluppo inferiore delle parabole, costruito solo sui punti finiti: con INF nella formula
  // dell'intersezione la differenza fra due valori enormi perde la precisione e l'inviluppo esce sbagliato
  const passata = (len: number, get: (i: number) => number, set: (i: number, x: number) => void) => {
    for (let i = 0; i < len; i++) riga[i] = get(i);
    let k = -1;
    for (let q = 0; q < len; q++) {
      if (riga[q] >= INF) continue;
      if (k < 0) { k = 0; v[0] = q; z[0] = -INF; z[1] = INF; continue; }
      let s = ((riga[q] + q * q) - (riga[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((riga[q] + q * q) - (riga[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    if (k < 0) return; // nessun punto finito: la riga resta INF
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      d[q] = (q - v[k]) * (q - v[k]) + riga[v[k]];
    }
    for (let i = 0; i < len; i++) set(i, d[i]);
  };
  for (let x = 0; x < w; x++) passata(h, (y) => f[y * w + x], (y, val) => { f[y * w + x] = val; });
  for (let y = 0; y < h; y++) passata(w, (x) => f[y * w + x], (x, val) => { f[y * w + x] = val; });
  for (let i = 0; i < w * h; i++) f[i] = Math.sqrt(f[i]);
  return f;
}

/** Componenti connesse a 4 vicini; restituisce etichette (0 = fuori) e aree (indice = etichetta). */
function componenti(mask: Uint8Array, w: number, h: number): { lab: Int32Array; aree: number[] } {
  const lab = new Int32Array(w * h);
  const aree = [0];
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || lab[s]) continue;
    const id = aree.length;
    let area = 0;
    lab[s] = id; stack.push(s);
    while (stack.length) {
      const p = stack.pop()!;
      area++;
      const x = p % w, y = (p - x) / w;
      if (x > 0 && mask[p - 1] && !lab[p - 1]) { lab[p - 1] = id; stack.push(p - 1); }
      if (x < w - 1 && mask[p + 1] && !lab[p + 1]) { lab[p + 1] = id; stack.push(p + 1); }
      if (y > 0 && mask[p - w] && !lab[p - w]) { lab[p - w] = id; stack.push(p - w); }
      if (y < h - 1 && mask[p + w] && !lab[p + w]) { lab[p + w] = id; stack.push(p + w); }
    }
    aree.push(area);
  }
  return { lab, aree };
}

/** Maschera del fondo (1 = fondo) di una foto RGB a 3 canali. */
export function mascheraFondo(rgb: Uint8Array, w: number, h: number): Uint8Array {
  const N = w * h;
  // colore del pannello: il piu' frequente, campionando ogni 3 px e a passi di 2 livelli
  const conta = new Map<number, number>();
  for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) {
    const i = (y * w + x) * 3;
    const key = (rgb[i] >> 1) * 65536 + (rgb[i + 1] >> 1) * 256 + (rgb[i + 2] >> 1);
    conta.set(key, (conta.get(key) ?? 0) + 1);
  }
  let best = 0, bestN = -1;
  for (const [key, n] of conta) if (n > bestN) { best = key; bestN = n; }
  const P = [Math.floor(best / 65536) * 2 + 1, (Math.floor(best / 256) % 256) * 2 + 1, (best % 256) * 2 + 1];

  const k = new Float64Array(N), chroma = new Float64Array(N);
  for (let p = 0; p < N; p++) {
    const r = rgb[p * 3] / P[0], g = rgb[p * 3 + 1] / P[1], b = rgb[p * 3 + 2] / P[2];
    k[p] = (r + g + b) / 3;
    chroma[p] = Math.max(r, g, b) - Math.min(r, g, b);
  }
  // gradiente di Sobel della luminosita' relativa (bordi per riflessione), /8
  const K = (x: number, y: number) => k[rifletti(y, h) * w + rifletti(x, w)];
  const piatto = new Uint8Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gx = (K(x + 1, y - 1) + 2 * K(x + 1, y) + K(x + 1, y + 1)) - (K(x - 1, y - 1) + 2 * K(x - 1, y) + K(x - 1, y + 1));
    const gy = (K(x - 1, y + 1) + 2 * K(x, y + 1) + K(x + 1, y + 1)) - (K(x - 1, y - 1) + 2 * K(x, y - 1) + K(x + 1, y - 1));
    const p = y * w + x;
    piatto[p] = Math.hypot(gx, gy) / 8 < 1e-4 && chroma[p] < 0.006 ? 1 : 0;
  }
  // livello del pannello: il piu' chiaro fra i livelli piatti che coprono almeno il 5% delle zone piatte
  const livelli = new Map<number, number>();
  let totPiatto = 0;
  for (let p = 0; p < N; p++) if (piatto[p]) {
    const l = Math.round(k[p] * 1000);
    livelli.set(l, (livelli.get(l) ?? 0) + 1);
    totPiatto++;
  }
  let kp = -Infinity;
  for (const [l, n] of livelli) if (n >= 0.05 * totPiatto && l / 1000 > kp) kp = l / 1000;
  if (!Number.isFinite(kp)) throw new Error('pannello non riconosciuto: la foto non ha il fondo uniforme delle foto ufficiali');

  const pannello = new Uint8Array(N);
  for (let p = 0; p < N; p++) pannello[p] = piatto[p] && k[p] <= kp + 0.004 && k[p] >= kp - 0.03 ? 1 : 0;
  const dist = distanzaDa(pannello, w, h);
  const ammesso = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    ammesso[p] = chroma[p] < C_MAX && k[p] >= K_MIN && !(k[p] > kp + 0.004 && dist[p] > ALONE_PX) ? 1 : 0;
  }

  const fondo = new Uint8Array(N);
  const coda = new Int32Array(N);
  const cresci = (semi: Iterable<number>) => {
    let testa = 0, fine = 0;
    for (const s of semi) if (ammesso[s] && !fondo[s]) { fondo[s] = 1; coda[fine++] = s; }
    while (testa < fine) {
      const p = coda[testa++];
      const x = p % w, kv = k[p];
      const prova = (q: number) => {
        if (!fondo[q] && ammesso[q] && Math.abs(k[q] - kv) <= PASSO_MAX) { fondo[q] = 1; coda[fine++] = q; }
      };
      if (x > 0) prova(p - 1);
      if (x < w - 1) prova(p + 1);
      if (p >= w) prova(p - w);
      if (p < N - w) prova(p + w);
    }
  };
  const bordo: number[] = [];
  for (let y = 0; y < h; y++) bordo.push(y * w, y * w + w - 1);
  for (let x = 0; x < w; x++) bordo.push(x, (h - 1) * w + x);
  cresci(bordo);

  // fori chiusi: zone di pannello vero non raggiunte, abbastanza grandi
  const chiuso = new Uint8Array(N);
  for (let p = 0; p < N; p++) chiuso[p] = pannello[p] && !fondo[p] ? 1 : 0;
  const fori = componenti(chiuso, w, h);
  const semiFori: number[] = [];
  for (let p = 0; p < N; p++) if (fori.lab[p] && fori.aree[fori.lab[p]] >= BUCO_MIN) semiFori.push(p);
  cresci(semiFori);

  // il pezzo: componenti del non-fondo abbastanza grandi; le isole piccole diventano fondo
  const pezzo = new Uint8Array(N);
  for (let p = 0; p < N; p++) pezzo[p] = fondo[p] ? 0 : 1;
  const isole = componenti(pezzo, w, h);
  const maxArea = Math.max(0, ...isole.aree);
  for (let p = 0; p < N; p++) if (isole.lab[p] && isole.aree[isole.lab[p]] < ISOLA_MIN * maxArea) fondo[p] = 1;
  return fondo;
}

/** Da una foto RGB a un RGBA con fondo trasparente, ritagliato sul pezzo. */
export function scontornaRaw(rgb: Uint8Array, w: number, h: number): { rgba: Uint8Array; w: number; h: number } {
  const N = w * h;
  const fondo = mascheraFondo(rgb, w, h);
  // banda: pixel del pezzo entro BANDA passi (4 vicini) dal fondo
  const banda = new Uint8Array(N);
  let fronte = fondo.slice();
  for (let it = 0; it < BANDA; it++) {
    const nuovo = fronte.slice();
    for (let p = 0; p < N; p++) {
      if (fronte[p]) continue;
      const x = p % w;
      if ((x > 0 && fronte[p - 1]) || (x < w - 1 && fronte[p + 1]) || (p >= w && fronte[p - w]) || (p < N - w && fronte[p + w])) nuovo[p] = 1;
    }
    fronte = nuovo;
  }
  for (let p = 0; p < N; p++) banda[p] = fronte[p] && !fondo[p] ? 1 : 0;

  const rgba = new Uint8Array(N * 4);
  const R = BANDA + 1; // finestra 2*BANDA+3
  for (let p = 0; p < N; p++) {
    const o = p * 4;
    if (fondo[p]) { rgba[o] = rgb[p * 3]; rgba[o + 1] = rgb[p * 3 + 1]; rgba[o + 2] = rgb[p * 3 + 2]; rgba[o + 3] = 0; continue; }
    if (!banda[p]) { rgba[o] = rgb[p * 3]; rgba[o + 1] = rgb[p * 3 + 1]; rgba[o + 2] = rgb[p * 3 + 2]; rgba[o + 3] = 255; continue; }
    // colore del fondo locale: media dei pixel di fondo nella finestra (bordi per riflessione)
    const x = p % w, y = (p - x) / w;
    let sr = 0, sg = 0, sb = 0, n = 0;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const q = rifletti(y + dy, h) * w + rifletti(x + dx, w);
      if (fondo[q]) { sr += rgb[q * 3]; sg += rgb[q * 3 + 1]; sb += rgb[q * 3 + 2]; n++; }
    }
    const bg = [sr / n, sg / n, sb / n];
    const c = [rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2]];
    const dist = Math.sqrt(((c[0] - bg[0]) / 255) ** 2 + ((c[1] - bg[1]) / 255) ** 2 + ((c[2] - bg[2]) / 255) ** 2);
    const a = Math.min(1, Math.max(0, dist / T_ALPHA));
    const a3 = Math.max(a, 1e-3);
    for (let ch = 0; ch < 3; ch++) rgba[o + ch] = Math.floor(Math.min(255, Math.max(0, (c[ch] - (1 - a3) * bg[ch]) / a3)));
    rgba[o + 3] = Math.floor(a * 255);
  }
  // ritaglio sul pezzo (alpha > 0)
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (rgba[(y * w + x) * 4 + 3] > 0) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) throw new Error('scontorno vuoto: nessun pezzo riconosciuto nella foto');
  const cw = x1 - x0 + 1, chh = y1 - y0 + 1;
  const out = new Uint8Array(cw * chh * 4);
  for (let y = 0; y < chh; y++) out.set(rgba.subarray(((y + y0) * w + x0) * 4, ((y + y0) * w + x0 + cw) * 4), y * cw * 4);
  return { rgba: out, w: cw, h: chh };
}

/** Buffer di un'immagine qualunque -> PNG con fondo trasparente, ritagliato sul pezzo. */
export async function scontornaFoto(buffer: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = scontornaRaw(new Uint8Array(data.buffer, data.byteOffset, data.length), info.width, info.height);
  return sharp(Buffer.from(out.rgba), { raw: { width: out.w, height: out.h, channels: 4 } }).png().toBuffer();
}
