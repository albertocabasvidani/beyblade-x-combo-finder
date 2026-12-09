// Beyblade X part types

export type BladeType = 'attack' | 'defense' | 'stamina' | 'balance';
export type BitType = 'attack' | 'defense' | 'stamina' | 'balance';
export type ComboLine = 'bx' | 'ux' | 'cx';

// Stat di gioco a 3 assi (Attack/Defense/Stamina, 0-100), prese dall'infobox della pagina Fandom
// DEDICATA della parte (es. "Blade - DranSword", "Bit - Accel"), NON dalla pagina prodotto.
// Opzionale: molte parti non le hanno (ratchet quasi sempre vuoti, parti nuove/S2) → resta
// undefined e i consumatori degradano (niente radar). Vedi /scrape-parts-master.
export interface PartStats {
  atk: number;
  def: number;
  sta: number;
}

/**
 * Secondo stato di una parte che ne ha due. `stats` resta il primo: le app gia' installate scartano
 * l'intero catalogo se `stats` cambia forma, quindi il secondo va in un campo affiancato e opzionale.
 * Le parti a due stati sono elencate in data/parts-due-stati.json (scripts/enrich-stats.ts).
 */
export interface PartStatsAlt {
  /** mode: il giocatore sceglie il modo prima dello scontro. shift: la parte cambia durante lo scontro. */
  kind: 'mode' | 'shift';
  stats: PartStats;
  /** Nomi propri dei due stati quando il produttore li nomina (inglese, non tradotti), nell'ordine [primo, secondo]. */
  labels?: [string, string];
}

// Piatto/formato di gioco. Recuperabile dai placement WBO (Xtreme overseas vs Infinity, soprattutto
// tornei ufficiali JP); MetaBeys non lo espone → resta undefined ("unknown"). Esposto come
// filtro/badge in UI, NON usato nel calcolo dello score (vedi scoring.ts).
export type Stadium = 'xtreme' | 'infinity';

export interface Blade {
  id: string;
  name: string;
  /** Foto del componente: file PNG in public/images/parts/ (miniatura in /160/), scritto da sync:part-images. */
  image?: string;
  nameWestern?: string;
  aliases?: string[];
  type: BladeType;
  line: 'bx' | 'ux';
  releaseSet?: string;
  stats?: PartStats;
  /** Secondo stato, se la parte ne ha due (vedi PartStatsAlt). */
  statsAlt?: PartStatsAlt;
  /** Blade UX col ratchet fuso nella lama (es. Bullet Griffon): combo senza slot ratchet. */
  integratedRatchet?: boolean;
}

export interface LockChip {
  id: string;
  name: string;
  /** Foto del componente: file PNG in public/images/parts/ (miniatura in /160/), scritto da sync:part-images. */
  image?: string;
  nameWestern?: string;
  line: 'cx';
  /** Lock chip di metallo (oggi Valkyrie ed Emperor): pesa di più, e la combo resta sua. */
  metal?: boolean;
  /** «Normal»: non è un prodotto, sta per un qualsiasi lock chip non di metallo (src/lib/lock-chip.ts). */
  generic?: boolean;
}

export interface MainBlade {
  id: string;
  name: string;
  /** Foto del componente: file PNG in public/images/parts/ (miniatura in /160/), scritto da sync:part-images. */
  image?: string;
  nameWestern?: string;
  line: 'cx';
  stats?: PartStats;
  /** Secondo stato, se la parte ne ha due (vedi PartStatsAlt). */
  statsAlt?: PartStatsAlt;
}

export interface AssistBlade {
  id: string;
  name: string;
  /** Foto del componente: file PNG in public/images/parts/ (miniatura in /160/), scritto da sync:part-images. */
  image?: string;
  nameWestern?: string;
  shortName: string;
  line: 'cx';
}

export interface OverBlade {
  id: string;
  name: string;
  /** Foto del componente: file PNG in public/images/parts/ (miniatura in /160/), scritto da sync:part-images. */
  image?: string;
  nameWestern?: string;
  line: 'cx';
}

export interface Ratchet {
  id: string;
  name: string;
  /** Foto del componente: file PNG in public/images/parts/ (miniatura in /160/), scritto da sync:part-images. */
  image?: string;
  sides: number;
  height: number;
  stats?: PartStats;
  /** Secondo stato, se la parte ne ha due (vedi PartStatsAlt). */
  statsAlt?: PartStatsAlt;
}

export interface Bit {
  id: string;
  name: string;
  /** Foto del componente: file PNG in public/images/parts/ (miniatura in /160/), scritto da sync:part-images. */
  image?: string;
  type: BitType;
  shortName?: string;   // codice ufficiale stampato sui prodotti (es. "H" = Hexa, "FB" = Free Ball)
  aliases?: string[];
  stats?: PartStats;
  /** Secondo stato, se la parte ne ha due (vedi PartStatsAlt). */
  statsAlt?: PartStatsAlt;
  /** Ratchet Integrated Bit (es. Operate, Turbo): ratchet+bit in un'unica parte → combo senza slot ratchet. */
  integratedRatchet?: boolean;
}

