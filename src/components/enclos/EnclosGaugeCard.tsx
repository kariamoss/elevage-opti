import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  ChevronDown,
  Droplets,
  Heart,
  Minus,
  Play,
  Plus,
  Star,
  Zap,
} from 'lucide-react';
import {
  GaugeDef,
  GaugeKey,
  MAX_FUEL,
  MAX_STAT,
  SER_ZONE_META,
  SerZonePreset,
  XP_MILESTONE_META,
  calcDrainMeta,
  clamp,
  computeGaugePointsNeeded,
  computeLiveSerenityBatchState,
  computeSerenityPlan,
  fmtCompactXp,
  fmtDuration,
  fmtDurationCompact,
  fmtEta,
  fmtNum,
  fmtPct,
  fmtSer,
  getGaugeLabel,
  getSerZoneTooltip,
  getXpMilestoneTag,
  simulatePoints,
  targetGenChance,
  xpForLevel,
} from '../../engine/enclosTimers';
import { useEnclosTimers } from '../../store/useEnclosTimersStore';
import { useI18n } from '../../i18n';
import { DofusAssetIcon } from '../common/DofusAssetIcon';
import { NumericDraftInput } from '../common/NumericDraftInput';

export const GAUGE_UI_ASSET_BY_KEY: Record<GaugeKey, string> = {
  serNeg: '/assets/dofus/ui-gauge-ser-neg.png',
  serPos: '/assets/dofus/ui-gauge-ser-pos.png',
  endu: '/assets/dofus/ui-gauge-endu.png',
  matu: '/assets/dofus/ui-gauge-matu.png',
  amour: '/assets/dofus/ui-gauge-amour.png',
  xp: '/assets/dofus/ui-gauge-xp.png',
};

const FUEL_SNAPS: {
  value: number;
  ratio: number;
  label: string;
  titleFr: string;
  titleEn: string;
}[] = [
  { value: 0, ratio: 0, label: '0', titleFr: 'Vider la jauge (0)', titleEn: 'Empty gauge (0)' },
  { value: 80000, ratio: 0.4, label: '80k', titleFr: 'Extrait — 80 000 (T1)', titleEn: 'Extract — 80,000 (T1)' },
  { value: 140000, ratio: 0.7, label: '140k', titleFr: 'Philtre — 140 000 (T2)', titleEn: 'Philter — 140,000 (T2)' },
  { value: 180000, ratio: 0.9, label: '180k', titleFr: 'Potion — 180 000 (T3)', titleEn: 'Potion — 180,000 (T3)' },
  { value: 200000, ratio: 1, label: '200k', titleFr: 'Élixir — 200 000 (T4)', titleEn: 'Elixir — 200,000 (T4)' },
];

const STAT_SNAPS: {
  value: number;
  ratio: number;
  label: string;
  labelEn: string;
  titleFr: string;
  titleEn: string;
}[] = [
  { value: 0, ratio: 0, label: '0', labelEn: '0', titleFr: 'Monture à 0', titleEn: 'Mount at 0' },
  { value: 5000, ratio: 0.25, label: '5 000', labelEn: '5,000', titleFr: 'Monture à 5 000', titleEn: 'Mount at 5,000' },
  { value: 10000, ratio: 0.5, label: '10 000', labelEn: '10,000', titleFr: 'Monture à 10 000', titleEn: 'Mount at 10,000' },
  { value: 15000, ratio: 0.75, label: '15 000', labelEn: '15,000', titleFr: 'Monture à 15 000', titleEn: 'Mount at 15,000' },
];

export const SERENITY_MOOD_ASSETS: Record<1 | 2 | 3 | 4, { src: string; alt: string }> = {
  1: { src: '/assets/dofus/ui-serenity-1.png', alt: 'Sérénité rouge (−5 000 à −2 001)' },
  2: { src: '/assets/dofus/ui-serenity-2.png', alt: 'Sérénité :( violet (−2 000 à −1)' },
  3: { src: '/assets/dofus/ui-serenity-3.png', alt: 'Sérénité :) rose (0 à +2 000)' },
  4: { src: '/assets/dofus/ui-serenity-4.png', alt: 'Sérénité :D vert (+2 001 à +5 000)' },
};

function getSerenityMoodAlt(mood: 1 | 2 | 3 | 4, isEn: boolean): string {
  if (!isEn) return SERENITY_MOOD_ASSETS[mood].alt;
  switch (mood) {
    case 1:
      return 'Red serenity (−5,000 to −2,001)';
    case 2:
      return ':( purple serenity (−2,000 to −1)';
    case 3:
      return ':) pink serenity (0 to +2,000)';
    case 4:
      return ':D green serenity (+2,001 to +5,000)';
  }
}

const SER_ZONE_ORDER: SerZonePreset[] = ['neg2k_0', '0_pos2k'];

function serPct(val: number): number {
  return clamp(((val + 5000) / 10000) * 100, 0, 100);
}

function sliderStyle(val: number, min: number, max: number, color: string): React.CSSProperties {
  const pct = max > min ? clamp(((val - min) / (max - min)) * 100, 0, 100).toFixed(2) : '0';
  return {
    '--thumb-color': color,
    '--pct': `${pct}%`,
  } as React.CSSProperties;
}

function renderGaugeFallbackIcon(gaugeKey: GaugeKey, className: string) {
  switch (gaugeKey) {
    case 'serNeg':
      return <Minus className={className} />;
    case 'serPos':
      return <Plus className={className} />;
    case 'endu':
      return <Zap className={className} />;
    case 'matu':
      return <Droplets className={className} />;
    case 'amour':
      return <Heart className={className} />;
    case 'xp':
      return <Star className={className} />;
  }
}

export const GaugeIcon: React.FC<{ gaugeKey: GaugeKey; className?: string }> = ({
  gaugeKey,
  className = 'h-4 w-4',
}) => (
  <DofusAssetIcon
    src={GAUGE_UI_ASSET_BY_KEY[gaugeKey]}
    alt=""
    size={18}
    className={className}
    fallback={renderGaugeFallbackIcon(gaugeKey, className)}
  />
);

