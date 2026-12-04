/**
 * Moteur pur de calcul & simulation des enclos et timers Dofus 3.7.
 * Jauges 200k max, 4 paliers (80k / 140k / 180k / 200k), vitesses par défaut 10 / 20 / 30 / 40 pts / 10s.
 */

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
  machine: string;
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
    machine: 'Baffeur',
    short: 'Sér−',
    color: '#d946ef',
    type: 'ser',
    dir: -1,
  },
  {
    key: 'serPos',
    label: 'Sérénité +',
    shortLabel: 'Sér. +',
    machine: 'Caresseur',
    short: 'Sér+',
    color: '#e879f9',
    type: 'ser',
    dir: 1,
  },
  {
    key: 'endu',
    label: 'Endurance',
    shortLabel: 'Endurance',
    machine: 'Foudroyeur',
    short: 'Endu',
    color: '#fde047',
    type: 'stat',
    reqText: 'Requiert Sérénité entre −5 000 et −1 · Double-montée Endu+Matu entre −2 000 et −1',
  },
  {
    key: 'matu',
    label: 'Maturité',
    shortLabel: 'Maturité',
    machine: 'Abreuvoir',
    short: 'Matu',
    color: '#38bdf8',
    type: 'stat',
    reqText: 'Requiert Sérénité entre −2 000 et +2 000 · Cumulable avec Endurance ou Amour',
  },
  {
    key: 'amour',
    label: 'Amour',
    shortLabel: 'Amour',
    machine: 'Dragofesse',
    short: 'Amour',
    color: '#fb7185',
    type: 'stat',
    reqText: 'Requiert Sérénité entre 0 et +5 000 · Double-montée Amour+Matu entre 0 et +2 000',
  },
  {
    key: 'xp',
    label: 'Expérience',
    shortLabel: 'XP',
    machine: 'Mangeoire',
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
  serTarget?: number;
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
}

export interface EnclosTimersState {
  selectedEnclos: number;
  massScope: MassScope;
  rates10s: [number, number, number, number];
  alarmMode: AlarmMode;
  alarmVol: number;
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

export function fmtNum(n: number): string {
  return Math.round(n).toLocaleString('fr-FR');
}

export function fmtFuelK(n: number): string {
  if (n <= 0) return '0k';
  const k = n / 1000;
  if (Math.abs(k - Math.round(k)) < 0.05) return `${Math.round(k)}k`;
  return `${k.toFixed(1).replace('.', ',')}k`;
}

export function fmtCompactXp(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n >= 10000) return `${(n / 1000).toFixed(1).replace('.', ',')}k`;
  return Math.round(n).toLocaleString('fr-FR');
}

export function fmtPct(v: number): string {
  const r = Math.round(v * 10) / 10;
  return (Number.isInteger(r) ? String(r) : r.toFixed(1).replace('.', ',')) + '%';
}

export function fmtDuration(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return '0s';
  const s = Math.round(totalSec);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}j ${h}h ${String(m).padStart(2, '0')}m`;
  if (h > 0) {
    return `${h}h ${String(m).padStart(2, '0')}m${h < 10 && sec > 0 ? ' ' + String(sec).padStart(2, '0') + 's' : ''}`;
  }
  if (m > 0) return sec > 0 ? `${m}m ${String(sec).padStart(2, '0')}s` : `${m}m 00s`;
  return `${sec}s`;
}

export function fmtDurationCompact(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return '0s';
  const s = Math.round(totalSec);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}j ${h}h`;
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

