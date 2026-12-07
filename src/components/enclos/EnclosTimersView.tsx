import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  Pencil,
  Play,
  VolumeX,
  X,
} from 'lucide-react';
import {
  EnclosTimerItem,
  GAUGE_DEFS,
  GAUGE_MAP,
  GaugeKey,
  MAX_FUEL,
  TIERS,
  calcDrainMeta,
  ceilTo10s,
  computeGaugePointsNeeded,
  computeSerenityPlan,
  fmtDuration,
  fmtDurationCompact,
  fmtDurationExact,
  formatTimerLiveStatus,
  getTierForFuel,
  simulatePoints,
  sortGaugeKeys,
} from '../../engine/enclosTimers';
import { useEnclosTimers } from '../../store/useEnclosTimersStore';
import { ConfirmActionButton } from '../common/ConfirmActionButton';
import { DofusAssetIcon } from '../common/DofusAssetIcon';
import { EnclosGaugeCard, GaugeIcon, SERENITY_MOOD_ASSETS } from './EnclosGaugeCard';
import { EnclosRenameModal } from './EnclosModals';

const MASS_PRESETS = [
  { id: 'set_80000', mode: 'set' as const, value: 80000, label: 'Extrait (80k)' },
  { id: 'set_140000', mode: 'set' as const, value: 140000, label: 'Philtre (140k)' },
  { id: 'set_180000', mode: 'set' as const, value: 180000, label: 'Potion (180k)' },
  { id: 'set_200000', mode: 'set' as const, value: 200000, label: 'Élixir (200k)' },
  { id: 'add_10000', mode: 'add' as const, value: 10000, label: '+10k Gigantesque' },
];

const COMBOS: [GaugeKey, GaugeKey, string][] = [
  ['endu', 'matu', 'Endu + Matu'],
  ['amour', 'matu', 'Amour + Matu'],
  ['endu', 'xp', 'Endu + XP'],
  ['amour', 'xp', 'Amour + XP'],
  ['serNeg', 'xp', 'Sér− + XP'],
  ['serPos', 'xp', 'Sér+ + XP'],
];

interface TimerDisplayEntry {
  headline: EnclosTimerItem;
  rest: EnclosTimerItem[];
  batchKey: string;
}

function groupTimersForRail(timers: EnclosTimerItem[]): TimerDisplayEntry[] {
  const sorted = [...timers].sort((a, b) => a.endAt - b.endAt);
  const batches = new Map<string, EnclosTimerItem[]>();
  const entries: TimerDisplayEntry[] = [];

  for (const t of sorted) {
    if (t.batchId && (t.waveCount ?? 1) > 1) {
      const list = batches.get(t.batchId);
      if (list) {
        list.push(t);
      } else {
        const arr = [t];
        batches.set(t.batchId, arr);
        entries.push({ headline: t, rest: [], batchKey: t.batchId });
      }
    } else {
      entries.push({ headline: t, rest: [], batchKey: t.id });
    }
  }

  return entries.map((entry) => {
    const group = batches.get(entry.batchKey);
    if (!group || group.length <= 1) return entry;
    const headline = group.find((w) => w.done) ?? group[0];
    const rest = group.filter((w) => w.id !== headline.id);
    return { headline, rest, batchKey: entry.batchKey };
  });
}