export const EnclosGaugeCard: React.FC<{
  gauge: GaugeDef;
  isPrimaryCta?: boolean;
}> = ({ gauge }) => {
  const {
    state,
    currentEnclos,
    nowMs,
    updateGaugeFuel,
    updateGaugeMode,
    updateStatCur,
    updateSer,
    setSerRange,
    rebaseSerenityBatch,
    acknowledgeSerWave,
    selectSerZone,
    applySerBatchTrim,
    updateXp,
    flipSerenityGauge,
    startTimer,
  } = useEnclosTimers();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const gaugeLabel = getGaugeLabel(gauge.key, locale);

  const uid = useId();
  const rulerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    mode: 'edge' | 'move';
    anchor: number;
    startVal: number;
    initMin: number;
    initMax: number;
    origMin: number;
    origMax: number;
    latestMin: number;
    latestMax: number;
    rafId: number | null;
    prevCursor: string;
    prevUserSelect: string;
  } | null>(null);
  const [dragState, setDragState] = useState<{
    mode: 'edge' | 'move';
    min: number;
    max: number;
  } | null>(null);
  const isDragging = dragState !== null;
  const [manualDraft, setManualDraft] = useState<{
    batchAnchorId: string;
    min: number;
    max: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      const d = dragRef.current;
      if (!d) return;
      if (d.rafId !== null) window.cancelAnimationFrame(d.rafId);
      document.body.style.cursor = d.prevCursor;
      document.body.style.userSelect = d.prevUserSelect;
      dragRef.current = null;
    };
  }, []);

  const gs = currentEnclos.gauges[gauge.key];
  const liveBatch =
    gauge.type === 'ser'
      ? computeLiveSerenityBatchState(
          state.timers,
          currentEnclos.id,
          gauge.key,
          gs,
          state.rates10s,
          nowMs
        )
      : null;
  const batchAnchorId = liveBatch ? `${currentEnclos.id}:${gauge.key}:${liveBatch.startAt}` : null;
  const isManualEdited = Boolean(
    liveBatch && manualDraft && manualDraft.batchAnchorId === batchAnchorId
  );
  const displayedFuel = liveBatch ? liveBatch.liveFuel : gs.fuel;
  const drain = calcDrainMeta(displayedFuel, state.rates10s);
  const effectiveSerMin = dragState
    ? dragState.min
    : isManualEdited && manualDraft
    ? manualDraft.min
    : undefined;
  const effectiveSerMax = dragState
    ? dragState.max
    : isManualEdited && manualDraft
    ? manualDraft.max
    : undefined;
  const serPlan =
    gauge.type === 'ser'
      ? computeSerenityPlan(
          gauge.key,
          effectiveSerMin !== undefined && effectiveSerMax !== undefined
            ? { ...gs, fuel: displayedFuel, serMin: effectiveSerMin, serMax: effectiveSerMax }
            : gs,
          state.rates10s,
          state.serSafetyMargin,
          locale
        )
      : null;
  const calc = computeGaugePointsNeeded(gauge.key, gs);
  const sim = simulatePoints(gs.fuel, calc.needed, gs.mode, state.rates10s);

  const fuelPct = clamp((displayedFuel / MAX_FUEL) * 100, 0, 100);
  const statCur = gs.statCur ?? 0;
  const rawSerMin = gs.serMin ?? gs.serCur ?? 0;
  const rawSerMax = gs.serMax ?? gs.serCur ?? 0;
  const isSerRangeInverted = dragState
    ? false
    : isManualEdited && manualDraft
    ? manualDraft.min > manualDraft.max
    : !liveBatch && rawSerMin > rawSerMax;
  const displayedMin = dragState
    ? dragState.min
    : isManualEdited && serPlan
    ? serPlan.serMin
    : liveBatch
    ? liveBatch.liveMin
    : serPlan
    ? serPlan.serMin
    : rawSerMin;
  const displayedMax = dragState
    ? dragState.max
    : isManualEdited && serPlan
    ? serPlan.serMax
    : liveBatch
    ? liveBatch.liveMax
    : serPlan
    ? serPlan.serMax
    : rawSerMax;
  const serZone: SerZonePreset =
    gs.serZone === 'neg2k_0' || gs.serZone === '0_pos2k'
      ? gs.serZone
      : gauge.key === 'serPos'
      ? '0_pos2k'
      : 'neg2k_0';
  const xpLevel = gs.xpLevel ?? 1;
  const xpPct = Math.round(gs.xpPct ?? 0);
  const xpTarget = gs.xpTarget ?? 50;

  const baseMilestones = [35, 50, 67, 100, 167, 200];
  const xpRows = Array.from(
    new Set([...baseMilestones.filter((l) => l > xpLevel), ...(xpTarget > xpLevel ? [xpTarget] : [])])
  ).sort((a, b) => a - b);

  const curEffLvl = xpLevel + xpPct / 100;
  const xpRawChance = targetGenChance(xpTarget, false);
  const xpOptiChance = targetGenChance(xpTarget, true);
  const textAccentColor = gauge.key === 'serNeg' ? '#f0abfc' : gauge.color;

  const clientXToSer = (clientX: number): number => {
    const el = rulerRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    return Math.round((-5000 + ratio * 10000) / 10) * 10;
  };

  const applyEditedRange = (a: number, b: number) => {
    const lo = clamp(Math.round(Math.min(a, b)), -5000, 5000);
    const hi = clamp(Math.round(Math.max(a, b)), -5000, 5000);
    if (liveBatch && batchAnchorId) {
      setManualDraft({ batchAnchorId, min: lo, max: hi });
    } else {
      setSerRange(gauge.key, lo, hi);
    }
  };

  const startEdgeDrag = (e: React.PointerEvent<HTMLElement>, anchor: number) => {
    e.stopPropagation();
    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
    dragRef.current = {
      mode: 'edge',
      anchor,
      startVal: anchor,
      initMin: displayedMin,
      initMax: displayedMax,
      origMin: displayedMin,
      origMax: displayedMax,
      latestMin: displayedMin,
      latestMax: displayedMax,
      rafId: null,
      prevCursor,
      prevUserSelect,
    };
    setDragState({ mode: 'edge', min: displayedMin, max: displayedMax });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const startBodyDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (!serPlan) return;
    e.stopPropagation();
    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'grabbing';
    document.body.style.userSelect = 'none';
    dragRef.current = {
      mode: 'move',
      anchor: 0,
      startVal: clientXToSer(e.clientX),
      initMin: displayedMin,
      initMax: displayedMax,
      origMin: displayedMin,
      origMax: displayedMax,
      latestMin: displayedMin,
      latestMax: displayedMax,
      rafId: null,
      prevCursor,
      prevUserSelect,
    };
    setDragState({ mode: 'move', min: displayedMin, max: displayedMax });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const commitFuelEdit = (val: number) => {
    if (liveBatch) {
      rebaseSerenityBatch(
        gauge.key,
        isManualEdited && manualDraft ? manualDraft.min : liveBatch.liveMin,
        isManualEdited && manualDraft ? manualDraft.max : liveBatch.liveMax,
        val
      );
      setManualDraft(null);
    } else {
      updateGaugeFuel(gauge.key, val);
    }
  };

  const handleDragMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const v = clientXToSer(e.clientX);
    let nextMin: number;
    let nextMax: number;
    if (d.mode === 'edge') {
      nextMin = clamp(Math.round(Math.min(v, d.anchor)), -5000, 5000);
      nextMax = clamp(Math.round(Math.max(v, d.anchor)), -5000, 5000);
    } else {
      const rawDelta = v - d.startVal;
      const delta = clamp(rawDelta, -5000 - d.initMin, 5000 - d.initMax);
      nextMin = clamp(Math.round(d.initMin + delta), -5000, 5000);
      nextMax = clamp(Math.round(d.initMax + delta), -5000, 5000);
    }
    if (nextMin === d.latestMin && nextMax === d.latestMax) return;
    d.latestMin = nextMin;
    d.latestMax = nextMax;
    if (d.rafId === null) {
      d.rafId = window.requestAnimationFrame(() => {
        const cur = dragRef.current;
        if (!cur) return;
        cur.rafId = null;
        setDragState({ mode: cur.mode, min: cur.latestMin, max: cur.latestMax });
      });
    }
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d) return;
    if (d.rafId !== null) {
      window.cancelAnimationFrame(d.rafId);
      d.rafId = null;
    }
    document.body.style.cursor = d.prevCursor;
    document.body.style.userSelect = d.prevUserSelect;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const changed = d.latestMin !== d.origMin || d.latestMax !== d.origMax;
    setDragState(null);
    if (changed) {
      applyEditedRange(d.latestMin, d.latestMax);
    }
  };

  return (
    <article
      className="min-w-0 rounded-xl border border-white/10 bg-[#13151a] flex flex-col divide-y divide-white/10"
      aria-label={isEn ? `${gaugeLabel} calculator` : `Calculateur ${gaugeLabel}`}
    >
      {/* ===================================================================
          NIVEAU 1 — EN-TÊTE, MONITORING & LANCEMENT (toujours visible)
          =================================================================== */}
      <div className="px-4 py-3 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-white/10 bg-[#1a1d24] p-1">
            <DofusAssetIcon
              src={GAUGE_UI_ASSET_BY_KEY[gauge.key]}
              alt={gaugeLabel}
              size={26}
              className="h-6.5 w-6.5"
              fallback={
                <span style={{ color: textAccentColor }}>
                  {renderGaugeFallbackIcon(gauge.key, 'h-4 w-4')}
                </span>
              }
            />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-zinc-100 truncate">{gaugeLabel}</h3>
          </div>
        </div>

        {drain.curTier ? (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded border border-white/10 bg-[#1a1d24] px-2.5 py-0.5 font-mono text-xs font-bold text-zinc-200 tabular-nums">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: drain.curTier.color }}
              aria-hidden="true"
            />
            {drain.curTier.code} · +{state.rates10s[drain.curTier.idx]}/10s
          </span>
        ) : (
          <span className="shrink-0 rounded border border-rose-500/35 bg-rose-500/10 px-2.5 py-0.5 font-mono text-xs font-bold text-rose-300">
            {isEn ? 'Empty · 0/10s' : 'Vide · 0/10s'}
          </span>
        )}
      </div>

      <div
        className={`bg-[#0c0d10]/60 px-4 py-3 space-y-2.5 ${
          serPlan ? 'min-h-[11.5rem] flex flex-col' : ''
        }`}
      >
        {serPlan ? (
          liveBatch && !isManualEdited && !dragState ? (
            (() => {
              const doneWave = liveBatch.batch.find((w) => w.done);
              const nextPending = liveBatch.batch.find((w) => !w.done);
              const remSec = nextPending ? Math.max(0, (nextPending.endAt - nowMs) / 1000) : 0;
              return (
                <>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div
                      className={`font-mono text-2xl leading-[1.1] font-bold tracking-tight tabular-nums ${
                        doneWave ? 'text-emerald-400' : 'text-zinc-100'
                      }`}
                    >
                      {doneWave
                        ? doneWave.waveCount && doneWave.waveCount > 1
                          ? isEn
                            ? `Wave ${doneWave.waveIndex}/${doneWave.waveCount} ready`
                            : `Vague ${doneWave.waveIndex}/${doneWave.waveCount} prête`
                          : isEn
                          ? 'Wave ready'
                          : 'Vague prête'
                        : fmtDuration(remSec, locale)}
                    </div>
                    <div
                      className={`font-mono text-sm font-bold tabular-nums ${
                        doneWave ? 'text-emerald-400' : 'text-zinc-200'
                      }`}
                    >
                      {doneWave
                        ? isEn
                          ? 'Remove in game'
                          : 'À retirer en jeu'
                        : nextPending && nextPending.waveCount && nextPending.waveCount > 1
                        ? isEn
                          ? `Wave ${nextPending.waveIndex}/${nextPending.waveCount} · ${fmtEta(remSec, true, undefined, locale)}`
                          : `Vague ${nextPending.waveIndex}/${nextPending.waveCount} · ${fmtEta(remSec, true, undefined, locale)}`
                        : fmtEta(remSec, false, undefined, locale)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                    <div>
                      <span className="text-zinc-400">{isEn ? 'Current shift: ' : 'Décalage en cours : '}</span>
                      <strong className="font-mono tabular-nums text-amber-300">
                        {liveBatch.dir > 0 ? '+' : '−'}
                        {fmtNum(liveBatch.pts, locale)} pts ({liveBatch.dir > 0 ? '+' : '−'}
                        {liveBatch.currentRate10s}/10s)
                      </strong>
                    </div>
                    <div>
                      <span className="text-zinc-400">{isEn ? 'Fuel left: ' : 'Reste jauge : '}</span>
                      <strong className="font-mono tabular-nums text-emerald-400">
                        {liveBatch.mode === 'maintained' && drain.curTier
                          ? isEn
                            ? `${drain.curTier.code} maintained`
                            : `${drain.curTier.code} maintenu`
                          : `${fmtNum(liveBatch.liveFuel, locale)} pts`}
                      </strong>
                    </div>
                  </div>

                  {doneWave && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-400/50 bg-emerald-500/12 px-3 py-2 text-xs text-emerald-100">
                      <span className="flex items-center gap-1.5">
                        {doneWave.mood && (
                          <DofusAssetIcon
                            src={SERENITY_MOOD_ASSETS[doneWave.mood].src}
                            alt={getSerenityMoodAlt(doneWave.mood, isEn)}
                            size={15}
                            className="h-4 w-4 shrink-0"
                          />
                        )}
                        <span className="font-semibold">
                          {doneWave.actionText || (isEn ? 'Mounts ready to remove' : 'Montures prêtes à retirer')}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => acknowledgeSerWave(doneWave.id)}
                        className="min-h-7 rounded-md border border-emerald-400/60 bg-[#1a1d24] px-2.5 py-1 text-xs font-bold text-emerald-200 whitespace-nowrap transition hover:bg-emerald-500/25"
                      >
                        {isEn ? 'Wave removed' : 'Vague retirée'}
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled
                      className="flex-1 inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3.5 py-1.5 text-sm font-bold text-zinc-400 cursor-not-allowed opacity-60"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      {liveBatch.batch.length > 1
                        ? isEn
                          ? `${liveBatch.batch.length} waves running`
                          : `${liveBatch.batch.length} vagues en cours`
                        : isEn
                        ? 'Timer running'
                        : 'Timer en cours'}
                    </button>

                    <button
                      type="button"
                      disabled={!drain.curTier}
                      onClick={() => startTimer(gauge.key, 'drop')}
                      className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 font-mono text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Bell className="h-3.5 w-3.5 text-zinc-400" />
                      {drain.curTier
                        ? isEn
                          ? `${gs.mode === 'maintained' ? 'Alert' : 'End'} ${drain.curTier.code} (${fmtDuration(drain.dropSec, locale)})`
                          : `${gs.mode === 'maintained' ? 'Alerte' : 'Fin'} ${drain.curTier.code} (${fmtDuration(drain.dropSec, locale)})`
                        : isEn
                        ? 'Tier end'
                        : 'Fin palier'}
                    </button>
                  </div>
                </>
              );
            })()
          ) : (
            (() => {
              const firstWave = serPlan.waves[0];
              const hasBlockedIssue =
                serPlan.wrongDir || serPlan.straddleWrongSide || serPlan.hasInZoneMounts;
              const isReady = serPlan.alreadyInZone && serPlan.waves.length === 0;
              const hasFuelError = !hasBlockedIssue && !isReady && !serPlan.allOk;
              const otherKey: GaugeKey = gauge.key === 'serPos' ? 'serNeg' : 'serPos';
              const otherLabel = getGaugeLabel(otherKey, locale);
              const canFlipToOpposite =
                currentEnclos.active.includes(gauge.key) ||
                state.enclos.some((e) => e.active.includes(otherKey));
              const recLabel = getGaugeLabel(serPlan.recommendedKey, locale);
              const inZoneMoodText = serPlan.inZoneMood === 2 ? ':(' : ':)';

              return (
                <>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div
                      className={`font-mono text-2xl leading-[1.1] font-bold tracking-tight tabular-nums ${
                        serPlan.wrongDir || serPlan.straddleWrongSide || hasFuelError
                          ? 'text-rose-400'
                          : serPlan.hasInZoneMounts
                          ? 'text-amber-300'
                          : isReady
                          ? 'text-emerald-400'
                          : 'text-zinc-100'
                      }`}
                    >
                      {serPlan.wrongDir
                        ? isEn
                          ? 'Wrong direction'
                          : 'Mauvais sens'
                        : serPlan.straddleWrongSide
                        ? isEn
                          ? 'Bound exceeded'
                          : 'Borne dépassée'
                        : serPlan.hasInZoneMounts
                        ? isEn
                          ? `Remove already in ${inZoneMoodText}`
                          : `Retirer déjà en ${inZoneMoodText}`
                        : isReady
                        ? isEn
                          ? 'Target reached'
                          : 'Objectif atteint'
                        : hasFuelError
                        ? isEn
                          ? 'Insufficient fuel'
                          : 'Carburant insuffisant'
                        : fmtDuration(firstWave.cumSec, locale)}
                    </div>
                    <div
                      className={`font-mono text-sm font-bold tabular-nums ${
                        serPlan.wrongDir || serPlan.straddleWrongSide || hasFuelError
                          ? 'text-rose-300'
                          : serPlan.hasInZoneMounts
                          ? 'text-amber-200'
                          : isReady
                          ? 'text-emerald-400'
                          : 'text-zinc-200'
                      }`}
                    >
                      {serPlan.wrongDir
                        ? isEn
                          ? 'Switch gauge'
                          : 'Inversez de jauge'
                        : serPlan.straddleWrongSide
                        ? isEn
                          ? 'Straddling batch'
                          : 'Lot à cheval'
                        : serPlan.hasInZoneMounts &&
                          serPlan.inZoneFrom !== null &&
                          serPlan.inZoneTo !== null
                        ? `${fmtSer(serPlan.inZoneFrom, locale)} .. ${fmtSer(serPlan.inZoneTo, locale)}`
                        : isReady
                        ? isEn
                          ? 'Ready'
                          : 'Prêt'
                        : hasFuelError
                        ? serPlan.waves.length > 1 && serPlan.firstFailIndex !== null
                          ? isEn
                            ? `Runs out before Wave ${serPlan.firstFailIndex + 1}`
                            : `Panne avant Vague ${serPlan.firstFailIndex + 1}`
                          : displayedFuel > 0
                          ? isEn
                            ? `Runs out after ${fmtDuration(
                                simulatePoints(
                                  displayedFuel,
                                  serPlan.totalPts,
                                  gs.mode,
                                  state.rates10s
                                ).totalSec,
                                locale
                              )}`
                            : `Panne après ${fmtDuration(
                                simulatePoints(
                                  displayedFuel,
                                  serPlan.totalPts,
                                  gs.mode,
                                  state.rates10s
                                ).totalSec,
                                locale
                              )}`
                          : isEn
                          ? 'Empty gauge'
                          : 'Jauge vide'
                        : serPlan.waves.length > 1
                        ? isEn
                          ? `Wave 1/${serPlan.waves.length} · ${fmtEta(firstWave.cumSec, true, undefined, locale)}`
                          : `Vague 1/${serPlan.waves.length} · ${fmtEta(firstWave.cumSec, true, undefined, locale)}`
                        : fmtEta(firstWave.cumSec, false, undefined, locale)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                    <div>
                      <span className="text-zinc-400">
                        {hasFuelError
                          ? isEn
                            ? 'Shortage: '
                            : 'Manque : '
                          : serPlan.waves.length > 1
                          ? isEn
                            ? 'Total cost: '
                            : 'Conso totale : '
                          : isEn
                          ? 'Cost: '
                          : 'Conso : '}
                      </span>
                      <strong className="font-mono tabular-nums text-rose-400">
                        {hasBlockedIssue
                          ? '—'
                          : isReady
                          ? '0 pts'
                          : hasFuelError
                          ? `${fmtNum(serPlan.shortage, locale)} pts`
                          : `−${fmtNum(serPlan.totalFuelUsed, locale)} pts`}
                      </strong>
                    </div>
                    <div>
                      <span className="text-zinc-400">
                        {gs.mode === 'maintained' && !hasBlockedIssue && !hasFuelError && !isReady
                          ? isEn
                            ? 'Mode: '
                            : 'Mode : '
                          : hasFuelError
                          ? serPlan.waves.length > 1
                            ? isEn
                              ? 'Feasible waves: '
                              : 'Vagues faisables : '
                            : isEn
                            ? 'Gain before empty: '
                            : 'Gain avant panne : '
                          : isEn
                          ? 'Fuel left: '
                          : 'Reste jauge : '}
                      </span>
                      <strong className="font-mono tabular-nums text-emerald-400">
                        {gs.mode === 'maintained' &&
                        !hasBlockedIssue &&
                        !hasFuelError &&
                        !isReady &&
                        drain.curTier
                          ? isEn
                            ? `${drain.curTier.code} maintained`
                            : `${drain.curTier.code} maintenu`
                          : hasFuelError
                          ? serPlan.waves.length > 1
                            ? `${serPlan.feasibleCount}/${serPlan.waves.length}`
                            : `+${fmtNum(serPlan.totalFuelUsed, locale)} pts`
                          : `${fmtNum(serPlan.finalFuelLeft, locale)} pts`}
                      </strong>
                    </div>
                  </div>

                  {serPlan.wrongDir && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                      <span className="flex items-center gap-1.5">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                        {isEn
                          ? `To move [${fmtSer(serPlan.serMin, locale)} .. ${fmtSer(serPlan.serMax, locale)}] toward ${SER_ZONE_META[serPlan.zone].shortLabel}, use ${recLabel}.`
                          : `Pour amener [${fmtSer(serPlan.serMin, locale)} .. ${fmtSer(serPlan.serMax, locale)}] vers ${SER_ZONE_META[serPlan.zone].shortLabel}, utilisez ${recLabel}.`}
                      </span>
                      {canFlipToOpposite && (
                        <button
                          type="button"
                          onClick={() => {
                            flipSerenityGauge(
                              gauge.key,
                              isManualEdited && manualDraft
                                ? { min: manualDraft.min, max: manualDraft.max }
                                : undefined
                            );
                            setManualDraft(null);
                          }}
                          className="min-h-7 rounded-md border border-rose-400/50 bg-[#1a1d24] px-2.5 py-1 text-xs font-bold text-rose-100 whitespace-nowrap transition hover:bg-rose-500/20"
                        >
                          {isEn ? `Switch to ${otherLabel}` : `Passer sur ${otherLabel}`}
                        </button>
                      )}
                    </div>
                  )}

                  {serPlan.straddleWrongSide &&
                    serPlan.straddleTrimField &&
                    serPlan.straddleTrimValue !== null && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                        <span className="flex items-center gap-1.5">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                          {isEn
                            ? `Mounts ${serPlan.dir === 1 ? '>' : '<'} ${fmtSer(serPlan.straddleTrimValue, locale)} are moving away from the target in ${gaugeLabel}.`
                            : `Les montures ${serPlan.dir === 1 ? '>' : '<'} ${fmtSer(serPlan.straddleTrimValue, locale)} s'éloignent de la cible en ${gaugeLabel}.`}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              applySerBatchTrim(
                                gauge.key,
                                serPlan.straddleTrimField!,
                                serPlan.straddleTrimValue!,
                                isEn
                                  ? `Bound adjusted (${serPlan.straddleTrimField === 'serMax' ? 'Max' : 'Min'} → ${fmtSer(serPlan.straddleTrimValue!, locale)})`
                                  : `Borne ajustée (${serPlan.straddleTrimField === 'serMax' ? 'Max' : 'Min'} → ${fmtSer(serPlan.straddleTrimValue!, locale)})`
                              )
                            }
                            className="min-h-7 rounded-md border border-rose-400/50 bg-[#1a1d24] px-2.5 py-1 text-xs font-bold text-rose-100 whitespace-nowrap transition hover:bg-rose-500/20"
                          >
                            {serPlan.straddleTrimField === 'serMax' ? 'Max' : 'Min'} →{' '}
                            {fmtSer(serPlan.straddleTrimValue, locale)}
                          </button>
                          {canFlipToOpposite && (
                            <button
                              type="button"
                              onClick={() => {
                                flipSerenityGauge(
                                  gauge.key,
                                  isManualEdited && manualDraft
                                    ? { min: manualDraft.min, max: manualDraft.max }
                                    : undefined
                                );
                                setManualDraft(null);
                              }}
                              className="min-h-7 rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1 text-xs font-semibold text-zinc-200 whitespace-nowrap transition hover:border-white/30"
                            >
                              {otherLabel}
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                  {serPlan.hasInZoneMounts &&
                    serPlan.inZoneFrom !== null &&
                    serPlan.inZoneTo !== null &&
                    serPlan.trimInZoneField &&
                    serPlan.trimInZoneValue !== null && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#f5b82e]/40 bg-[#f5b82e]/10 px-3 py-2 text-xs text-amber-100">
                        <span className="flex items-center gap-1.5">
                          {serPlan.inZoneMood && (
                            <DofusAssetIcon
                              src={SERENITY_MOOD_ASSETS[serPlan.inZoneMood].src}
                              alt={getSerenityMoodAlt(serPlan.inZoneMood, isEn)}
                              size={15}
                              className="h-4 w-4 shrink-0"
                            />
                          )}
                          <span>
                            {isEn ? (
                              <>
                                Mounts between{' '}
                                <strong className="font-mono tabular-nums">
                                  {fmtSer(serPlan.inZoneFrom, locale)} and {fmtSer(serPlan.inZoneTo, locale)}
                                </strong>{' '}
                                are already in <strong>{inZoneMoodText}</strong>: remove them first in game.
                              </>
                            ) : (
                              <>
                                Les montures entre{' '}
                                <strong className="font-mono tabular-nums">
                                  {fmtSer(serPlan.inZoneFrom, locale)} et {fmtSer(serPlan.inZoneTo, locale)}
                                </strong>{' '}
                                sont déjà en <strong>{inZoneMoodText}</strong> : retirez-les
                                d&apos;abord en jeu.
                              </>
                            )}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            applySerBatchTrim(
                              gauge.key,
                              serPlan.trimInZoneField!,
                              serPlan.trimInZoneValue!,
                              isEn
                                ? `Mounts already in ${inZoneMoodText} removed (${serPlan.trimInZoneField === 'serMax' ? 'Max' : 'Min'} → ${fmtSer(serPlan.trimInZoneValue!, locale)})`
                                : `Montures déjà en ${inZoneMoodText} retirées (${serPlan.trimInZoneField === 'serMax' ? 'Max' : 'Min'} → ${fmtSer(serPlan.trimInZoneValue!, locale)})`
                            )
                          }
                          className="min-h-7 rounded-md border border-[#f5b82e]/50 bg-[#1a1d24] px-2.5 py-1 font-mono text-xs font-bold text-amber-100 whitespace-nowrap transition hover:bg-[#f5b82e]/20"
                        >
                          {isEn ? 'Removed' : 'Retirées'} ({serPlan.trimInZoneField === 'serMax' ? 'Max' : 'Min'} →{' '}
                          {fmtSer(serPlan.trimInZoneValue, locale)})
                        </button>
                      </div>
                    )}

                  <div className="mt-auto flex flex-wrap gap-2 pt-0.5">
                    {isManualEdited && liveBatch && manualDraft ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const canRelaunch =
                              !hasBlockedIssue && serPlan.waves.length > 0 && serPlan.allOk;
                            rebaseSerenityBatch(
                              gauge.key,
                              manualDraft.min,
                              manualDraft.max,
                              liveBatch.liveFuel,
                              canRelaunch
                            );
                            setManualDraft(null);
                          }}
                          className="flex-1 inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md bg-[#f5b82e] px-3.5 py-1.5 text-sm font-bold text-[#0c0d10] transition hover:bg-[#fbbf24] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f5b82e]"
                        >
                          <Play className="h-4 w-4 fill-current" />
                          {!hasBlockedIssue && serPlan.waves.length > 0 && serPlan.allOk
                            ? isEn
                              ? `Recalculate batch (${serPlan.waves.length} wave${serPlan.waves.length > 1 ? 's' : ''})`
                              : `Recalculer le lot (${serPlan.waves.length} vague${serPlan.waves.length > 1 ? 's' : ''})`
                            : isEn
                            ? 'Recalculate batch'
                            : 'Recalculer le lot'}
                        </button>

                        <button
                          type="button"
                          onClick={() => setManualDraft(null)}
                          className="inline-flex min-h-9 items-center justify-center rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-zinc-300 transition hover:border-white/30 hover:text-white"
                        >
                          {isEn ? 'Cancel' : 'Annuler'}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={
                            hasBlockedIssue || serPlan.waves.length === 0 || !serPlan.allOk
                          }
                          onClick={() => startTimer(gauge.key, 'goal')}
                          className="flex-1 inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md bg-[#f5b82e] px-3.5 py-1.5 text-sm font-bold text-[#0c0d10] transition hover:bg-[#fbbf24] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f5b82e] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Play className="h-4 w-4 fill-current" />
                          {serPlan.waves.length > 1
                            ? isEn
                              ? `Start all ${serPlan.waves.length} waves`
                              : `Lancer les ${serPlan.waves.length} vagues`
                            : isEn
                            ? 'Start timer (Target)'
                            : 'Lancer timer (Objectif)'}
                        </button>

                        <button
                          type="button"
                          disabled={!drain.curTier}
                          onClick={() => startTimer(gauge.key, 'drop')}
                          className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 font-mono text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Bell className="h-3.5 w-3.5 text-zinc-400" />
                          {drain.curTier
                            ? isEn
                              ? `${gs.mode === 'maintained' ? 'Alert' : 'End'} ${drain.curTier.code} (${fmtDuration(drain.dropSec, locale)})`
                              : `${gs.mode === 'maintained' ? 'Alerte' : 'Fin'} ${drain.curTier.code} (${fmtDuration(drain.dropSec, locale)})`
                            : isEn
                            ? 'Tier end'
                            : 'Fin palier'}
                        </button>
                      </>
                    )}
                  </div>
                </>
              );
            })()
          )
        ) : (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div
                className={`font-mono text-2xl leading-[1.1] font-bold tracking-tight tabular-nums ${
                  !sim.ok
                    ? 'text-rose-400'
                    : calc.needed === 0
                    ? 'text-emerald-400'
                    : 'text-zinc-100'
                }`}
              >
                {calc.needed === 0
                  ? isEn
                    ? 'Target reached'
                    : 'Objectif atteint'
                  : !sim.ok
                  ? isEn
                    ? 'Insufficient fuel'
                    : 'Carburant insuffisant'
                  : fmtDuration(sim.totalSec, locale)}
              </div>
              <div
                className={`font-mono text-sm font-bold tabular-nums ${
                  !sim.ok
                    ? 'text-rose-300'
                    : calc.needed === 0
                    ? 'text-emerald-400'
                    : 'text-zinc-200'
                }`}
              >
                {calc.needed === 0
                  ? isEn
                    ? 'Ready'
                    : 'Prêt'
                  : !sim.ok
                  ? gs.fuel > 0
                    ? isEn
                      ? `Runs out after ${fmtDuration(sim.totalSec, locale)}`
                      : `Panne après ${fmtDuration(sim.totalSec, locale)}`
                    : isEn
                    ? 'Empty gauge'
                    : 'Jauge vide'
                  : fmtEta(sim.totalSec, false, undefined, locale)}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
              <div>
                <span className="text-zinc-400">
                  {!sim.ok
                    ? isEn
                      ? 'Shortage: '
                      : 'Manque : '
                    : isEn
                    ? 'Cost: '
                    : 'Conso : '}
                </span>
                <strong className="font-mono tabular-nums text-rose-400">
                  {calc.needed === 0
                    ? '0 pts'
                    : !sim.ok
                    ? `${fmtNum(sim.shortage, locale)} pts`
                    : `−${fmtNum(sim.fuelUsed, locale)} pts`}
                </strong>
              </div>
              <div>
                <span className="text-zinc-400">
                  {gs.mode === 'maintained' && sim.ok && calc.needed > 0
                    ? isEn
                      ? 'Mode: '
                      : 'Mode : '
                    : !sim.ok
                    ? isEn
                      ? 'Gain before empty: '
                      : 'Gain avant panne : '
                    : isEn
                    ? 'Fuel left: '
                    : 'Reste jauge : '}
                </span>
                <strong className="font-mono tabular-nums text-emerald-400">
                  {gs.mode === 'maintained' && sim.ok && calc.needed > 0 && drain.curTier
                    ? isEn
                      ? `${drain.curTier.code} maintained`
                      : `${drain.curTier.code} maintenu`
                    : !sim.ok
                    ? `+${fmtNum(sim.fuelUsed, locale)} pts`
                    : `${fmtNum(sim.fuelLeft, locale)} pts`}
                </strong>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-0.5">
              <button
                type="button"
                disabled={calc.needed === 0 || !sim.ok}
                onClick={() => startTimer(gauge.key, 'goal')}
                className="flex-1 inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md bg-[#f5b82e] px-3.5 py-1.5 text-sm font-bold text-[#0c0d10] transition hover:bg-[#fbbf24] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f5b82e] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Play className="h-4 w-4 fill-current" />
                {isEn ? 'Start timer (Target)' : 'Lancer timer (Objectif)'}
              </button>

              <button
                type="button"
                disabled={!drain.curTier}
                onClick={() => startTimer(gauge.key, 'drop')}
                className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 font-mono text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Bell className="h-3.5 w-3.5 text-zinc-400" />
                {drain.curTier
                  ? isEn
                    ? `${gs.mode === 'maintained' ? 'Alert' : 'End'} ${drain.curTier.code} (${fmtDuration(drain.dropSec, locale)})`
                    : `${gs.mode === 'maintained' ? 'Alerte' : 'Fin'} ${drain.curTier.code} (${fmtDuration(drain.dropSec, locale)})`
                  : isEn
                  ? 'Tier end'
                  : 'Fin palier'}
              </button>
            </div>
          </>
        )}
      </div>

      {/* ===================================================================
          NIVEAU 2 — CONTRÔLES RAPIDES & PRESETS INTÉGRÉS
          =================================================================== */}
          <div className="px-4 py-3 space-y-3.5">
            {/* Carburant : 1 ligne contrôle + 1 slider gradué cliquable */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2">
                  <label
                    htmlFor={`${uid}-fuel`}
                    className="text-sm font-semibold text-zinc-300"
                  >
                    {isEn ? 'Fuel' : 'Carburant'}
                  </label>
                  <NumericDraftInput
                    id={`${uid}-fuel`}
                    min={0}
                    max={MAX_FUEL}
                    step={100}
                    liveCommit
                    ariaLabel={isEn ? `Fuel (${gaugeLabel})` : `Carburant (${gaugeLabel})`}
                    value={displayedFuel}
                    onCommit={commitFuelEdit}
                    className="w-24 rounded border border-white/10 bg-[#0c0d10] px-2 py-1 text-right font-mono text-sm font-bold text-zinc-100 tabular-nums focus:border-[#f5b82e] focus:outline-none"
                  />
                  <span className="font-mono text-xs text-zinc-400">/ 200k</span>
                </div>

                <div
                  className="inline-flex rounded-md border border-white/10 bg-[#0c0d10] p-0.5"
                  role="group"
                  aria-label={isEn ? `Drain mode ${gaugeLabel}` : `Mode de consommation ${gaugeLabel}`}
                >
                  <button
                    type="button"
                    aria-pressed={gs.mode === 'natural'}
                    onClick={() => updateGaugeMode(gauge.key, 'natural')}
                    className={`inline-flex min-h-7 items-center justify-center rounded px-2.5 py-1 text-xs font-semibold transition ${
                      gs.mode === 'natural'
                        ? 'border border-white/25 bg-[#27272a] text-zinc-100'
                        : 'border border-transparent text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {isEn ? 'Natural' : 'Naturelle'}
                  </button>
                  <button
                    type="button"
                    aria-pressed={gs.mode === 'maintained'}
                    title={
                      isEn
                        ? 'Assumes you refill to stay at the current tier'
                        : 'Suppose que vous réapprovisionnez pour rester au palier actuel'
                    }
                    onClick={() => updateGaugeMode(gauge.key, 'maintained')}
                    className={`inline-flex min-h-7 items-center justify-center rounded px-2.5 py-1 text-xs font-semibold transition ${
                      gs.mode === 'maintained'
                        ? 'border border-white/25 bg-[#27272a] text-zinc-100'
                        : 'border border-transparent text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {isEn ? 'Maintained' : 'Maintenu'}
                  </button>
                </div>
              </div>

              {/* Slider unique intégrant les graduations T1–T4 */}
              <div className="relative pt-0.5">
                <div className="relative flex items-center">
                  <input
                    type="range"
                    min={0}
                    max={MAX_FUEL}
                    step={100}
                    value={displayedFuel}
                    aria-label={isEn ? `Fuel level ${gaugeLabel}` : `Niveau carburant ${gaugeLabel}`}
                    onChange={(e) => commitFuelEdit(Number(e.target.value))}
                    className="dofus-slider relative z-10"
                    style={sliderStyle(fuelPct, 0, 100, gauge.color)}
                  />
                  {FUEL_SNAPS.slice(1, 4).map((snap) => (
                    <span
                      key={snap.value}
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 z-0 h-3 w-px -translate-x-1/2 -translate-y-1/2 bg-white/30"
                      style={{ left: `calc(9px + (100% - 18px) * ${snap.ratio})` }}
                    />
                  ))}
                </div>

                {/* Graduations cliquables en 1 clic sur une seule ligne */}
                <div className="relative mt-1.5 h-7 select-none">
                  {FUEL_SNAPS.map((snap) => {
                    const isMatch = displayedFuel === snap.value;
                    const posStyle: React.CSSProperties =
                      snap.ratio === 0
                        ? { left: 0 }
                        : snap.ratio === 1
                        ? { right: 0 }
                        : snap.value === 180000
                        ? { right: '2.85rem' }
                        : { left: `calc(9px + (100% - 18px) * ${snap.ratio})` };

                    return (
                      <button
                        key={snap.value}
                        type="button"
                        title={isEn ? snap.titleEn : snap.titleFr}
                        onClick={() => commitFuelEdit(snap.value)}
                        style={posStyle}
                        className={`absolute top-0.5 inline-flex min-h-6 min-w-6 items-center justify-center rounded border px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums whitespace-nowrap transition ${
                          snap.ratio > 0 && snap.value !== 180000 && snap.ratio < 1
                            ? '-translate-x-1/2'
                            : ''
                        } ${
                          isMatch
                            ? 'border-white/30 bg-[#27272a] text-zinc-100'
                            : 'border-transparent text-zinc-400 hover:border-white/15 hover:bg-[#1a1d24] hover:text-zinc-100'
                        }`}
                      >
                        {snap.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end text-xs text-zinc-400 tabular-nums">
                {drain.curTier ? (
                  <span>{isEn ? `Empty in ${fmtDuration(drain.emptySec, locale)}` : `Vide dans ${fmtDuration(drain.emptySec, locale)}`}</span>
                ) : (
                  <span>{isEn ? 'Empty gauge' : 'Jauge vide'}</span>
                )}
              </div>
            </div>

            {/* Paramètre cible selon le type : contrôles + presets intégrés */}
            {gauge.type === 'stat' && (
              <div className="border-t border-white/10 pt-3 space-y-2.5">
                <div className="inline-flex items-center gap-2">
                  <label
                    htmlFor={`${uid}-stat`}
                    className="text-sm font-semibold text-zinc-300"
                  >
                    {isEn ? 'Mount' : 'Monture'}
                  </label>
                  <NumericDraftInput
                    id={`${uid}-stat`}
                    min={0}
                    max={MAX_STAT}
                    step={10}
                    liveCommit
                    ariaLabel={isEn ? `Current mount value ${gaugeLabel}` : `État actuel monture ${gaugeLabel}`}
                    value={statCur}
                    onCommit={(val) => updateStatCur(gauge.key, val)}
                    className="w-24 rounded border border-white/10 bg-[#0c0d10] px-2 py-1 text-right font-mono text-sm font-bold text-zinc-100 tabular-nums focus:border-[#f5b82e] focus:outline-none"
                  />
                  <span className="font-mono text-xs text-zinc-400">{isEn ? '/ 20,000' : '/ 20 000'}</span>
                </div>

                {/* Slider Monture avec graduations cliquables intégrées (0, 5k, 10k, 15k) */}
                <div className="relative pt-0.5">
                  <div className="relative flex items-center">
                    <input
                      type="range"
                      min={0}
                      max={MAX_STAT}
                      step={10}
                      value={statCur}
                      aria-label={isEn ? `Mount slider ${gaugeLabel}` : `Slider monture ${gaugeLabel}`}
                      onChange={(e) => updateStatCur(gauge.key, Number(e.target.value))}
                      className="dofus-slider relative z-10"
                      style={sliderStyle(statCur, 0, MAX_STAT, gauge.color)}
                    />
                    {STAT_SNAPS.slice(1).map((snap) => (
                      <span
                        key={snap.value}
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1/2 z-0 h-3 w-px -translate-x-1/2 -translate-y-1/2 bg-white/30"
                        style={{ left: `calc(9px + (100% - 18px) * ${snap.ratio})` }}
                      />
                    ))}
                  </div>

                  <div className="relative mt-1.5 h-7 select-none">
                    {STAT_SNAPS.map((snap) => {
                      const isMatch = statCur === snap.value;
                      const posStyle: React.CSSProperties =
                        snap.ratio === 0
                          ? { left: 0 }
                          : { left: `calc(9px + (100% - 18px) * ${snap.ratio})` };

                      return (
                        <button
                          key={snap.value}
                          type="button"
                          title={isEn ? snap.titleEn : snap.titleFr}
                          onClick={() => updateStatCur(gauge.key, snap.value)}
                          style={posStyle}
                          className={`absolute top-0.5 inline-flex min-h-6 min-w-6 items-center justify-center rounded border px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums whitespace-nowrap transition ${
                            snap.ratio > 0 ? '-translate-x-1/2' : ''
                          } ${
                            isMatch
                              ? 'border-white/30 bg-[#27272a] text-zinc-100'
                              : 'border-transparent text-zinc-400 hover:border-white/15 hover:bg-[#1a1d24] hover:text-zinc-100'
                          }`}
                        >
                          {isEn ? snap.labelEn : snap.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {gauge.type === 'ser' && serPlan && (
              <div className="border-t border-white/10 pt-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-300">
                    <span>{isEn ? 'Batch serenity' : 'Sérénité du lot'}</span>
                    {liveBatch && (
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-400/35 bg-emerald-500/12 px-1.5 py-0.5 font-mono text-[0.6875rem] font-bold text-emerald-300 tabular-nums">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        {liveBatch.dir > 0 ? '+' : '−'}
                        {liveBatch.currentRate10s}/10s
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-xs text-zinc-400 tabular-nums">
                    {displayedMax - displayedMin > 0
                      ? isEn
                        ? `Spread ${fmtNum(displayedMax - displayedMin, locale)}`
                        : `Écart ${fmtNum(displayedMax - displayedMin, locale)}`
                      : isEn
                      ? '1 value'
                      : '1 valeur'}
                  </span>
                </div>

                {/* Frise visuelle interactive [-5000 .. +5000] : curseur neutre hors barre, glisser les bords pour redimensionner, glisser la barre pour déplacer */}
                <div className="space-y-1">
                  <div
                    ref={rulerRef}
                    className={`relative h-9 touch-none rounded border border-white/15 select-none ${
                      dragState?.mode === 'edge'
                        ? 'cursor-ew-resize'
                        : dragState?.mode === 'move'
                        ? 'cursor-grabbing'
                        : 'cursor-default'
                    }`}
                  >
                    <div className="flex h-full w-full overflow-hidden rounded">
                      <div
                        className="w-[30%] border-r border-[#0c0d10] bg-rose-500/12 flex items-center justify-center"
                        title={
                          isEn
                            ? 'Stamina only (−5,000 to −2,001)'
                            : 'Endurance seule (−5 000 à −2 001)'
                        }
                      >
                        <DofusAssetIcon
                          src={SERENITY_MOOD_ASSETS[1].src}
                          alt={getSerenityMoodAlt(1, isEn)}
                          size={16}
                          className="h-4 w-4 opacity-85"
                          fallback={<span className="font-mono text-[0.625rem] font-bold text-rose-300">:(</span>}
                        />
                      </div>
                      <div
                        className="w-[20%] border-r border-[#0c0d10] bg-indigo-400/18 flex items-center justify-center"
                        title={getSerZoneTooltip('neg2k_0', locale)}
                      >
                        <DofusAssetIcon
                          src={SERENITY_MOOD_ASSETS[2].src}
                          alt={getSerenityMoodAlt(2, isEn)}
                          size={16}
                          className="h-4 w-4"
                          fallback={<span className="font-mono text-[0.625rem] font-bold text-indigo-300">:(</span>}
                        />
                      </div>
                      <div
                        className="w-[20%] border-r border-[#0c0d10] bg-fuchsia-400/18 flex items-center justify-center"
                        title={getSerZoneTooltip('0_pos2k', locale)}
                      >
                        <DofusAssetIcon
                          src={SERENITY_MOOD_ASSETS[3].src}
                          alt={getSerenityMoodAlt(3, isEn)}
                          size={16}
                          className="h-4 w-4"
                          fallback={<span className="font-mono text-[0.625rem] font-bold text-fuchsia-300">:)</span>}
                        />
                      </div>
                      <div
                        className="w-[30%] bg-emerald-500/12 flex items-center justify-center"
                        title={
                          isEn
                            ? ':D green mood — Love only (+2,001 to +5,000)'
                            : 'État :D vert — Amour seul (+2 001 à +5 000)'
                        }
                      >
                        <DofusAssetIcon
                          src={SERENITY_MOOD_ASSETS[4].src}
                          alt={getSerenityMoodAlt(4, isEn)}
                          size={16}
                          className="h-4 w-4 opacity-85"
                          fallback={<span className="font-mono text-[0.625rem] font-bold text-emerald-300">:D</span>}
                        />
                      </div>
                    </div>

                    {/* Zone cible surlignée */}
                    <div
                      className="pointer-events-none absolute top-0 bottom-0 z-10 border-x border-white/55 bg-white/[0.08]"
                      style={{
                        left: `${serPct(serPlan.rawTgtMin)}%`,
                        width: `${Math.max(
                          0.5,
                          serPct(serPlan.rawTgtMax) - serPct(serPlan.rawTgtMin)
                        )}%`,
                      }}
                      title={
                        isEn
                          ? `Target zone: ${SER_ZONE_META[serZone].shortLabel}`
                          : `Zone cible : ${SER_ZONE_META[serZone].label}`
                      }
                    />

                    {/* Barre de plage actuelle [displayedMin .. displayedMax] en ambre : corps = main (déplacer), bords = ↔ (redimensionner / inverser) */}
                    <div
                      onPointerDown={startBodyDrag}
                      onPointerMove={handleDragMove}
                      onPointerUp={handleDragEnd}
                      onPointerCancel={handleDragEnd}
                      title={isEn ? 'Drag bar to shift the batch' : 'Glissez la barre pour déplacer le lot'}
                      className={`absolute top-0.5 bottom-0.5 z-20 rounded-sm border-y border-[#f5b82e] bg-[#f5b82e]/32 shadow-[0_0_0_1px_rgba(12,13,16,0.45)] ${
                        dragState?.mode === 'edge'
                          ? 'cursor-ew-resize'
                          : 'cursor-grab active:cursor-grabbing'
                      } ${
                        isDragging
                          ? 'transition-none'
                          : 'transition-[left,width] duration-200'
                      }`}
                      style={{
                        left: `${serPct(displayedMin)}%`,
                        width: `${Math.max(
                          1.4,
                          serPct(displayedMax) - serPct(displayedMin)
                        )}%`,
                      }}
                    >
                      {/* Poignée gauche (curseur ↔, peut traverser la borne opposée) */}
                      <div
                        role="slider"
                        aria-label={isEn ? `Min handle (${fmtSer(displayedMin, locale)})` : `Poignée Min (${fmtSer(displayedMin, locale)})`}
                        aria-valuemin={-5000}
                        aria-valuemax={5000}
                        aria-valuenow={displayedMin}
                        onPointerDown={(e) => startEdgeDrag(e, displayedMax)}
                        onPointerMove={handleDragMove}
                        onPointerUp={handleDragEnd}
                        onPointerCancel={handleDragEnd}
                        title={isEn ? 'Drag to adjust Min bound' : 'Glissez pour ajuster la borne Min'}
                        className="absolute -left-1.5 top-0 bottom-0 z-30 flex w-3 cursor-ew-resize items-center justify-start"
                      >
                        <span
                          className={`ml-1.5 h-full w-1.5 rounded-l-sm bg-[#f5b82e] ${
                            isDragging ? 'transition-none' : ''
                          }`}
                        />
                      </div>

                      {/* Poignée droite (curseur ↔, peut traverser la borne opposée) */}
                      <div
                        role="slider"
                        aria-label={isEn ? `Max handle (${fmtSer(displayedMax, locale)})` : `Poignée Max (${fmtSer(displayedMax, locale)})`}
                        aria-valuemin={-5000}
                        aria-valuemax={5000}
                        aria-valuenow={displayedMax}
                        onPointerDown={(e) => startEdgeDrag(e, displayedMin)}
                        onPointerMove={handleDragMove}
                        onPointerUp={handleDragEnd}
                        onPointerCancel={handleDragEnd}
                        title={isEn ? 'Drag to adjust Max bound' : 'Glissez pour ajuster la borne Max'}
                        className="absolute -right-1.5 top-0 bottom-0 z-30 flex w-3 cursor-ew-resize items-center justify-end"
                      >
                        <span
                          className={`mr-1.5 h-full w-1.5 rounded-r-sm bg-[#f5b82e] ${
                            isDragging ? 'transition-none' : ''
                          }`}
                        />
                      </div>
                    </div>

                    {/* Repères de découpe entre les vagues (progressent aussi de +10/+20/+30/+40 toutes les 10s) */}
                    {(!liveBatch || isManualEdited) &&
                      serPlan.waves.length > 1 &&
                      serPlan.waves.slice(0, -1).map((w) => {
                        const cutVal = serPlan.dir === 1 ? w.initMin : w.initMax;
                        return (
                          <div
                            key={w.index}
                            className="pointer-events-none absolute top-0.5 bottom-0.5 z-30 border-l-2 border-dashed border-[#0c0d10]/85"
                            style={{ left: `${serPct(cutVal)}%` }}
                            title={
                              isEn
                                ? `Wave ${w.index}/${serPlan.waves.length} split (${fmtSer(cutVal, locale)})`
                                : `Coupe Vague ${w.index}/${serPlan.waves.length} (${fmtSer(cutVal, locale)})`
                            }
                          />
                        );
                      })}
                    {liveBatch &&
                      !isManualEdited &&
                      liveBatch.batch.length > 1 &&
                      liveBatch.batch.slice(0, -1).map((w) => {
                        const baseCut =
                          liveBatch.dir === 1
                            ? w.waveInitMin ?? displayedMin
                            : w.waveInitMax ?? displayedMax;
                        const liveCut = clamp(baseCut + liveBatch.dir * liveBatch.pts, -5000, 5000);
                        return (
                          <div
                            key={w.id}
                            className="pointer-events-none absolute top-0.5 bottom-0.5 z-30 border-l-2 border-dashed border-[#0c0d10]/85"
                            style={{ left: `${serPct(liveCut)}%` }}
                            title={isEn ? `Split ${w.shortLabel} (${fmtSer(liveCut, locale)})` : `Coupe ${w.shortLabel} (${fmtSer(liveCut, locale)})`}
                          />
                        );
                      })}
                  </div>

                  {/* Graduations -5k / -2k / 0 / +2k / +5k */}
                  <div className="relative h-4 select-none font-mono text-[0.6875rem] text-zinc-400 tabular-nums">
                    <span className="absolute left-0">−5k</span>
                    <span className="absolute left-[30%] -translate-x-1/2">−2k</span>
                    <span className="absolute left-[50%] -translate-x-1/2 font-bold text-zinc-300">
                      0
                    </span>
                    <span className="absolute left-[70%] -translate-x-1/2">+2k</span>
                    <span className="absolute right-0">+5k</span>
                  </div>
                </div>

                {/* Saisie Min / Max côte à côte */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div
                    className={`flex items-center justify-between gap-2 rounded-md border bg-[#0c0d10] px-2.5 py-1.5 ${
                      isSerRangeInverted ? 'border-amber-400/50' : 'border-white/10'
                    }`}
                  >
                    <label htmlFor={`${uid}-sermin`} className="text-xs font-semibold text-zinc-400">
                      Min
                    </label>
                    <NumericDraftInput
                      id={`${uid}-sermin`}
                      min={-5000}
                      max={5000}
                      step={10}
                      liveCommit
                      ariaLabel={isEn ? `Batch minimum serenity ${gaugeLabel}` : `Sérénité minimum du lot ${gaugeLabel}`}
                      value={
                        dragState
                          ? dragState.min
                          : isManualEdited && manualDraft
                          ? manualDraft.min
                          : liveBatch
                          ? liveBatch.liveMin
                          : rawSerMin
                      }
                      onCommit={(val) => {
                        if (liveBatch && batchAnchorId) {
                          setManualDraft({
                            batchAnchorId,
                            min: val,
                            max:
                              isManualEdited && manualDraft
                                ? manualDraft.max
                                : liveBatch.liveMax,
                          });
                        } else {
                          updateSer(gauge.key, 'serMin', val);
                        }
                      }}
                      className="w-20 bg-transparent text-right font-mono text-sm font-bold text-zinc-100 tabular-nums focus:outline-none"
                    />
                  </div>

                  <div
                    className={`flex items-center justify-between gap-2 rounded-md border bg-[#0c0d10] px-2.5 py-1.5 ${
                      isSerRangeInverted ? 'border-amber-400/50' : 'border-white/10'
                    }`}
                  >
                    <label htmlFor={`${uid}-sermax`} className="text-xs font-semibold text-zinc-400">
                      Max
                    </label>
                    <NumericDraftInput
                      id={`${uid}-sermax`}
                      min={-5000}
                      max={5000}
                      step={10}
                      liveCommit
                      ariaLabel={isEn ? `Batch maximum serenity ${gaugeLabel}` : `Sérénité maximum du lot ${gaugeLabel}`}
                      value={
                        dragState
                          ? dragState.max
                          : isManualEdited && manualDraft
                          ? manualDraft.max
                          : liveBatch
                          ? liveBatch.liveMax
                          : rawSerMax
                      }
                      onCommit={(val) => {
                        if (liveBatch && batchAnchorId) {
                          setManualDraft({
                            batchAnchorId,
                            min:
                              isManualEdited && manualDraft
                                ? manualDraft.min
                                : liveBatch.liveMin,
                            max: val,
                          });
                        } else {
                          updateSer(gauge.key, 'serMax', val);
                        }
                      }}
                      className="w-20 bg-transparent text-right font-mono text-sm font-bold text-zinc-100 tabular-nums focus:outline-none"
                    />
                  </div>
                </div>

                {isSerRangeInverted && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-200">
                    <span className="tabular-nums">
                      {isEn
                        ? `Inverted bounds — calculated as [${fmtSer(displayedMin, locale)} .. ${fmtSer(displayedMax, locale)}].`
                        : `Bornes inversées — calculées comme [${fmtSer(displayedMin, locale)} .. ${fmtSer(displayedMax, locale)}].`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSerRange(gauge.key, displayedMin, displayedMax)}
                      className="rounded border border-amber-400/50 bg-[#1a1d24] px-2 py-0.5 text-[0.6875rem] font-semibold text-amber-100 hover:bg-amber-500/20"
                    >
                      {isEn ? 'Swap' : 'Inverser'}
                    </button>
                  </div>
                )}

                {/* 2 zones cibles (auto-bascule Sér−/Sér+ au clic) */}
                <div className="grid grid-cols-2 gap-1.5" role="group" aria-label={isEn ? 'Target serenity zone' : 'Zone cible de sérénité'}>
                  {SER_ZONE_ORDER.map((zk) => {
                    const meta = SER_ZONE_META[zk];
                    const isMatch = serZone === zk;
                    return (
                      <button
                        key={zk}
                        type="button"
                        aria-pressed={isMatch}
                        title={getSerZoneTooltip(zk, locale)}
                        onClick={() => selectSerZone(gauge.key, zk)}
                        className={`flex min-h-9 flex-col items-center justify-center gap-0.5 rounded border px-1.5 py-1 text-center transition ${
                          isMatch
                            ? 'border-white/30 bg-[#27272a] text-zinc-100'
                            : 'border-white/10 bg-[#1a1d24] text-zinc-300 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        <span className="font-mono text-xs font-bold leading-tight tabular-nums whitespace-nowrap">
                          {meta.shortLabel}
                        </span>
                        {meta.moods.length > 0 ? (
                          <span className="inline-flex items-center gap-1">
                            {meta.moods.map((m) => (
                              <DofusAssetIcon
                                key={m}
                                src={SERENITY_MOOD_ASSETS[m].src}
                                alt={getSerenityMoodAlt(m, isEn)}
                                size={13}
                                className="h-3.5 w-3.5"
                                fallback={
                                  <span className="font-mono text-[0.6875rem] text-zinc-300">
                                    {m === 2 ? ':(' : ':)'}
                                  </span>
                                }
                              />
                            ))}
                          </span>
                        ) : (
                          <span className="text-[0.6875rem] leading-tight text-zinc-400 whitespace-nowrap">
                            {meta.hint}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Plan des vagues en cours OU prévisualisé */}
                {liveBatch && !isManualEdited ? (
                  <div className="space-y-1.5">
                    <div className="rounded-md border border-white/10 bg-[#0c0d10] divide-y divide-white/[0.06]">
                      {liveBatch.batch.map((w) => {
                        const wRemSec = Math.max(0, (w.endAt - nowMs) / 1000);
                        return (
                          <div
                            key={w.id}
                            className={`px-2.5 py-2 space-y-1 ${
                              w.done ? 'bg-emerald-500/8' : ''
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                              <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-200">
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{
                                    backgroundColor: w.done ? '#34d399' : textAccentColor,
                                  }}
                                  aria-hidden="true"
                                />
                                <span>
                                  {w.waveCount && w.waveCount > 1
                                    ? isEn
                                      ? `Wave ${w.waveIndex}/${w.waveCount}`
                                      : `Vague ${w.waveIndex}/${w.waveCount}`
                                    : isEn
                                    ? 'Single wave'
                                    : '1 seule vague'}
                                </span>
                              </span>

                              {w.done ? (
                                <button
                                  type="button"
                                  onClick={() => acknowledgeSerWave(w.id)}
                                  className="min-h-6 rounded border border-emerald-400/50 bg-[#1a1d24] px-2 py-0.5 text-[0.6875rem] font-bold text-emerald-200 transition hover:bg-emerald-500/20"
                                >
                                  {isEn ? 'Wave removed' : 'Vague retirée'}
                                </button>
                              ) : (
                                <span className="font-mono font-bold text-zinc-100">
                                  {fmtEta(wRemSec, true, undefined, locale)}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                                {w.mood && (
                                  <DofusAssetIcon
                                    src={SERENITY_MOOD_ASSETS[w.mood].src}
                                    alt={getSerenityMoodAlt(w.mood, isEn)}
                                    size={14}
                                    className="h-3.5 w-3.5 shrink-0"
                                  />
                                )}
                                <span>
                                  {w.actionText}
                                  {!w.done && (
                                    <span className="font-mono text-zinc-200 tabular-nums">
                                      {' '}
                                      {isEn ? 'in' : 'dans'} {fmtDurationCompact(wRemSec, locale)}
                                    </span>
                                  )}
                                </span>
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <p className="text-xs text-zinc-400">
                      {isEn
                        ? 'Update Min / Max if new mounts are added after a removal.'
                        : 'Modifiez Min / Max si de nouvelles montures arrivent après un retrait.'}
                    </p>
                  </div>
                ) : (
                  !serPlan.wrongDir &&
                  !serPlan.straddleWrongSide &&
                  !serPlan.hasInZoneMounts &&
                  serPlan.waves.length > 0 && (
                    <div className="rounded-md border border-white/10 bg-[#0c0d10] divide-y divide-white/[0.06]">
                      {serPlan.waves.map((w) => (
                        <div key={w.index} className="px-2.5 py-2 space-y-0.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-200">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: textAccentColor }}
                                aria-hidden="true"
                              />
                              <span>
                                {serPlan.waves.length > 1
                                  ? isEn
                                    ? `Wave ${w.index}/${serPlan.waves.length}`
                                    : `Vague ${w.index}/${serPlan.waves.length}`
                                  : isEn
                                  ? 'Single wave'
                                  : '1 seule vague'}
                              </span>
                              <span className="font-mono text-zinc-400">
                                {serPlan.dir > 0 ? '+' : '−'}
                                {fmtNum(w.cumPts, locale)} pts
                              </span>
                            </span>

                            {w.ok ? (
                              <span className="font-mono font-bold text-zinc-100">
                                {fmtEta(w.cumSec, true, undefined, locale)}
                              </span>
                            ) : (
                              <span className="font-mono font-bold text-rose-400">
                                {isEn
                                  ? `Empty (−${fmtNum(w.shortage, locale)} pts)`
                                  : `Panne (−${fmtNum(w.shortage, locale)} pts)`}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="inline-flex items-center gap-1.5 text-zinc-300">
                              {w.mood && (
                                <DofusAssetIcon
                                  src={SERENITY_MOOD_ASSETS[w.mood].src}
                                  alt={getSerenityMoodAlt(w.mood, isEn)}
                                  size={14}
                                  className="h-3.5 w-3.5 shrink-0"
                                />
                              )}
                              <span>
                                {w.actionText}
                                {w.ok ? (
                                  <span className="font-mono text-zinc-200 tabular-nums">
                                    {' '}
                                    {isEn ? 'in' : 'dans'} {fmtDurationCompact(w.cumSec, locale)}
                                  </span>
                                ) : null}
                              </span>
                            </span>
                            {w.index > 1 && w.ok && (
                              <span className="font-mono text-zinc-400 tabular-nums">
                                +{fmtDurationCompact(w.stepSec, locale)}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                )}

                {/* Info discrète sur la marge de sécurité multi-vagues */}
                {(!liveBatch || isManualEdited) &&
                  !serPlan.wrongDir &&
                  !serPlan.straddleWrongSide &&
                  serPlan.waves.length >= 2 &&
                  (serPlan.effectiveMargin > 0 || serPlan.marginReduced) && (
                    <p className="text-xs text-zinc-400">
                      {serPlan.marginReduced
                        ? isEn
                          ? `${state.serSafetyMargin}-pt margin disabled (would add 1 wave).`
                          : `Marge de ${state.serSafetyMargin} pts désactivée (ajouterait 1 vague).`
                        : isEn
                        ? `Multi-wave margin ±${serPlan.effectiveMargin} pts included (Settings).`
                        : `Marge multi-vagues ±${serPlan.effectiveMargin} pts incluse (Réglages).`}
                    </p>
                  )}
              </div>
            )}

            {gauge.type === 'xp' && (
              <div className="border-t border-white/10 pt-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-zinc-300">
                    {isEn ? 'Level & XP' : 'Niveau & XP'}
                  </span>
                  <div className="font-mono text-xs text-zinc-400 tabular-nums">
                    ×2: <strong className="text-zinc-200">{fmtPct(xpRawChance, locale)}</strong>
                    {' · '}
                    +Opti:{' '}
                    <strong
                      className={
                        xpOptiChance >= 100 ? 'text-emerald-400' : 'text-zinc-100'
                      }
                    >
                      {fmtPct(xpOptiChance, locale)}
                    </strong>
                  </div>
                </div>

                {/* 1 ligne compacte pour Niv. actuel et Cible */}
                <div className="grid grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <label htmlFor={`${uid}-xplvl`} className="text-xs text-zinc-400">
                        {isEn ? 'Current lv.' : 'Niv. actuel'}
                      </label>
                      <NumericDraftInput
                        id={`${uid}-xplvl`}
                        min={1}
                        max={199}
                        liveCommit
                        ariaLabel={isEn ? 'Current mount level (number)' : 'Niveau actuel de la monture (nombre)'}
                        value={xpLevel}
                        onCommit={(val) => updateXp('xpLevel', val)}
                        className="w-16 rounded border border-white/10 bg-[#0c0d10] px-2 py-0.5 text-right font-mono text-sm font-bold text-zinc-100 tabular-nums focus:border-[#f5b82e] focus:outline-none"
                      />
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={199}
                      value={xpLevel}
                      aria-label={isEn ? 'Current mount level' : 'Niveau actuel de la monture'}
                      onChange={(e) => updateXp('xpLevel', Number(e.target.value))}
                      className="dofus-slider"
                      style={sliderStyle(xpLevel, 1, 199, gauge.color)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <label
                        htmlFor={`${uid}-xptgt`}
                        className="text-xs font-semibold text-zinc-200"
                      >
                        {isEn ? 'Target' : 'Cible'}
                      </label>
                      <NumericDraftInput
                        id={`${uid}-xptgt`}
                        min={Math.min(200, xpLevel + 1)}
                        max={200}
                        liveCommit
                        ariaLabel={isEn ? 'Target mount level (number)' : 'Niveau cible de la monture (nombre)'}
                        value={xpTarget}
                        onCommit={(val) => updateXp('xpTarget', val)}
                        className="w-16 rounded border border-white/25 bg-[#0c0d10] px-2 py-0.5 text-right font-mono text-sm font-bold text-zinc-100 tabular-nums focus:border-[#f5b82e] focus:outline-none"
                      />
                    </div>
                    <input
                      type="range"
                      min={Math.min(200, xpLevel + 1)}
                      max={200}
                      value={xpTarget}
                      aria-label={isEn ? 'Target mount level' : 'Niveau cible de la monture'}
                      onChange={(e) => updateXp('xpTarget', Number(e.target.value))}
                      className="dofus-slider"
                      style={sliderStyle(xpTarget, Math.min(200, xpLevel + 1), 200, '#e4e4e7')}
                    />
                  </div>
                </div>

                <details className="group rounded border border-white/10 bg-[#0c0d10] p-2">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-1 py-0.5 text-xs select-none">
                    <span className="font-bold text-zinc-300 group-open:text-zinc-100">
                      {isEn ? 'XP milestones & efficiency (click = target)' : 'Paliers XP & rentabilité (cliquer = cible)'}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs text-zinc-400 tabular-nums">
                      <span>{isEn ? `Target ${xpTarget}` : `Cible ${xpTarget}`}</span>
                      <ChevronDown className="h-3.5 w-3.5 transition-transform duration-150 group-open:rotate-180" />
                    </span>
                  </summary>
                  <div className="mt-2 overflow-x-auto border-t border-white/10 pt-2">
                    <table className="w-full border-collapse text-xs tabular-nums">
                      <thead>
                        <tr className="border-b border-white/10 text-zinc-400">
                          <th className="py-1 px-1 text-left font-semibold">{isEn ? 'Tier' : 'Palier'}</th>
                          <th className="py-1 px-1 text-right font-semibold">{isEn ? 'Duration / ETA' : 'Durée / Heure'}</th>
                          <th className="py-1 px-1 text-right font-semibold">{isEn ? 'Gen. ×2 / +Opti' : 'Gén. ×2 / +Opti'}</th>
                          <th className="hidden sm:table-cell py-1 px-1 text-right font-semibold">
                            {isEn ? 'Cost (+1%)' : 'Coût (+1 %)'}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {xpRows.map((lvl) => {
                          const req = Math.max(0, xpForLevel(lvl) - (calc.curTotalXp ?? 0));
                          const rowSim = simulatePoints(gs.fuel, req, gs.mode, state.rates10s);
                          const isTgt = lvl === xpTarget;
                          const cRaw = targetGenChance(lvl, false);
                          const cOpti = targetGenChance(lvl, true);
                          const deltaPct = Math.max(0.01, (lvl - curEffLvl) * 0.3);
                          const xpPerOnePct = req / deltaPct;

                          const costCls =
                            xpPerOnePct >= 12000
                              ? 'text-rose-400 font-bold'
                              : xpPerOnePct >= 8000
                              ? 'text-amber-300 font-bold'
                              : xpPerOnePct >= 4000
                              ? 'text-sky-300 font-semibold'
                              : 'text-emerald-400 font-semibold';

                          const meta = XP_MILESTONE_META[lvl];

                          return (
                            <tr
                              key={lvl}
                              className={`transition ${
                                isTgt ? 'bg-[#27272a]' : 'hover:bg-white/[0.04]'
                              }`}
                            >
                              <td className="py-1 px-1 whitespace-nowrap font-mono">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (lvl > xpLevel && lvl <= 200) updateXp('xpTarget', lvl);
                                  }}
                                  disabled={lvl <= xpLevel || lvl > 200}
                                  aria-label={isEn ? `Set target level ${lvl}` : `Définir le palier cible niveau ${lvl}`}
                                  className={`inline-flex items-center text-left hover:underline focus:underline focus:outline-none disabled:cursor-default disabled:no-underline ${
                                    isTgt ? 'font-bold text-white' : 'font-semibold text-zinc-200'
                                  }`}
                                >
                                  {lvl}
                                  {meta && (
                                    <span
                                      className={`ml-1 rounded border px-1 py-0.5 text-[0.6875rem] leading-none font-bold ${meta.cls}`}
                                    >
                                      {getXpMilestoneTag(lvl, locale)}
                                    </span>
                                  )}
                                </button>
                              </td>
                              <td className="py-1 px-1 text-right font-mono whitespace-nowrap">
                                {rowSim.ok ? (
                                  <span>
                                    <strong className="text-zinc-100">
                                      {fmtDurationCompact(rowSim.totalSec, locale)}
                                    </strong>
                                    <span className="text-zinc-400"> · </span>
                                    <span className="font-semibold text-zinc-300">
                                      {fmtEta(rowSim.totalSec, true, undefined, locale)}
                                    </span>
                                  </span>
                                ) : (
                                  <span className="font-bold text-rose-400">{isEn ? 'Empty' : 'Panne'}</span>
                                )}
                              </td>
                              <td className="py-1 px-1 text-right font-mono whitespace-nowrap">
                                <span
                                  className={
                                    cRaw >= 80 ? 'font-bold text-zinc-100' : 'text-zinc-300'
                                  }
                                >
                                  {fmtPct(cRaw, locale)}
                                </span>
                                <span className="text-zinc-400"> / </span>
                                <span
                                  className={
                                    cOpti >= 100
                                      ? 'font-bold text-emerald-400'
                                      : cOpti >= 80
                                      ? 'font-bold text-zinc-100'
                                      : 'text-zinc-300'
                                  }
                                >
                                  {fmtPct(cOpti, locale)}
                                </span>
                              </td>
                              <td className="hidden sm:table-cell py-1 px-1 text-right font-mono whitespace-nowrap">
                                <span className="text-zinc-400">+{fmtCompactXp(req, locale)}</span>
                                <span className="text-zinc-400"> · </span>
                                <span className={costCls}>{fmtCompactXp(xpPerOnePct, locale)}</span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </details>
              </div>
            )}
          </div>
    </article>
  );
};
