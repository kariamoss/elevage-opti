import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Check,
  Search,
  Trash2,
  ArrowRight,
  AlertTriangle,
  X,
} from 'lucide-react';
import { SPECIES_REGISTRY } from '../../data';
import {
  MaleFallbackMode,
  UnifiedImportResult,
  buildUniversalOcrPrompt,
  parseStableImportJson,
} from '../../engine/importExport';
import {
  GUIDE_CHAPTER_META,
  captureKey,
  useBreedingStore,
} from '../../store/useBreedingStore';
import { CaptureUrgency, FertilityStatus, SpeciesId } from '../../types/breeding';
import { MountBadge } from '../common/MountBadge';
import { ConfirmActionButton } from '../common/ConfirmActionButton';
import { DofusAssetIcon } from '../common/DofusAssetIcon';
import { CaptureTravelCommand } from '../common/CaptureTravelCommand';
import { createMountSearchMatcher } from '../../utils/search';
import { NumericDraftInput } from '../common/NumericDraftInput';
import { SexIcon } from '../common/SexIcon';
import {
  mergeCaptureSessionSuggestions,
  stabilizeCaptureSuggestionsOrder,
} from '../../utils/captureSuggestions';

export const URGENCY_BADGE_CONFIG: Record<
  CaptureUrgency,
  {
    className: string;
    dotClassName?: string;
    formatLabel: (immediateCount: number) => string;
  }
> = {
  immediate: {
    className:
      'inline-flex items-center gap-1.5 rounded border border-amber-400/35 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-semibold text-amber-200 tabular-nums',
    dotClassName: 'h-1.5 w-1.5 shrink-0 rounded-full bg-[#f5b82e]',
    formatLabel: (count) => `Urgent · +${count}`,
  },
  pipeline: {
    className:
      'inline-flex items-center rounded border border-white/25 bg-[#27272a] px-2 py-0.5 font-mono text-xs font-semibold text-zinc-100 tabular-nums',
    formatLabel: (count) => `Relais G2+ · +${count}`,
  },
  longterm: {
    className:
      'inline-flex items-center rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-medium text-zinc-400',
    formatLabel: () => 'À terme',
  },
};

interface StablePhaseProps {
  onReplayTutorial?: () => void;
  suppressImportGlow?: boolean;
  suppressQuickStart?: boolean;
  glowCapturesInTour?: boolean;
}

const ONBOARDING_DISMISS_KEY = 'dofus_elevage_onboarding_dismissed';

