import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Check,
  Search,
  Trash2,
  ArrowRight,
  AlertTriangle,
  Info,
  X,
} from 'lucide-react';
import { SPECIES_REGISTRY } from '../../data';
import { useI18n } from '../../i18n';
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
import { CarrierMountBadge } from '../common/CarrierMountBadge';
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
    genetonPlan,
    stableSubTab,
    setStableSubTab,
    updateStockCount,
    adjustStockDelta,
    clearNodeStock,
    updateGenetonCarrierCount,
    adjustGenetonCarrierDelta,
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
  const carriers = state.genetonCarriers[sp];
  const ach = state.achievements[sp];
  const speciesSettings = state.settings[sp];
  const { locale, t, getMountName, getSpeciesName, formatStats } = useI18n();
  const isEn = locale === 'en';
  const spSingle = getSpeciesName(sp, false);
  const spPlural = getSpeciesName(sp, true);
  const captureZoneLabel = t(`zone.${sp}`);
  const isGenetonMode = (speciesSettings.plannerMode ?? 'achievements') === 'geneton';
  const captureSession = isGenetonMode ? null : state.captureSessions[sp];
  const scopeKey = `${sp}|${speciesSettings.targetNodeId ?? ''}|${speciesSettings.targetGeneration ?? ''}|${isGenetonMode ? 'gen' : 'ach'}`;

  const statusView: FertilityStatus =
    stableSubTab === 'captures' ? 'fecond' : stableSubTab;
  const [search, setSearch] = useState('');
  const [genFilter, setGenFilter] = useState<number | 'all'>('all');
  const [showEmpty, setShowEmpty] = useState(false);
  const [expandedCarriers, setExpandedCarriers] = useState<Record<string, boolean>>({});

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
  const [importHelpOpen, setImportHelpOpen] = useState(false);
  const importHelpRef = useRef<HTMLDivElement | null>(null);
  const importHelpBtnRef = useRef<HTMLButtonElement | null>(null);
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

  const activeCaptureSuggestions = isGenetonMode
    ? genetonPlan.captureSuggestions
    : computedPlan.captureSuggestions;

  const effectiveCaptureSuggestions = useMemo(
    () =>
      mergeCaptureSessionSuggestions(
        activeCaptureSuggestions,
        captureSession
      ),
    [captureSession, activeCaptureSuggestions]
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

  const totalImmediateCaptures = activeCaptureSuggestions.reduce(
    (s, c) => s + c.immediateCount,
    0
  );
  const totalTheoreticalCaptures = activeCaptureSuggestions.reduce(
    (s, c) => s + c.recommendedCount,
    0
  );

  const hasAnyCarrierStock = useMemo(() => {
    if (!isGenetonMode) return false;
    return Object.values(carriers).some(
      (sc) =>
        sc.fecond.M +
          sc.fecond.F +
          sc.fertile.M +
          sc.fertile.F +
          sc.sterile.M +
          sc.sterile.F >
        0
    );
  }, [isGenetonMode, carriers]);

  const carrierG9Ids = useMemo(() => {
    if (!isGenetonMode) return [];
    const ids = new Set<string>(genetonPlan.parentG9Pair ?? []);
    for (const [g9Id, sc] of Object.entries(carriers)) {
      const node = meta.byId[g9Id];
      if (!node || node.generation !== 9) continue;
      const tot =
        sc.fecond.M +
        sc.fecond.F +
        sc.fertile.M +
        sc.fertile.F +
        sc.sterile.M +
        sc.sterile.F;
      if (tot > 0) ids.add(g9Id);
    }
    return Array.from(ids);
  }, [isGenetonMode, genetonPlan.parentG9Pair, carriers, meta.byId]);

  const showCarrierCard =
    isGenetonMode &&
    carrierG9Ids.length > 0 &&
    ((speciesSettings.genetonEnableDuplication ?? true) || hasAnyCarrierStock);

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
      locale,
    });
  }, [jsonInput, sp, legacyDefaultStatus, maleFallbackMode, state.stocks, locale]);

  useEffect(() => {
    if (!importOpen) {
      setImportHelpOpen(false);
    }
  }, [importOpen]);

  useEffect(() => {
    if (!importHelpOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (importHelpRef.current && !importHelpRef.current.contains(e.target as Node)) {
        setImportHelpOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setImportHelpOpen(false);
        importHelpBtnRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [importHelpOpen]);

  const handleCopyUniversalPrompt = async () => {
    try {
      await navigator.clipboard.writeText(buildUniversalOcrPrompt(locale));
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2000);
    } catch {
      notifyToast(t('common.clipboardDenied'), 'error');
    }
  };

  const commitImport = (res: UnifiedImportResult, replacePools: boolean) => {
    applyUnifiedImport(res, replacePools);
    setPendingOverwrite(null);
    const spCount = res.touchedSpecies.length;
    const warnSuffix =
      res.warnings.length > 0
        ? isEn
          ? ` (${res.warnings.length} warning(s))`
          : ` (${res.warnings.length} avertissement(s))`
        : '';
    setImportFeedback({
      type: 'success',
      msg: isEn
        ? `${res.entries.length} entr${res.entries.length > 1 ? 'ies' : 'y'} applied across ${spCount} species${warnSuffix}.`
        : `${res.entries.length} entrée(s) appliquée(s) sur ${spCount} espèce(s)${warnSuffix}.`,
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
      locale,
    });

    if (res.entries.length === 0) {
      setImportFeedback({
        type: 'error',
        msg:
          res.warnings[0] ??
          (isEn
            ? 'No recognized mounts in JSON.'
            : 'Aucune monture reconnue dans le JSON.'),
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
      const targetSp = livePreview.touchedSpecies[0];
      return getSpeciesName(targetSp, count > 1).toLowerCase();
    }
    return isEn
      ? count > 1
        ? 'mounts'
        : 'mount'
      : count > 1
      ? 'montures'
      : 'monture';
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
          aria-label={
            isGuideBreadcrumbActive
              ? isEn
                ? 'Resume guide'
                : 'Reprendre le guide'
              : isEn
              ? 'Quick start'
              : 'Démarrage rapide'
          }
        >
          {isGuideBreadcrumbActive ? (
            <>
              <p className="text-xs sm:text-sm font-semibold text-zinc-200 truncate">
                {isEn
                  ? `Guide in progress — Ch. ${activeGuideMeta.step} (${activeGuideMeta.name})`
                  : `Guide en cours — Ch. ${activeGuideMeta.step} (${activeGuideMeta.name})`}
              </p>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={resumeGuide}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#f5b82e] px-3 py-1 text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
                >
                  <span>
                    {isEn
                      ? `Resume Guide — Ch. ${activeGuideMeta.step} (${activeGuideMeta.name})`
                      : `Reprendre le Guide — Ch. ${activeGuideMeta.step} (${activeGuideMeta.name})`}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={dismissGuideProgress}
                  className="text-xs font-medium text-zinc-400 underline decoration-white/20 underline-offset-4 transition hover:text-zinc-200"
                >
                  {isEn ? 'Dismiss guide' : 'Ignorer le guide'}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1 min-w-0 w-full sm:w-auto sm:flex-1">
                <p className="text-sm font-bold text-zinc-100">
                  {isEn ? `Quick start — ${spPlural}` : `Démarrage rapide — ${spPlural}`}
                </p>
                <p className="text-sm text-zinc-300">
                  {isEn ? (
                    <>
                      Import your stable from screenshots, or log your wild captures under{' '}
                      <strong>G1 Captures</strong> below to start your cycle.
                    </>
                  ) : (
                    <>
                      Importe ton étable à partir de screenshots, ou déclare tes captures sauvages dans <strong>Captures G1</strong> ci-dessous pour lancer ton cycle.
                    </>
                  )}
                </p>
              </div>
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0">
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="inline-flex items-center rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-white/[0.28] hover:bg-zinc-800"
                >
                  {isEn ? 'Import via screenshot' : 'Importer via screenshot'}
                </button>
                {onReplayTutorial && (
                  <button
                    type="button"
                    onClick={onReplayTutorial}
                    className="inline-flex items-center rounded-md border border-white/10 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-200 transition hover:border-white/25 hover:bg-zinc-800"
                  >
                    {isEn ? 'Guided tutorial' : 'Tutoriel guidé'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={dismissOnboarding}
                  aria-label={isEn ? 'Dismiss quick start help' : "Masquer l'aide de démarrage"}
                  className="ml-auto sm:ml-0 rounded-md p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {/* Collapsible Import Drawer */}
      {importOpen && (
        <section className="rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5 space-y-3.5 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <h2 className="text-sm font-bold text-zinc-100">
              {isEn
                ? 'Stable Import (Multi-species & Multi-status)'
                : 'Import de l’étable (Multi-espèces & Multi-statuts)'}
            </h2>
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              aria-label={isEn ? 'Close import panel' : 'Fermer le panneau d’import'}
              className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#1a1d24] px-2.5 py-1.5 text-xs font-semibold text-zinc-300 transition hover:border-white/25 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-3.5 w-3.5" />
              <span>{t('common.close')}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div ref={importHelpRef} className="relative inline-flex items-stretch gap-1.5">
              <button
                type="button"
                onClick={handleCopyUniversalPrompt}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-200 transition hover:border-white/25 hover:bg-zinc-800 hover:text-zinc-100"
              >
                {copiedPrompt ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-400" />
                    {isEn ? 'Prompt copied!' : 'Prompt copié !'}
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-zinc-400" />
                    {isEn ? 'Copy AI prompt (screenshots)' : 'Copier le prompt IA (screenshots)'}
                  </>
                )}
              </button>

              <button
                ref={importHelpBtnRef}
                type="button"
                onClick={() => setImportHelpOpen((prev) => !prev)}
                aria-expanded={importHelpOpen}
                aria-controls="stable-import-help-popover"
                aria-label={
                  isEn
                    ? 'How to capture screenshots in Dofus'
                    : 'Comment faire les captures dans Dofus'
                }
                title={
                  isEn
                    ? 'Screenshot method and example'
                    : 'Méthode et exemple de capture'
                }
                className={`inline-flex shrink-0 items-center justify-center rounded-md border px-2.5 py-1.5 transition ${
                  importHelpOpen
                    ? 'border-white/[0.28] bg-[#27272a] text-zinc-100'
                    : 'border-white/10 bg-[#1a1d24] text-zinc-400 hover:border-white/25 hover:bg-zinc-800 hover:text-zinc-100'
                }`}
              >
                <Info className="h-4 w-4" aria-hidden="true" />
              </button>

              {importHelpOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40 bg-black/60 sm:hidden"
                    aria-hidden="true"
                    onClick={() => setImportHelpOpen(false)}
                  />
                  <div
                    id="stable-import-help-popover"
                    role="region"
                    aria-label={
                      isEn
                        ? 'Screenshot capture guide'
                        : 'Guide des captures d’écran'
                    }
                    className="animate-panel-enter fixed inset-x-3 top-1/2 z-50 max-h-[88vh] -translate-y-1/2 overflow-y-auto rounded-xl border border-white/15 bg-[#161920] p-3.5 shadow-2xl shadow-black/80 sm:absolute sm:inset-auto sm:left-0 sm:top-full sm:mt-2 sm:w-[520px] sm:max-w-[calc(100vw-2.5rem)] sm:translate-y-0"
                  >
                    <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                      <h3 className="text-sm font-bold text-zinc-100">
                        {isEn
                          ? 'How to capture your stable'
                          : 'Comment faire les captures ?'}
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          setImportHelpOpen(false);
                          importHelpBtnRef.current?.focus();
                        }}
                        aria-label={t('common.close')}
                        className="rounded-md p-1 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-start gap-3 sm:gap-3.5">
                      <figure className="w-[108px] shrink-0 sm:w-[120px]">
                        <div className="overflow-hidden rounded-lg border border-white/10 bg-[#0c0d10] p-1">
                          <img
                            src="/assets/dofus/ui-import-filter-example.png"
                            width={275}
                            height={864}
                            alt={
                              isEn
                                ? 'Example of the Dofus stable filter panel with species, fertility, and expanded COLORS list'
                                : 'Exemple du panneau de filtres Dofus avec espèce, fertilité et la liste COULEURS dépliée'
                            }
                            className="block h-auto w-full rounded"
                          />
                        </div>
                        <figcaption className="mt-1 text-center text-[11px] leading-tight text-zinc-400">
                          {isEn
                            ? 'Dofus panel example'
                            : 'Exemple dans Dofus'}
                        </figcaption>
                      </figure>

                      <div className="min-w-0 flex-1 space-y-2.5 text-xs leading-relaxed text-zinc-300">
                        <p>
                          {isEn ? (
                            <>
                              In the Dofus interface, select your filters, expand{' '}
                              <strong className="text-zinc-100">COLORS</strong>, and take{' '}
                              <strong className="text-zinc-100">
                                multiple screenshots while scrolling
                              </strong>{' '}
                              to the bottom (the AI deduplicates overlapping rows automatically).
                            </>
                          ) : (
                            <>
                              Dans l’interface Dofus, coche tes filtres, déplie{' '}
                              <strong className="text-zinc-100">COULEURS</strong> et fais{' '}
                              <strong className="text-zinc-100">
                                plusieurs captures en scrollant
                              </strong>{' '}
                              jusqu’en bas (l’IA dédoublonne les lignes qui se chevauchent).
                            </>
                          )}
                        </p>

                        <p>
                          {isEn ? (
                            <>
                              Try to do this when all your mounts are{' '}
                              <strong className="text-zinc-100">breedable</strong> so you don’t
                              have to check multiple filters.
                            </>
                          ) : (
                            <>
                              Essaie de le faire quand toutes tes montures sont{' '}
                              <strong className="text-zinc-100">fécondes</strong> pour ne pas
                              avoir à cocher plusieurs filtres.
                            </>
                          )}
                        </p>

                        <p>
                          {isEn ? (
                            <>
                              Take one pass{' '}
                              <strong className="text-zinc-100">without a sex filter</strong>, then
                              a second one with{' '}
                              <strong className="text-zinc-100">males only</strong>.
                            </>
                          ) : (
                            <>
                              Fais-le un coup{' '}
                              <strong className="text-zinc-100">sans filtre de sexe</strong>, puis
                              un coup avec juste les{' '}
                              <strong className="text-zinc-100">mâles</strong>.
                            </>
                          )}
                        </p>

                        <p>
                          {isEn ? (
                            <>
                              Send the screenshots with the copied prompt to an AI, then paste the
                              JSON below.
                            </>
                          ) : (
                            <>
                              Envoie les captures avec le prompt copié à une IA, puis colle le
                              JSON ci-dessous.
                            </>
                          )}
                        </p>

                        <div className="rounded-lg border border-emerald-400/25 bg-[#0c0d10] px-2.5 py-2 text-emerald-200">
                          {isEn ? (
                            <>
                              Thankfully, you’ll only have to do this{' '}
                              <strong className="font-semibold text-emerald-100">once</strong> to
                              set up your stable. After that, everything stays updated right here
                              as you play.
                            </>
                          ) : (
                            <>
                              Heureusement, tu n’auras à le faire qu’
                              <strong className="font-semibold text-emerald-100">
                                une seule fois
                              </strong>{' '}
                              pour initialiser ton étable. Ensuite, tout se met à jour directement
                              ici au fil de l’eau.
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
              <label htmlFor="stable-male-fallback">
                {isEn ? 'If a male batch is missing:' : 'Si un lot mâle manque :'}
              </label>
              <select
                id="stable-male-fallback"
                value={maleFallbackMode}
                onChange={(e) => setMaleFallbackMode(e.target.value as MaleFallbackMode)}
                className="rounded border border-white/10 bg-[#0c0d10] px-2.5 py-1 text-xs text-zinc-200"
              >
                <option value="smart">
                  {isEn ? 'Based on previous stock' : 'Basé sur le stock précédent'}
                </option>
                <option value="estimate">
                  {isEn ? 'Estimate 50/50 (count / 2)' : 'Estimer 50/50 (count / 2)'}
                </option>
                <option value="keep">
                  {isEn ? 'Keep existing male ratio' : 'Conserver le ratio de mâles existant'}
                </option>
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
            placeholder={
              isEn
                ? `{\n  "batches": {\n    "feconde": [{ "label": "Almond Dragoturkey", "count": 18 }, { "label": "Golden Seemyool", "count": 10 }],\n    "sterile": [{ "label": "Crimson Rhineetle", "count": 13 }]\n  }\n}`
                : `{\n  "batches": {\n    "feconde": [{ "label": "Dragodinde Amande", "count": 18 }, { "label": "Muldo Doré", "count": 10 }],\n    "sterile": [{ "label": "Volkorne Pourpre", "count": 13 }]\n  }\n}`
            }
            className="w-full rounded-md border border-white/10 bg-[#0c0d10] p-3 font-mono text-xs text-zinc-100 focus:border-amber-400 focus:outline-none"
          />

          {livePreview && (
            <div className="rounded-lg border border-white/10 bg-[#0c0d10] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-zinc-200">
                  {isEn ? 'Detected preview (' : 'Aperçu détecté ('}
                  {livePreview.mode === 'unified_batches'
                    ? isEn
                      ? 'Unified multi-batch format'
                      : 'Format unifié multi-lots'
                    : isEn
                    ? 'Legacy format'
                    : 'Format legacy'}
                  )
                </span>
                {totalMountsInPreview > 0 && (
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                    <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 text-emerald-300 tabular-nums">
                      {isEn ? 'Exact sex:' : 'Sexe exact :'} {totalExactMountsInPreview}{' '}
                      {formatMountUnit(totalExactMountsInPreview)} ({exactMountsPctInPreview}%)
                    </span>
                    {totalEstimatedMountsInPreview > 0 && (
                      <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 text-zinc-300 tabular-nums">
                        {isEn ? 'Estimated sex:' : 'Sexe estimé :'} {totalEstimatedMountsInPreview}{' '}
                        {formatMountUnit(totalEstimatedMountsInPreview)} ({estimatedMountsPctInPreview}%)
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
                          <span>{getSpeciesName(spKey, true)}</span>
                          <span className="font-mono text-zinc-200 tabular-nums">{spTotal}</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 font-mono text-xs tabular-nums">
                          <span className="text-emerald-300">
                            {isEn ? `Breed: ${sum.fecond}` : `Féc: ${sum.fecond}`}
                          </span>
                          <span className="text-sky-300">
                            {isEn ? `· Fert: ${sum.fertile}` : `· Enclos: ${sum.fertile}`}
                          </span>
                          <span className="text-rose-300">
                            {isEn ? `· Ster: ${sum.sterile}` : `· Sté: ${sum.sterile}`}
                          </span>
                        </div>
                        {sum.estimatedMaleMounts > 0 && (
                          <div className="font-mono text-xs text-zinc-400 tabular-nums">
                            {isEn ? 'Estimated sex:' : 'Sexe estimé :'} {sum.estimatedMaleMounts} / {spTotal}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {livePreview.mode === 'legacy_entries' && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                  <span>
                    {isEn
                      ? 'Default status (if omitted in legacy JSON):'
                      : 'Statut par défaut (si absent du JSON legacy) :'}
                  </span>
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
                        ? t('status.fecond.plural')
                        : st === 'fertile'
                        ? isEn
                          ? 'Fertile (Paddock)'
                          : 'Non fécondes (Enclos)'
                        : t('status.sterile.plural')}
                    </button>
                  ))}
                </div>
              )}

              {livePreview.warnings.length > 0 && (
                <div className="rounded-md border border-amber-400/35 bg-[#13151a] p-2.5 text-xs text-amber-200 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                    <span>
                      {isEn
                        ? `${livePreview.warnings.length} unrecognized label(s) or entry(ies):`
                        : `${livePreview.warnings.length} libellé(s) ou entrée(s) non reconnue(s) :`}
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
              <span>
                {isEn
                  ? 'Completely replace imported categories'
                  : 'Remplacer entièrement les catégories importées'}
              </span>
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
                {isEn ? 'Apply global import' : 'Appliquer l’import global'}
              </button>
              <button
                type="button"
                disabled={!jsonInput.trim()}
                onClick={() => handleApplyImport(true)}
                title={
                  isEn
                    ? 'Updates only the male/female split on existing stable totals'
                    : 'Met uniquement à jour la répartition mâles/femelles sur les totaux déjà en étable'
                }
                className={`rounded-md border px-3.5 py-1.5 text-sm font-semibold transition ${
                  jsonInput.trim()
                    ? 'border-white/10 bg-[#1a1d24] text-zinc-200 hover:border-white/25 hover:bg-zinc-800'
                    : 'cursor-not-allowed border-white/5 bg-[#13151a] text-zinc-600'
                }`}
              >
                {isEn ? 'Update males only' : 'Mettre à jour les mâles seuls'}
              </button>
            </div>
          </div>

          {pendingOverwrite && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/40 bg-[#0c0d10] px-3.5 py-2.5 text-zinc-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  {isEn ? (
                    <>
                      This import will replace <strong>{pendingOverwrite.existingCount} mount(s)</strong>{' '}
                      with <strong>{pendingOverwrite.incomingCount} mount(s)</strong> in the imported
                      categories.
                    </>
                  ) : (
                    <>
                      Cet import va remplacer{' '}
                      <strong>{pendingOverwrite.existingCount} monture(s)</strong> actuelles par{' '}
                      <strong>{pendingOverwrite.incomingCount} monture(s)</strong> dans les catégories
                      importées.
                    </>
                  )}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => commitImport(pendingOverwrite.result, true)}
                  className="rounded-md bg-[#f5b82e] px-3 py-1.5 text-xs font-bold text-[#0c0d10] hover:bg-[#f7c54d]"
                >
                  {isEn ? 'Confirm replace' : 'Confirmer le remplacement'}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingOverwrite(null)}
                  className="rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white"
                >
                  {t('common.cancel')}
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
                    {isEn
                      ? `View ${importFeedback.warnings.length} detailed warning(s)`
                      : `Voir les ${importFeedback.warnings.length} avertissement(s) détaillé(s)`}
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

      {/* Dedicated G1 Carriers bucket */}
      {showCarrierCard && (
        <section
          aria-label={isEn ? 'G1 carriers of G9' : 'G1 porteuses de G9'}
          className="rounded-xl border border-amber-400/25 bg-[#13151a] p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-zinc-100">
              {isEn ? 'G1 carriers of G9' : 'G1 porteuses de G9'}
            </h2>
            <p className="text-xs text-zinc-400">
              {isEn
                ? 'Separated from the main stable: keep them strictly apart from pure G1s in-game (do not import via OCR here).'
                : "Séparées de l'étable principale : en jeu, garde-les bien à part des G1 pures (ne pas importer par OCR ici)."}
            </p>
          </div>

          <div className="grid gap-2.5 lg:grid-cols-2">
            {carrierG9Ids.map((g9Id) => {
              const g9Node = meta.byId[g9Id];
              if (!g9Node) return null;
              const neutralG1Node = genetonPlan.neutralG1Id
                ? meta.byId[genetonPlan.neutralG1Id]
                : null;
              const cCounts = carriers[g9Id] ?? {
                fecond: { M: 0, F: 0 },
                fertile: { M: 0, F: 0 },
                sterile: { M: 0, F: 0 },
              };
              const isActivePair = genetonPlan.parentG9Pair?.includes(g9Id) ?? false;
              const isExpanded = Boolean(expandedCarriers[g9Id]);

              return (
                <div
                  key={g9Id}
                  className="rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-2.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <CarrierMountBadge g1Node={neutralG1Node} g9Node={g9Node} compact />
                      {isActivePair && (
                        <span className="rounded border border-emerald-400/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold text-emerald-200">
                          {t('common.active')}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 ml-auto">
                      <span className="font-mono text-xs text-zinc-300 tabular-nums whitespace-nowrap">
                        <span className="text-emerald-300">
                          {isEn ? 'Breed.' : 'Féc.'} {cCounts.fecond.M}♂·{cCounts.fecond.F}♀
                        </span>
                        <span className="mx-1.5 text-zinc-600">·</span>
                        <span className="text-sky-300">
                          {isEn ? 'Fert.' : 'Encl.'} {cCounts.fertile.M}♂·{cCounts.fertile.F}♀
                        </span>
                        <span className="mx-1.5 text-zinc-600">·</span>
                        <span className="text-rose-300">
                          {isEn ? 'Ster.' : 'Sté.'} {cCounts.sterile.M}♂·{cCounts.sterile.F}♀
                        </span>
                      </span>

                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedCarriers((prev) => ({
                            ...prev,
                            [g9Id]: !prev[g9Id],
                          }))
                        }
                        className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                          isExpanded
                            ? 'border-amber-400/40 bg-amber-400/15 text-amber-200'
                            : 'border-white/15 bg-[#1a1d24] text-zinc-200 hover:border-white/30 hover:bg-zinc-800'
                        }`}
                      >
                        {isExpanded ? t('common.close') : isEn ? 'Edit' : 'Modifier'}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="grid gap-2 sm:grid-cols-3 border-t border-white/10 pt-2.5">
                      {(
                        [
                          { id: 'fecond', label: t('status.fecond.plural'), color: 'text-emerald-300' },
                          { id: 'fertile', label: t('status.fertile.plural'), color: 'text-sky-300' },
                          { id: 'sterile', label: t('status.sterile.plural'), color: 'text-rose-300' },
                        ] as const
                      ).map((bucket) => (
                        <div
                          key={bucket.id}
                          className="rounded-md border border-white/10 bg-[#13151a] p-2 space-y-1.5"
                        >
                          <div className={`text-[0.6875rem] font-semibold ${bucket.color}`}>
                            {bucket.label}
                          </div>
                          {(['M', 'F'] as const).map((sex) => (
                            <div
                              key={sex}
                              className="flex items-center justify-between gap-1"
                            >
                              <SexIcon
                                sex={sex}
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  sex === 'M' ? 'text-sky-400' : 'text-pink-400'
                                }`}
                              />
                              <div className="flex items-center gap-0.5">
                                <button
                                  type="button"
                                  aria-label={`Retirer 1 porteuse ${g9Node.name} ${bucket.label} ${sex === 'M' ? 'mâle' : 'femelle'}`}
                                  onClick={() =>
                                    adjustGenetonCarrierDelta(g9Id, bucket.id, sex, -1)
                                  }
                                  className="flex h-6 w-6 items-center justify-center rounded border border-white/10 bg-[#1a1d24] text-xs font-bold text-zinc-200 hover:bg-zinc-800"
                                >
                                  -
                                </button>
                                <NumericDraftInput
                                  min={0}
                                  ariaLabel={`Nombre de porteuses ${g9Node.name} ${bucket.label} ${sex === 'M' ? 'mâles' : 'femelles'}`}
                                  value={cCounts[bucket.id][sex]}
                                  onCommit={(val) =>
                                    updateGenetonCarrierCount(g9Id, bucket.id, sex, val)
                                  }
                                  className={`no-spinners h-6 w-9 rounded border border-white/10 bg-[#0c0d10] text-center font-mono text-xs font-semibold tabular-nums focus:outline-none ${
                                    sex === 'M'
                                      ? 'text-sky-200 focus:border-sky-400'
                                      : 'text-pink-200 focus:border-pink-400'
                                  }`}
                                />
                                <button
                                  type="button"
                                  aria-label={`Ajouter 1 porteuse ${g9Node.name} ${bucket.label} ${sex === 'M' ? 'mâle' : 'femelle'}`}
                                  onClick={() =>
                                    adjustGenetonCarrierDelta(g9Id, bucket.id, sex, 1)
                                  }
                                  className="flex h-6 w-6 items-center justify-center rounded border border-white/10 bg-[#1a1d24] text-xs font-bold text-zinc-200 hover:bg-zinc-800"
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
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
            {isEn ? `Stable — ${spPlural}` : `Étable — ${spPlural}`}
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
              <span>{isEn ? 'Import' : 'Importer'}</span>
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
                  <span>{isEn ? 'G1 Captures' : 'Captures G1'}</span>
                ) : shouldGoEnclosure ? (
                  <span>{isEn ? 'Go to paddocks' : 'Passer aux enclos'}</span>
                ) : (
                  <span>{isEn ? 'Go to matings' : 'Passer aux accouplements'}</span>
                )}
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* 4 Sub-tabs row */}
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
            <span>{isEn ? 'G1 Captures' : 'Captures G1'}</span>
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
                label: isEn ? 'Breedable (Ready)' : 'Fécondes (Prêtes)',
                tot: totalsByStatus.fecond,
              },
              {
                id: 'fertile',
                label: isEn ? 'Fertile (Paddock)' : 'Non fécondes (Enclos)',
                tot: totalsByStatus.fertile,
              },
              {
                id: 'sterile',
                label: isEn ? 'Sterile (Sort)' : 'Stériles (À trier)',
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
                  {isEn
                    ? `Recommended G1 captures — ${captureZoneLabel}`
                    : `Captures G1 conseillées — ${captureZoneLabel}`}
                </h2>
                <CaptureTravelCommand travel={meta.captureTravel} />
              </div>

              {sessionStats ? (
                <div className="flex flex-wrap items-center gap-2.5">
                  <p className="text-sm text-zinc-400 tabular-nums">
                    Session:{' '}
                    <strong className="font-mono font-semibold text-zinc-100">
                      {sessionStats.done}/{sessionStats.totalTarget}
                    </strong>{' '}
                    · {isEn ? 'Left' : 'Reste'}{' '}
                    <strong className="font-mono font-semibold text-zinc-100">
                      {sessionStats.remaining}
                    </strong>
                    {totalTheoreticalCaptures > 0 && (
                      <>
                        {' '}
                        · {isEn ? 'Theoretical total:' : 'Total théorique :'}{' '}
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
                    title={
                      isEn
                        ? 'Reset capture session and recalculate needs from current stock'
                        : 'Réinitialiser la session de capture et recalculer les besoins selon le stock actuel'
                    }
                    className="inline-flex items-center rounded-md border border-white/10 bg-[#1a1d24] px-2.5 py-1 text-xs font-semibold text-zinc-300 transition hover:border-white/25 hover:bg-zinc-800 hover:text-zinc-100"
                  >
                    <span>{isEn ? 'Reset / Recalculate' : 'Réinitialiser / Recalculer'}</span>
                  </button>
                </div>
              ) : (
                activeCaptureSuggestions.length > 0 && (
                  <p className="text-sm text-zinc-400 tabular-nums">
                    {isEn ? 'Capture now:' : 'À capturer maintenant :'}{' '}
                    <strong className="font-mono font-semibold text-zinc-100">
                      {totalImmediateCaptures}
                    </strong>{' '}
                    · {isEn ? 'Theoretical total:' : 'Total théorique :'}{' '}
                    <strong className="font-mono font-semibold text-zinc-100">
                      {totalTheoreticalCaptures}
                    </strong>{' '}
                    {isGenetonMode
                      ? isEn
                        ? '(pure G1 for duplication)'
                        : '(G1 pures pour duplication)'
                      : isEn
                      ? '(paddocks shared across 3 species)'
                      : '(enclos partagés 3 espèces)'}
                  </p>
                )
              )}
            </div>

            {orderedCaptureSuggestions.length === 0 ? (
              isGenetonMode && genetonPlan.loopStatus === 'no_g9' && !hasAnyCarrierStock ? (
                <p className="rounded-lg border border-white/10 bg-[#0c0d10] px-4 py-3 text-sm text-zinc-400">
                  {isEn
                    ? 'No G1 captures needed until a G9 or carrier is in stock.'
                    : "Aucune capture G1 requise tant qu'aucune G9 ou porteuse n'est en stock."}
                </p>
              ) : (
                <p className="rounded-lg border border-white/10 bg-[#0c0d10] px-4 py-3 text-sm text-emerald-300">
                  {isEn
                    ? 'Your G1 stock already covers all current needs.'
                    : 'Ton stock de G1 couvre déjà tous les besoins actuels.'}
                </p>
              )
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
                                  {isEn ? 'Done' : 'Fait'} ({sessionEntry.done}/{sessionEntry.target})
                                </span>
                              </span>
                            ) : (
                              <span title={sessionEntry.impactLabel} className={badge.className}>
                                {badge.dotClassName && (
                                  <span className={badge.dotClassName} aria-hidden="true" />
                                )}
                                <span>
                                  {sessionEntry.urgency === 'immediate'
                                    ? 'Urgent'
                                    : isEn
                                    ? 'G2+ Relay'
                                    : 'Relais G2+'}{' '}
                                  · {sessionEntry.done}/{sessionEntry.target}
                                </span>
                              </span>
                            )
                          ) : (
                            <span title={cap.impactLabel} className={badge.className}>
                              {badge.dotClassName && (
                                <span className={badge.dotClassName} aria-hidden="true" />
                              )}
                              <span>
                                {isEn
                                  ? cap.urgency === 'immediate'
                                    ? `Urgent · +${cap.immediateCount}`
                                    : cap.urgency === 'pipeline'
                                    ? `G2+ Relay · +${cap.immediateCount}`
                                    : 'Long-term'
                                  : badge.formatLabel(cap.immediateCount)}
                              </span>
                            </span>
                          )}
                          <MountBadge node={node} sex={cap.sex} showGen={false} compact />
                        </div>
                        {(!isGenetonMode ||
                          (cap.immediateCount > 0 &&
                            cap.recommendedCount !== cap.immediateCount)) && (
                          <p className="font-mono text-xs text-zinc-400 tabular-nums">
                            {isGenetonMode
                              ? isEn
                                ? `${cap.immediateCount} immediate · ${cap.recommendedCount} total`
                                : `${cap.immediateCount} immédiate(s) · ${cap.recommendedCount} au total`
                              : isEn
                              ? `~${cap.recommendedCount} long-term · ${cap.proportionPercent}%`
                              : `~${cap.recommendedCount} à terme · ${cap.proportionPercent}%`}
                          </p>
                        )}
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
                          title={
                            isEn
                              ? 'Adds +1 as Fertile (to train in paddock)'
                              : 'Ajoute +1 en Non féconde (à monter en enclos)'
                          }
                          className={`inline-flex min-h-8 items-center whitespace-nowrap rounded-md border border-white/10 bg-[#1a1d24] px-3 py-1.5 font-mono text-xs font-semibold text-zinc-200 tabular-nums transition hover:border-white/25 hover:bg-zinc-800 hover:text-zinc-100 ${
                            isBeginnerStep0 && capIdx === 0 ? 'animate-beginner-cue' : ''
                          }`}
                        >
                          {isEn ? '+1 Paddock' : '+1 Enclos'}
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
              aria-label={isEn ? `Filter mounts (${spSingle})` : `Filtrer les montures (${spSingle})`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isEn ? `Filter (${spSingle})...` : `Filtrer (${spSingle})...`}
              className="w-full rounded-md border border-white/10 bg-[#0c0d10] py-2 pl-9 pr-8 text-sm text-zinc-100 focus:border-amber-400 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label={isEn ? 'Clear search' : 'Effacer la recherche'}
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
              {t('common.all')}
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
            <span>{isEn ? 'All colors' : 'Toutes les couleurs'}</span>
          </label>
        </div>

        {/* Empty stable inline guide */}
        {isStableEmpty && onboardingDismissed && !suppressQuickStart && !importOpen && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-2 text-xs text-zinc-300">
            {isGuideBreadcrumbActive ? (
              <>
                <span>
                  {isEn
                    ? `Reading guide — Ch. ${activeGuideMeta.step} (${activeGuideMeta.name}).`
                    : `Lecture du guide en cours — Ch. ${activeGuideMeta.step} (${activeGuideMeta.name}).`}
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={resumeGuide}
                    className="inline-flex items-center gap-1 rounded bg-[#f5b82e] px-2.5 py-1 font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
                  >
                    <span>
                      {isEn
                        ? `Resume Guide — Ch. ${activeGuideMeta.step} (${activeGuideMeta.name})`
                        : `Reprendre le Guide — Ch. ${activeGuideMeta.step} (${activeGuideMeta.name})`}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={dismissGuideProgress}
                    className="font-medium text-zinc-400 underline decoration-white/20 underline-offset-4 transition hover:text-zinc-200"
                  >
                    {isEn ? 'Dismiss guide' : 'Ignorer le guide'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <span>
                  {isEn ? (
                    <>
                      Empty stable: enter your G1s below, import via screenshot, or check{' '}
                      <strong className="text-zinc-100">G1 Captures</strong>.
                    </>
                  ) : (
                    <>
                      Étable vide : saisis tes G1 ci-dessous, importe via screenshot ou consulte{' '}
                      <strong className="text-zinc-100">Captures G1</strong>.
                    </>
                  )}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setImportOpen(true)}
                    className="rounded border border-white/15 bg-[#1a1d24] px-2.5 py-1 font-semibold text-zinc-200 transition hover:border-white/[0.28] hover:bg-[#27272a]"
                  >
                    {isEn ? 'Import' : 'Importer'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setStableSubTab('captures')}
                    className="rounded border border-white/15 bg-[#1a1d24] px-2.5 py-1 font-semibold text-zinc-200 transition hover:border-white/[0.28] hover:bg-[#27272a]"
                  >
                    {isEn ? 'G1 Captures' : 'Captures G1'}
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
                {isEn ? 'No mounts in this category.' : 'Aucune monture dans cette catégorie.'}
              </p>
              <p className="mt-1">
                {!showEmpty
                  ? isEn
                    ? 'Show G1 mounts to enter your starting captures or use screenshot import.'
                    : 'Affiche les montures G1 pour saisir tes captures de départ ou utilise l’import via screenshot.'
                  : isEn
                  ? 'No mounts match the current filters.'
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
                      {isEn
                        ? `Resume Guide — Ch. ${activeGuideMeta.step} (${activeGuideMeta.name})`
                        : `Reprendre le Guide — Ch. ${activeGuideMeta.step} (${activeGuideMeta.name})`}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={dismissGuideProgress}
                    className="text-xs font-medium text-zinc-400 underline decoration-white/20 underline-offset-4 transition hover:text-zinc-200"
                  >
                    {isEn ? 'Dismiss guide' : 'Ignorer le guide'}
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
                    <span>{isEn ? 'Show wild G1s' : 'Afficher les G1 sauvages'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowEmpty(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:bg-zinc-800"
                  >
                    <span>{isEn ? 'All colors' : 'Toutes les couleurs'}</span>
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
                  <span>{isEn ? 'Reset filters' : 'Réinitialiser les filtres'}</span>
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
                        {node.stats.map((s) => formatStats(s)).join(' · ')}
                      </p>
                    </div>

                    {total > 0 && (
                      <div className="flex h-8 min-w-8 shrink-0 items-center justify-end sm:hidden">
                        <ConfirmActionButton
                          label={<Trash2 className="h-4 w-4" />}
                          confirmLabel={isEn ? 'Clear' : 'Vider'}
                          title={isEn ? 'Set this row to 0' : 'Mettre cette ligne à 0'}
                          ariaLabel={isEn ? `Clear ${getMountName(node)}` : `Mettre ${node.name} à 0`}
                          onConfirm={() => clearNodeStock(node.id, statusView)}
                          className="flex h-8 w-8 items-center justify-center rounded text-zinc-500 transition hover:bg-rose-500/15 hover:text-rose-300"
                        />
                      </div>
                    )}
                  </div>

                  {/* Male & Female Counters + Fixed Trash Slot */}
                  <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:flex-nowrap sm:justify-start sm:gap-2.5">
                    <div className="flex items-center gap-1">
                      <SexIcon sex="M" className="h-4 w-4 text-sky-400" title={t('sex.male.plural')} />
                      <button
                        type="button"
                        aria-label={isEn ? `Remove 1 ${getMountName(node)} male` : `Retirer 1 ${node.name} mâle`}
                        onClick={() => adjustStockDelta(node.id, statusView, 'M', -1)}
                        className="flex h-8 w-8 items-center justify-center rounded border border-white/10 bg-[#1a1d24] text-base font-bold text-zinc-200 hover:bg-zinc-800"
                      >
                        -
                      </button>
                      <NumericDraftInput
                        min={0}
                        ariaLabel={isEn ? `Number of ${getMountName(node)} males` : `Nombre de ${node.name} mâles`}
                        value={counts.M}
                        onCommit={(val) => updateStockCount(node.id, statusView, 'M', val)}
                        className="no-spinners h-8 w-12 rounded border border-white/10 bg-[#13151a] text-center font-mono text-sm font-semibold text-sky-200 tabular-nums focus:border-sky-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label={isEn ? `Add 1 ${getMountName(node)} male` : `Ajouter 1 ${node.name} mâle`}
                        onClick={() => adjustStockDelta(node.id, statusView, 'M', 1)}
                        className="flex h-8 w-8 items-center justify-center rounded border border-white/10 bg-[#1a1d24] text-base font-bold text-zinc-200 hover:bg-zinc-800"
                      >
                        +
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <SexIcon sex="F" className="h-4 w-4 text-pink-400" title={t('sex.female.plural')} />
                      <button
                        type="button"
                        aria-label={isEn ? `Remove 1 ${getMountName(node)} female` : `Retirer 1 ${node.name} femelle`}
                        onClick={() => adjustStockDelta(node.id, statusView, 'F', -1)}
                        className="flex h-8 w-8 items-center justify-center rounded border border-white/10 bg-[#1a1d24] text-base font-bold text-zinc-200 hover:bg-zinc-800"
                      >
                        -
                      </button>
                      <NumericDraftInput
                        min={0}
                        ariaLabel={isEn ? `Number of ${getMountName(node)} females` : `Nombre de ${node.name} femelles`}
                        value={counts.F}
                        onCommit={(val) => updateStockCount(node.id, statusView, 'F', val)}
                        className="no-spinners h-8 w-12 rounded border border-white/10 bg-[#13151a] text-center font-mono text-sm font-semibold text-pink-200 tabular-nums focus:border-pink-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label={isEn ? `Add 1 ${getMountName(node)} female` : `Ajouter 1 ${node.name} femelle`}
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
                          confirmLabel={isEn ? 'Clear' : 'Vider'}
                          title={isEn ? 'Set this row to 0' : 'Mettre cette ligne à 0'}
                          ariaLabel={isEn ? `Clear ${getMountName(node)}` : `Mettre ${node.name} à 0`}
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
