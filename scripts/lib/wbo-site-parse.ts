/**
 * wbo-site-parse.ts — Lettura deterministica delle pagine del sito WBO nuovo (dal 04/12/2026).
 *
 * Il thread "Winning Combinations ... Beyblade X" del vecchio forum è chiuso (ultimo post 03/11/2026):
 * i risultati ora stanno nella pagina di ogni torneo, worldbeyblade.org/tournaments/<slug>/, con il
 * podio (1°/2°/3°) e le combo di ciascuno in markup dedicato. Qui solo funzioni pure sull'HTML, senza
 * browser: la navigazione la fa fetch-wbo-eventi.ts, i test girano su HTML salvato.
 *
 * Cosa si legge e da dove:
 *  - nome, data, numero di giocatori: JSON-LD `SportsEvent` (name, endDate/startDate, "N players."
 *    nella description), che il sito genera dai dati del torneo;
 *  - concluso o no: lo span `t-completed`;
 *  - formato e stadio: `t-format-name` ("X Format") e `t-format-stadium` ("Xtreme Stadium");
 *  - podio: `li.t-res-pod.is-1st|is-2nd|is-3rd`. Per ognuno si prendono le combo di
 *    `t-res-pod-final` (fase finale + valide in entrambe le fasi), che è il deck con cui ha chiuso il
 *    torneo; se manca (torneo a fase unica) tutte le combo del suo deck.
 */

import type { NormEvent } from './wbo-parse';

export interface SitePlacement { rank: number; combos: string[] }
export interface SiteEvent {
  slug: string; url: string; name: string; date: string;
  players?: number; stadium?: 'xtreme' | 'infinity'; format: string;
  completed: boolean; podium: SitePlacement[];
}
export type SiteEventResult = { ok: true; event: SiteEvent } | { ok: false; reason: string };

/** Primo giorno coperto dal sito nuovo: fino al 25/10/2026 i dati WBO vengono dal thread (wbo-cache.json). */
export const SITE_START = '2026-10-26';

export const slugFromUrl = (url: string): string => {
  const m = url.match(/\/tournaments\/([^/?#]+)\/?/);
  return m ? m[1] : '';
};

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : all;
    }
    return ENTITIES[e.toLowerCase()] ?? all;
  });
}
const text = (html: string) => decodeEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

function sportsEvent(html: string): any | null {
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let j: any;
    try { j = JSON.parse(m[1]); } catch { continue; }
    const nodes = Array.isArray(j?.['@graph']) ? j['@graph'] : [j];
    const ev = nodes.find((n: any) => n?.['@type'] === 'SportsEvent');
    if (ev) return ev;
  }
  return null;
}

function stadiumFrom(s: string): 'xtreme' | 'infinity' | undefined {
  if (/xtreme/i.test(s)) return 'xtreme';
  if (/infinity/i.test(s)) return 'infinity';
  return undefined;
}

const RANKS: Record<string, number> = { '1st': 1, '2nd': 2, '3rd': 3 };

function combosIn(fragment: string): string[] {
  return [...fragment.matchAll(/<li class="t-res-combo">([\s\S]*?)<\/li>/g)].map((m) => text(m[1])).filter(Boolean);
}

export function parsePodium(html: string): SitePlacement[] {
  const starts = [...html.matchAll(/<li class="t-res-pod is-(1st|2nd|3rd)">/g)];
  const out: SitePlacement[] = [];
  starts.forEach((m, i) => {
    const from = m.index ?? 0;
    const next = i + 1 < starts.length ? (starts[i + 1].index ?? html.length) : html.indexOf('</ol>', from);
    const block = html.slice(from, next > from ? next : html.length);
    const fin = block.match(/<div class="t-res-pod-final">([\s\S]*?)<\/div>/);
    const combos = fin ? combosIn(fin[1]) : combosIn(block);
    out.push({ rank: RANKS[m[1]], combos: [...new Set(combos)] });
  });
  return out.sort((a, b) => a.rank - b.rank);
}

export function parseEventPage(html: string, url: string): SiteEventResult {
  const ev = sportsEvent(html);
  if (!ev) return { ok: false, reason: 'JSON-LD SportsEvent assente (pagina non di torneo o non caricata)' };
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(ev.endDate ?? '')) ? String(ev.endDate) : String(ev.startDate ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, reason: `data non leggibile (${ev.startDate ?? '?'})` };
  const pm = String(ev.description ?? '').match(/(\d+)\s+players?\b/i) ?? html.match(/Show All (\d+) Bladers/);
  const fmt = html.match(/<div class="t-format-name">([\s\S]*?)<\/div>/);
  const std = html.match(/<div class="t-format-stadium">([\s\S]*?)<\/div>/);
  const pageUrl = String(ev.url ?? url);
  return {
    ok: true,
    event: {
      slug: slugFromUrl(pageUrl) || slugFromUrl(url),
      url: pageUrl,
      name: decodeEntities(String(ev.name ?? '')).trim(),
      date,
      ...(pm ? { players: parseInt(pm[1], 10) } : {}),
      ...(std && stadiumFrom(std[1]) ? { stadium: stadiumFrom(std[1]) } : {}),
      format: fmt ? text(fmt[1]) : '',
      completed: /class="t-completed"/.test(html),
      podium: parsePodium(html),
    },
  };
}

/**
 * Eventi del sito → forma comune di assemblaggio (wbo-parse.ts). Restano fuori gli eventi prima di
 * SITE_START (li copre il thread: contarli anche qui li raddoppierebbe), quelli non conclusi e quelli
 * senza podio (risultati non caricati dall'organizzatore: non sono combo da risolvere).
 */
export function siteToNormEvents(events: SiteEvent[]): NormEvent[] {
  return events
    .filter((e) => e.date >= SITE_START && e.completed && e.podium.length > 0)
    .sort((a, b) => `${a.date}|${a.slug}`.localeCompare(`${b.date}|${b.slug}`))
    .map((e) => ({
      eventId: `wbo-site-${e.slug}`,
      eventName: e.name || e.slug,
      date: e.date,
      ...(e.players !== undefined ? { players: e.players } : {}),
      ...(e.stadium ? { stadium: e.stadium } : {}),
      url: e.url,
      placements: e.podium.map((p) => ({ rank: p.rank, comboLinesRaw: p.combos })),
    }));
}

export interface ListPage { links: string[]; total: number | null; maxPage: number }

/** Pagina dell'elenco tornei (filtrata per formato e date): link agli eventi in ordine, totale, ultima pagina. */
export function parseListPage(html: string): ListPage | null {
  if (!/id="browse-search-form"|class="browse-event card"/.test(html)) return null;
  const links: string[] = [];
  for (const m of html.matchAll(/<a class="browse-event-link" href="([^"]+)"/g)) {
    const h = decodeEntities(m[1]);
    if (!links.includes(h)) links.push(h);
  }
  const body = html.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, ' ');
  const t = text(body).match(/(\d[\d,]*)\s+events?\b/);
  const pages = [...html.matchAll(/[?&](?:amp;)?paged=(\d+)/g)].map((m) => parseInt(m[1], 10));
  return { links, total: t ? parseInt(t[1].replace(/,/g, ''), 10) : null, maxPage: Math.max(1, ...pages) };
}
