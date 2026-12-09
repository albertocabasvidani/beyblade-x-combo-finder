import { useEffect, useRef, useState } from 'preact/hooks';
import type { PartsRegistry, SelectedParts, Locale, WindowKey } from '../../lib/types';
import type { SlimCombo, SlimDatabase } from '../../lib/slim-combos';
import { aggregateBlades, bladeOf, filterCombos, SORT_KEYS, type SortKey } from '../../lib/search-engine';
import { track } from '../../lib/analytics';
import type { AmazonConfigFile, AsinIndex, PartLookup } from '../../lib/amazon';
import { subscribeMarket, chooseMarket, type MarketSource } from '../../lib/marketplace';
import { AdUnit } from '../ads/ad-unit';
import { INFEED_AFTER, INFEED_EVERY } from '../../lib/ads-config';
import { PartSearch, type PartCategory } from './part-search';
import { metalLockChipIds } from '../../lib/lock-chip';
import { ComboCard, countLabel } from './combo-card';
import { BladeRow } from './blade-row';

interface Props {
  parts: PartsRegistry;
  /** Prime combo inline (primo paint): il dataset completo arriva da `dataUrl`. */
  initial: SlimDatabase;
  dataUrl: string;
  /** Link affiliati: config marketplace/tag, lookup parte → codice set, ASIN per codice. */
  amazon: { config: AmazonConfigFile; lookup: PartLookup; asins: AsinIndex };
  locale: Locale;
  translations: Record<string, string>;
  /** Lame (Blade o Main Blade) con una pagina guida pubblicata in `/parts/<id>/`: la card le linka. */
  bladeGuides?: { base: string; ids: string[] };
}

const PERIODS: WindowKey[] = ['30', '90', '180', '365'];
// Finestra delle combo inline (primo paint): l'unica disponibile finché non arriva il dataset completo.
const INLINE_PERIOD: WindowKey = '365';
type View = 'combos' | 'blades';
const VIEWS: View[] = ['combos', 'blades'];
type DatasetState = 'loading' | 'ready' | 'failed';
const PAGE = 60;   // card renderizzate per volta ("Show more"): 4.000 card in DOM rendevano la pagina lenta

const emptySelection: SelectedParts = {
  blades: [],
  lockChips: [],
  mainBlades: [],
  assistBlades: [],
  overBlades: [],
  ratchets: [],
  bits: [],
};

// chiave categoria della combo -> chiave plurale in SelectedParts
const COMBO_PART_CATEGORY: Record<string, PartCategory> = {
  blade: 'blades',
  ratchet: 'ratchets',
  bit: 'bits',
  lockChip: 'lockChips',
  mainBlade: 'mainBlades',
  assistBlade: 'assistBlades',
  overBlade: 'overBlades',
};

