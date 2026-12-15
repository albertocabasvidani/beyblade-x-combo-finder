/**
 * foto-caricate.ts — Le foto delle parti caricate a mano su GitHub, per le parti che nessuna fonte
 * scaricabile da' (wiki con il CDN in 403, prodotti solo Hasbro, foto mai caricate sul wiki).
 *
 * L'utente carica `<id>.<png|jpg|jpeg|webp>` in data/foto-caricate/ dal sito di GitHub, seguendo
 * l'elenco di docs/foto-da-caricare.md. Una foto si usa solo dopo che il modello l'ha guardata e ha
 * confermato che e' quel pezzo (passo 0 di /update-parts): il verdetto sta in
 * data/foto-caricate.json con l'impronta sha256 del file, cosi' un file sostituito torna in verifica.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import sharp from 'sharp';
import { scontornaFoto } from './scontorno-tt';

export const ROOT = join(import.meta.dirname, '..', '..');
export const CARTELLA = join(ROOT, 'data', 'foto-caricate');
export const VERIFICHE = join(ROOT, 'data', 'foto-caricate.json');
export const ESTENSIONI = ['.png', '.jpg', '.jpeg', '.webp'];
/** File della cartella che non sono foto: restano ignorati. */
const NON_FOTO = new Set(['readme.md', '.gitkeep']);

/**
 * `sfondo` dice cosa va online: `tolto` = la foto passata dallo scontorno, `originale` = la foto come
 * caricata. Lo sceglie il modello guardando l'anteprima dello scontorno: su una foto qualunque (un
 * tavolo, un fondo non uniforme) lo scontorno pensato per le foto ufficiali puo' mangiare il pezzo.
 */
export interface Verifica { file: string; sha256: string; esito: 'ok' | 'no'; sfondo?: 'tolto' | 'originale'; motivo: string; data: string }
export type Verifiche = Record<string, Verifica>;
export type Stato = 'assente' | 'da-verificare' | 'ok' | 'rifiutata';

export function leggiVerifiche(): Verifiche {
  return existsSync(VERIFICHE) ? JSON.parse(readFileSync(VERIFICHE, 'utf8')) : {};
}

export function scriviVerifiche(v: Verifiche): void {
  const ordinato = Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]]));
  writeFileSync(VERIFICHE, JSON.stringify(ordinato, null, 2) + '\n');
}

/** Tutti i file della cartella, foto e non: nome → percorso. */
function fileInCartella(): string[] {
  if (!existsSync(CARTELLA)) return [];
  return readdirSync(CARTELLA).filter((n) => !NON_FOTO.has(n.toLowerCase()));
}

/** La foto caricata per una parte: `<id>.<estensione>`, estensione in minuscolo o maiuscolo. */
export function fotoCaricata(id: string): { nome: string; percorso: string } | null {
  for (const nome of fileInCartella()) {
    const ext = extname(nome).toLowerCase();
    if (ESTENSIONI.includes(ext) && nome.slice(0, -ext.length) === id) return { nome, percorso: join(CARTELLA, nome) };
  }
  return null;
}

/** File caricati il cui nome non corrisponde a nessuna parte, o con un formato non accettato. */
export function fileSconosciuti(ids: Set<string>): string[] {
  return fileInCartella().filter((nome) => {
    const ext = extname(nome).toLowerCase();
    return !ESTENSIONI.includes(ext) || !ids.has(nome.slice(0, -ext.length));
  });
}

export function impronta(percorso: string): string {
  return createHash('sha256').update(readFileSync(percorso)).digest('hex');
}

/**
 * Lo sfondo tolto, se c'e' da toglierlo: una foto che ha gia' pixel trasparenti (le PNG del wiki)
 * resta com'e'; una opaca passa dallo scontorno delle foto ufficiali. `null` se lo scontorno non
 * riconosce un fondo uniforme.
 */
export async function provaScontorno(buffer: Buffer): Promise<{ buffer: Buffer; come: 'gia-trasparente' | 'scontornata' } | null> {
  const { isOpaque } = await sharp(buffer).stats();
  if (!isOpaque) return { buffer, come: 'gia-trasparente' };
  try {
    return { buffer: await scontornaFoto(buffer), come: 'scontornata' };
  } catch {
    return null;
  }
}

/** Stato della foto caricata di una parte rispetto al verdetto registrato. */
export function statoCaricata(id: string, verifiche: Verifiche): { stato: Stato; foto?: { nome: string; percorso: string }; verifica?: Verifica } {
  const foto = fotoCaricata(id);
  if (!foto) return { stato: 'assente' };
  const v = verifiche[id];
  if (!v || v.sha256 !== impronta(foto.percorso)) return { stato: 'da-verificare', foto };
  return { stato: v.esito === 'ok' ? 'ok' : 'rifiutata', foto, verifica: v };
}
