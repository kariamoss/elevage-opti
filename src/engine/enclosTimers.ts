/**
 * Moteur pur de calcul & simulation des enclos et timers Dofus 3.7.
 * Jauges 200k max, 4 paliers (80k / 140k / 180k / 200k), vitesses par défaut 10 / 20 / 30 / 40 pts / 10s.
 */
import { formatDecimal, formatNumber } from '../i18n/format';
import type { Locale } from '../i18n/types';

export const MAX_FUEL = 200000;
export const MAX_STAT = 20000;
export const ENCLOS_STORAGE_KEY = 'dofus_elevage_37_v4';
export const ENCLOS_LEGACY_KEYS = [
  'dofus_elevage_37_v3',
  'dofus_elevage_37_v2',
  'dofus_elevage_v37_state',
  'dofus_elevage_state_v2',
];
export const DEFAULT_RATES_10S: [number, number, number, number] = [10, 20, 30, 40];

export type GaugeKey = 'serNeg' | 'serPos' | 'endu' | 'matu' | 'amour' | 'xp';
export type GaugeType = 'ser' | 'stat' | 'xp';
export type DrainMode = 'natural' | 'maintained';
export type AlarmMode = 'chime10' | 'insistent15' | 'loop';
export type MassScope = 'active' | 'all';
export type SerZonePreset = 'neg2k_0' | '0_pos2k';

export const SER_SAFETY_MARGIN = 100;

export const SER_ZONE_META: Record<
  SerZonePreset,
  {
    label: string;
    shortLabel: string;
    hint: string;
    tooltip: string;
    min: number;
    max: number;
    moods: (1 | 2 | 3 | 4)[];
  }
> = {
  neg2k_0: {
    label: '−2k → −1',
    shortLabel: '−2k → −1',
    hint: ':(',
    tooltip: 'État :( violet — Endurance + Maturité (−2 000 à −1)',
    min: -2000,
    max: -1,
    moods: [2],
  },
  '0_pos2k': {
    label: '0 → +2k',
    shortLabel: '0 → +2k',
    hint: ':)',
    tooltip: 'État :) rose — Amour + Maturité (0 à +2 000)',
    min: 0,
    max: 2000,
    moods: [3],
  },
};

export interface TierDef {
  idx: 0 | 1 | 2 | 3;
  code: 'T1' | 'T2' | 'T3' | 'T4';
  name: string;
  min: number;
  max: number;
  widthPct: number;
  color: string;
}

export const TIERS: TierDef[] = [
  { idx: 0, code: 'T1', name: 'Extrait', min: 0, max: 80000, widthPct: 40, color: '#34d399' },
  { idx: 1, code: 'T2', name: 'Philtre', min: 80000, max: 140000, widthPct: 30, color: '#38bdf8' },
  { idx: 2, code: 'T3', name: 'Potion', min: 140000, max: 180000, widthPct: 20, color: '#a78bfa' },
  { idx: 3, code: 'T4', name: 'Élixir', min: 180000, max: 200000, widthPct: 10, color: '#f5b82e' },
];

export interface GaugeDef {
  key: GaugeKey;
  label: string;
  shortLabel: string;
  short: string;
  color: string;
  type: GaugeType;
  dir?: -1 | 1;
  reqText?: string;
}

export const GAUGE_DEFS: GaugeDef[] = [
  {
    key: 'serNeg',
    label: 'Sérénité −',
    shortLabel: 'Sér. −',
    short: 'Sér−',
    color: '#d946ef',
    type: 'ser',
    dir: -1,
  },
  {
    key: 'serPos',
    label: 'Sérénité +',
    shortLabel: 'Sér. +',
    short: 'Sér+',
    color: '#e879f9',
    type: 'ser',
    dir: 1,
  },
  {
    key: 'endu',
    label: 'Endurance',
    shortLabel: 'Endurance',
    short: 'Endu',
    color: '#fde047',
    type: 'stat',
    reqText: 'Requiert Sérénité entre −5 000 et −1 · Double-montée Endu+Matu entre −2 000 et −1',
  },
  {
    key: 'matu',
    label: 'Maturité',
    shortLabel: 'Maturité',
    short: 'Matu',
    color: '#38bdf8',
    type: 'stat',
    reqText: 'Requiert Sérénité entre −2 000 et +2 000 · Cumulable avec Endurance ou Amour',
  },
  {
    key: 'amour',
    label: 'Amour',
    shortLabel: 'Amour',
    short: 'Amour',
    color: '#fb7185',
    type: 'stat',
    reqText: 'Requiert Sérénité entre 0 et +5 000 · Double-montée Amour+Matu entre 0 et +2 000',
  },
  {
    key: 'xp',
    label: 'Expérience',
    shortLabel: 'XP',
    short: 'XP',
    color: '#4ade80',
    type: 'xp',
  },
];

export const GAUGE_MAP: Record<GaugeKey, GaugeDef> = Object.fromEntries(
  GAUGE_DEFS.map((g) => [g.key, g])
) as Record<GaugeKey, GaugeDef>;

const GAUGE_ORDER: Record<GaugeKey, number> = Object.fromEntries(
  GAUGE_DEFS.map((g, idx) => [g.key, idx])
) as Record<GaugeKey, number>;

/** Trie les clés de jauges selon l'ordre gauche→droite du sélecteur (Sér−, Sér+, Endu, Matu, Amour, XP). */
export function sortGaugeKeys(keys: readonly GaugeKey[]): GaugeKey[] {
  return [...keys].sort((a, b) => GAUGE_ORDER[a] - GAUGE_ORDER[b]);
}

export const DEFAULT_ENCLOS_NAMES = [
  'Enclos 1 (Débutant)',
  'Enclos 2 (Novice)',
  'Enclos 3 (Apprenti)',
  'Enclos 4 (Initié)',
  'Enclos 5 (Vétéran)',
  'Enclos 6 (Maître)',
];