export function fmtEta(totalSec: number, compact = false, now = new Date()): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return 'Maintenant';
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
    if (dayDiff === 1) return `J+1 ${hh}:${mm}`;
    return `J+${dayDiff} ${hh}:${mm}`;
  }
  if (dayDiff === 0) return `Aujourd'hui à ${hh}:${mm}`;
  if (dayDiff === 1) return `Demain à ${hh}:${mm}`;
  const dd = String(end.getDate()).padStart(2, '0');
  const mo = String(end.getMonth() + 1).padStart(2, '0');
  return `Le ${dd}/${mo} à ${hh}:${mm}`;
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
  const dropSec = ptsInCur / ratePerSec;

  let emptySec = 0;
  let f = fuel;
  for (let i = 3; i >= 0; i--) {
    const t = TIERS[i];
    if (f > t.min) {
      const avail = Math.min(f, t.max) - t.min;
      emptySec += avail / (rates10s[i] / 10);
      f = t.min;
    }
  }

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
    const totalSec = pointsNeeded / ratePerSec;
    return {
      ok: true,
      totalSec,
      fuelUsed: pointsNeeded,
      fuelLeft: fuel,
      shortage: 0,
      breakdown: [{ tier: curTier, pts: pointsNeeded, sec: totalSec }],
      segments: [{ ratePerSec, pts: pointsNeeded, sec: totalSec }],
    };
  }

  let remaining = pointsNeeded;
  let f = fuel;
  let totalSec = 0;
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
      totalSec += sec;
    }
  }

  return {
    ok: remaining <= 0.001,
    totalSec,
    fuelUsed: pointsNeeded - Math.max(0, remaining),
    fuelLeft: Math.max(0, f),
    shortage: Math.max(0, remaining),
    breakdown,
    segments,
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
    const cur = gs.serCur ?? 0;
    const tgt = gs.serTarget ?? 0;
    const diff = tgt - cur;
    if (diff === 0) return { needed: 0, wrongDir: false, diff: 0 };
    const dir = g.dir ?? 1;
    const wrongDir = (dir > 0 && diff < 0) || (dir < 0 && diff > 0);
    return { needed: wrongDir ? 0 : Math.abs(diff), wrongDir, diff };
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

export function formatTimerLiveStatus(timer: EnclosTimerItem, nowMs: number): string {
  const gained = computeTimerProgressPts(timer, nowMs);

  if (timer.type === 'stat') {
    const target = typeof timer.targetVal === 'number' ? timer.targetVal : MAX_STAT;
    if (timer.done || nowMs >= timer.endAt) {
      return `${fmtNum(target)} / ${fmtNum(target)}`;
    }
    const start = typeof timer.startVal === 'number' ? timer.startVal : 0;
    const cur = clamp(Math.round(start + gained), 0, target);
    return `${fmtNum(cur)} / ${fmtNum(target)}`;
  }

  if (timer.type === 'ser') {
    const target = typeof timer.targetVal === 'number' ? timer.targetVal : 0;
    if (timer.done || nowMs >= timer.endAt) {
      return `${fmtNum(target)}`;
    }
    const start = typeof timer.startVal === 'number' ? timer.startVal : 0;
    const dir = typeof timer.dir === 'number' ? timer.dir : target >= start ? 1 : -1;
    const raw = Math.round(start + dir * gained);
    const cur = dir >= 0 ? Math.min(target, raw) : Math.max(target, raw);
    return `${fmtNum(cur)} → ${fmtNum(target)}`;
  }

  if (timer.type === 'xp') {
    const tgtLvl = timer.xpTargetLvl || 50;
    if (timer.done || nowMs >= timer.endAt) {
      return `Nv. ${tgtLvl}`;
    }
    if (typeof timer.xpStartTotal === 'number' && typeof timer.xpTargetTotal === 'number') {
      const curXp = Math.min(timer.xpTargetTotal, timer.xpStartTotal + gained);
      const info = levelAndPctFromXp(curXp);
      return `Nv. ${info.level} (${info.pct}%) → Nv. ${tgtLvl}`;
    }
    return `→ Nv. ${tgtLvl}`;
  }

  if (timer.type === 'drop') {
    const code = timer.tierCode || 'T?';
    const tgtFuel = typeof timer.targetFuel === 'number' ? timer.targetFuel : 0;
    if (timer.done || nowMs >= timer.endAt) {
      return `${code} fini (${fmtFuelK(tgtFuel)})`;
    }
    const startFuel = typeof timer.startFuel === 'number' ? timer.startFuel : tgtFuel;
    const curFuel = Math.max(tgtFuel, startFuel - gained);
    return `${code} · ${fmtFuelK(curFuel)} → ${fmtFuelK(tgtFuel)}`;
  }

  return timer.label || '';
}

export function createDefaultGaugeState(key: GaugeKey): GaugeState {
  const base = { fuel: 140000, mode: 'natural' as DrainMode };
  if (key === 'serNeg') return { ...base, serCur: 1500, serTarget: -2000 };
  if (key === 'serPos') return { ...base, serCur: -3200, serTarget: -2000 };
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
            if (typeof sg.serTarget === 'number') dst.serTarget = clamp(Math.round(sg.serTarget), -5000, 5000);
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