export const StablePhase: React.FC<StablePhaseProps> = ({
  onReplayTutorial,
  suppressImportGlow = false,
  suppressQuickStart = false,
  glowCapturesInTour = false,
}) => {
  const {
    state,
    computedPlan,
    stableSubTab,
    setStableSubTab,
    updateStockCount,
    adjustStockDelta,
    clearNodeStock,
    applyUnifiedImport,
    addCapturedG1,
    resetCaptureSession,
    setActiveTab,
    recalculateMatingWave,
    notifyToast,
    resumeGuide,
    dismissGuideProgress,
  } = useBreedingStore();

  const sp = state.activeSpecies;
  const meta = SPECIES_REGISTRY[sp];
  const stock = state.stocks[sp];
  const ach = state.achievements[sp];
  const speciesSettings = state.settings[sp];
  const captureSession = state.captureSessions[sp];
  const scopeKey = `${sp}|${speciesSettings.targetNodeId ?? ''}|${speciesSettings.targetGeneration ?? ''}`;

  const statusView: FertilityStatus =
    stableSubTab === 'captures' ? 'fecond' : stableSubTab;
  const [search, setSearch] = useState('');
  const [genFilter, setGenFilter] = useState<number | 'all'>('all');
  const [showEmpty, setShowEmpty] = useState(false);

  const anchoredCaptureKeysRef = useRef<string[] | undefined>(undefined);
  const lastScopeKeyRef = useRef(scopeKey);
  const wasSessionActiveRef = useRef(Boolean(captureSession));

  if (lastScopeKeyRef.current !== scopeKey) {
    anchoredCaptureKeysRef.current = undefined;
    lastScopeKeyRef.current = scopeKey;
  }

  if (wasSessionActiveRef.current && !captureSession) {
    anchoredCaptureKeysRef.current = undefined;
  }
  wasSessionActiveRef.current = Boolean(captureSession);

  // Unified Import panel state
  const [importOpen, setImportOpen] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(ONBOARDING_DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [legacyDefaultStatus, setLegacyDefaultStatus] = useState<FertilityStatus>('fecond');
  const [maleFallbackMode, setMaleFallbackMode] = useState<MaleFallbackMode>('smart');
  const [jsonInput, setJsonInput] = useState('');
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [pendingOverwrite, setPendingOverwrite] = useState<{
    result: UnifiedImportResult;
    existingCount: number;
    incomingCount: number;
  } | null>(null);
  const [importFeedback, setImportFeedback] = useState<{
    type: 'success' | 'error';
    msg: string;
    warnings?: string[];
  } | null>(null);

  const totalsByStatus = useMemo(() => {
    const res = {
      fecond: { M: 0, F: 0, lines: 0 },
      fertile: { M: 0, F: 0, lines: 0 },
      sterile: { M: 0, F: 0, lines: 0 },
    };
    for (const node of meta.nodes) {
      const sc = stock[node.id];
      if (!sc) continue;
      for (const st of ['fecond', 'fertile', 'sterile'] as FertilityStatus[]) {
        const sum = sc[st].M + sc[st].F;
        if (sum > 0) {
          res[st].M += sc[st].M;
          res[st].F += sc[st].F;
          res[st].lines += 1;
        }
      }
    }
    return res;
  }, [meta.nodes, stock]);

  const filteredNodes = useMemo(() => {
    const q = search.trim();
    const matchNode = q ? createMountSearchMatcher(q) : null;
    return meta.nodes.filter((node) => {
      if (genFilter !== 'all' && node.generation !== genFilter) return false;
      if (matchNode && !matchNode(node)) return false;
      const sc = stock[node.id]?.[statusView];
      const count = (sc?.M ?? 0) + (sc?.F ?? 0);
      if (!showEmpty && !q && genFilter === 'all' && count === 0) {
        if (totalsByStatus[statusView].lines === 0 && node.generation === 1) {
          return true;
        }
        return false;
      }
      return true;
    });
  }, [meta.nodes, genFilter, search, stock, statusView, showEmpty, totalsByStatus]);

  const effectiveCaptureSuggestions = useMemo(
    () =>
      mergeCaptureSessionSuggestions(
        computedPlan.captureSuggestions,
        captureSession
      ),
    [captureSession, computedPlan.captureSuggestions]
  );

  const stabilizedCaptures = useMemo(
    () =>
      stabilizeCaptureSuggestionsOrder(
        effectiveCaptureSuggestions,
        anchoredCaptureKeysRef.current
      ),
    [effectiveCaptureSuggestions, scopeKey]
  );

  useEffect(() => {
    anchoredCaptureKeysRef.current = stabilizedCaptures.nextAnchoredKeys;
  }, [stabilizedCaptures]);

  const orderedCaptureSuggestions = stabilizedCaptures.orderedSuggestions;

  const totalImmediateCaptures = computedPlan.captureSuggestions.reduce(
    (s, c) => s + c.immediateCount,
    0
  );
  const totalTheoreticalCaptures = computedPlan.captureSuggestions.reduce(
    (s, c) => s + c.recommendedCount,
    0
  );

  const sessionStats = useMemo(() => {
    if (!captureSession) return null;
    const entries = Object.values(captureSession.targets);
    const totalTarget = entries.reduce((s, t) => s + t.target, 0);
    const remaining = entries.reduce(
      (s, t) => s + Math.max(0, t.target - t.done),
      0
    );
    return {
      totalTarget,
      remaining,
      done: totalTarget - remaining,
    };
  }, [captureSession]);

  const capturesRemainingBadge = sessionStats
    ? sessionStats.remaining
    : totalImmediateCaptures;

  const usefulFertileCount = useMemo(() => {
    let total = 0;
    for (const node of meta.nodes) {
      if (node.generation >= 10) continue;
      const sc = stock[node.id];
      if (!sc) continue;
      const dInfo = computedPlan.demand.byNode[node.id];
      const useful =
        dInfo?.isUsefulDownstream ?? (dInfo?.downstreamGrossNeed ?? 0) > 0;
      if (useful) {
        total += sc.fertile.M + sc.fertile.F;
      }
    }
    return total;
  }, [meta.nodes, stock, computedPlan.demand]);
  const shouldGoEnclosure = usefulFertileCount > 0;

  // Live preview parsed immediately whenever jsonInput or fallback mode changes
  const livePreview = useMemo(() => {
    if (!jsonInput.trim()) return null;
    return parseStableImportJson(jsonInput, {
      currentSpecies: sp,
      defaultStatus: legacyDefaultStatus,
      malesOnlyPass: false,
      maleFallbackMode,
      existingStocks: state.stocks,
    });
  }, [jsonInput, sp, legacyDefaultStatus, maleFallbackMode, state.stocks]);

  const handleCopyUniversalPrompt = async () => {
    try {
      await navigator.clipboard.writeText(buildUniversalOcrPrompt());
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2000);
    } catch {
      notifyToast(
        'Accès au presse-papiers refusé : copie impossible automatiquement.',
        'error'
      );
    }
  };

  const commitImport = (res: UnifiedImportResult, replacePools: boolean) => {
    applyUnifiedImport(res, replacePools);
    setPendingOverwrite(null);
    const spCount = res.touchedSpecies.length;
    const warnSuffix =
      res.warnings.length > 0 ? ` (${res.warnings.length} avertissement(s))` : '';
    setImportFeedback({
      type: 'success',
      msg: `${res.entries.length} entrée(s) appliquée(s) sur ${spCount} espèce(s)${warnSuffix}.`,
      warnings: res.warnings,
    });
  };

  const handleApplyImport = (forceMalesOnly = false) => {
    setPendingOverwrite(null);
    const res = parseStableImportJson(jsonInput, {
      currentSpecies: sp,
      defaultStatus: legacyDefaultStatus,
      malesOnlyPass: forceMalesOnly,
      maleFallbackMode,
      existingStocks: state.stocks,
    });

    if (res.entries.length === 0) {
      setImportFeedback({
        type: 'error',
        msg: res.warnings[0] ?? 'Aucune monture reconnue dans le JSON.',
        warnings: res.warnings.slice(1),
      });
      return;
    }

    const willReplace = !forceMalesOnly && !res.malesOnlyDetected && replaceExisting;
    if (willReplace) {
      let existingCount = 0;
      for (const targetSp of res.touchedSpecies) {
        const statusesTouched = res.touchedStatusesBySpecies[targetSp] ?? [];
        for (const sc of Object.values(state.stocks[targetSp])) {
          for (const st of statusesTouched) {
            existingCount += sc[st].M + sc[st].F;
          }
        }
      }
      const incomingCount = res.entries.reduce((s, e) => s + e.males + e.females, 0);

      if (existingCount > 0) {
        setPendingOverwrite({
          result: res,
          existingCount,
          incomingCount,
        });
        return;
      }
    }

    commitImport(res, willReplace);
  };

  const totalExactMountsInPreview = livePreview
    ? Object.values(livePreview.summaryBySpecies).reduce((s, x) => s + x.exactMaleMounts, 0)
    : 0;
  const totalEstimatedMountsInPreview = livePreview
    ? Object.values(livePreview.summaryBySpecies).reduce((s, x) => s + x.estimatedMaleMounts, 0)
    : 0;
  const totalMountsInPreview = totalExactMountsInPreview + totalEstimatedMountsInPreview;
  const exactMountsPctInPreview =
    totalMountsInPreview > 0
      ? Math.round((totalExactMountsInPreview / totalMountsInPreview) * 100)
      : 0;
  const estimatedMountsPctInPreview = 100 - exactMountsPctInPreview;

  const formatMountUnit = (count: number): string => {
    if (livePreview && livePreview.touchedSpecies.length === 1) {
      const spMeta = SPECIES_REGISTRY[livePreview.touchedSpecies[0]];
      return (count > 1 ? spMeta.labelPlural : spMeta.label).toLowerCase();
    }
    return count > 1 ? 'montures' : 'monture';
  };

  const isStableEmpty = useMemo(() => {
    const stockTotal =
      totalsByStatus.fecond.M +
      totalsByStatus.fecond.F +
      totalsByStatus.fertile.M +
      totalsByStatus.fertile.F +
      totalsByStatus.sterile.M +
      totalsByStatus.sterile.F;
    return stockTotal === 0;
  }, [totalsByStatus]);

  const isTotallyEmpty = useMemo(() => {
    if (!isStableEmpty) return false;
    const achCount =
      Object.values(ach.captures).filter(Boolean).length +
      Object.values(ach.births).filter(Boolean).length;
    return achCount === 0;
  }, [isStableEmpty, ach]);

  const shouldGlowImport = isStableEmpty && !importOpen && !suppressImportGlow;
  const guideProgress = state.onboarding.guideProgress;
  const isGuideBreadcrumbActive = Boolean(guideProgress?.active) && isStableEmpty;
  const activeGuideMeta = guideProgress
    ? GUIDE_CHAPTER_META[guideProgress.lastChapter]
    : GUIDE_CHAPTER_META[1];
  const isBeginnerStep0 =
    state.onboarding.mode === 'beginner_guide' &&
    state.onboarding.status === 'in_progress' &&
    !guideProgress?.active &&
    !state.isDemo &&
    state.onboarding.beginnerStep === 0;

  const dismissOnboarding = () => {
    setOnboardingDismissed(true);
    try {
      window.localStorage.setItem(ONBOARDING_DISMISS_KEY, '1');
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4">
      {isTotallyEmpty && !onboardingDismissed && !importOpen && !suppressQuickStart && (
        <section
          className={`rounded-xl border border-white/10 bg-[#13151a] flex flex-wrap items-center justify-between ${
            isGuideBreadcrumbActive ? 'gap-2 px-3.5 py-2' : 'gap-3 px-4 py-3.5'
          }`}
          aria-label={isGuideBreadcrumbActive ? 'Reprendre le guide' : 'Démarrage rapide'}
        >
          {isGuideBreadcrumbActive ? (
            <>
              <p className="text-xs sm:text-sm font-semibold text-zinc-200 truncate">
                Guide en cours — Ch. {activeGuideMeta.step} ({activeGuideMeta.name})
              </p>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={resumeGuide}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#f5b82e] px-3 py-1 text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
                >
                  <span>
                    Reprendre le Guide — Ch. {activeGuideMeta.step} ({activeGuideMeta.name})
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={dismissGuideProgress}
                  className="text-xs font-medium text-zinc-400 underline decoration-white/20 underline-offset-4 transition hover:text-zinc-200"
                >
                  Ignorer le guide
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1 min-w-0 w-full sm:w-auto sm:flex-1">
                <p className="text-sm font-bold text-zinc-100">
                  Démarrage rapide — {meta.labelPlural}
                </p>
                <p className="text-sm text-zinc-300">
                  Importe ton étable à partir de screenshots, ou déclare tes captures sauvages dans <strong>Captures G1</strong> ci-dessous pour lancer ton cycle.
                </p>
              </div>
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0">
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="inline-flex items-center rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-white/[0.28] hover:bg-zinc-800"
                >
                  Importer via screenshot
                </button>
                {onReplayTutorial && (
                  <button
                    type="button"
                    onClick={onReplayTutorial}
                    className="inline-flex items-center rounded-md border border-white/10 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-200 transition hover:border-white/25 hover:bg-zinc-800"
                  >
                    Tutoriel guidé
                  </button>
                )}
                <button
                  type="button"
                  onClick={dismissOnboarding}
                  aria-label="Masquer l'aide de démarrage"
                  className="ml-auto sm:ml-0 rounded-md p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {/* Collapsible Import Drawer (opened from "Importer" in the stable header) */}
      {importOpen && (
        <section className="rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5 space-y-3.5 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <h2 className="text-sm font-bold text-zinc-100">
              Import de l’étable (Multi-espèces &amp; Multi-statuts)
            </h2>
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              aria-label="Fermer le panneau d’import"
              className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#1a1d24] px-2.5 py-1.5 text-xs font-semibold text-zinc-300 transition hover:border-white/25 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-3.5 w-3.5" />
              <span>Fermer</span>
            </button>
          </div>

          {/* Single Universal Prompt Button + Male fallback selector */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={handleCopyUniversalPrompt}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-200 transition hover:border-white/25 hover:bg-zinc-800 hover:text-zinc-100"
            >
              {copiedPrompt ? (
                <>
                  <Check className="h-4 w-4 text-emerald-400" />
                  Prompt copié !
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 text-zinc-400" />
                  Copier le prompt IA (screenshots)
                </>
              )}
            </button>

            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
              <label htmlFor="stable-male-fallback">Si un lot mâle manque :</label>
              <select
                id="stable-male-fallback"
                value={maleFallbackMode}
                onChange={(e) => setMaleFallbackMode(e.target.value as MaleFallbackMode)}
                className="rounded border border-white/10 bg-[#0c0d10] px-2.5 py-1 text-xs text-zinc-200"
              >
                <option value="smart">Basé sur le stock précédent</option>
                <option value="estimate">Estimer 50/50 (count / 2)</option>
                <option value="keep">Conserver le ratio de mâles existant</option>
              </select>
            </div>
          </div>

          <textarea
            rows={4}
            value={jsonInput}
            onChange={(e) => {
              setJsonInput(e.target.value);
              setPendingOverwrite(null);
            }}
            placeholder={`{\n  "batches": {\n    "feconde": [{ "label": "Dragodinde Amande", "count": 18 }, { "label": "Muldo Doré", "count": 10 }],\n    "sterile": [{ "label": "Volkorne Pourpre", "count": 13 }]\n  }\n}`}
            className="w-full rounded-md border border-white/10 bg-[#0c0d10] p-3 font-mono text-xs text-zinc-100 focus:border-amber-400 focus:outline-none"
          />

          {/* Live Preview before applying */}
          {livePreview && (
            <div className="rounded-lg border border-white/10 bg-[#0c0d10] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-zinc-200">
                  Aperçu détecté (
                  {livePreview.mode === 'unified_batches'
                    ? 'Format unifié multi-lots'
                    : 'Format legacy'}
                  )
                </span>
                {totalMountsInPreview > 0 && (
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                    <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 text-emerald-300 tabular-nums">
                      Sexe exact : {totalExactMountsInPreview}{' '}
                      {formatMountUnit(totalExactMountsInPreview)} ({exactMountsPctInPreview} %)
                    </span>
                    {totalEstimatedMountsInPreview > 0 && (
                      <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 text-zinc-300 tabular-nums">
                        Sexe estimé : {totalEstimatedMountsInPreview}{' '}
                        {formatMountUnit(totalEstimatedMountsInPreview)} ({estimatedMountsPctInPreview}{' '}
                        %)
                      </span>
                    )}
                  </div>
                )}
              </div>

              {livePreview.touchedSpecies.length > 0 && (
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {(['dragodinde', 'muldo', 'volkorne'] as SpeciesId[]).map((spKey) => {
                    const sum = livePreview.summaryBySpecies[spKey];
                    const spTotal = sum.fecond + sum.fertile + sum.sterile;
                    if (spTotal === 0) return null;
                    return (
                      <div
                        key={spKey}
                        className="rounded-md border border-white/10 bg-[#13151a] px-3 py-2.5 space-y-1"
                      >
                        <div className="flex items-center justify-between font-bold text-zinc-100">
                          <span>{SPECIES_REGISTRY[spKey].labelPlural}</span>
                          <span className="font-mono text-zinc-200 tabular-nums">{spTotal}</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 font-mono text-xs tabular-nums">
                          <span className="text-emerald-300">Féc: {sum.fecond}</span>
                          <span className="text-sky-300">· Enclos: {sum.fertile}</span>
                          <span className="text-rose-300">· Sté: {sum.sterile}</span>
                        </div>
                        {sum.estimatedMaleMounts > 0 && (
                          <div className="font-mono text-xs text-zinc-400 tabular-nums">
                            Sexe estimé : {sum.estimatedMaleMounts} / {spTotal}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {livePreview.mode === 'legacy_entries' && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                  <span>Statut par défaut (si absent du JSON legacy) :</span>
                  {(['fecond', 'fertile', 'sterile'] as FertilityStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      aria-pressed={legacyDefaultStatus === st}
                      onClick={() => setLegacyDefaultStatus(st)}
                      className={`rounded border px-2 py-0.5 font-semibold transition ${
                        legacyDefaultStatus === st
                          ? 'border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                          : 'border-white/10 bg-[#13151a] text-zinc-400 hover:border-white/20 hover:text-zinc-200'
                      }`}
                    >
                      {st === 'fecond'
                        ? 'Fécondes'
                        : st === 'fertile'
                        ? 'Non fécondes (Enclos)'
                        : 'Stériles'}
                    </button>
                  ))}
                </div>
              )}

              {livePreview.warnings.length > 0 && (
                <div className="rounded-md border border-amber-400/35 bg-[#13151a] p-2.5 text-xs text-amber-200 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                    <span>
                      {livePreview.warnings.length} libellé(s) ou entrée(s) non reconnue(s) :
                    </span>
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {livePreview.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={replaceExisting}
                onChange={(e) => {
                  setReplaceExisting(e.target.checked);
                  setPendingOverwrite(null);
                }}
                className="rounded accent-amber-400"
              />
              <span>Remplacer entièrement les catégories importées</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!jsonInput.trim()}
                onClick={() => handleApplyImport(false)}
                className={`rounded-md px-3.5 py-1.5 text-sm font-bold transition ${
                  jsonInput.trim()
                    ? 'bg-[#f5b82e] text-[#0c0d10] hover:bg-[#f7c54d]'
                    : 'cursor-not-allowed bg-zinc-800 text-zinc-500'
                }`}
              >
                Appliquer l’import global
              </button>
              <button
                type="button"
                disabled={!jsonInput.trim()}
                onClick={() => handleApplyImport(true)}
                title="Met uniquement à jour la répartition mâles/femelles sur les totaux déjà en étable"
                className={`rounded-md border px-3.5 py-1.5 text-sm font-semibold transition ${
                  jsonInput.trim()
                    ? 'border-white/10 bg-[#1a1d24] text-zinc-200 hover:border-white/25 hover:bg-zinc-800'
                    : 'cursor-not-allowed border-white/5 bg-[#13151a] text-zinc-600'
                }`}
              >
                Mettre à jour les mâles seuls
              </button>
            </div>
          </div>

          {pendingOverwrite && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/40 bg-[#0c0d10] px-3.5 py-2.5 text-zinc-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  Cet import va remplacer{' '}
                  <strong>{pendingOverwrite.existingCount} monture(s)</strong> actuelles par{' '}
                  <strong>{pendingOverwrite.incomingCount} monture(s)</strong> dans les catégories
                  importées.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => commitImport(pendingOverwrite.result, true)}
                  className="rounded-md bg-[#f5b82e] px-3 py-1.5 text-xs font-bold text-[#0c0d10] hover:bg-[#f7c54d]"
                >
                  Confirmer le remplacement
                </button>
                <button
                  type="button"
                  onClick={() => setPendingOverwrite(null)}
                  className="rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white"
                >
                  Annuler
                </button>
              </div>
            </div>
          )}

          {importFeedback && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 space-y-1.5 ${
                importFeedback.type === 'success'
                  ? 'border-emerald-500/35 bg-[#0c0d10] text-emerald-200'
                  : 'border-rose-500/35 bg-[#0c0d10] text-rose-200'
              }`}
            >
              <div className="font-medium">{importFeedback.msg}</div>
              {importFeedback.warnings && importFeedback.warnings.length > 0 && (
                <details className="text-xs text-amber-200/90">
                  <summary className="cursor-pointer font-semibold">
                    Voir les {importFeedback.warnings.length} avertissement(s) détaillé(s)
                  </summary>
                  <ul className="mt-1 list-disc pl-4 space-y-0.5">
                    {importFeedback.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}
        </section>
      )}

      {/* Main Stable Inventory */}
      <section
        data-tutorial="stable-inventory-section"
        className="rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5 space-y-4"
      >
        <div
          data-tour="stable-actions-header"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <h1 className="text-base font-bold text-zinc-100">
            Étable — {meta.labelPlural}
          </h1>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-tutorial="stable-import-btn"
              aria-expanded={importOpen}
              onClick={() => setImportOpen((o) => !o)}
              className={`inline-flex items-center rounded-md border px-3 py-1.5 text-sm font-semibold transition ${
                importOpen
                  ? 'border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                  : shouldGlowImport
                  ? 'border-[#f5b82e] bg-[#1a1d24] text-amber-200 animate-tutorial-click-ring hover:bg-amber-400/15'
                  : 'border-white/10 bg-[#1a1d24] text-zinc-200 hover:border-white/25 hover:bg-zinc-800 hover:text-[#f4f4f5]'
              }`}
            >
              <span>Importer</span>
            </button>

            {!(isStableEmpty && stableSubTab === 'captures') && (
              <button
                type="button"
                data-tutorial="stable-go-mating"
                onClick={() => {
                  if (isStableEmpty) {
                    setStableSubTab('captures');
                  } else if (shouldGoEnclosure) {
                    setActiveTab('enclosure');
                  } else {
                    recalculateMatingWave();
                    setActiveTab('mating');
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-sm transition ${
                  isGuideBreadcrumbActive
                    ? 'border border-white/15 bg-[#1a1d24] font-semibold text-zinc-200 hover:border-white/[0.28] hover:bg-[#27272a]'
                    : 'bg-[#f5b82e] font-bold text-[#0c0d10] hover:bg-[#f7c54d]'
                }`}
              >
                {isStableEmpty ? (
                  <span>Captures G1</span>
                ) : shouldGoEnclosure ? (
                  <span>Passer aux enclos</span>
                ) : (
                  <span>Passer aux accouplements</span>
                )}
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* 4 Sub-tabs row: never wraps at >= 1280px */}
        <div
          data-tutorial="stable-status-tabs"
          className="flex flex-wrap xl:flex-nowrap items-center gap-2 border-t border-white/10 pt-3"
        >
          <button
            type="button"
            data-tutorial="stable-captures-tab"
            aria-pressed={stableSubTab === 'captures'}
            onClick={() => setStableSubTab('captures')}
            className={`flex shrink-0 whitespace-nowrap items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-semibold transition ${
              glowCapturesInTour
                ? 'border-[#f5b82e] bg-[#27272a] text-amber-200 animate-tutorial-click-ring'
                : stableSubTab === 'captures'
                ? 'border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                : 'border-white/5 bg-[#0c0d10] text-zinc-400 hover:border-white/15 hover:text-[#f4f4f5]'
            } ${!glowCapturesInTour && isBeginnerStep0 && stableSubTab !== 'captures' ? 'animate-beginner-cue' : ''}`}
          >
            <span>Captures G1</span>
            <span
              className={`rounded border px-1.5 py-0.5 font-mono text-xs tabular-nums ${
                glowCapturesInTour
                  ? 'border-[#f5b82e]/50 bg-[#1a1d24] text-amber-200'
                  : stableSubTab === 'captures'
                  ? 'border-white/10 bg-[#1a1d24] text-zinc-200'
                  : capturesRemainingBadge > 0
                  ? 'border-amber-400/25 bg-[#1a1d24] text-amber-200'
                  : 'border-transparent bg-[#1a1d24]/70 text-zinc-400'
              }`}
            >
              {capturesRemainingBadge}
            </span>
          </button>

          {(
            [
              {
                id: 'fecond',
                label: 'Fécondes (Prêtes)',
                tot: totalsByStatus.fecond,
              },
              {
                id: 'fertile',
                label: 'Non fécondes (Enclos)',
                tot: totalsByStatus.fertile,
              },
              {
                id: 'sterile',
                label: 'Stériles (À trier)',
                tot: totalsByStatus.sterile,
              },
            ] as const
          ).map((tab) => {
            const active = stableSubTab === tab.id;
            const sum = tab.tot.M + tab.tot.F;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setStableSubTab(tab.id)}
                className={`flex shrink-0 whitespace-nowrap items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-semibold transition ${
                  active
                    ? 'border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                    : 'border-white/5 bg-[#0c0d10] text-zinc-400 hover:border-white/15 hover:text-[#f4f4f5]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-xs tabular-nums ${
                    active
                      ? 'border-white/10 bg-[#1a1d24] text-zinc-200'
                      : 'border-transparent bg-[#1a1d24]/70 text-zinc-400'
                  }`}
                >
                  <span>{sum} (</span>
                  <span className="inline-flex items-center gap-0.5">
                    {tab.tot.M}
                    <SexIcon sex="M" className="h-3 w-3 text-sky-300" />
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-0.5">
                    {tab.tot.F}
                    <SexIcon sex="F" className="h-3 w-3 text-pink-300" />
                  </span>
                  <span>)</span>
                </span>
              </button>
            );
          })}
        </div>

        {stableSubTab === 'captures' ? (
          <div className="space-y-3.5 border-t border-white/10 pt-4">
            <div
              data-tour="capture-header"
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex flex-wrap items-center gap-2.5">
                <DofusAssetIcon
                  src="/assets/dofus/filet-universel.png"
                  alt="Filet de capture"
                  size={20}
                  className="h-5 w-5"
                />
                <h2 className="text-sm sm:text-base font-bold text-zinc-100">
                  Captures G1 conseillées — {meta.captureZone}
                </h2>
                <CaptureTravelCommand travel={meta.captureTravel} />
              </div>

              {sessionStats ? (
                <div className="flex flex-wrap items-center gap-2.5">
                  <p className="text-sm text-zinc-400 tabular-nums">
                    Session :{' '}
                    <strong className="font-mono font-semibold text-zinc-100">
                      {sessionStats.done}/{sessionStats.totalTarget}
                    </strong>{' '}
                    · Reste{' '}
                    <strong className="font-mono font-semibold text-zinc-100">
                      {sessionStats.remaining}
                    </strong>
                    {totalTheoreticalCaptures > 0 && (
                      <>
                        {' '}
                        · Total théorique :{' '}
                        <strong className="font-mono font-semibold text-zinc-100">
                          {totalTheoreticalCaptures}
                        </strong>
                      </>
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      anchoredCaptureKeysRef.current = undefined;
                      resetCaptureSession();
                    }}
                    title="Réinitialiser la session de capture et recalculer les besoins selon le stock actuel"
                    className="inline-flex items-center rounded-md border border-white/10 bg-[#1a1d24] px-2.5 py-1 text-xs font-semibold text-zinc-300 transition hover:border-white/25 hover:bg-zinc-800 hover:text-zinc-100"
                  >
                    <span>Réinitialiser / Recalculer</span>
                  </button>
                </div>
              ) : (
                computedPlan.captureSuggestions.length > 0 && (
                  <p className="text-sm text-zinc-400 tabular-nums">
                    À capturer maintenant :{' '}
                    <strong className="font-mono font-semibold text-zinc-100">
                      {totalImmediateCaptures}
                    </strong>{' '}
                    · Total théorique :{' '}
                    <strong className="font-mono font-semibold text-zinc-100">
                      {totalTheoreticalCaptures}
                    </strong>{' '}
                    (enclos partagés 3 espèces)
                  </p>
                )
              )}
            </div>

            {orderedCaptureSuggestions.length === 0 ? (
              <p className="rounded-lg border border-white/10 bg-[#0c0d10] px-4 py-3 text-sm text-emerald-300">
                Ton stock de G1 couvre déjà tous les besoins actuels.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {orderedCaptureSuggestions.map((cap, capIdx) => {
                  const node = meta.byId[cap.nodeId];
                  const badge = URGENCY_BADGE_CONFIG[cap.urgency];
                  const sessionEntry = captureSession?.targets[captureKey(cap.nodeId, cap.sex)];
                  const isSessionDone = sessionEntry
                    ? sessionEntry.done >= sessionEntry.target
                    : false;

                  return (
                    <div
                      key={`${cap.nodeId}_${cap.sex}`}
                      data-tutorial={capIdx === 0 ? 'stable-captures-first' : undefined}
                      data-tour={
                        capIdx === 0
                          ? 'capture-first-card'
                          : capIdx < 6
                          ? 'capture-top-card'
                          : undefined
                      }
                      className={`flex h-full flex-col justify-between gap-2.5 rounded-lg border border-white/10 bg-[#0c0d10] px-4 py-3 transition ${
                        isSessionDone ? 'opacity-75 hover:opacity-100' : ''
                      }`}
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {sessionEntry ? (
                            isSessionDone ? (
                              <span
                                title={sessionEntry.impactLabel}
                                className="inline-flex items-center gap-1 rounded border border-emerald-400/35 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-semibold text-emerald-300 tabular-nums"
                              >
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                                <span>
                                  Fait ({sessionEntry.done}/{sessionEntry.target})
                                </span>
                              </span>
                            ) : (
                              <span title={sessionEntry.impactLabel} className={badge.className}>
                                {badge.dotClassName && (
                                  <span className={badge.dotClassName} aria-hidden="true" />
                                )}
                                <span>
                                  {sessionEntry.urgency === 'immediate' ? 'Urgent' : 'Relais G2+'} ·{' '}
                                  {sessionEntry.done}/{sessionEntry.target}
                                </span>
                              </span>
                            )
                          ) : (
                            <span title={cap.impactLabel} className={badge.className}>
                              {badge.dotClassName && (
                                <span className={badge.dotClassName} aria-hidden="true" />
                              )}
                              <span>{badge.formatLabel(cap.immediateCount)}</span>
                            </span>
                          )}
                          <MountBadge node={node} sex={cap.sex} showGen={false} compact />
                        </div>
                        <p className="font-mono text-xs text-zinc-400 tabular-nums">
                          ~{cap.recommendedCount} à terme · {cap.proportionPercent}%
                        </p>
                        <p
                          className={`text-xs leading-snug tabular-nums ${
                            cap.urgency === 'immediate' || cap.urgency === 'pipeline'
                              ? 'text-zinc-300'
                              : 'text-zinc-400'
                          }`}
                        >
                          {cap.reason}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => addCapturedG1(cap.nodeId, cap.sex, 1, false)}
                          title="Ajoute +1 en Non féconde (à monter en enclos)"
                          className={`inline-flex min-h-8 items-center whitespace-nowrap rounded-md border border-white/10 bg-[#1a1d24] px-3 py-1.5 font-mono text-xs font-semibold text-zinc-200 tabular-nums transition hover:border-white/25 hover:bg-zinc-800 hover:text-zinc-100 ${
                            isBeginnerStep0 && capIdx === 0 ? 'animate-beginner-cue' : ''
                          }`}
                        >
                          +1 Enclos
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Search & Filters */}
            <div className="flex flex-wrap items-center gap-2.5 border-t border-white/10 pt-3">
          <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[200px] sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
            <input
              type="text"
              aria-label={`Filtrer les montures (${meta.label})`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Filtrer (${meta.label})...`}
              className="w-full rounded-md border border-white/10 bg-[#0c0d10] py-2 pl-9 pr-8 text-sm text-zinc-100 focus:border-amber-400 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Effacer la recherche"
                className="absolute right-2 top-2 rounded p-0.5 text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-pressed={genFilter === 'all'}
              onClick={() => setGenFilter('all')}
              className={`rounded border px-2.5 py-1.5 text-xs font-semibold transition ${
                genFilter === 'all'
                  ? 'border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                  : 'border-white/10 bg-[#1a1d24] text-zinc-300 hover:border-white/20 hover:bg-zinc-800 hover:text-[#f4f4f5]'
              }`}
            >
              Toutes
            </button>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={genFilter === g}
                onClick={() => setGenFilter(genFilter === g ? 'all' : g)}
                className={`rounded border px-2 py-1.5 font-mono text-xs font-semibold tabular-nums transition ${
                  genFilter === g
                    ? 'border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                    : 'border-white/10 bg-[#1a1d24] text-zinc-300 hover:border-white/20 hover:bg-zinc-800 hover:text-[#f4f4f5]'
                }`}
              >
                G{g}
              </button>
            ))}
          </div>

          <label className="ml-auto flex items-center gap-2 text-sm text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={showEmpty}
              onChange={(e) => setShowEmpty(e.target.checked)}
              className="rounded accent-amber-400"
            />
            <span>Toutes les couleurs</span>
          </label>
        </div>

        {/* Empty stable inline guide when quick-start banner is dismissed */}
        {isStableEmpty && onboardingDismissed && !suppressQuickStart && !importOpen && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-2 text-xs text-zinc-300">
            {isGuideBreadcrumbActive ? (
              <>
                <span>
                  Lecture du guide en cours — Ch. {activeGuideMeta.step} ({activeGuideMeta.name}).
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={resumeGuide}
                    className="inline-flex items-center gap-1 rounded bg-[#f5b82e] px-2.5 py-1 font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
                  >
                    <span>
                      Reprendre le Guide — Ch. {activeGuideMeta.step} ({activeGuideMeta.name})
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={dismissGuideProgress}
                    className="font-medium text-zinc-400 underline decoration-white/20 underline-offset-4 transition hover:text-zinc-200"
                  >
                    Ignorer le guide
                  </button>
                </div>
              </>
            ) : (
              <>
                <span>
                  Étable vide : saisis tes G1 ci-dessous, importe via screenshot ou consulte{' '}
                  <strong className="text-zinc-100">Captures G1</strong>.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setImportOpen(true)}
                    className="rounded border border-white/15 bg-[#1a1d24] px-2.5 py-1 font-semibold text-zinc-200 transition hover:border-white/[0.28] hover:bg-[#27272a]"
                  >
                    Importer
                  </button>
                  <button
                    type="button"
                    onClick={() => setStableSubTab('captures')}
                    className="rounded border border-white/15 bg-[#1a1d24] px-2.5 py-1 font-semibold text-zinc-200 transition hover:border-white/[0.28] hover:bg-[#27272a]"
                  >
                    Captures G1
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Mount Rows */}
        {filteredNodes.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/10 bg-[#0c0d10] p-8 text-center text-sm text-zinc-400 space-y-3">
            <div>
              <p className="font-medium text-zinc-300">
                Aucune monture dans cette catégorie.
              </p>
              <p className="mt-1">
                {!showEmpty
                  ? 'Affiche les montures G1 pour saisir tes captures de départ ou utilise l’import via screenshot.'
                  : 'Aucune monture ne correspond aux filtres actuels.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {isGuideBreadcrumbActive && !showEmpty ? (
                <>
                  <button
                    type="button"
                    onClick={resumeGuide}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#f5b82e] px-3 py-1.5 text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
                  >
                    <span>
                      Reprendre le Guide — Ch. {activeGuideMeta.step} ({activeGuideMeta.name})
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={dismissGuideProgress}
                    className="text-xs font-medium text-zinc-400 underline decoration-white/20 underline-offset-4 transition hover:text-zinc-200"
                  >
                    Ignorer le guide
                  </button>
                </>
              ) : !showEmpty ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setShowEmpty(true);
                      setGenFilter(1);
                      setSearch('');
                    }}
                    className="inline-flex items-center rounded-md bg-[#f5b82e] px-3 py-1.5 text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
                  >
                    <span>Afficher les G1 sauvages</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowEmpty(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:bg-zinc-800"
                  >
                    <span>Toutes les couleurs</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setGenFilter('all');
                    setSearch('');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:bg-zinc-800"
                >
                  <span>Réinitialiser les filtres</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {filteredNodes.map((node, nodeIdx) => {
              const counts = stock[node.id]?.[statusView] ?? { M: 0, F: 0 };
              const total = counts.M + counts.F;
              const isMissingAch =
                node.generation === 1
                  ? !ach.captures[node.id]
                  : !ach.births[node.id];

              return (
                <div
                  key={node.id}
                  data-tutorial={nodeIdx === 0 ? 'stable-first-card' : undefined}
                  className={`flex flex-wrap items-center justify-between gap-2.5 rounded-lg border px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3 transition ${
                    total > 0
                      ? 'border-white/10 bg-[#0c0d10] hover:border-white/20'
                      : 'border-white/5 bg-[#0c0d10]/50 opacity-80 hover:border-white/15 hover:opacity-100'
                  }`}
                >
                  <div className="flex w-full items-start justify-between gap-2 sm:w-auto sm:min-w-[170px] sm:flex-1">
                    <div className="min-w-0 flex-1">
                      <MountBadge
                        node={node}
                        variant="plain"
                        starred={isMissingAch && node.generation >= 2}
                      />
                      <p className="mt-1 text-xs text-zinc-400">
                        {node.stats.join(' · ')}
                      </p>
                    </div>

                    {total > 0 && (
                      <div className="flex h-8 min-w-8 shrink-0 items-center justify-end sm:hidden">
                        <ConfirmActionButton
                          label={<Trash2 className="h-4 w-4" />}
                          confirmLabel="Vider"
                          title="Mettre cette ligne à 0"
                          ariaLabel={`Mettre ${node.name} à 0`}
                          onConfirm={() => clearNodeStock(node.id, statusView)}
                          className="flex h-8 w-8 items-center justify-center rounded text-zinc-500 transition hover:bg-rose-500/15 hover:text-rose-300"
                        />
                      </div>
                    )}
                  </div>

                  {/* Male & Female Counters + Fixed Trash Slot */}
                  <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:flex-nowrap sm:justify-start sm:gap-2.5">
                    <div className="flex items-center gap-1">
                      <SexIcon sex="M" className="h-4 w-4 text-sky-400" title="Mâles" />
                      <button
                        type="button"
                        aria-label={`Retirer 1 ${node.name} mâle`}
                        onClick={() => adjustStockDelta(node.id, statusView, 'M', -1)}
                        className="flex h-8 w-8 items-center justify-center rounded border border-white/10 bg-[#1a1d24] text-base font-bold text-zinc-200 hover:bg-zinc-800"
                      >
                        -
                      </button>
                      <NumericDraftInput
                        min={0}
                        ariaLabel={`Nombre de ${node.name} mâles`}
                        value={counts.M}
                        onCommit={(val) => updateStockCount(node.id, statusView, 'M', val)}
                        className="no-spinners h-8 w-12 rounded border border-white/10 bg-[#13151a] text-center font-mono text-sm font-semibold text-sky-200 tabular-nums focus:border-sky-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label={`Ajouter 1 ${node.name} mâle`}
                        onClick={() => adjustStockDelta(node.id, statusView, 'M', 1)}
                        className="flex h-8 w-8 items-center justify-center rounded border border-white/10 bg-[#1a1d24] text-base font-bold text-zinc-200 hover:bg-zinc-800"
                      >
                        +
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <SexIcon sex="F" className="h-4 w-4 text-pink-400" title="Femelles" />
                      <button
                        type="button"
                        aria-label={`Retirer 1 ${node.name} femelle`}
                        onClick={() => adjustStockDelta(node.id, statusView, 'F', -1)}
                        className="flex h-8 w-8 items-center justify-center rounded border border-white/10 bg-[#1a1d24] text-base font-bold text-zinc-200 hover:bg-zinc-800"
                      >
                        -
                      </button>
                      <NumericDraftInput
                        min={0}
                        ariaLabel={`Nombre de ${node.name} femelles`}
                        value={counts.F}
                        onCommit={(val) => updateStockCount(node.id, statusView, 'F', val)}
                        className="no-spinners h-8 w-12 rounded border border-white/10 bg-[#13151a] text-center font-mono text-sm font-semibold text-pink-200 tabular-nums focus:border-pink-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label={`Ajouter 1 ${node.name} femelle`}
                        onClick={() => adjustStockDelta(node.id, statusView, 'F', 1)}
                        className="flex h-8 w-8 items-center justify-center rounded border border-white/10 bg-[#1a1d24] text-base font-bold text-zinc-200 hover:bg-zinc-800"
                      >
                        +
                      </button>
                    </div>

                    <div className="hidden h-8 min-w-8 shrink-0 items-center justify-end sm:flex">
                      {total > 0 && (
                        <ConfirmActionButton
                          label={<Trash2 className="h-4 w-4" />}
                          confirmLabel="Vider"
                          title="Mettre cette ligne à 0"
                          ariaLabel={`Mettre ${node.name} à 0`}
                          onConfirm={() => clearNodeStock(node.id, statusView)}
                          className="flex h-8 w-8 items-center justify-center rounded text-zinc-500 transition hover:bg-rose-500/15 hover:text-rose-300"
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
          </>
        )}
      </section>
    </div>
  );
};