export const XP_MILESTONE_META: Record<number, { tag: string; cls: string }> = {
  35: { tag: 'Grat.', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' },
  50: { tag: 'Éco', cls: 'bg-amber-400/15 text-amber-300 border-amber-400/50' },
  67: { tag: '50/50', cls: 'bg-sky-500/15 text-sky-300 border-sky-400/40' },
  100: { tag: 'G8-10', cls: 'bg-purple-500/15 text-purple-300 border-purple-400/40' },
  167: { tag: '100%', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40' },
  200: { tag: 'Vente', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40' },
};

export const XP_TIER_ADVICE: Record<0 | 1 | 2 | 3 | 'empty', { cls: string; text: string }> = {
  0: {
    cls: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200',
    text: "Conseil T1 (10/10s) : visez Nv. 35 (gratuit en parallèle d'Amour/Endu) pour Gén. 1–4, ou Nv. 50 (~12h) en routine éco. Au-delà de Nv. 67 (~21h), le temps explose en T1.",
  },
  1: {
    cls: 'border-sky-400/35 bg-sky-500/10 text-sky-200',
    text: 'Conseil T2 (20/10s) : Nv. 50 (~6h, cycle quotidien) ou Nv. 67 (~11h, cap 50/50) sont les plus rentables. Réservez Nv. 100 (~24h) aux Gén. 8–10.',
  },
  2: {
    cls: 'border-purple-400/35 bg-purple-500/10 text-purple-200',
    text: 'Conseil T3 (30/10s) : Nv. 67 (~7h) en routine ou Nv. 100 (~16h, 80 % avec Optimakina) pour sécuriser les Gén. 8–10.',
  },
  3: {
    cls: 'border-amber-400/40 bg-amber-400/10 text-amber-200',
    text: 'Conseil T4 (40/10s) : Nv. 100 (~12h) est le meilleur plafond (Gén. 8–10 / revente). Après Nv. 100, chaque +1 % coûte 2× à 3× plus cher.',
  },
  empty: {
    cls: 'border-rose-500/35 bg-rose-500/10 text-rose-200',
    text: 'Ajoutez du carburant XP pour calculer la durée et afficher le palier conseillé.',
  },
};

export interface GaugeState {
  fuel: number;
  mode: DrainMode;
  statCur?: number;
  serCur?: number;
  serMin?: number;
  serMax?: number;
  serZone?: SerZonePreset;
  xpLevel?: number;
  xpPct?: number;
  xpTarget?: number;
}

export interface EnclosItem {
  id: number;
  name: string;
  active: GaugeKey[];
  gauges: Record<GaugeKey, GaugeState>;
}

export interface TimerSegment {
  ratePerSec: number;
  pts: number;
  sec: number;
}

export interface EnclosTimerItem {
  id: string;
  enclosId: number;
  enclosName: string;
  gaugeKey: GaugeKey;
  kind: 'goal' | 'drop';
  type: 'stat' | 'ser' | 'xp' | 'drop';
  shortLabel: string;
  label: string;
  color: string;
  startFuel?: number;
  targetFuel?: number;
  tierCode?: string;
  startVal?: number;
  targetVal?: number;
  dir?: -1 | 1;
  xpStartTotal?: number;
  xpTargetTotal?: number;
  xpTargetLvl?: number;
  segments?: TimerSegment[];
  startAt: number;
  endAt: number;
  done: boolean;
  batchId?: string;
  waveIndex?: number;
  waveCount?: number;
  actionText?: string;
  mood?: 1 | 2 | 3 | 4 | null;
  drainMode?: DrainMode;
  batchInitMin?: number;
  batchInitMax?: number;
  waveInitMin?: number;
  waveInitMax?: number;
}

export interface EnclosTimersState {
  selectedEnclos: number;
  massScope: MassScope;
  rates10s: [number, number, number, number];
  alarmMode: AlarmMode;
  alarmVol: number;
  serSafetyMargin: number;
  enclos: EnclosItem[];
  timers: EnclosTimerItem[];
}

export function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

/** Courbe XP unifiée Dofus 3.7 : Lv 1 = 0, Lv 2 = 19, Lv 100 = 172 668, Lv 200 = 867 582 */
export const XP_TABLE: number[] = (() => {
  const table = new Array<number>(201).fill(0);
  const XP_100 = 172668;
  const XP_200 = 867582;
  const p1 = Math.log(XP_100 / 19) / Math.log(99);
  for (let lvl = 1; lvl <= 100; lvl++) {
    table[lvl] = Math.round(XP_100 * Math.pow((lvl - 1) / 99, p1));
  }
  table[1] = 0;
  table[2] = 19;
  table[100] = XP_100;

  const deltaHigh = XP_200 - XP_100;
  const a = (((XP_100 * p1) / 99) * 100) / deltaHigh;
  for (let lvl = 101; lvl <= 200; lvl++) {
    const t = (lvl - 100) / 100;
    table[lvl] = Math.round(XP_100 + deltaHigh * (a * t + (1 - a) * Math.pow(t, 2.1)));
  }
  table[200] = XP_200;
  return table;
})();

export function xpForLevel(lvl: number): number {
  return XP_TABLE[clamp(Math.round(lvl), 1, 200)];
}

export function levelAndPctFromXp(totalXp: number): { level: number; pct: number } {
  const x = clamp(totalXp, 0, XP_TABLE[200]);
  if (x >= XP_TABLE[200]) return { level: 200, pct: 0 };
  let lo = 1;
  let hi = 200;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (XP_TABLE[mid] <= x) lo = mid;
    else hi = mid;
  }
  const span = Math.max(1, XP_TABLE[lo + 1] - XP_TABLE[lo]);
  const pct = clamp(Math.floor(((x - XP_TABLE[lo]) / span) * 100), 0, 99);
  return { level: lo, pct };
}

export function targetGenChance(lvl: number, withOptimakina = false): number {
  return Math.min(100, (withOptimakina ? 50 : 30) + lvl * 0.3);
}

export function fmtNum(n: number, locale: Locale = 'fr'): string {
  return formatNumber(n, locale);
}

export function fmtSer(n: number, locale: Locale = 'fr'): string {
  const r = Math.round(n);
  if (r > 0) return `+${formatNumber(r, locale)}`;
  if (r < 0) return `−${formatNumber(Math.abs(r), locale)}`;
  return '0';
}

export function fmtFuelK(n: number, locale: Locale = 'fr'): string {
  if (n <= 0) return '0k';
  const k = n / 1000;
  if (Math.abs(k - Math.round(k)) < 0.05) return `${Math.round(k)}k`;
  return `${formatDecimal(k, 1, locale)}k`;
}

export function fmtCompactXp(n: number, locale: Locale = 'fr'): string {
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n >= 10000) return `${formatDecimal(n / 1000, 1, locale)}k`;
  return formatNumber(n, locale);
}

export function fmtPct(v: number, locale: Locale = 'fr'): string {
  const r = Math.round(v * 10) / 10;
  return (Number.isInteger(r) ? String(r) : formatDecimal(r, 1, locale)) + '%';
}

export function fmtDuration(totalSec: number, locale: Locale = 'fr'): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return '0s';
  const s = Math.round(totalSec);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const dUnit = locale === 'en' ? 'd' : 'j';
  if (d > 0) return `${d}${dUnit} ${h}h ${String(m).padStart(2, '0')}m`;
  if (h > 0) {
    return `${h}h ${String(m).padStart(2, '0')}m${h < 10 && sec > 0 ? ' ' + String(sec).padStart(2, '0') + 's' : ''}`;
  }
  if (m > 0) return sec > 0 ? `${m}m ${String(sec).padStart(2, '0')}s` : `${m}m 00s`;
  return `${sec}s`;
}

export function fmtDurationCompact(totalSec: number, locale: Locale = 'fr'): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return '0s';
  const s = Math.round(totalSec);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const dUnit = locale === 'en' ? 'd' : 'j';
  if (d > 0) return `${d}${dUnit} ${h}h`;
  if (h > 0) return `${h}h${String(m).padStart(2, '0')}`;
  if (m > 0) return `${m}m${String(sec).padStart(2, '0')}`;
  return `${sec}s`;
}

export function fmtDurationExact(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return '0s';
  const s = Math.round(totalSec);
  if (s <= 0) return '0s';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts: string[] = [];
  if (h > 0) parts.push(`${h}h`);
  if (m > 0 || (h > 0 && sec > 0)) parts.push(`${String(m).padStart(2, '0')}m`);
  if (sec > 0) parts.push(`${String(sec).padStart(2, '0')}s`);
  return parts.join(' ');
}

export function fmtEta(totalSec: number, compact = false, now = new Date(), locale: Locale = 'fr'): string {
  const isEn = locale === 'en';
  if (!Number.isFinite(totalSec) || totalSec <= 0) return isEn ? 'Now' : 'Maintenant';
  const end = new Date(now.getTime() + totalSec * 1000);
  const hh = String(end.getHours()).padStart(2, '0');
  const mm = String(end.getMinutes()).padStart(2, '0');
  const dayDiff = Math.round(
    (new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime() -
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) /
      86400000
  );
  if (compact) {
    if (dayDiff === 0) return `${hh}:${mm}`;
    const dp = isEn ? 'D' : 'J';
    if (dayDiff === 1) return `${dp}+1 ${hh}:${mm}`;
    return `${dp}+${dayDiff} ${hh}:${mm}`;
  }
  if (dayDiff === 0) return isEn ? `Today at ${hh}:${mm}` : `Aujourd'hui à ${hh}:${mm}`;
  if (dayDiff === 1) return isEn ? `Tomorrow at ${hh}:${mm}` : `Demain à ${hh}:${mm}`;
  const dd = String(end.getDate()).padStart(2, '0');
  const mo = String(end.getMonth() + 1).padStart(2, '0');
  return isEn ? `${mo}/${dd} at ${hh}:${mm}` : `Le ${dd}/${mo} à ${hh}:${mm}`;
}

export function getShortEnclosName(fullName: string, idx: number): string {
  const m = /\(([^)]+)\)/.exec(fullName);
  if (m && m[1].trim()) return m[1].trim();
  const cleaned = fullName.replace(new RegExp(`^Enclos\\s*${idx + 1}\\s*[-:]?\\s*`, 'i'), '').trim();
  return cleaned || `Enclos ${idx + 1}`;
}

export function getTierForFuel(fuel: number): TierDef | null {
  if (fuel <= 0) return null;
  if (fuel > 180000) return TIERS[3];
  if (fuel > 140000) return TIERS[2];
  if (fuel > 80000) return TIERS[1];
  return TIERS[0];
}

/** Arrondit une durée au multiple supérieur de 10 secondes (cadence des ticks en enclos). */
export function ceilTo10s(sec: number): number {
  if (!Number.isFinite(sec) || sec <= 0) return 0;
  return Math.ceil(sec / 10 - 1e-9) * 10;
}

