import React, { useId } from 'react';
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
  XP_MILESTONE_META,
  calcDrainMeta,
  clamp,
  computeGaugePointsNeeded,
  fmtCompactXp,
  fmtDuration,
  fmtDurationCompact,
  fmtEta,
  fmtNum,
  fmtPct,
  simulatePoints,
  targetGenChance,
  xpForLevel,
} from '../../engine/enclosTimers';
import { useEnclosTimers } from '../../store/useEnclosTimersStore';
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
  title: string;
}[] = [
  { value: 0, ratio: 0, label: '0', title: 'Vider la jauge (0)' },
  { value: 80000, ratio: 0.4, label: '80k', title: 'Extrait — 80 000 (T1)' },
  { value: 140000, ratio: 0.7, label: '140k', title: 'Philtre — 140 000 (T2)' },
  { value: 180000, ratio: 0.9, label: '180k', title: 'Potion — 180 000 (T3)' },
  { value: 200000, ratio: 1, label: '200k', title: 'Élixir — 200 000 (T4)' },
];

const STAT_SNAPS: {
  value: number;
  ratio: number;
  label: string;
  title: string;
}[] = [
  { value: 0, ratio: 0, label: '0', title: 'Monture à 0' },
  { value: 5000, ratio: 0.25, label: '5 000', title: 'Monture à 5 000' },
  { value: 10000, ratio: 0.5, label: '10 000', title: 'Monture à 10 000' },
  { value: 15000, ratio: 0.75, label: '15 000', title: 'Monture à 15 000' },
];

