/**
 * app-links.ts — destinazioni dell'invito a scaricare l'app BeyMate (components/app-promo.astro).
 * Costruite qui una volta sola: il componente le rende, scripts/test-app-promo.ts le rilegge dall'HTML
 * generato e le confronta con queste.
 *
 * Google Play: il `referrer` porta la campagna fino alle statistiche di installazione di Play Console.
 * App Store: l'app mobile (share-link.ts) non ha ancora il provider token dei campaign link (`pt`),
 * senza il quale Apple non conta la campagna: qui il link è quello semplice. Quando il token esiste,
 * il formato è https://apps.apple.com/app/apple-store/id<ID>?pt=<token>&ct=beybladexcombos&mt=8.
 */

export const APP_PLAY_PACKAGE = 'com.beybladex.score';
export const APP_STORE_ID = '6788671503';

export type AppPromoPlacement = 'footer';

export interface AppLinks {
  play: string;
  appStore: string;
}

export function appLinks(placement: AppPromoPlacement): AppLinks {
  const referrer = encodeURIComponent(
    `utm_source=beybladexcombos&utm_medium=site&utm_campaign=app_promo&utm_content=${placement}`,
  );
  return {
    play: `https://play.google.com/store/apps/details?id=${APP_PLAY_PACKAGE}&referrer=${referrer}`,
    appStore: `https://apps.apple.com/app/id${APP_STORE_ID}`,
  };
}