export function calcDrainMeta(fuel: number, rates10s: [number, number, number, number]) {
  const curTier = getTierForFuel(fuel);
  if (!curTier) {
    return {
      curTier: null,
      dropSec: 0,
      emptySec: 0,
      nextTierCode: null as string | null,
      ratePerSec: 0,
      ptsInCur: 0,
    };
  }

  const ratePerSec = rates10s[curTier.idx] / 10;
  const ptsInCur = fuel - curTier.min;
  const dropSec = ceilTo10s(ptsInCur / ratePerSec);

  let rawEmptySec = 0;
  let f = fuel;
  for (let i = 3; i >= 0; i--) {
    const t = TIERS[i];
    if (f > t.min) {
      const avail = Math.min(f, t.max) - t.min;
      rawEmptySec += avail / (rates10s[i] / 10);
      f = t.min;
    }
  }
  const emptySec = ceilTo10s(rawEmptySec);

  return {
    curTier,
    ratePerSec,
    ptsInCur,
    dropSec,
    emptySec,
    nextTierCode: curTier.idx > 0 ? TIERS[curTier.idx - 1].code : 'Vide',
  };
}

export interface SimulationResult {
  ok: boolean;
  totalSec: number;
  fuelUsed: number;
  fuelLeft: number;
  shortage: number;
  breakdown: { tier: TierDef; pts: number; sec: number }[];
  segments: TimerSegment[];
}

export function simulatePoints(
  fuel: number,
  pointsNeeded: number,
  mode: DrainMode,
  rates10s: [number, number, number, number]
): SimulationResult {
  if (pointsNeeded <= 0) {
    return {
      ok: true,
      totalSec: 0,
      fuelUsed: 0,
      fuelLeft: fuel,
      shortage: 0,
      breakdown: [],
      segments: [],
    };
  }
  const curTier = getTierForFuel(fuel);
  if (!curTier) {
    return {
      ok: false,
      totalSec: Infinity,
      fuelUsed: 0,
      fuelLeft: 0,
      shortage: pointsNeeded,
      breakdown: [],
      segments: [],
    };
  }

  if (mode === 'maintained') {
    const ratePerSec = rates10s[curTier.idx] / 10;
    const exactSec = pointsNeeded / ratePerSec;
    const totalSec = ceilTo10s(exactSec);
    return {
      ok: true,
      totalSec,
      fuelUsed: pointsNeeded,
      fuelLeft: fuel,
      shortage: 0,
      breakdown: [{ tier: curTier, pts: pointsNeeded, sec: totalSec }],
      segments: [{ ratePerSec, pts: pointsNeeded, sec: exactSec }],
    };
  }

  let remaining = pointsNeeded;
  let f = fuel;
  let rawTotalSec = 0;
  const breakdown: { tier: TierDef; pts: number; sec: number }[] = [];
  const segments: TimerSegment[] = [];
  for (let i = 3; i >= 0; i--) {
    if (remaining <= 0 || f <= 0) break;
    const t = TIERS[i];
    if (f > t.min) {
      const avail = Math.min(f, t.max) - t.min;
      const take = Math.min(remaining, avail);
      const ratePerSec = rates10s[i] / 10;
      const sec = take / ratePerSec;
      breakdown.push({ tier: t, pts: take, sec });
      segments.push({ ratePerSec, pts: take, sec });
      f -= take;
      remaining -= take;
      rawTotalSec += sec;
    }
  }

  return {
    ok: remaining <= 0.001,
    totalSec: ceilTo10s(rawTotalSec),
    fuelUsed: pointsNeeded - Math.max(0, remaining),
    fuelLeft: Math.max(0, f),
    shortage: Math.max(0, remaining),
    breakdown,
    segments,
  };
}

export interface SteppedProgressResult {
  pts: number;
  fuelLeft: number;
  currentRate10s: number;
  ticks: number;
}

/**
 * Simule la progression discrète par paliers de 10 secondes (10 / 20 / 30 / 40 pts selon le carburant).
 */
export function simulateSteppedProgress(
  startFuel: number,
  mode: DrainMode,
  rates10s: [number, number, number, number],
  elapsedSec: number
): SteppedProgressResult {
  const ticks = Math.floor(Math.max(0, elapsedSec) / 10);
  const startTier = getTierForFuel(startFuel);
  if (!startTier) {
    return { pts: 0, fuelLeft: 0, currentRate10s: 0, ticks };
  }
  if (ticks <= 0) {
    return {
      pts: 0,
      fuelLeft: startFuel,
      currentRate10s: rates10s[startTier.idx],
      ticks: 0,
    };
  }
  if (mode === 'maintained') {
    const rate10s = rates10s[startTier.idx];
    return {
      pts: ticks * rate10s,
      fuelLeft: startFuel,
      currentRate10s: rate10s,
      ticks,
    };
  }

  let remTicks = ticks;
  let f = startFuel;
  let pts = 0;

  for (let i = 3; i >= 0 && remTicks > 0 && f > 0; i--) {
    const t = TIERS[i];
    if (f > t.min) {
      const rate10s = rates10s[i];
      const avail = f - t.min;
      const fullTicks = Math.min(remTicks, Math.floor(avail / rate10s));
      if (fullTicks > 0) {
        pts += fullTicks * rate10s;
        f -= fullTicks * rate10s;
        remTicks -= fullTicks;
      }
      if (remTicks > 0 && f > t.min) {
        const remInTier = f - t.min;
        const fracTimeUsed = remInTier / (rate10s / 10);
        const remTimeInTick = 10 - fracTimeUsed;
        pts += remInTier;
        f = t.min;
        if (i > 0) {
          const nextRatePerSec = rates10s[i - 1] / 10;
          const extra = Math.min(f, remTimeInTick * nextRatePerSec);
          pts += extra;
          f -= extra;
        }
        remTicks -= 1;
      }
    }
  }

  const fuelLeft = Math.max(0, Math.round(f));
  const curTier = getTierForFuel(fuelLeft);
  return {
    pts: Math.round(pts),
    fuelLeft,
    currentRate10s: curTier ? rates10s[curTier.idx] : 0,
    ticks,
  };
}

export interface LiveSerenityBatchState {
  batch: EnclosTimerItem[];
  dir: -1 | 1;
  startAt: number;
  startFuel: number;
  mode: DrainMode;
  pts: number;
  ticks: number;
  currentRate10s: number;
  liveFuel: number;
  liveMin: number;
  liveMax: number;
}

export function computeLiveSerenityBatchState(
  timers: readonly EnclosTimerItem[],
  enclosId: number,
  key: GaugeKey,
  gs: GaugeState,
  rates10s: [number, number, number, number],
  nowMs: number
): LiveSerenityBatchState | null {
  if (key !== 'serNeg' && key !== 'serPos') return null;
  const batch = timers
    .filter(
      (t) =>
        t.enclosId === enclosId &&
        t.gaugeKey === key &&
        t.kind === 'goal' &&
        t.type === 'ser'
    )
    .sort((a, b) => a.endAt - b.endAt);
  if (batch.length === 0) return null;

  const anchor = batch[0];
  const startAt = anchor.startAt;
  const startFuel = anchor.startFuel ?? gs.fuel;
  const mode = anchor.drainMode ?? gs.mode;
  const dir: -1 | 1 = anchor.dir ?? (key === 'serPos' ? 1 : -1);
  const allDone = batch.every((t) => t.done);
  const maxEndAt = batch.reduce((m, t) => Math.max(m, t.endAt), startAt);
  const effectiveNowMs = allDone ? Math.min(nowMs, maxEndAt) : nowMs;
  const elapsedSec = Math.max(0, (effectiveNowMs - startAt) / 1000);
  const step = simulateSteppedProgress(startFuel, mode, rates10s, elapsedSec);

  const remInitMin = Math.min(
    ...batch.map((t) => t.waveInitMin ?? t.batchInitMin ?? gs.serMin ?? 0)
  );
  const remInitMax = Math.max(
    ...batch.map((t) => t.waveInitMax ?? t.batchInitMax ?? gs.serMax ?? 0)
  );

  const liveMin = clamp(remInitMin + dir * step.pts, -5000, 5000);
  const liveMax = clamp(remInitMax + dir * step.pts, -5000, 5000);

  return {
    batch,
    dir,
    startAt,
    startFuel,
    mode,
    pts: step.pts,
    ticks: step.ticks,
    currentRate10s: step.currentRate10s,
    liveFuel: step.fuelLeft,
    liveMin: Math.min(liveMin, liveMax),
    liveMax: Math.max(liveMin, liveMax),
  };
}