export default function ComboSearch({ parts, initial, dataUrl, amazon, locale, translations, bladeGuides }: Props) {
  const [db, setDb] = useState<SlimDatabase>(initial);
  const [dataset, setDataset] = useState<DatasetState>('loading');
  const [period, setPeriod] = useState<WindowKey>(INLINE_PERIOD);
  const [sort, setSort] = useState<SortKey>('score');
  const [view, setView] = useState<View>('combos');
  // Lama scelta dalla vista «Blades»: filtra le combo su quella lama SENZA toccare `selected` (le parti
  // cercate), che alimenta l'insight «parti più cercate».
  const [bladeFocus, setBladeFocus] = useState<{ id: string; line: 'bx' | 'cx' } | null>(null);
  const [visible, setVisible] = useState(PAGE);
  const rankingRef = useRef<HTMLElement>(null);
  // Negozio Amazon: default neutro in SSR, poi (al mount) lo stato condiviso di lib/marketplace —
  // scelta salvata, paese rilevato o lingua del browser. Così il markup idratato coincide con
  // quello servito, e il negozio delle card resta allineato ai selettori della pagina.
  const markets = Object.keys(amazon.config.marketplaces);
  const [market, setMarket] = useState<string>(amazon.config.defaultMarketplace);
  const [marketSource, setMarketSource] = useState<MarketSource>('default');
  useEffect(() => {
    subscribeMarket(markets, amazon.config.defaultMarketplace, (m, s) => { setMarket(m); setMarketSource(s); });
  }, []);
  const [selected, setSelected] = useState<SelectedParts>({ ...emptySelection });
  const [tournamentOnly, setTournamentOnly] = useState(false);
  const [metaOnly, setMetaOnly] = useState(false);

  // Il dataset completo arriva come asset separato (~190 KB gzip) invece che come prop dell'isola:
  // nelle props Astro ogni virgoletta diventa &quot; e la home pesava 38,5 MB.
  // Finché non è `ready` si mostrano solo le combo inline, che hanno la sola finestra 365: periodi,
  // ordinamenti e vista lame restano disabilitati, perché ordinare 30 combo per top cut darebbe un #1
  // falso. Un JSON senza la finestra 365 (cache di una versione precedente, con altre chiavi) vale
  // come fallito: con quello ogni periodo darebbe zero risultati.
  useEffect(() => {
    let alive = true;
    fetch(dataUrl)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((full: SlimDatabase) => {
        if (!alive) return;
        if (full?.combos?.length && full.combos[0].windows?.[INLINE_PERIOD]) { setDb(full); setDataset('ready'); }
        else setDataset('failed');
      })
      .catch(() => { if (alive) setDataset('failed'); });
    return () => { alive = false; };
  }, [dataUrl]);
  const ready = dataset === 'ready';

  // Ogni cambio di criterio riparte dalla prima pagina di risultati.
  useEffect(() => { setVisible(PAGE); }, [period, sort, view, bladeFocus, selected, tournamentOnly, metaOnly]);

  const t = (key: string) => translations[key] ?? key;

  const add = (category: PartCategory, id: string) => {
    track('part_added', { category, id, name: resolveName(category, id) });
    setSelected((prev) => (prev[category].includes(id) ? prev : { ...prev, [category]: [...prev[category], id] }));
  };

  const remove = (category: PartCategory, id: string) => {
    track('part_removed', { category, id, name: resolveName(category, id) });
    setSelected((prev) => ({ ...prev, [category]: prev[category].filter((x) => x !== id) }));
  };

  // Filtri booleani: un solo punto che aggiorna lo stato e registra l'evento.
  const toggleFilter = (name: string, setter: (fn: (v: boolean) => boolean) => void, current: boolean) => {
    track('filter_toggled', { name, on: !current });
    setter((v) => !v);
  };
  const changePeriod = (p: WindowKey) => {
    if (p === period) return;
    track('period_changed', { days: Number(p) });
    setPeriod(p);
  };
  const changeSort = (k: SortKey) => {
    if (k === sort) return;
    track('sort_changed', { by: k });
    setSort(k);
  };
  const changeView = (v: View) => {
    if (v === view) return;
    track('view_changed', { view: v });
    setView(v);
    if (v === 'blades') setBladeFocus(null);
  };
  const focusBlade = (id: string, line: 'bx' | 'cx') => {
    track('blade_row_clicked', { blade: id, line, period: Number(period), sort });
    setBladeFocus({ id, line });
    setView('combos');
    rankingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Ricerca blade-centrica: una sola blade cercata (e nient'altro) = "la miglior combo per la lama X".
  // Il filtro lo fa già filterCombos (matchesSearch); qui cambia solo l'intestazione.
  const onlyBlade =
    selected.blades.length === 1 &&
    selected.lockChips.length === 0 && selected.mainBlades.length === 0 &&
    selected.assistBlades.length === 0 && selected.overBlades.length === 0 &&
    selected.ratchets.length === 0 && selected.bits.length === 0;

  let results = filterCombos(db.combos, selected, { period, sort, metalLockChips: metalLockChipIds(parts.lockChips) });
  if (tournamentOnly) results = results.filter((c) => c.windows[period]!.tags.includes('tournament-proven'));
  if (metaOnly) results = results.filter((c) => c.windows[period]!.tags.some((tag) => tag === 'meta' || tag === 'top-tier'));
  // Vista lame: si aggrega l'insieme filtrato, prima del fuoco su una lama (che riguarda le combo).
  const bladeRows = view === 'blades' ? aggregateBlades(results, period, sort) : [];
  if (view === 'combos' && bladeFocus) results = results.filter((c) => bladeOf(c) === bladeFocus.id);
  const total = view === 'blades' ? bladeRows.length : results.length;
  const shown = results.slice(0, visible);
  const shownRows = bladeRows.slice(0, visible);
  const thresholds = db.thresholds[period];

  // Fotografia della ricerca: cosa ha selezionato l'utente e quanti risultati vede. Debounce di 500 ms
  // così una raffica di clic produce un evento solo; il primo render (nessuna selezione) è escluso.
  const selectedCount = Object.values(selected).reduce((n, a) => n + a.length, 0);
  useEffect(() => {
    if (selectedCount === 0 && !tournamentOnly && !metaOnly
      && sort === 'score' && view === 'combos' && !bladeFocus) return;
    const id = setTimeout(() => {
      track('search_results', {
        selectedCount,
        byCategory: Object.fromEntries(Object.entries(selected).map(([k, v]) => [k, v.length])),
        results: total,
        onlyBlade,
        period: Number(period),
        sort,
        view,
        bladeFocus: bladeFocus?.id ?? null,
        filters: { tournamentOnly, metaOnly },
      });
    }, 500);
    return () => clearTimeout(id);
  }, [selected, period, sort, view, bladeFocus, tournamentOnly, metaOnly, total]);

  const resolveName = (category: PartCategory, id: string): string => {
    const arr = parts[category] as Array<{ id: string; name: string }>;
    return arr.find((p) => p.id === id)?.name ?? id;
  };

  const resolveImage = (category: PartCategory, id: string): string | undefined => {
    const arr = parts[category] as Array<{ id: string; image?: string }>;
    return arr.find((p) => p.id === id)?.image;
  };

  const bladeName = (id: string, line: 'bx' | 'cx') => resolveName(line === 'cx' ? 'mainBlades' : 'blades', id);
  // Link alla guida della lama, solo se la pagina esiste: un link a /parts/<id>/ senza pagina sarebbe un 404.
  const guideIds = new Set(bladeGuides?.ids ?? []);
  const guideFor = (combo: SlimCombo) => {
    const id = bladeOf(combo);
    if (!id || !guideIds.has(id)) return undefined;
    const name = bladeName(id, combo.line === 'cx' ? 'cx' : 'bx');
    return { href: `${bladeGuides!.base}/parts/${id}/`, label: t('home.bladeGuideLink').replace('{name}', name) };
  };
  const rankingTitle = view === 'combos' && bladeFocus
    ? `${t('search.bestForBlade')} ${bladeName(bladeFocus.id, bladeFocus.line)}`
    : view === 'combos' && onlyBlade
      ? `${t('search.bestForBlade')} ${resolveName('blades', selected.blades[0])}`
      : t('search.ranking');
  // Riga sotto la barra dei controlli: cosa si sta guardando, o perché i controlli sono spenti.
  const hint = dataset === 'loading'
    ? t('search.loading')
    : dataset === 'failed'
      ? t('search.datasetFailed')
      : t(`hint.${view}.${sort}`).replace('{period}', t(`period.span.${period}`));

  // nome di una parte combo (chiavi singolari: blade/ratchet/...)
  const partName = (category: string, id: string | null): string => {
    if (!id) return '';
    const cat = COMBO_PART_CATEGORY[category];
    return cat ? resolveName(cat, id) : id;
  };

  const partImage = (category: string, id: string | null): string | undefined => {
    if (!id) return undefined;
    const cat = COMBO_PART_CATEGORY[category];
    return cat ? resolveImage(cat, id) : undefined;
  };

  // Il negozio si sceglie in fondo a «Search parts»; la nota sotto il menu dice da dove viene la scelta:
  // senza, chi naviga con una VPN vede il negozio sbagliato e non capisce perché.
  const marketNote = t(marketSource === 'user' ? 'market.note.user' : marketSource === 'geo' ? 'market.note.geo' : 'market.note.lang');

  const comboDisplayName = (combo: SlimCombo): string => {
    // BX e UX: blade + ratchet + bit. Fino al 01/10/2026 solo 'bx': le 62 combo UX finivano nel ramo
    // CX e il nome diventava il solo bit («Kick» per Glory Valkyrie Kick).
    const keys = combo.line !== 'cx'
      ? [['blade', combo.blade], ['ratchet', combo.ratchet], ['bit', combo.bit]]
      : [
          ['lockChip', combo.lockChip],
          ['overBlade', combo.overBlade ?? null],
          ['mainBlade', combo.mainBlade],
          ['assistBlade', combo.assistBlade],
          ['ratchet', combo.ratchet],
          ['bit', combo.bit],
        ];
    return keys.map(([k, id]) => partName(k as string, id as string | null)).filter(Boolean).join(' ');
  };

  const Pill = ({ active, onToggle, label, accentVar, testId, disabled = false }: { active: boolean; onToggle: () => void; label: string; accentVar: string; testId?: string; disabled?: boolean }) => (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={active}
      aria-disabled={disabled || undefined}
      title={disabled ? t('search.loading') : undefined}
      onClick={() => { if (!disabled) onToggle(); }}
      class={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
        active ? '' : 'border-border bg-surface-2 text-muted hover:text-text'
      } ${disabled ? 'cursor-not-allowed opacity-40 hover:text-muted' : ''}`}
      style={active ? { borderColor: `var(${accentVar})`, background: `color-mix(in srgb, var(${accentVar}) 14%, transparent)`, color: `var(${accentVar})` } : undefined}
    >
      {label}
    </button>
  );

  return (
    <div class="lg:grid lg:grid-cols-[340px_1fr] lg:gap-7">
      {/* ---------- Pannello "Search parts" (rail su desktop) ---------- */}
      <section class="mb-6 self-start rounded-[14px] border border-border bg-surface p-4 lg:mb-0">
        <h2 class="font-display text-[18px] uppercase text-text lg:text-[19px]">{t('search.yourParts')}</h2>


        <div class="mt-3">
          <PartSearch parts={parts} selected={selected} onAdd={add} onRemove={remove} t={t} />
        </div>

        <div class="mt-4">
          <div class="mb-2 hidden font-mono text-[10px] uppercase tracking-[0.12em] text-muted-2 lg:block">{t('search.filters')}</div>
          <div class="flex flex-wrap gap-2">
            <Pill active={tournamentOnly} onToggle={() => toggleFilter('tournamentOnly', setTournamentOnly, tournamentOnly)} label={t('filter.tournamentProven')} accentVar="--c-scarlet" />
            <Pill active={metaOnly} onToggle={() => toggleFilter('metaOnly', setMetaOnly, metaOnly)} label={t('filter.metaOnly')} accentVar="--c-gold" />
          </div>
        </div>

        {/* Negozio Amazon dei link «Buy parts», in fondo al pannello: nell'header, col solo «.it», sembrava
            la scelta della lingua. L'etichetta dice a cosa serve. */}
        <div class="mt-4 border-t border-hairline pt-3">
          <label class="flex items-center justify-between gap-3">
            <span class="text-[11.5px] font-semibold text-text-2">{t('search.store')}</span>
            <select
              data-testid="marketplace"
              value={market}
              onChange={(e) => { const m = (e.target as HTMLSelectElement).value; chooseMarket(m); track('marketplace_changed', { marketplace: m }); }}
              class="shrink-0 rounded-md border border-border bg-surface-2 px-2 py-1.5 text-[12px] text-text"
            >
              {markets.map((k) => (
                <option key={k} value={k}>{amazon.config.marketplaces[k].tld}</option>
              ))}
            </select>
          </label>
          <p data-testid="market-note" class="mt-1.5 text-[10.5px] leading-snug text-muted-2">{marketNote}</p>
        </div>

        {/* Annuncio nel pannello: su desktop e' la colonna sinistra, su mobile finisce sopra il ranking. */}
        <AdUnit name="rail" class="mt-4" />
      </section>

      {/* ---------- Ranking ---------- */}
      {/* min-w-0: senza, la colonna 1fr della griglia non scende sotto la larghezza del testo più lungo
          su una riga (la «Best build» troncata della vista lame) e la pagina sborda a destra. */}
      <section ref={rankingRef} class="min-w-0 scroll-mt-4">
        {/* Tre controlli del ranking: periodo (finestra calcolata da score:combos), metrica, raggruppamento. */}
        {/* Su mobile stanno una sotto l'altra: etichette a larghezza fissa, così le pillole partono dalla stessa colonna. */}
        <div class="mb-2 flex flex-wrap items-center gap-x-5 gap-y-2">
          <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('period.label')}>
            <span class="mr-1 w-[62px] shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-2 lg:w-auto">{t('period.label')}</span>
            {PERIODS.map((p) => (
              <Pill key={p} active={period === p} onToggle={() => changePeriod(p)} label={t(`period.${p}`)} accentVar="--c-gold" testId={`period-${p}`} disabled={!ready && p !== INLINE_PERIOD} />
            ))}
          </div>
          <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('sort.label')}>
            <span class="mr-1 w-[62px] shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-2 lg:w-auto">{t('sort.label')}</span>
            {SORT_KEYS.map((k) => (
              <Pill key={k} active={sort === k} onToggle={() => changeSort(k)} label={t(`sort.${k}`)} accentVar="--c-gold" testId={`sort-${k}`} disabled={!ready && k !== 'score'} />
            ))}
          </div>
          <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('view.label')}>
            <span class="mr-1 w-[62px] shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-2 lg:w-auto">{t('view.label')}</span>
            {VIEWS.map((v) => (
              <Pill key={v} active={view === v} onToggle={() => changeView(v)} label={t(`view.${v}`)} accentVar="--c-gold" testId={`view-${v}`} disabled={!ready && v !== 'combos'} />
            ))}
          </div>
        </div>
        <p class="mb-3 text-[11px] text-muted-2" data-testid="period-hint" data-dataset={dataset}>{hint}</p>

        <div class="mb-4 flex items-center gap-3">
          <h2 class="font-display text-[18px] uppercase text-text lg:text-[24px]" data-testid="ranking-title">{rankingTitle}</h2>
          {view === 'combos' && bladeFocus && (
            <button
              type="button"
              data-testid="blade-focus-clear"
              onClick={() => { track('blade_focus_cleared', { blade: bladeFocus.id }); setBladeFocus(null); }}
              class="shrink-0 rounded-full border border-border px-2.5 py-0.5 text-[11px] font-semibold text-muted transition-colors hover:text-text"
            >
              ✕ {t('blade.clear')}
            </button>
          )}
          <span class="h-0.5 flex-1 rounded-full" style={{ background: 'var(--grad-ranking)' }} aria-hidden="true" />
          <span class="shrink-0 font-mono text-[11px] text-muted-2" data-testid="results-count">
            {countLabel(total, view === 'blades' ? 'search.bladesUnit' : 'search.combosUnit', t)}
          </span>
        </div>

        {view === 'blades' ? (
          bladeRows.length === 0 ? (
            <div class="rounded-[14px] border border-border bg-surface p-8 text-center">
              <p class="text-sm text-muted-2">{t('search.noResults')}</p>
            </div>
          ) : (
            <div class="flex flex-col gap-3 lg:gap-2.5">
              {shownRows.map((row, i) => (
                <BladeRow
                  key={row.blade}
                  row={row}
                  rank={i + 1}
                  period={period}
                  sort={sort}
                  thresholds={thresholds}
                  name={bladeName(row.blade, row.line)}
                  image={resolveImage(row.line === 'cx' ? 'mainBlades' : 'blades', row.blade)}
                  bestName={comboDisplayName(row.best)}
                  onSelect={() => focusBlade(row.blade, row.line)}
                  t={t}
                />
              ))}
            </div>
          )
        ) : results.length === 0 ? (
          <div class="rounded-[14px] border border-border bg-surface p-8 text-center">
            <p class="text-sm text-muted-2">{t('search.noResults')}</p>
          </div>
        ) : (
          <div class="flex flex-col gap-3 lg:gap-2.5">
            {shown.flatMap((combo, i) => {
              const card = (
                <ComboCard
                  key={combo.id}
                  combo={combo}
                  view={combo.windows[period]!}
                  thresholds={thresholds}
                  displayName={comboDisplayName(combo)}
                  locale={locale}
                  rank={i + 1}
                  sort={sort}
                  partName={partName}
                  partImage={partImage}
                  guide={guideFor(combo)}
                  amazon={{ ...amazon, market, keepStore: marketSource === 'user' }}
                  t={t}
                />
              );
              // Annuncio dopo la INFEED_AFTER-esima card, poi ogni INFEED_EVERY: la key dipende dalla
              // posizione, non dalla combo, cosi' un cambio di filtro non smonta (e non ricarica) lo slot.
              const pos = i + 1;
              const isAdSpot = pos === INFEED_AFTER || (pos > INFEED_AFTER && (pos - INFEED_AFTER) % INFEED_EVERY === 0);
              if (!isAdSpot || i === shown.length - 1) return [card];
              return [card, <AdUnit key={`ad-infeed-${pos}`} name="infeed" class="my-1" />];
            })}
          </div>
        )}

        {total > visible && (
          <div class="mt-4 text-center">
            <button
              type="button"
              data-testid="load-more"
              onClick={() => { track('load_more', { visible: visible + PAGE, results: total, view }); setVisible((v) => v + PAGE); }}
              class="rounded-full border border-border bg-surface-2 px-5 py-2 text-[12px] font-semibold text-muted transition-colors hover:text-text"
            >
              {t('search.loadMore')} ({total - visible})
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