const SER_PRESETS = [
  { v: -5000, lbl: '−5 000' },
  { v: -2000, lbl: '−2 000 (Matu)' },
  { v: 0, lbl: '0' },
  { v: 2000, lbl: '+2 000 (Fin Matu)' },
  { v: 5000, lbl: '+5 000' },
];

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
}> = ({ gauge, isPrimaryCta = true }) => {
  const {
    state,
    currentEnclos,
    updateGaugeFuel,
    updateGaugeMode,
    updateStatCur,
    updateSer,
    updateXp,
    flipSerenityGauge,
    startTimer,
  } = useEnclosTimers();

  const uid = useId();
  const gs = currentEnclos.gauges[gauge.key];
  const drain = calcDrainMeta(gs.fuel, state.rates10s);
  const calc = computeGaugePointsNeeded(gauge.key, gs);
  const sim = simulatePoints(gs.fuel, calc.needed, gs.mode, state.rates10s);

  const fuelPct = clamp((gs.fuel / MAX_FUEL) * 100, 0, 100);
  const statCur = gs.statCur ?? 0;
  const serCur = gs.serCur ?? 0;
  const serTarget = gs.serTarget ?? 0;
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

  return (
    <article
      className="min-w-0 rounded-xl border border-white/10 bg-[#13151a] flex flex-col divide-y divide-white/10"
      aria-label={`Calculateur ${gauge.label}`}
    >
      {/* ===================================================================
          NIVEAU 1 — EN-TÊTE, MONITORING & LANCEMENT (toujours visible)
          =================================================================== */}
      <div className="px-4 py-3 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-white/10 bg-[#1a1d24] p-1">
            <DofusAssetIcon
              src={GAUGE_UI_ASSET_BY_KEY[gauge.key]}
              alt={gauge.label}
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
            <h3 className="text-base font-bold text-zinc-100 truncate">{gauge.label}</h3>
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
            Vide · 0/10s
          </span>
        )}
      </div>

      <div className="bg-[#0c0d10]/60 px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div
            className={`font-mono text-2xl leading-[1.1] font-bold tracking-tight tabular-nums ${
              calc.wrongDir || !sim.ok
                ? 'text-rose-400'
                : calc.needed === 0
                ? 'text-emerald-400'
                : 'text-zinc-100'
            }`}
          >
            {calc.wrongDir
              ? 'Mauvais sens'
              : calc.needed === 0
              ? 'Objectif atteint'
              : !sim.ok
              ? 'Carburant insuffisant'
              : fmtDuration(sim.totalSec)}
          </div>
          <div
            className={`font-mono text-sm font-bold tabular-nums ${
              calc.wrongDir || !sim.ok
                ? 'text-rose-300'
                : calc.needed === 0
                ? 'text-emerald-400'
                : 'text-zinc-200'
            }`}
          >
            {calc.wrongDir
              ? 'Inversez de jauge'
              : calc.needed === 0
              ? 'Prêt'
              : !sim.ok
              ? gs.fuel > 0
                ? `Panne après ${fmtDuration(sim.totalSec)}`
                : 'Jauge vide'
              : fmtEta(sim.totalSec)}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
          <div>
            <span className="text-zinc-400">
              {!sim.ok && !calc.wrongDir ? 'Manque : ' : 'Conso : '}
            </span>
            <strong className="font-mono tabular-nums text-rose-400">
              {calc.wrongDir
                ? '—'
                : calc.needed === 0
                ? '0 pts'
                : !sim.ok
                ? `${fmtNum(sim.shortage)} pts`
                : `−${fmtNum(sim.fuelUsed)} pts`}
            </strong>
          </div>
          <div>
            <span className="text-zinc-400">
              {gs.mode === 'maintained' && sim.ok && calc.needed > 0
                ? 'Mode : '
                : !sim.ok && !calc.wrongDir
                ? 'Gain avant panne : '
                : 'Reste jauge : '}
            </span>
            <strong className="font-mono tabular-nums text-emerald-400">
              {gs.mode === 'maintained' && sim.ok && calc.needed > 0 && drain.curTier
                ? `${drain.curTier.code} maintenu`
                : !sim.ok && !calc.wrongDir
                ? `+${fmtNum(sim.fuelUsed)} pts`
                : `${fmtNum(sim.fuelLeft)} pts`}
            </strong>
          </div>
        </div>

        {calc.wrongDir && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              Pour {fmtNum(serCur)} → {fmtNum(serTarget)}, utilisez la jauge{' '}
              {gauge.key === 'serPos' ? 'Perte de sérénité (−)' : 'Gain de sérénité (+)'}.
            </span>
            <button
              type="button"
              onClick={() => flipSerenityGauge(gauge.key)}
              className="rounded-md border border-rose-400/50 bg-[#1a1d24] px-2.5 py-1 text-xs font-bold text-rose-100 whitespace-nowrap transition hover:bg-rose-500/20"
            >
              Passer sur {gauge.key === 'serPos' ? 'Sérénité −' : 'Sérénité +'}
            </button>
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-0.5">
          <button
            type="button"
            disabled={calc.wrongDir || calc.needed === 0 || !sim.ok}
            onClick={() => startTimer(gauge.key, 'goal')}
            className={`flex-1 inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-3.5 py-1.5 text-sm font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f5b82e] disabled:cursor-not-allowed disabled:opacity-40 ${
              isPrimaryCta
                ? 'bg-[#f5b82e] text-[#0c0d10] hover:bg-[#fbbf24]'
                : 'border border-white/15 bg-[#1a1d24] text-zinc-100 hover:border-white/30 hover:bg-[#27272a]'
            }`}
          >
            <Play className={`h-4 w-4 fill-current ${isPrimaryCta ? '' : 'text-zinc-300'}`} />
            Lancer timer (Objectif)
          </button>

          <button
            type="button"
            disabled={!drain.curTier}
            onClick={() => startTimer(gauge.key, 'drop')}
            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 font-mono text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Bell className="h-3.5 w-3.5 text-zinc-400" />
            {drain.curTier
              ? `${gs.mode === 'maintained' ? 'Alerte' : 'Fin'} ${drain.curTier.code} (${fmtDuration(drain.dropSec)})`
              : 'Fin palier'}
          </button>
        </div>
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
                    Carburant
                  </label>
                  <NumericDraftInput
                    id={`${uid}-fuel`}
                    min={0}
                    max={MAX_FUEL}
                    step={100}
                    liveCommit
                    ariaLabel={`Carburant (${gauge.label})`}
                    value={gs.fuel}
                    onCommit={(val) => updateGaugeFuel(gauge.key, val)}
                    className="w-24 rounded border border-white/10 bg-[#0c0d10] px-2 py-1 text-right font-mono text-sm font-bold text-zinc-100 tabular-nums focus:border-[#f5b82e] focus:outline-none"
                  />
                  <span className="font-mono text-xs text-zinc-400">/ 200k</span>
                </div>

                <div
                  className="inline-flex rounded-md border border-white/10 bg-[#0c0d10] p-0.5"
                  role="group"
                  aria-label={`Mode de consommation ${gauge.label}`}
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
                    Naturelle
                  </button>
                  <button
                    type="button"
                    aria-pressed={gs.mode === 'maintained'}
                    title="Suppose que vous réapprovisionnez pour rester au palier actuel"
                    onClick={() => updateGaugeMode(gauge.key, 'maintained')}
                    className={`inline-flex min-h-7 items-center justify-center rounded px-2.5 py-1 text-xs font-semibold transition ${
                      gs.mode === 'maintained'
                        ? 'border border-white/25 bg-[#27272a] text-zinc-100'
                        : 'border border-transparent text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Maintenu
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
                    value={gs.fuel}
                    aria-label={`Niveau carburant ${gauge.label}`}
                    onChange={(e) => updateGaugeFuel(gauge.key, Number(e.target.value))}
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
                    const isMatch = gs.fuel === snap.value;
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
                        title={snap.title}
                        onClick={() => updateGaugeFuel(gauge.key, snap.value)}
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
                  <span>Vide dans {fmtDuration(drain.emptySec)}</span>
                ) : (
                  <span>Jauge vide</span>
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
                    Monture
                  </label>
                  <NumericDraftInput
                    id={`${uid}-stat`}
                    min={0}
                    max={MAX_STAT}
                    step={10}
                    liveCommit
                    ariaLabel={`État actuel monture ${gauge.label}`}
                    value={statCur}
                    onCommit={(val) => updateStatCur(gauge.key, val)}
                    className="w-24 rounded border border-white/10 bg-[#0c0d10] px-2 py-1 text-right font-mono text-sm font-bold text-zinc-100 tabular-nums focus:border-[#f5b82e] focus:outline-none"
                  />
                  <span className="font-mono text-xs text-zinc-400">/ 20 000</span>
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
                      aria-label={`Slider monture ${gauge.label}`}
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
                          title={snap.title}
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
                          {snap.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {gauge.type === 'ser' && (
              <div className="border-t border-white/10 pt-3 space-y-2.5">
                <div className="text-sm font-semibold text-zinc-300">Sérénité</div>

                {/* Barre 4 zones intégrée avec repères Actuelle / Cible */}
                <div className="relative flex h-6 overflow-hidden rounded border border-white/10 select-none">
                  <div className="w-[30%] border-r border-[#0c0d10] bg-yellow-300/15 flex items-center justify-center text-[0.625rem] sm:text-xs font-bold text-zinc-200 whitespace-nowrap">
                    Endu
                  </div>
                  <div className="w-[20%] border-r border-[#0c0d10] bg-sky-400/20 flex items-center justify-center text-[0.625rem] sm:text-xs font-bold text-zinc-100 whitespace-nowrap">
                    Endu+Matu
                  </div>
                  <div className="w-[20%] border-r border-[#0c0d10] bg-rose-400/20 flex items-center justify-center text-[0.625rem] sm:text-xs font-bold text-zinc-100 whitespace-nowrap">
                    Amour+Matu
                  </div>
                  <div className="w-[30%] bg-rose-500/15 flex items-center justify-center text-[0.625rem] sm:text-xs font-bold text-zinc-200 whitespace-nowrap">
                    Amour
                  </div>
                  <div
                    className="pointer-events-none absolute top-0 bottom-0 z-10 w-[2px] -translate-x-1/2"
                    style={{
                      left: `${((serCur + 5000) / 10000) * 100}%`,
                      backgroundColor: gauge.color,
                    }}
                    title="Sérénité actuelle"
                  />
                  <div
                    className="pointer-events-none absolute top-0 bottom-0 z-10 w-[2px] -translate-x-1/2 bg-white"
                    style={{ left: `${((serTarget + 5000) / 10000) * 100}%` }}
                    title="Sérénité cible"
                  />
                </div>

                {/* Ligne 1 : Actuelle */}
                <div className="flex items-center gap-2.5">
                  <label
                    htmlFor={`${uid}-sercur`}
                    className="w-16 shrink-0 text-xs text-zinc-400"
                  >
                    Actuelle
                  </label>
                  <input
                    type="range"
                    min={-5000}
                    max={5000}
                    step={10}
                    value={serCur}
                    aria-label={`Sérénité actuelle ${gauge.label}`}
                    onChange={(e) => updateSer(gauge.key, 'serCur', Number(e.target.value))}
                    className="dofus-slider flex-1"
                    style={sliderStyle(serCur, -5000, 5000, gauge.color)}
                  />
                  <NumericDraftInput
                    id={`${uid}-sercur`}
                    min={-5000}
                    max={5000}
                    step={10}
                    liveCommit
                    ariaLabel={`Sérénité actuelle ${gauge.label} (nombre)`}
                    value={serCur}
                    onCommit={(val) => updateSer(gauge.key, 'serCur', val)}
                    className="w-20 shrink-0 rounded border border-white/10 bg-[#0c0d10] px-2 py-1 text-right font-mono text-sm font-bold text-zinc-100 tabular-nums focus:border-[#f5b82e] focus:outline-none"
                  />
                </div>

                {/* Ligne 2 : Cible */}
                <div className="flex items-center gap-2.5">
                  <label
                    htmlFor={`${uid}-sertgt`}
                    className="w-16 shrink-0 text-xs text-zinc-300 font-semibold"
                  >
                    Cible
                  </label>
                  <input
                    type="range"
                    min={-5000}
                    max={5000}
                    step={10}
                    value={serTarget}
                    aria-label={`Sérénité cible ${gauge.label}`}
                    onChange={(e) => updateSer(gauge.key, 'serTarget', Number(e.target.value))}
                    className="dofus-slider flex-1"
                    style={sliderStyle(serTarget, -5000, 5000, '#e4e4e7')}
                  />
                  <NumericDraftInput
                    id={`${uid}-sertgt`}
                    min={-5000}
                    max={5000}
                    step={10}
                    liveCommit
                    ariaLabel={`Sérénité cible ${gauge.label} (nombre)`}
                    value={serTarget}
                    onCommit={(val) => updateSer(gauge.key, 'serTarget', val)}
                    className="w-20 shrink-0 rounded border border-white/20 bg-[#0c0d10] px-2 py-1 text-right font-mono text-sm font-bold text-zinc-100 tabular-nums focus:border-[#f5b82e] focus:outline-none"
                  />
                </div>

                {/* Presets cibles directement accessibles */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {SER_PRESETS.map((p) => {
                    const isMatch = serTarget === p.v;
                    return (
                      <button
                        key={p.v}
                        type="button"
                        onClick={() => updateSer(gauge.key, 'serTarget', p.v)}
                        className={`inline-flex min-h-7 min-w-7 items-center justify-center rounded border px-2.5 py-1 font-mono text-xs font-bold tabular-nums transition ${
                          isMatch
                            ? 'border-white/30 bg-[#27272a] text-zinc-100'
                            : 'border-white/10 bg-[#1a1d24] text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        {p.lbl}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {gauge.type === 'xp' && (
              <div className="border-t border-white/10 pt-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-zinc-300">Niveau &amp; XP</span>
                  <div className="font-mono text-xs text-zinc-400 tabular-nums">
                    ×2: <strong className="text-zinc-200">{fmtPct(xpRawChance)}</strong>
                    {' · '}
                    +Opti:{' '}
                    <strong
                      className={
                        xpOptiChance >= 100 ? 'text-emerald-400' : 'text-zinc-100'
                      }
                    >
                      {fmtPct(xpOptiChance)}
                    </strong>
                  </div>
                </div>

                {/* 1 ligne compacte pour Niv. actuel et Cible */}
                <div className="grid grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <label htmlFor={`${uid}-xplvl`} className="text-xs text-zinc-400">
                        Niv. actuel
                      </label>
                      <NumericDraftInput
                        id={`${uid}-xplvl`}
                        min={1}
                        max={199}
                        liveCommit
                        ariaLabel="Niveau actuel de la monture (nombre)"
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
                      aria-label="Niveau actuel de la monture"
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
                        Cible
                      </label>
                      <NumericDraftInput
                        id={`${uid}-xptgt`}
                        min={Math.min(200, xpLevel + 1)}
                        max={200}
                        liveCommit
                        ariaLabel="Niveau cible de la monture (nombre)"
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
                      aria-label="Niveau cible de la monture"
                      onChange={(e) => updateXp('xpTarget', Number(e.target.value))}
                      className="dofus-slider"
                      style={sliderStyle(xpTarget, Math.min(200, xpLevel + 1), 200, '#e4e4e7')}
                    />
                  </div>
                </div>

                <details className="group rounded border border-white/10 bg-[#0c0d10] p-2">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-1 py-0.5 text-xs select-none">
                    <span className="font-bold text-zinc-300 group-open:text-zinc-100">
                      Paliers XP &amp; rentabilité (cliquer = cible)
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs text-zinc-400 tabular-nums">
                      <span>Cible {xpTarget}</span>
                      <ChevronDown className="h-3.5 w-3.5 transition-transform duration-150 group-open:rotate-180" />
                    </span>
                  </summary>
                  <div className="mt-2 overflow-x-auto border-t border-white/10 pt-2">
                    <table className="w-full border-collapse text-xs tabular-nums">
                      <thead>
                        <tr className="border-b border-white/10 text-zinc-400">
                          <th className="py-1 px-1 text-left font-semibold">Palier</th>
                          <th className="py-1 px-1 text-right font-semibold">Durée / Heure</th>
                          <th className="py-1 px-1 text-right font-semibold">Gén. ×2 / +Opti</th>
                          <th className="hidden sm:table-cell py-1 px-1 text-right font-semibold">
                            Coût (+1 %)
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
                                  aria-label={`Définir le palier cible niveau ${lvl}`}
                                  className={`inline-flex items-center text-left hover:underline focus:underline focus:outline-none disabled:cursor-default disabled:no-underline ${
                                    isTgt ? 'font-bold text-white' : 'font-semibold text-zinc-200'
                                  }`}
                                >
                                  {lvl}
                                  {meta && (
                                    <span
                                      className={`ml-1 rounded border px-1 py-0.5 text-[0.6875rem] leading-none font-bold ${meta.cls}`}
                                    >
                                      {meta.tag}
                                    </span>
                                  )}
                                </button>
                              </td>
                              <td className="py-1 px-1 text-right font-mono whitespace-nowrap">
                                {rowSim.ok ? (
                                  <span>
                                    <strong className="text-zinc-100">
                                      {fmtDurationCompact(rowSim.totalSec)}
                                    </strong>
                                    <span className="text-zinc-400"> · </span>
                                    <span className="font-semibold text-zinc-300">
                                      {fmtEta(rowSim.totalSec, true)}
                                    </span>
                                  </span>
                                ) : (
                                  <span className="font-bold text-rose-400">Panne</span>
                                )}
                              </td>
                              <td className="py-1 px-1 text-right font-mono whitespace-nowrap">
                                <span
                                  className={
                                    cRaw >= 80 ? 'font-bold text-zinc-100' : 'text-zinc-300'
                                  }
                                >
                                  {fmtPct(cRaw)}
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
                                  {fmtPct(cOpti)}
                                </span>
                              </td>
                              <td className="hidden sm:table-cell py-1 px-1 text-right font-mono whitespace-nowrap">
                                <span className="text-zinc-400">+{fmtCompactXp(req)}</span>
                                <span className="text-zinc-400"> · </span>
                                <span className={costCls}>{fmtCompactXp(xpPerOnePct)}</span>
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