export function getSerZoneBounds(zone: SerZonePreset): [number, number] {
  const meta = SER_ZONE_META[zone];
  return [meta.min, meta.max];
}

export function recommendSerenityGauge(
  serMin: number,
  serMax: number,
  zone: SerZonePreset
): 'serNeg' | 'serPos' {
  const lo = Math.min(serMin, serMax);
  const hi = Math.max(serMin, serMax);
  const [tgtMin, tgtMax] = getSerZoneBounds(zone);
  if (hi <= tgtMax && lo < tgtMin) return 'serPos';
  if (lo >= tgtMin && hi > tgtMax) return 'serNeg';
  const mid = (lo + hi) / 2;
  const tgtMid = (tgtMin + tgtMax) / 2;
  return mid <= tgtMid ? 'serPos' : 'serNeg';
}

export interface SerenityWave {
  index: number;
  cumPts: number;
  stepPts: number;
  initMin: number;
  initMax: number;
  arrMin: number;
  arrMax: number;
  trackStart: number;
  trackTarget: number;
  mood: 1 | 2 | 3 | 4 | null;
  cumSec: number;
  stepSec: number;
  ok: boolean;
  fuelUsed: number;
  fuelLeft: number;
  shortage: number;
  segments: TimerSegment[];
  actionText: string;
}

export interface SerenityPlan {
  key: 'serNeg' | 'serPos';
  dir: -1 | 1;
  serMin: number;
  serMax: number;
  spread: number;
  zone: SerZonePreset;
  rawTgtMin: number;
  rawTgtMax: number;
  safeTgtMin: number;
  safeTgtMax: number;
  effectiveMargin: number;
  marginReduced: boolean;
  alreadyInZone: boolean;
  wrongDir: boolean;
  recommendedKey: 'serNeg' | 'serPos';
  straddleWrongSide: boolean;
  straddleTrimField: 'serMin' | 'serMax' | null;
  straddleTrimValue: number | null;
  hasInZoneMounts: boolean;
  inZoneFrom: number | null;
  inZoneTo: number | null;
  inZoneMood: 2 | 3 | null;
  trimInZoneField: 'serMin' | 'serMax' | null;
  trimInZoneValue: number | null;
  waves: SerenityWave[];
  allOk: boolean;
  feasibleCount: number;
  firstFailIndex: number | null;
  totalPts: number;
  totalSec: number;
  totalFuelUsed: number;
  finalFuelLeft: number;
  shortage: number;
}

interface RawPlusOneWave {
  cumPts: number;
  initLo: number;
  initHi: number;
  arrLo: number;
  arrHi: number;
  trackLo: number;
  trackTarget: number;
}

function solveBalancedCrossingWaves(
  lo: number,
  hi: number,
  margin: number,
  targetLo = 0,
  targetHi = 2000
): RawPlusOneWave[] {
  const L = hi - lo;
  const safeHi = targetHi - margin;
  const safeW = Math.max(100, safeHi - targetLo); // largeur utile [targetLo .. targetHi - margin]

  // 1 seule vague seulement si le lot tient dans [targetLo .. targetHi - margin]
  if (L <= safeW) {
    const delta = Math.max(0, targetLo - lo);
    return [
      {
        cumPts: delta,
        initLo: lo,
        initHi: hi,
        arrLo: lo + delta,
        arrHi: hi + delta,
        trackLo: lo,
        trackTarget: targetLo,
      },
    ];
  }

  // Multi-vagues : découpe en N tranches égales de largeur L / N <= targetHi - targetLo - margin
  const nTotal = Math.ceil(L / safeW);
  const firstSliceW = L / nTotal;

  // Si les montures de tête dépassent déjà safeHi - firstSliceW, on évacue d'abord jusqu'à safeHi
  if (hi - firstSliceW > targetLo) {
    const delta1 = Math.max(0, safeHi - hi);
    const cut = hi - safeW;
    const wave1: RawPlusOneWave = {
      cumPts: delta1,
      initLo: cut,
      initHi: hi,
      arrLo: cut + delta1,
      arrHi: hi + delta1,
      trackLo: hi,
      trackTarget: hi + delta1,
    };
    const rem = solveBalancedCrossingWaves(
      lo + delta1,
      cut + delta1,
      margin,
      targetLo,
      targetHi
    );
    return [
      wave1,
      ...rem.map((w) => ({
        cumPts: delta1 + w.cumPts,
        initLo: w.initLo - delta1,
        initHi: w.initHi - delta1,
        arrLo: w.arrLo,
        arrHi: w.arrHi,
        trackLo: w.trackLo - delta1,
        trackTarget: w.trackTarget,
      })),
    ];
  }

  const sliceW = L / nTotal;
  const waves: RawPlusOneWave[] = [];
  for (let k = 1; k <= nTotal; k++) {
    const sliceHi = k === 1 ? hi : Math.round(hi - (k - 1) * sliceW);
    const sliceLo = k === nTotal ? lo : Math.round(hi - k * sliceW);
    const cumPts = Math.max(0, targetLo - sliceLo);
    waves.push({
      cumPts,
      initLo: sliceLo,
      initHi: sliceHi,
      arrLo: sliceLo + cumPts,
      arrHi: sliceHi + cumPts,
      trackLo: sliceLo,
      trackTarget: targetLo,
    });
  }
  return waves;
}

function solvePlusOneWaves(
  lo: number,
  hi: number,
  zone: SerZonePreset,
  dir: -1 | 1,
  margin: number
): { waves: RawPlusOneWave[]; safeLo: number; safeHi: number; usedMargin: number } {
  const L = hi - lo;

  const isMovingTowardZero =
    (zone === 'neg2k_0' && dir === 1) || (zone === '0_pos2k' && dir === -1);

  if (isMovingTowardZero) {
    const targetHi = zone === 'neg2k_0' ? -1 : 0;
    const effMargin = hi <= targetHi - margin ? margin : 0;
    const safeLo = -2000;
    const safeHi = targetHi - effMargin;
    const safeW = Math.max(100, safeHi - safeLo);

    // 1 seule vague si le lot tient dans [-2000 .. targetHi - margin] : on vise targetHi (-1 pour neg2k_0, 0 pour 0_pos2k)
    if (L <= safeW) {
      const delta = Math.max(0, targetHi - hi);
      return {
        waves: [
          {
            cumPts: delta,
            initLo: lo,
            initHi: hi,
            arrLo: lo + delta,
            arrHi: hi + delta,
            trackLo: hi,
            trackTarget: targetHi,
          },
        ],
        safeLo: -2000,
        safeHi: targetHi,
        usedMargin: 0,
      };
    }

    // Multi-vagues : les vagues intermédiaires s'arrêtent à targetHi - margin ; la dernière vague atteint targetHi
    const n = Math.ceil(L / safeW);
    const waves: RawPlusOneWave[] = [];
    let curHi = hi;
    let cumPts = 0;
    for (let k = 1; k <= n; k++) {
      const isLast = k === n;
      const cut = isLast ? lo : Math.max(lo, curHi - safeW);
      const step =
        k === 1
          ? Math.max(0, safeHi - curHi)
          : isLast
          ? targetHi - safeLo
          : safeW;
      cumPts += step;
      const targetEdge = isLast ? targetHi : safeHi;
      waves.push({
        cumPts,
        initLo: cut,
        initHi: curHi,
        arrLo: cut + cumPts,
        arrHi: curHi + cumPts,
        trackLo: curHi,
        trackTarget: targetEdge,
      });
      curHi = cut;
    }
    return { waves, safeLo, safeHi, usedMargin: effMargin };
  }

  // Traversée de 0 vers [0, +2000] (ou [-2000, -1] en miroir pour neg2k_0 -> targetLo = 1)
  const targetLo = zone === 'neg2k_0' ? 1 : 0;
  const waves = solveBalancedCrossingWaves(lo, hi, margin, targetLo, 2000);
  const usedMargin = waves.length >= 2 ? margin : 0;
  return {
    waves,
    safeLo: targetLo,
    safeHi: 2000 - usedMargin,
    usedMargin,
  };
}