export interface PartsRegistry {
  version: string;
  blades: Blade[];
  lockChips: LockChip[];
  mainBlades: MainBlade[];
  assistBlades: AssistBlade[];
  overBlades: OverBlade[];
  ratchets: Ratchet[];
  bits: Bit[];
}

export interface ComboSource {
  name: string;
  url: string;
  weight: number;
  date: string;
}

// Tier della fonte: structured = DB torneo parsabili deterministicamente (MetaBeys/WBO/Sheets);
// narrative = prosa (YouTube/Reddit/blog); theory = tier-list teoriche (BeyBase/BeyXDB).
export type SourceTier = 'structured' | 'narrative' | 'theory';

// Evidenza grezza persistita: alimenta il ricalcolo deterministico dello score E i badge in UI.
// placements/usage = risultati torneo; mentions = opinioni (pesano poco, vedi scoring.ts).
export interface PlacementEvidence {
  source: string;        // id fonte (sources.json), es. "metabeys"
  tier: SourceTier;
  eventId: string;
  eventName: string;
  date: string;          // yyyy-mm-dd
  placement: number;     // 1 = primo, 2 = secondo, ...
  topCutSize?: number;
  players?: number;      // dimensione evento (prestigio)
  deckScore?: string;    // S/A/B/C/D (MetaBeys)
  stadium?: Stadium;     // piatto del torneo (da WBO); undefined = sconosciuto
  lang: string;
  url?: string;
}

export interface UsageEvidence {
  source: string;        // es. "metabeys-leaderboard"
  date: string;          // data snapshot
  window: string;        // finestra, es. "30d"
  appearances?: number;
  sharePct?: number;
  uniqueEvents?: number;
  uniquePlayers?: number;
  lang?: string;
}

export interface MentionEvidence {
  source: string;
  date: string;
  kind: string;          // "recommendation" | "tier-list" | ...
  lang: string;
  url?: string;
}

export interface ComboEvidence {
  placements: PlacementEvidence[];
  usage: UsageEvidence[];
  mentions: MentionEvidence[];
}

// Breakdown del Competitive Authority Score (CAS): tre pilastri 0-1 + meta per i badge.
// Vedi docs/scoring-algorithm.md.
export interface ScoreBreakdown {
  performance: number;     // 0-1, piazzamenti pesati (vittorie/finali)
  presence: number;        // 0-1, usage/meta share + ampiezza
  corroboration: number;   // 0-1, fonti indipendenti distinte
  // Meta osservabile (per i badge "18 eventi, 4 vittorie")
  tournamentEvents: number;
  wins: number;
  topCutAppearances: number;
  metaSharePct?: number;
  lastPlacementDate?: string;   // data del placement più recente (freschezza), yyyy-mm-dd
  stadiums?: Stadium[];         // piatti distinti tra i placement (badge/filtro UI)
  usageTrend?: 'up' | 'down' | 'stable';  // trend meta-share da storico usage (≥2 snapshot)
}

// Finestre temporali del ranking (filtro periodo in UI): giorni di evidenza ammessa. "365" coincide
// con il cutoff della pipeline, quindi windows["365"] == score/scoreBreakdown/tags della combo.
export type WindowKey = '30' | '90' | '180' | '365';

/** Fotografia di una combo ristretta a una finestra: stesso algoritmo CAS, solo evidenza della finestra. */
export interface ComboWindow extends ScoreBreakdown {
  score: number;
  tags: string[];
}
export type ComboWindows = Partial<Record<WindowKey, ComboWindow>>;

/** Soglie di fascia (badge meta / top-tier / solid) valide per una finestra. */
export interface TierThresholds { meta: number; top: number; solid: number }

export interface AmazonProduct {
  query: string;
  asin?: Record<string, string>;
}

export interface Combo {
  id: string;
  line: ComboLine;
  blade: string | null;
  /** null per le combo a parte integrata (blade UX a ratchet integrato o Ratchet Integrated Bit). */
  ratchet: string | null;
  bit: string;
  lockChip: string | null;
  mainBlade: string | null;
  assistBlade: string | null;
  overBlade?: string | null;
  displayName: string;
  type: BladeType;
  score: number;
  scoreBreakdown: ScoreBreakdown;
  evidence?: ComboEvidence;
  /** Score per finestra (1/3/6/12 mesi), scritto da score:combos. Assente = combo senza risultati. */
  windows?: ComboWindows;
  tags: string[];
  notes: string;
  sources: ComboSource[];
  amazon?: {
    blade?: AmazonProduct;
    fullSet?: AmazonProduct;
  };
  dateAdded: string;
  dateUpdated: string;
}

export interface CombosDatabase {
  lastUpdated: string;
  /** Data (ISO) su cui score:combos ha calcolato le finestre: i caroselli contano i giorni da qui. */
  windowsRef?: string;
  /** Soglie di fascia per finestra (oggi assolute per tutte): scritte da score:combos. */
  windowThresholds?: Record<WindowKey, TierThresholds>;
  combos: Combo[];
}

export type Locale = 'en' | 'it';

export interface SelectedParts {
  blades: string[];
  lockChips: string[];
  mainBlades: string[];
  assistBlades: string[];
  overBlades: string[];
  ratchets: string[];
  bits: string[];
}