export const EnclosTimersView: React.FC = () => {
  const {
    state,
    currentEnclos,
    nowMs,
    activeTimerCount,
    doneTimerCount,
    isAlarmRinging,
    selectEnclos,
    toggleGauge,
    applyCombo,
    setMassScope,
    applyMassFuel,
    startBothActiveGoalTimers,
    deleteTimer,
    clearDoneTimers,
    stopAlarmSound,
  } = useEnclosTimers();

  const [massPresetId, setMassPresetId] = useState('set_140000');
  const [batchOpen, setBatchOpen] = useState(false);
  const [renameIdx, setRenameIdx] = useState<number | null>(null);
  const [expandedBatches, setExpandedBatches] = useState<Record<string, boolean>>({});
  const batchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!batchOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (batchRef.current && !batchRef.current.contains(e.target as Node)) {
        setBatchOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBatchOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [batchOpen]);

  const selectedPreset =
    MASS_PRESETS.find((p) => p.id === massPresetId) ?? MASS_PRESETS[1];

  const totalDrainSec = calcDrainMeta(MAX_FUEL, state.rates10s).emptySec;

  const launchableTimerCount = sortGaugeKeys(currentEnclos.active).reduce((sum, key) => {
    const g = GAUGE_MAP[key];
    const gs = currentEnclos.gauges[key];
    if (g.type === 'ser') {
      const plan = computeSerenityPlan(key, gs, state.rates10s, state.serSafetyMargin);
      if (plan.wrongDir || plan.straddleWrongSide || plan.hasInZoneMounts || !plan.allOk) return sum;
      return sum + plan.waves.length;
    }
    const calc = computeGaugePointsNeeded(key, gs);
    if (calc.wrongDir || calc.needed <= 0) return sum;
    const sim = simulatePoints(gs.fuel, calc.needed, gs.mode, state.rates10s);
    return sim.ok && sim.totalSec > 0 ? sum + 1 : sum;
  }, 0);

  return (
    <div className="space-y-4">
      {/* =====================================================================
          NIVEAU 1 — RAIL DES 6 ENCLOS & TIMERS EN DIRECT
          ===================================================================== */}
      <section
        className="rounded-xl border border-white/10 bg-[#13151a] p-4 space-y-3"
        aria-label="Enclos 1 à 6 et timers en cours"
      >
        <div className="relative flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <Clock className="h-4 w-4 text-zinc-400" />
            <h1 className="text-base font-bold text-zinc-100">
              Enclos &amp; Timers
            </h1>
            <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-bold text-zinc-200 tabular-nums">
              {doneTimerCount > 0
                ? `${activeTimerCount} actif${activeTimerCount > 1 ? 's' : ''} · ${doneTimerCount} fini${doneTimerCount > 1 ? 's' : ''}`
                : `${activeTimerCount} actif${activeTimerCount > 1 ? 's' : ''}`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAlarmRinging && (
              <button
                type="button"
                onClick={stopAlarmSound}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-rose-400 bg-rose-500/25 px-3 py-1.5 text-sm font-bold text-rose-100 transition hover:bg-rose-500/35"
              >
                <VolumeX className="h-4 w-4" />
                Couper le son
              </button>
            )}

            <button
              type="button"
              disabled={doneTimerCount === 0}
              onClick={clearDoneTimers}
              className="min-h-8 rounded-md border border-white/10 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-200 transition hover:border-white/25 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Effacer terminés
            </button>

            {/* NIVEAU 3 — POPOVER « TOUS LES ENCLOS » (replié par défaut) */}
            <div ref={batchRef} className="sm:relative">
              <button
                type="button"
                aria-expanded={batchOpen}
                aria-haspopup="dialog"
                onClick={() => setBatchOpen((prev) => !prev)}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-semibold transition ${
                  batchOpen
                    ? 'border-white/30 bg-[#27272a] text-zinc-100'
                    : 'border-white/10 bg-[#1a1d24] text-zinc-200 hover:border-white/25 hover:text-white'
                }`}
              >
                <span>Tous les enclos</span>
                <ChevronDown
                  className={`h-4 w-4 text-zinc-400 transition-transform duration-150 ${
                    batchOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {batchOpen && (
                <div
                  role="dialog"
                  aria-label="Remplissage global des 6 enclos"
                  className="absolute left-0 right-0 sm:left-auto sm:right-0 top-full z-30 mt-1.5 w-full sm:w-80 rounded-lg border border-white/15 bg-[#13151a] p-3 shadow-2xl space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                    <span className="text-xs font-bold text-zinc-100">
                      Remplir les 6 enclos
                    </span>
                    <button
                      type="button"
                      onClick={() => setBatchOpen(false)}
                      aria-label="Fermer le panneau batch"
                      className="inline-flex h-6 w-6 items-center justify-center rounded text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div
                    className="grid grid-cols-2 rounded-md border border-white/10 bg-[#0c0d10] p-0.5"
                    role="group"
                    aria-label="Portée du remplissage global"
                  >
                    <button
                      type="button"
                      aria-pressed={state.massScope === 'active'}
                      onClick={() => setMassScope('active')}
                      className={`rounded px-2 py-1 text-xs font-semibold transition ${
                        state.massScope === 'active'
                          ? 'border border-white/25 bg-[#27272a] text-zinc-100'
                          : 'border border-transparent text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      Jauges actives
                    </button>
                    <button
                      type="button"
                      aria-pressed={state.massScope === 'all'}
                      onClick={() => setMassScope('all')}
                      className={`rounded px-2 py-1 text-xs font-semibold transition ${
                        state.massScope === 'all'
                          ? 'border border-white/25 bg-[#27272a] text-zinc-100'
                          : 'border border-transparent text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      Toutes (36)
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={massPresetId}
                      aria-label="Palier carburant à appliquer aux 6 enclos"
                      onChange={(e) => setMassPresetId(e.target.value)}
                      className="min-w-0 flex-1 rounded-md border border-white/10 bg-[#0c0d10] px-2.5 py-1.5 text-xs font-semibold text-zinc-100 focus:border-[#f5b82e] focus:outline-none"
                    >
                      {MASS_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>

                    {state.massScope === 'all' ? (
                      <ConfirmActionButton
                        label="Appliquer"
                        confirmLabel="Confirmer (36)"
                        tone="neutral"
                        title="Appliquer ce palier aux 36 jauges des 6 enclos"
                        onConfirm={() => {
                          applyMassFuel(selectedPreset.mode, selectedPreset.value);
                          setBatchOpen(false);
                        }}
                        className="inline-flex items-center justify-center rounded-md border border-white/20 bg-[#1a1d24] px-3 py-1.5 text-xs font-bold text-zinc-100 transition hover:border-white/35 hover:bg-[#27272a] whitespace-nowrap"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          applyMassFuel(selectedPreset.mode, selectedPreset.value);
                          setBatchOpen(false);
                        }}
                        title="Appliquer ce palier aux jauges actives des 6 enclos"
                        className="inline-flex items-center justify-center rounded-md border border-white/20 bg-[#1a1d24] px-3 py-1.5 text-xs font-bold text-zinc-100 transition hover:border-white/35 hover:bg-[#27272a] whitespace-nowrap"
                      >
                        Appliquer
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Rail des 6 enclos : grid-cols-2 md:grid-cols-3 xl:grid-cols-6 */}
        <div
          role="region"
          aria-label="Enclos 1 à 6"
          className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 items-start"
        >
          {state.enclos.map((enc, idx) => {
            const isSelected = idx === state.selectedEnclos;
            const encTimers = state.timers
              .filter((t) => t.enclosId === idx)
              .sort((a, b) => a.endAt - b.endAt);

            return (
              <div
                key={enc.id}
                onClick={() => selectEnclos(idx)}
                className={`group min-w-0 rounded-lg border p-2.5 space-y-2 transition ${
                  isSelected
                    ? 'cursor-default border-white/30 bg-[#27272a]'
                    : 'cursor-pointer border-white/10 bg-[#0c0d10] hover:border-white/25'
                }`}
              >
                <div className="flex items-start justify-between gap-1 border-b border-white/10 pb-2">
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={(e) => {
                      e.stopPropagation();
                      selectEnclos(idx);
                    }}
                    title={`Sélectionner ${enc.name}`}
                    className={`flex min-w-0 flex-1 flex-col gap-1 text-left ${
                      isSelected ? 'cursor-default' : 'cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-xs font-bold tabular-nums ${
                          isSelected
                            ? 'bg-zinc-100 text-[#0c0d10]'
                            : 'bg-[#1a1d24] text-zinc-300 group-hover:text-white'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span
                        className={`text-sm font-bold leading-snug break-words ${
                          isSelected
                            ? 'text-white'
                            : 'text-zinc-200 group-hover:text-white'
                        }`}
                      >
                        {enc.name}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 pl-6">
                      <span className="flex items-center gap-1">
                        {sortGaugeKeys(enc.active).map((k) => (
                          <span
                            key={k}
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: GAUGE_MAP[k].color }}
                            title={GAUGE_MAP[k].label}
                          >
                            <span className="sr-only">{GAUGE_MAP[k].label}</span>
                          </span>
                        ))}
                      </span>
                      {encTimers.length > 0 && (
                        <span className="font-mono text-xs text-zinc-300 tabular-nums">
                          {`${encTimers.length} timer${encTimers.length > 1 ? 's' : ''}`}
                        </span>
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenameIdx(idx);
                    }}
                    aria-label={`Renommer ${enc.name}`}
                    title={`Renommer ${enc.name}`}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>

                {encTimers.length === 0 ? (
                  <div className="rounded border border-dashed border-white/10 py-1.5 px-2 text-center text-xs text-zinc-400 select-none">
                    Aucun timer
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {groupTimersForRail(encTimers).map(({ headline: t, rest, batchKey }) => {
                      const remSec = Math.max(0, (t.endAt - nowMs) / 1000);
                      const totalMs = Math.max(1000, t.endAt - t.startAt);
                      const pct = Math.max(
                        0,
                        Math.min(100, ((nowMs - t.startAt) / totalMs) * 100)
                      );
                      const endDate = new Date(t.endAt);
                      const endStr = `${String(endDate.getHours()).padStart(2, '0')}:${String(
                        endDate.getMinutes()
                      ).padStart(2, '0')}`;
                      const liveText = formatTimerLiveStatus(t, nowMs);
                      const isExpanded = Boolean(expandedBatches[batchKey]);

                      return (
                        <div
                          key={batchKey}
                          className={`rounded border px-2.5 py-2 space-y-1 ${
                            t.done
                              ? 'border-emerald-400/60 bg-emerald-500/12'
                              : 'border-white/10 bg-[#13151a]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: t.color }}
                              />
                              <span className="truncate text-xs font-bold text-zinc-100">
                                {t.shortLabel || t.label}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {rest.length > 0 && (
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  title={`${isExpanded ? 'Masquer' : 'Afficher'} les ${rest.length} autre${rest.length > 1 ? 's' : ''} vague${rest.length > 1 ? 's' : ''}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setExpandedBatches((prev) => ({
                                      ...prev,
                                      [batchKey]: !prev[batchKey],
                                    }));
                                  }}
                                  className={`inline-flex h-6 min-w-6 items-center justify-center rounded border px-1.5 font-mono text-[0.6875rem] font-bold tabular-nums transition ${
                                    isExpanded
                                      ? 'border-white/30 bg-[#27272a] text-zinc-100'
                                      : 'border-white/15 bg-[#1a1d24] text-zinc-300 hover:border-white/30 hover:text-white'
                                  }`}
                                >
                                  +{rest.length}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deleteTimer(t.id);
                                }}
                                aria-label={`Supprimer le timer ${t.shortLabel}`}
                                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="flex items-baseline justify-between gap-1.5 text-xs tabular-nums">
                            <span
                              className={`min-w-0 flex-1 inline-flex items-center gap-1 ${
                                t.done && t.actionText
                                  ? 'font-medium text-emerald-200 leading-snug'
                                  : 'truncate text-zinc-300'
                              }`}
                              title={liveText}
                            >
                              {t.done && t.mood && (
                                <DofusAssetIcon
                                  src={SERENITY_MOOD_ASSETS[t.mood].src}
                                  alt={SERENITY_MOOD_ASSETS[t.mood].alt}
                                  size={13}
                                  className="h-3.5 w-3.5 shrink-0"
                                />
                              )}
                              <span className={t.done && t.actionText ? '' : 'truncate'}>
                                {liveText}
                              </span>
                            </span>
                            <strong
                              className={`shrink-0 font-mono tabular-nums whitespace-nowrap ${
                                t.done ? 'text-emerald-300' : 'text-zinc-100'
                              }`}
                            >
                              {t.done ? 'TERMINÉ' : fmtDuration(remSec)}
                            </strong>
                          </div>

                          <div className="h-1.5 overflow-hidden rounded-full bg-zinc-800">
                            <div
                              className="h-full rounded-full transition-[width] duration-300"
                              style={{
                                width: `${pct.toFixed(1)}%`,
                                backgroundColor: t.done ? '#34d399' : t.color,
                              }}
                            />
                          </div>

                          <div className="flex items-center justify-between font-mono text-xs text-zinc-400 tabular-nums">
                            <span>Fin {endStr}</span>
                            <span>{Math.round(pct)} %</span>
                          </div>

                          {isExpanded && rest.length > 0 && (
                            <div className="mt-1.5 space-y-1 border-t border-white/10 pt-1.5">
                              {rest.map((w) => {
                                const wRemSec = Math.max(0, (w.endAt - nowMs) / 1000);
                                const wEnd = new Date(w.endAt);
                                const wEndStr = `${String(wEnd.getHours()).padStart(2, '0')}:${String(
                                  wEnd.getMinutes()
                                ).padStart(2, '0')}`;
                                return (
                                  <div
                                    key={w.id}
                                    className="flex items-start justify-between gap-1.5 rounded bg-[#0c0d10]/70 px-1.5 py-1 text-[0.6875rem]"
                                  >
                                    <div className="min-w-0 flex-1 space-y-0.5">
                                      <div className="flex items-center justify-between gap-1.5 font-mono tabular-nums whitespace-nowrap">
                                        <span className="font-bold text-zinc-200">
                                          Vague {w.waveIndex}/{w.waveCount}
                                        </span>
                                        <span className="text-zinc-300">
                                          {w.done ? 'TERMINÉ' : `${fmtDurationCompact(wRemSec)}`}
                                        </span>
                                      </div>
                                      <div className="inline-flex items-center gap-1 text-zinc-400 leading-tight">
                                        {w.mood && (
                                          <DofusAssetIcon
                                            src={SERENITY_MOOD_ASSETS[w.mood].src}
                                            alt={SERENITY_MOOD_ASSETS[w.mood].alt}
                                            size={12}
                                            className="h-3 w-3 shrink-0"
                                          />
                                        )}
                                        <span>
                                          {w.actionText
                                            ? `${w.actionText}${w.done ? '' : ` · ${wEndStr}`}`
                                            : `Fin ${wEndStr}`}
                                        </span>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        deleteTimer(w.id);
                                      }}
                                      aria-label={`Supprimer ${w.shortLabel}`}
                                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300"
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* =====================================================================
          NIVEAU 1 & 2 — SÉLECTEUR COMPACT (GAUCHE) + CARTES ACTIVES (DROITE)
          ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-[22rem_minmax(0,1fr)] gap-4 items-start">
        <aside className="rounded-xl border border-white/10 bg-[#13151a] p-4 space-y-3.5">
          <h2 className="text-base font-bold text-zinc-100 truncate">
            {currentEnclos.name}
          </h2>

          {/* 6 combos rapides en grille 2x3 compacte */}
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Combos rapides">
            {COMBOS.map(([k1, k2, lbl]) => {
              const isMatch =
                currentEnclos.active.length === 2 &&
                currentEnclos.active.includes(k1) &&
                currentEnclos.active.includes(k2);
              const k1Color = k1 === 'serNeg' ? '#f0abfc' : GAUGE_MAP[k1].color;
              const k2Color = k2 === 'serNeg' ? '#f0abfc' : GAUGE_MAP[k2].color;
              return (
                <button
                  key={lbl}
                  type="button"
                  aria-pressed={isMatch}
                  onClick={() => applyCombo([k1, k2])}
                  className={`inline-flex min-h-8 items-center justify-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition ${
                    isMatch
                      ? 'border-white/30 bg-[#27272a] text-zinc-100'
                      : 'border-white/10 bg-[#0c0d10] text-zinc-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <span style={{ color: k1Color }}>
                    <GaugeIcon gaugeKey={k1} className="h-3.5 w-3.5 shrink-0" />
                  </span>
                  <span style={{ color: k2Color }}>
                    <GaugeIcon gaugeKey={k2} className="h-3.5 w-3.5 shrink-0" />
                  </span>
                  <span className="truncate">{lbl}</span>
                </button>
              );
            })}
          </div>

          {/* Sélecteur des 6 jauges compact */}
          <div>
            <div className="grid grid-cols-6 gap-1.5">
              {GAUGE_DEFS.map((g) => {
                const gs = currentEnclos.gauges[g.key];
                const isAct = currentEnclos.active.includes(g.key);
                const t = getTierForFuel(gs.fuel);
                const labelColor = g.key === 'serNeg' ? '#f0abfc' : g.color;
                return (
                  <button
                    key={g.key}
                    type="button"
                    aria-pressed={isAct}
                    title={`${g.label} — Cliquer pour activer/désactiver`}
                    onClick={() => toggleGauge(g.key)}
                    className={`flex flex-col items-center gap-1 rounded-md border py-2 px-1 transition ${
                      isAct
                        ? 'border-white/30 bg-[#27272a]'
                        : 'border-white/10 bg-[#0c0d10] hover:border-white/25'
                    }`}
                  >
                    <div className="relative h-20 w-3 overflow-hidden rounded-full border border-white/15 bg-[#090a0d]">
                      <div
                        className="pointer-events-none absolute inset-x-0 z-10 h-[1px] bg-white/25"
                        style={{ bottom: '40%' }}
                      />
                      <div
                        className="pointer-events-none absolute inset-x-0 z-10 h-[1px] bg-white/25"
                        style={{ bottom: '70%' }}
                      />
                      <div
                        className="pointer-events-none absolute inset-x-0 z-10 h-[1px] bg-white/25"
                        style={{ bottom: '90%' }}
                      />
                      <div
                        className="absolute inset-x-0 bottom-0 rounded-full transition-[height] duration-150"
                        style={{
                          height: `${(gs.fuel / MAX_FUEL) * 100}%`,
                          backgroundColor: g.color,
                        }}
                      />
                    </div>
                    <span
                      className="text-xs font-bold leading-none"
                      style={{ color: labelColor }}
                    >
                      {g.short}
                    </span>
                    <span className="font-mono text-xs font-bold text-zinc-200 tabular-nums">
                      {Math.round(gs.fuel / 1000)}k
                    </span>
                    <span
                      className="font-mono text-xs font-bold"
                      style={{ color: t ? t.color : '#fb7185' }}
                    >
                      {t ? t.code : 'Vide'}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-1 grid grid-cols-6 gap-1.5" aria-hidden="true">
              <div className="col-span-2 flex items-center justify-center gap-1 text-xs font-semibold text-zinc-400">
                <span className="h-2 flex-1 rounded-bl border-b border-l border-fuchsia-400/50" />
                <span>Liées</span>
                <span className="h-2 flex-1 rounded-br border-b border-r border-fuchsia-400/50" />
              </div>
            </div>
          </div>

          {/* CTA secondaire global à gauche (les cartes portent les boutons ambre principaux) */}
          <button
            type="button"
            disabled={currentEnclos.active.length === 0 || launchableTimerCount === 0}
            onClick={startBothActiveGoalTimers}
            className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3.5 py-2 text-sm font-bold text-zinc-100 transition hover:border-white/30 hover:bg-[#27272a] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Play className="h-4 w-4 fill-current text-zinc-300" />
            {launchableTimerCount > 0
              ? `Lancer ${launchableTimerCount > 1 ? `les ${launchableTimerCount} timers` : 'le timer actif'}`
              : `Lancer les ${currentEnclos.active.length} timer${currentEnclos.active.length > 1 ? 's' : ''} actif${currentEnclos.active.length > 1 ? 's' : ''}`}
          </button>
        </aside>

        {/* Zone droite : 2 cartes actives ajustées à leur contenu */}
        <section
          className="min-w-0 grid grid-cols-1 lg:grid-cols-2 items-start gap-4"
          aria-label="Calculateurs des jauges activées"
        >
          {currentEnclos.active.length === 0 ? (
            <div className="col-span-full rounded-xl border border-dashed border-white/15 bg-[#13151a] p-10 text-center text-sm text-zinc-400">
              Aucune jauge activée sur cet enclos. Sélectionnez 1 ou 2 jauges ou un combo à gauche.
            </div>
          ) : (
            sortGaugeKeys(currentEnclos.active).map((key) => (
              <EnclosGaugeCard
                key={key}
                gauge={GAUGE_MAP[key]}
                isPrimaryCta={currentEnclos.active.length === 1}
              />
            ))
          )}
        </section>
      </div>

      {/* =====================================================================
          NIVEAU 3 — VIDANGE (200k max, replié par défaut)
          ===================================================================== */}
      <details className="rounded-xl border border-white/10 bg-[#13151a] px-4 py-2.5 group">
        <summary className="flex flex-wrap min-h-8 cursor-pointer list-none items-center justify-between gap-2 text-sm font-bold text-zinc-300 transition hover:text-zinc-100 group-open:text-zinc-100 select-none">
          <span className="inline-flex items-center gap-2">
            <Clock className="h-4 w-4 text-zinc-400" />
            <span>Paliers &amp; Vidange (200k max)</span>
          </span>
          <span className="inline-flex items-center gap-2 font-mono text-xs font-normal text-zinc-400 tabular-nums">
            <span>
              Vidange {fmtDurationExact(totalDrainSec)} · {state.rates10s.join('/')} /10s
            </span>
            <ChevronDown className="h-4 w-4 transition-transform duration-150 group-open:rotate-180" />
          </span>
        </summary>

        <div className="mt-3 space-y-2.5 border-t border-white/10 pt-3">
          <div className="rounded-md border border-white/10 bg-[#0c0d10] p-3.5 text-sm tabular-nums space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-400 font-semibold border-b border-white/10 pb-1.5">
              <span>Palier (200k max)</span>
              <span>Durée de vidange</span>
            </div>
            {TIERS.slice()
              .reverse()
              .map((t) => {
                const sec = ceilTo10s((t.max - t.min) / (state.rates10s[t.idx] / 10));
                return (
                  <div key={t.code} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-semibold text-zinc-200">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: t.color }}
                        aria-hidden="true"
                      />
                      <span>
                        {t.code} {t.name}
                      </span>
                      <span className="font-mono text-xs text-zinc-400 font-normal">
                        ({state.rates10s[t.idx]}/10s)
                      </span>
                    </span>
                    <span className="font-mono text-zinc-200">{fmtDurationExact(sec)}</span>
                  </div>
                );
              })}
            <div className="flex items-center justify-between border-t border-white/10 pt-2 text-zinc-300">
              <span>Total 200k → 0</span>
              <strong className="font-mono text-zinc-100">
                {fmtDurationExact(totalDrainSec)}
              </strong>
            </div>
          </div>

          <p className="text-xs text-zinc-400">
            Alarme et notifications sont disponibles dans{' '}
            <strong className="font-semibold text-zinc-200">Réglages → Enclos &amp; Timers</strong>.
            Raccourcis : <code className="font-mono text-zinc-200">1–6</code> pour changer d&apos;enclos ·{' '}
            <code className="font-mono text-zinc-200">Ctrl+Z</code> pour annuler.
          </p>
        </div>
      </details>

      <EnclosRenameModal enclosIdx={renameIdx} onClose={() => setRenameIdx(null)} />
    </div>
  );
};