export const ENCLOS_LOCALE_TEXT = {
  serZones: {
    neg2k_0: {
      tooltip: {
        fr: 'État :( violet — Endurance + Maturité (−2 000 à −1)',
        en: ':( purple mood — Stamina + Maturity (−2,000 to −1)',
      },
    },
    '0_pos2k': {
      tooltip: {
        fr: 'État :) rose — Amour + Maturité (0 à +2 000)',
        en: ':) pink mood — Love + Maturity (0 to +2,000)',
      },
    },
  },
  tiers: {
    T1: { fr: 'Extrait', en: 'Extract' },
    T2: { fr: 'Philtre', en: 'Philter' },
    T3: { fr: 'Potion', en: 'Potion' },
    T4: { fr: 'Élixir', en: 'Elixir' },
  },
  gauges: {
    serNeg: { fr: { label: 'Sérénité −', shortLabel: 'Sér. −', short: 'Sér−' }, en: { label: 'Serenity −', shortLabel: 'Ser. −', short: 'Ser−' } },
    serPos: { fr: { label: 'Sérénité +', shortLabel: 'Sér. +', short: 'Sér+' }, en: { label: 'Serenity +', shortLabel: 'Ser. +', short: 'Ser+' } },
    endu: {
      fr: {
        label: 'Endurance',
        shortLabel: 'Endurance',
        short: 'Endu',
        reqText: 'Requiert Sérénité entre −5 000 et −1 · Double-montée Endu+Matu entre −2 000 et −1',
      },
      en: {
        label: 'Stamina',
        shortLabel: 'Stamina',
        short: 'Stam',
        reqText: 'Requires Serenity between −5,000 and −1 · Double gain Stam+Matu between −2,000 and −1',
      },
    },
    matu: {
      fr: {
        label: 'Maturité',
        shortLabel: 'Maturité',
        short: 'Matu',
        reqText: 'Requiert Sérénité entre −2 000 et +2 000 · Cumulable avec Endurance ou Amour',
      },
      en: {
        label: 'Maturity',
        shortLabel: 'Maturity',
        short: 'Matu',
        reqText: 'Requires Serenity between −2,000 and +2,000 · Stacks with Stamina or Love',
      },
    },
    amour: {
      fr: {
        label: 'Amour',
        shortLabel: 'Amour',
        short: 'Amour',
        reqText: 'Requiert Sérénité entre 0 et +5 000 · Double-montée Amour+Matu entre 0 et +2 000',
      },
      en: {
        label: 'Love',
        shortLabel: 'Love',
        short: 'Love',
        reqText: 'Requires Serenity between 0 and +5,000 · Double gain Love+Matu between 0 and +2,000',
      },
    },
    xp: { fr: { label: 'Expérience', shortLabel: 'XP', short: 'XP' }, en: { label: 'Experience', shortLabel: 'XP', short: 'XP' } },
  },
  xpAdvice: {
    0: {
      fr: "Conseil T1 (10/10s) : visez Nv. 35 (gratuit en parallèle d'Amour/Endu) pour Gén. 1–4, ou Nv. 50 (~12h) en routine éco. Au-delà de Nv. 67 (~21h), le temps explose en T1.",
      en: 'T1 Tip (10/10s): aim for Lv. 35 (free alongside Love/Stamina) for G1–4, or Lv. 50 (~12h) for eco routine. Beyond Lv. 67 (~21h), T1 duration skyrockets.',
    },
    1: {
      fr: 'Conseil T2 (20/10s) : Nv. 50 (~6h, cycle quotidien) ou Nv. 67 (~11h, cap 50/50) sont les plus rentables. Réservez Nv. 100 (~24h) aux Gén. 8–10.',
      en: 'T2 Tip (20/10s): Lv. 50 (~6h, daily cycle) or Lv. 67 (~11h, 50/50 cap) are most cost-effective. Save Lv. 100 (~24h) for G8–10.',
    },
    2: {
      fr: 'Conseil T3 (30/10s) : Nv. 67 (~7h) en routine ou Nv. 100 (~16h, 80 % avec Optimakina) pour sécuriser les Gén. 8–10.',
      en: 'T3 Tip (30/10s): Lv. 67 (~7h) for routine or Lv. 100 (~16h, 80% with Optimakina) to secure G8–10.',
    },
    3: {
      fr: 'Conseil T4 (40/10s) : Nv. 100 (~12h) est le meilleur plafond (Gén. 8–10 / revente). Après Nv. 100, chaque +1 % coûte 2× à 3× plus cher.',
      en: 'T4 Tip (40/10s): Lv. 100 (~12h) is the sweet spot (G8–10 / resale). Past Lv. 100, every +1% costs 2× to 3× more.',
    },
    empty: {
      fr: 'Ajoutez du carburant XP pour calculer la durée et afficher le palier conseillé.',
      en: 'Add XP fuel to compute duration and display the recommended tier.',
    },
  },
  xpTags: {
    35: { fr: 'Grat.', en: 'Free' },
    50: { fr: 'Éco', en: 'Eco' },
    67: { fr: '50/50', en: '50/50' },
    100: { fr: 'G8-10', en: 'G8-10' },
    167: { fr: '100%', en: '100%' },
    200: { fr: 'Vente', en: 'Sale' },
  } as Record<number, { fr: string; en: string }>,
} as const;

export function getGaugeLabel(key: GaugeKey, locale: Locale): string {
  return ENCLOS_LOCALE_TEXT.gauges[key][locale].label;
}

export function getGaugeShortLabel(key: GaugeKey, locale: Locale): string {
  return ENCLOS_LOCALE_TEXT.gauges[key][locale].shortLabel;
}

export function getGaugeShort(key: GaugeKey, locale: Locale): string {
  return ENCLOS_LOCALE_TEXT.gauges[key][locale].short;
}

export function getGaugeReqText(key: GaugeKey, locale: Locale): string | undefined {
  const entry = ENCLOS_LOCALE_TEXT.gauges[key][locale];
  return 'reqText' in entry ? entry.reqText : undefined;
}

export function getTierName(code: 'T1' | 'T2' | 'T3' | 'T4', locale: Locale): string {
  return ENCLOS_LOCALE_TEXT.tiers[code][locale];
}

export function getSerZoneTooltip(zone: SerZonePreset, locale: Locale): string {
  return ENCLOS_LOCALE_TEXT.serZones[zone].tooltip[locale];
}

export function getXpAdviceText(tier: 0 | 1 | 2 | 3 | 'empty', locale: Locale): string {
  return ENCLOS_LOCALE_TEXT.xpAdvice[tier][locale];
}

export function getXpMilestoneTag(level: number, locale: Locale): string {
  return ENCLOS_LOCALE_TEXT.xpTags[level]?.[locale] ?? XP_MILESTONE_META[level]?.tag ?? '';
}

export function getLocalizedEnclosName(fullName: string, idx: number, locale: Locale): string {
  if (locale === 'fr') return fullName;
  const enDefaults = [
    'Paddock 1 (Beginner)',
    'Paddock 2 (Novice)',
    'Paddock 3 (Apprentice)',
    'Paddock 4 (Initiate)',
    'Paddock 5 (Veteran)',
    'Paddock 6 (Master)',
  ];
  const defaultFr = DEFAULT_ENCLOS_NAMES[idx];
  if (defaultFr && fullName === defaultFr) return enDefaults[idx] ?? `Paddock ${idx + 1}`;
  return fullName.replace(/^Enclos\s*(\d+)/i, 'Paddock $1');
}

export function formatShortEnclosName(fullName: string, idx: number, locale: Locale): string {
  const localized = getLocalizedEnclosName(fullName, idx, locale);
  const cleaned = localized
    .replace(new RegExp(`^(?:Enclos|Paddock)\\s*${idx + 1}\\s*[-:]?\\s*`, 'i'), '')
    .trim();
  return cleaned || `${locale === 'en' ? 'Paddock' : 'Enclos'} ${idx + 1}`;
}

