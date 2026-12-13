/**
 * amazon-links-client.ts — lato browser: riscrive i link Amazon della pagina col negozio del
 * visitatore, e traccia il click sui link dentro il testo.
 *
 * Serve i due componenti che mettono link Amazon nell'HTML: `buy-row.astro` (riquadro «Where to
 * buy», link `a[data-testid=buy-part]` dentro `[data-buy-row]`) e `amazon-link.astro` (link dentro il
 * testo di un articolo, `a[data-testid=buy-inline]`). Le regole sono una sola, qui: stesso negozio
 * (`subscribeMarket`), stesso href (`buildAmazonUrl`), e `creatorsDisableRedirect` quando il negozio
 * lo ha scelto il visitatore. Duplicarle in due componenti vorrebbe dire che al primo ritocco i link
 * del riquadro e quelli nel testo puntano a negozi diversi.
 *
 * Lo monta solo `buy-row.astro`: `amazon-link.astro` non ha uno script suo, perché sarebbe emesso in
 * mezzo alla frase, e una pagina con un link inline ha sempre il riquadro (check-amazon-tags). Il flag
 * su `window` protegge comunque da una seconda chiamata.
 */
import amazonConfig from '../../data/amazon-config.json';
import productsData from '../../data/products.json';
import amazonAsins from '../../data/amazon-asins.json';
import { subscribeMarket, type MarketSource } from './marketplace';
import { buildPartLookup, buildAmazonUrl } from './amazon';
import { track } from './analytics';

/** Il link dentro il testo: scritto dai due componenti, letto qui e da check-amazon-tags. */
export const INLINE_LINK_SELECTOR = 'a[data-testid=buy-inline]';

export function avviaLinkAmazon(): void {
  const w = window as any;
  if (w.__bxcfAmazonLinks) return;
  w.__bxcfAmazonLinks = true;

  const available = Object.keys(amazonConfig.marketplaces);
  const lookup = buildPartLookup(productsData);
  let corrente = { market: amazonConfig.defaultMarketplace, keepStore: false };

  function hrefPer(a: HTMLAnchorElement, market: string, keepStore: boolean) {
    const category = a.dataset.category!;
    const partId = a.dataset.partId!;
    // Il nome da un attributo, non dal testo del link: il testo porta gli spazi e l'a capo del
    // markup, la regex che toglieva « — Buy on Amazon» non combaciava più, e le ricerche partivano
    // per « Cobalt Dragoon — Buy on Amazon» (visto il 23/09/2026 da un visitatore US). Dentro il
    // testo di un articolo il contenuto del link è anche una frase libera dell'autore.
    const name = a.dataset.partName || partId;
    return buildAmazonUrl(category, partId, name, lookup, amazonAsins as any, market, amazonConfig as any, keepStore);
  }

  /** Riscrive i link di ogni blocco: in pagina possono essercene più d'uno. */
  function applica(market: string, source: MarketSource) {
    const keepStore = source === 'user';
    corrente = { market, keepStore };
    document.querySelectorAll<HTMLElement>('[data-buy-row]').forEach((row) => {
      row.dataset.market = market;
      row.querySelectorAll<HTMLAnchorElement>('a[data-testid=buy-part]').forEach((a) => {
        a.href = hrefPer(a, market, keepStore).href;
      });
    });
    document.querySelectorAll<HTMLAnchorElement>(INLINE_LINK_SELECTOR).forEach((a) => {
      a.href = hrefPer(a, market, keepStore).href;
    });
  }

  // Un solo ascoltatore sul documento invece di uno per link: i link dentro il testo sono pochi,
  // ma l'evento è lo stesso di combo-card.tsx e va emesso con le stesse proprietà.
  document.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest<HTMLAnchorElement>(INLINE_LINK_SELECTOR);
    if (!a) return;
    const { kind } = hrefPer(a, corrente.market, corrente.keepStore);
    track('amazon_click', {
      partId: a.dataset.partId,
      category: a.dataset.category,
      marketplace: corrente.market,
      kind,
      source: 'inline',
    });
  });

  subscribeMarket(available, amazonConfig.defaultMarketplace, applica);
}