export function computeSerenityPlan(
  key: GaugeKey,
  gs: GaugeState,
  rates10s: [number, number, number, number],
  safetyMarginInput: number = SER_SAFETY_MARGIN,
  locale: Locale = 'fr'
): SerenityPlan {
  const serKey: 'serNeg' | 'serPos' = key === 'serNeg' ? 'serNeg' : 'serPos';
  const dir: -1 | 1 = serKey === 'serPos' ? 1 : -1;
  const configuredMargin = clamp(Math.round(safetyMarginInput), 0, 500);
  const rawA = gs.serMin ?? gs.serCur ?? 0;
  const rawB = gs.serMax ?? gs.serCur ?? 0;
  const serMin = clamp(Math.round(Math.min(rawA, rawB)), -5000, 5000);
  const serMax = clamp(Math.round(Math.max(rawA, rawB)), -5000, 5000);
  const spread = serMax - serMin;
  const rawZone = gs.serZone as string | undefined;
  const zone: SerZonePreset =
    rawZone === 'neg2k_0' || rawZone === '0_pos2k'
      ? rawZone
      : serKey === 'serPos'
      ? '0_pos2k'
      : 'neg2k_0';
  const [rawTgtMin, rawTgtMax] = getSerZoneBounds(zone);
  const recommendedKey = recommendSerenityGauge(serMin, serMax, zone);

  // Mirror into +1 coordinates
  const lo = dir === 1 ? serMin : -serMax;
  const hi = dir === 1 ? serMax : -serMin;
  const tgtLo = dir === 1 ? rawTgtMin : -rawTgtMax;
  const tgtHi = dir === 1 ? rawTgtMax : -rawTgtMin;

  let alreadyInZone = false;
  let wrongDir = false;
  let straddleWrongSide = false;
  let straddleTrimField: 'serMin' | 'serMax' | null = null;
  let straddleTrimValue: number | null = null;
  let hasInZoneMounts = false;
  let inZoneFrom: number | null = null;
  let inZoneTo: number | null = null;
  let inZoneMood: 2 | 3 | null = null;
  let trimInZoneField: 'serMin' | 'serMax' | null = null;
  let trimInZoneValue: number | null = null;

  if (serMin >= rawTgtMin && serMax <= rawTgtMax) {
    alreadyInZone = true;
  } else if (lo > tgtHi) {
    wrongDir = true;
  } else if (hi > tgtHi) {
    straddleWrongSide = true;
    straddleTrimField = dir === 1 ? 'serMax' : 'serMin';
    straddleTrimValue = dir === 1 ? rawTgtMax : rawTgtMin;
  } else if (lo < tgtLo && hi > tgtLo) {
    // Certaines montures sont déjà dans la zone cible tandis que d'autres doivent encore y aller
    hasInZoneMounts = true;
    inZoneMood = zone === 'neg2k_0' ? 2 : 3;
    if (dir === 1) {
      inZoneFrom = rawTgtMin;
      inZoneTo = serMax;
      trimInZoneField = 'serMax';
      trimInZoneValue = rawTgtMin;
    } else {
      inZoneFrom = serMin;
      inZoneTo = rawTgtMax;
      trimInZoneField = 'serMin';
      trimInZoneValue = rawTgtMax;
    }
  }

  let effectiveMargin = 0;
  const marginReduced = false;
  let rawWaves: RawPlusOneWave[] = [];
  let safeLo = tgtLo;
  let safeHi = tgtHi;

  const canRunSolver = !wrongDir && !straddleWrongSide && !alreadyInZone && !hasInZoneMounts;

  if (canRunSolver) {
    const res = solvePlusOneWaves(lo, hi, zone, dir, configuredMargin);
    rawWaves = res.waves;
    safeLo = res.safeLo;
    safeHi = res.safeHi;
    effectiveMargin = res.usedMargin;
  }

  const safeTgtMin = dir === 1 ? safeLo : -safeHi;
  const safeTgtMax = dir === 1 ? safeHi : -safeLo;

  let prevCumPts = 0;
  let prevCumSec = 0;
  const waves: SerenityWave[] = rawWaves.map((rw, idx) => {
    const initMin = (dir === 1 ? rw.initLo : -rw.initHi) || 0;
    const initMax = (dir === 1 ? rw.initHi : -rw.initLo) || 0;
    const rawArrMin = (dir === 1 ? rw.arrLo : -rw.arrHi) || 0;
    const rawArrMax = (dir === 1 ? rw.arrHi : -rw.arrLo) || 0;
    const trackStart = (dir === 1 ? rw.trackLo : -rw.trackLo) || 0;
    const rawTrackTarget = (dir === 1 ? rw.trackTarget : -rw.trackTarget) || 0;
    const sim = simulatePoints(gs.fuel, rw.cumPts, gs.mode, rates10s);

    let waveSim = sim;
    let effectiveCumPts = rw.cumPts;
    let effectiveCumSec = sim.totalSec;
    let arrMin = rawArrMin;
    let arrMax = rawArrMax;
    let trackTarget = rawTrackTarget;

    // Verify discrete 10s-tick arrival on neg2k_0 so the final tick never overshoots -1 into :) Amour
    // (or drops below -2000 in serNeg when the previous tick already placed the batch inside [-2000..-1]).
    if (zone === 'neg2k_0' && sim.ok && sim.totalSec >= 10) {
      const landedStep = simulateSteppedProgress(
        gs.fuel,
        gs.mode,
        rates10s,
        sim.totalSec
      );
      const landedMin = clamp(initMin + dir * landedStep.pts, -5000, 5000);
      const landedMax = clamp(initMax + dir * landedStep.pts, -5000, 5000);

      if (dir === 1 && landedMax > -1) {
        const prevSec = sim.totalSec - 10;
        const prevStep = simulateSteppedProgress(
          gs.fuel,
          gs.mode,
          rates10s,
          prevSec
        );
        const prevMin = clamp(initMin + prevStep.pts, -5000, 5000);
        const prevMax = clamp(initMax + prevStep.pts, -5000, 5000);
        if (prevMax <= -1) {
          effectiveCumSec = prevSec;
          effectiveCumPts = prevStep.pts;
          arrMin = prevMin;
          arrMax = prevMax;
          trackTarget = clamp(trackStart + prevStep.pts, -5000, 5000);
          const adjustedSim = simulatePoints(gs.fuel, prevStep.pts, gs.mode, rates10s);
          waveSim = {
            ...adjustedSim,
            totalSec: prevSec,
            fuelUsed:
              gs.mode === 'maintained'
                ? prevStep.pts
                : Math.max(0, gs.fuel - prevStep.fuelLeft),
            fuelLeft: prevStep.fuelLeft,
          };
        }
      } else if (dir === -1 && landedMin < -2000) {
        const prevSec = sim.totalSec - 10;
        const prevStep = simulateSteppedProgress(
          gs.fuel,
          gs.mode,
          rates10s,
          prevSec
        );
        const prevMin = clamp(initMin - prevStep.pts, -5000, 5000);
        const prevMax = clamp(initMax - prevStep.pts, -5000, 5000);
        if (prevMin >= -2000 && prevMax <= -1) {
          effectiveCumSec = prevSec;
          effectiveCumPts = prevStep.pts;
          arrMin = prevMin;
          arrMax = prevMax;
          trackTarget = clamp(trackStart - prevStep.pts, -5000, 5000);
          const adjustedSim = simulatePoints(gs.fuel, prevStep.pts, gs.mode, rates10s);
          waveSim = {
            ...adjustedSim,
            totalSec: prevSec,
            fuelUsed:
              gs.mode === 'maintained'
                ? prevStep.pts
                : Math.max(0, gs.fuel - prevStep.fuelLeft),
            fuelLeft: prevStep.fuelLeft,
          };
        }
      }
    }

    const stepPts = Math.max(0, effectiveCumPts - prevCumPts);
    const stepSec = waveSim.ok ? Math.max(0, effectiveCumSec - prevCumSec) : 0;
    prevCumPts = effectiveCumPts;
    if (waveSim.ok) prevCumSec = effectiveCumSec;

    const mood: 2 | 3 = zone === 'neg2k_0' ? 2 : 3;

    const moodLabel = zone === 'neg2k_0' ? ':(' : ':)';

    let actionText: string;
    if (locale === 'en') {
      if (rawWaves.length === 1) {
        actionText =
          arrMin === arrMax
            ? `Remove at ${fmtSer(arrMin)}`
            : `Remove all (${fmtSer(arrMin)} .. ${fmtSer(arrMax)})`;
      } else if (idx === rawWaves.length - 1) {
        actionText = `Remove all remaining (${fmtSer(arrMin)} .. ${fmtSer(arrMax)})`;
      } else {
        actionText = `Remove those in ${moodLabel} [${fmtSer(arrMin)} .. ${fmtSer(arrMax)}]`;
      }
    } else if (rawWaves.length === 1) {
      actionText =
        arrMin === arrMax
          ? `Retirer à ${fmtSer(arrMin)}`
          : `Retirer tout (${fmtSer(arrMin)} .. ${fmtSer(arrMax)})`;
    } else if (idx === rawWaves.length - 1) {
      actionText = `Retirer tout le reste (${fmtSer(arrMin)} .. ${fmtSer(arrMax)})`;
    } else {
      actionText = `Retirer celles en ${moodLabel} [${fmtSer(arrMin)} .. ${fmtSer(arrMax)}]`;
    }

    return {
      index: idx + 1,
      cumPts: effectiveCumPts,
      stepPts,
      initMin,
      initMax,
      arrMin,
      arrMax,
      trackStart,
      trackTarget,
      mood,
      cumSec: effectiveCumSec,
      stepSec,
      ok: waveSim.ok,
      fuelUsed: waveSim.fuelUsed,
      fuelLeft: waveSim.fuelLeft,
      shortage: waveSim.shortage,
      segments: waveSim.segments,
      actionText,
    };
  });

  const lastWave = waves[waves.length - 1];
  const firstFailIndex = waves.findIndex((w) => !w.ok);
  const feasibleCount = waves.filter((w) => w.ok).length;
  const allOk = waves.length > 0 ? firstFailIndex === -1 : true;

  return {
    key: serKey,
    dir,
    serMin,
    serMax,
    spread,
    zone,
    rawTgtMin,
    rawTgtMax,
    safeTgtMin,
    safeTgtMax,
    effectiveMargin,
    marginReduced,
    alreadyInZone,
    wrongDir,
    recommendedKey,
    straddleWrongSide,
    straddleTrimField,
    straddleTrimValue,
    hasInZoneMounts,
    inZoneFrom,
    inZoneTo,
    inZoneMood,
    trimInZoneField,
    trimInZoneValue,
    waves,
    allOk,
    feasibleCount,
    firstFailIndex: firstFailIndex === -1 ? null : firstFailIndex,
    totalPts: lastWave ? lastWave.cumPts : 0,
    totalSec: lastWave && lastWave.ok ? lastWave.cumSec : 0,
    totalFuelUsed: lastWave ? lastWave.fuelUsed : 0,
    finalFuelLeft: lastWave ? lastWave.fuelLeft : gs.fuel,
    shortage: lastWave && !lastWave.ok ? lastWave.shortage : 0,
  };
}

export function computeGaugePointsNeeded(
  key: GaugeKey,
  gs: GaugeState
): {
  needed: number;
  wrongDir: boolean;
  diff?: number;
  curTotalXp?: number;
  tgtTotalXp?: number;
} {
  const g = GAUGE_MAP[key];
  if (g.type === 'stat') {
    return { needed: Math.max(0, MAX_STAT - (gs.statCur ?? 0)), wrongDir: false };
  }
  if (g.type === 'ser') {
    const plan = computeSerenityPlan(key, gs, DEFAULT_RATES_10S);
    if (plan.wrongDir || plan.straddleWrongSide || plan.hasInZoneMounts) {
      return { needed: 0, wrongDir: true, diff: 0 };
    }
    return { needed: plan.totalPts, wrongDir: false, diff: plan.dir * plan.totalPts };
  }
  if (g.type === 'xp') {
    const lvl = gs.xpLevel ?? 1;
    const pct = gs.xpPct ?? 0;
    const tgt = gs.xpTarget ?? 50;
    const baseCur = xpForLevel(lvl);
    const nextLvlXp = xpForLevel(Math.min(200, lvl + 1));
    const curTotalXp = Math.round(baseCur + (nextLvlXp - baseCur) * (pct / 100));
    const tgtTotalXp = xpForLevel(tgt);
    return {
      needed: Math.max(0, tgtTotalXp - curTotalXp),
      curTotalXp,
      tgtTotalXp,
      wrongDir: false,
    };
  }
  return { needed: 0, wrongDir: false };
}

export function computeTimerProgressPts(timer: EnclosTimerItem, nowMs: number): number {
  const elapsedSec = Math.max(0, (nowMs - timer.startAt) / 1000);
  if (Array.isArray(timer.segments) && timer.segments.length > 0) {
    let rem = elapsedSec;
    let gained = 0;
    for (const seg of timer.segments) {
      if (rem <= 0) break;
      const dt = Math.min(rem, seg.sec);
      gained += dt * seg.ratePerSec;
      rem -= dt;
    }
    return gained;
  }
  const totalMs = Math.max(1000, timer.endAt - timer.startAt);
  const frac = clamp((nowMs - timer.startAt) / totalMs, 0, 1);
  if (timer.type === 'stat') {
    const s = typeof timer.startVal === 'number' ? timer.startVal : 0;
    const e = typeof timer.targetVal === 'number' ? timer.targetVal : MAX_STAT;
    return (e - s) * frac;
  }
  if (timer.type === 'ser') {
    const s = typeof timer.startVal === 'number' ? timer.startVal : 0;
    const e = typeof timer.targetVal === 'number' ? timer.targetVal : 0;
    return Math.abs(e - s) * frac;
  }
  if (timer.type === 'xp') {
    const s = typeof timer.xpStartTotal === 'number' ? timer.xpStartTotal : 0;
    const e = typeof timer.xpTargetTotal === 'number' ? timer.xpTargetTotal : s;
    return Math.max(0, e - s) * frac;
  }
  if (timer.type === 'drop') {
    const s = typeof timer.startFuel === 'number' ? timer.startFuel : 140000;
    const e = typeof timer.targetFuel === 'number' ? timer.targetFuel : 80000;
    return Math.max(0, s - e) * frac;
  }
  return 0;
}

export function formatTimerLiveStatus(
  timer: EnclosTimerItem,
  nowMs: number,
  locale: Locale = 'fr'
): string {
  const isEn = locale === 'en';
  // Les jauges d'enclos en jeu progressent par paliers discrets de 10 secondes (10 / 20 / 30 / 40 pts)
  const elapsedSec = Math.max(0, (nowMs - timer.startAt) / 1000);
  const quantizedNow = timer.startAt + Math.floor(elapsedSec / 10) * 10000;
  const gained = computeTimerProgressPts(timer, quantizedNow);

  if (timer.type === 'stat') {
    const target = typeof timer.targetVal === 'number' ? timer.targetVal : MAX_STAT;
    if (timer.done || nowMs >= timer.endAt) {
      return `${fmtNum(target, locale)} / ${fmtNum(target, locale)}`;
    }
    const start = typeof timer.startVal === 'number' ? timer.startVal : 0;
    const cur = clamp(Math.round(start + gained), 0, target);
    return `${fmtNum(cur, locale)} / ${fmtNum(target, locale)}`;
  }

  if (timer.type === 'ser') {
    const target = typeof timer.targetVal === 'number' ? timer.targetVal : 0;
    if (timer.done || nowMs >= timer.endAt) {
      return timer.actionText || `${fmtSer(target, locale)}`;
    }
    const start = typeof timer.startVal === 'number' ? timer.startVal : 0;
    const dir = typeof timer.dir === 'number' ? timer.dir : target >= start ? 1 : -1;
    const raw = Math.round(start + dir * gained);
    const cur = dir >= 0 ? Math.min(target, raw) : Math.max(target, raw);
    return `${fmtSer(cur, locale)} → ${fmtSer(target, locale)}`;
  }

  if (timer.type === 'xp') {
    const tgtLvl = timer.xpTargetLvl || 50;
    const lvlPrefix = isEn ? 'Lv.' : 'Nv.';
    if (timer.done || nowMs >= timer.endAt) {
      return `${lvlPrefix} ${tgtLvl}`;
    }
    if (typeof timer.xpStartTotal === 'number' && typeof timer.xpTargetTotal === 'number') {
      const curXp = Math.min(timer.xpTargetTotal, timer.xpStartTotal + gained);
      const info = levelAndPctFromXp(curXp);
      return `${lvlPrefix} ${info.level} (${info.pct}%) → ${lvlPrefix} ${tgtLvl}`;
    }
    return `→ ${lvlPrefix} ${tgtLvl}`;
  }

  if (timer.type === 'drop') {
    const code = timer.tierCode || 'T?';
    const tgtFuel = typeof timer.targetFuel === 'number' ? timer.targetFuel : 0;
    if (timer.done || nowMs >= timer.endAt) {
      return isEn
        ? `${code} done (${fmtFuelK(tgtFuel, locale)})`
        : `${code} fini (${fmtFuelK(tgtFuel, locale)})`;
    }
    const startFuel = typeof timer.startFuel === 'number' ? timer.startFuel : tgtFuel;
    const curFuel = Math.max(tgtFuel, startFuel - gained);
    return `${code} · ${fmtFuelK(curFuel, locale)} → ${fmtFuelK(tgtFuel, locale)}`;
  }

  return timer.label || '';
}

export function createDefaultGaugeState(key: GaugeKey): GaugeState {
  const base = { fuel: 140000, mode: 'natural' as DrainMode };
  if (key === 'serNeg') {
    return { ...base, serCur: 2000, serMin: 1200, serMax: 2800, serZone: 'neg2k_0' };
  }
  if (key === 'serPos') {
    return { ...base, serCur: -2000, serMin: -2800, serMax: -1200, serZone: '0_pos2k' };
  }
  if (key === 'xp') return { ...base, xpLevel: 1, xpPct: 0, xpTarget: 50 };
  return { ...base, statCur: 0 };
}

export function createDefaultEnclos(idx: number): EnclosItem {
  const gauges = {} as Record<GaugeKey, GaugeState>;
  GAUGE_DEFS.forEach((g) => {
    gauges[g.key] = createDefaultGaugeState(g.key);
  });
  return {
    id: idx,
    name: DEFAULT_ENCLOS_NAMES[idx],
    active: idx === 0 ? ['amour', 'xp'] : ['endu', 'matu'],
    gauges,
  };
}

export function createDefaultEnclosState(): EnclosTimersState {
  return {
    selectedEnclos: 0,
    massScope: 'active',
    rates10s: [...DEFAULT_RATES_10S],
    alarmMode: 'chime10',
    alarmVol: 80,
    serSafetyMargin: SER_SAFETY_MARGIN,
    enclos: Array.from({ length: 6 }, (_, i) => createDefaultEnclos(i)),
    timers: [],
  };
}

export function migrateLegacyTimer(
  raw: Record<string, unknown>,
  defState: EnclosTimersState
): EnclosTimerItem {
  const copy = { ...raw } as unknown as EnclosTimerItem;
  const g = GAUGE_MAP[copy.gaugeKey];
  if (!copy.type) {
    if (copy.kind === 'drop') copy.type = 'drop';
    else if (g) copy.type = g.type;
    else copy.type = 'stat';
  }
  if (!copy.shortLabel) {
    copy.shortLabel = g ? g.shortLabel : copy.label || 'Timer';
  }
  if (typeof copy.startVal !== 'number' && copy.type === 'stat') {
    const totalSec = Math.max(1, (copy.endAt - copy.startAt) / 1000);
    const estPts = clamp(Math.round(totalSec * 2), 0, MAX_STAT);
    copy.targetVal = MAX_STAT;
    copy.startVal = clamp(MAX_STAT - estPts, 0, MAX_STAT);
  }
  if (copy.type === 'drop' && typeof copy.startFuel !== 'number') {
    const enc = defState.enclos[copy.enclosId];
    const curF = enc && enc.gauges[copy.gaugeKey] ? enc.gauges[copy.gaugeKey].fuel : 140000;
    const tier = getTierForFuel(curF) || TIERS[1];
    copy.tierCode = tier.code;
    copy.startFuel = curF;
    copy.targetFuel = tier.min;
  }
  return copy;
}

export function mergeEnclosState(
  parsed: unknown,
  _forceDefaultRates = false
): EnclosTimersState {
  const def = createDefaultEnclosState();
  if (!parsed || typeof parsed !== 'object') return def;
  const srcObj = parsed as Record<string, unknown>;

  if (
    typeof srcObj.selectedEnclos === 'number' &&
    srcObj.selectedEnclos >= 0 &&
    srcObj.selectedEnclos < 6
  ) {
    def.selectedEnclos = srcObj.selectedEnclos;
  }
  if (srcObj.massScope === 'active' || srcObj.massScope === 'all') {
    def.massScope = srcObj.massScope;
  }
  // Feeder rates are fixed (10 / 20 / 30 / 40 per 10s), always enforce DEFAULT_RATES_10S
  def.rates10s = [...DEFAULT_RATES_10S];
  if (srcObj.alarmMode === 'chime10' || srcObj.alarmMode === 'insistent15' || srcObj.alarmMode === 'loop') {
    def.alarmMode = srcObj.alarmMode;
  }
  if (typeof srcObj.alarmVol === 'number') {
    def.alarmVol = clamp(srcObj.alarmVol, 0, 100);
  }
  if (typeof srcObj.serSafetyMargin === 'number') {
    def.serSafetyMargin = clamp(Math.round(srcObj.serSafetyMargin), 0, 500);
  }

  if (Array.isArray(srcObj.enclos)) {
    for (let i = 0; i < 6; i++) {
      const src = srcObj.enclos[i] as Record<string, unknown> | undefined;
      if (!src || typeof src !== 'object') continue;
      if (typeof src.name === 'string' && src.name.trim()) {
        def.enclos[i].name = src.name.trim().slice(0, 32);
      }
      if (Array.isArray(src.active)) {
        const uniqueActive: GaugeKey[] = [];
        for (const rawKey of src.active) {
          const k = rawKey as GaugeKey;
          if (!GAUGE_MAP[k] || uniqueActive.includes(k)) continue;
          if (
            (k === 'serNeg' && uniqueActive.includes('serPos')) ||
            (k === 'serPos' && uniqueActive.includes('serNeg'))
          ) {
            continue;
          }
          uniqueActive.push(k);
          if (uniqueActive.length >= 2) break;
        }
        def.enclos[i].active = uniqueActive;
      }
      if (src.gauges && typeof src.gauges === 'object') {
        const srcGauges = src.gauges as Record<string, Record<string, unknown>>;
        GAUGE_DEFS.forEach((g) => {
          const sg = srcGauges[g.key];
          if (!sg) return;
          const dst = def.enclos[i].gauges[g.key];
          if (typeof sg.fuel === 'number') dst.fuel = clamp(Math.round(sg.fuel), 0, MAX_FUEL);
          if (sg.mode === 'natural' || sg.mode === 'maintained') dst.mode = sg.mode;
          if (g.type === 'stat' && typeof sg.statCur === 'number') {
            dst.statCur = clamp(Math.round(sg.statCur), 0, MAX_STAT);
          }
          if (g.type === 'ser') {
            if (typeof sg.serCur === 'number') dst.serCur = clamp(Math.round(sg.serCur), -5000, 5000);
            if (typeof sg.serMin === 'number' && typeof sg.serMax === 'number') {
              const a = clamp(Math.round(sg.serMin), -5000, 5000);
              const b = clamp(Math.round(sg.serMax), -5000, 5000);
              dst.serMin = Math.min(a, b);
              dst.serMax = Math.max(a, b);
            } else if (typeof sg.serCur === 'number') {
              const c = clamp(Math.round(sg.serCur), -5000, 5000);
              dst.serMin = c;
              dst.serMax = c;
            }
            // Defensive migration: fold legacy 'exact' / 'neg2k_pos2k' / unknown zones onto valid Dofus 3.7 zones
            if (sg.serZone === 'neg2k_0' || sg.serZone === '0_pos2k') {
              dst.serZone = sg.serZone;
            } else {
              dst.serZone = g.key === 'serPos' ? '0_pos2k' : 'neg2k_0';
            }
          }
          if (g.type === 'xp') {
            if (typeof sg.xpLevel === 'number') dst.xpLevel = clamp(Math.round(sg.xpLevel), 1, 199);
            if (typeof sg.xpPct === 'number') dst.xpPct = clamp(Number(sg.xpPct), 0, 99.9);
            if (typeof sg.xpTarget === 'number') dst.xpTarget = clamp(Math.round(sg.xpTarget), 2, 200);
          }
        });
      }
    }
  }

  if (Array.isArray(srcObj.timers)) {
    def.timers = srcObj.timers
      .filter(
        (t): t is Record<string, unknown> =>
          Boolean(t) &&
          typeof t === 'object' &&
          typeof (t as Record<string, unknown>).endAt === 'number' &&
          typeof (t as Record<string, unknown>).enclosId === 'number' &&
          ((t as Record<string, unknown>).enclosId as number) >= 0 &&
          ((t as Record<string, unknown>).enclosId as number) < 6
      )
      .map((t) => migrateLegacyTimer(t, def));
  }

  return def;
}
