import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  RefreshCw,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  Info,
  ChevronDown,
  Search,
  X,
} from 'lucide-react';
import { SPECIES_REGISTRY } from '../../data';
import { useI18n } from '../../i18n';
import { getExtractionYield } from '../../engine/cloningOptimizer';
import { getDirectDependentChildren } from '../../engine/demandSolver';
import {
  computeG10BonusLinesForLines,
  computeRestingMountsForLines,
} from '../../engine/matingPlanner';
import { getPossibleFailureOutcomes } from '../../engine/matingOutcomes';
import {
  GUIDE_CHAPTER_META,
  useBreedingStore,
  CelebrationAnchor,
} from '../../store/useBreedingStore';
import {
  MatingLine,
  MountNode,
  RestingMountInfo,
  RestingUnblockAction,
  Sex,
} from '../../types/breeding';
import { MountBadge } from '../common/MountBadge';
import { DofusAssetIcon } from '../common/DofusAssetIcon';
import { SexIcon } from '../common/SexIcon';
import { PhaseTag, renderWithPhaseTags } from '../common/PhaseTag';
import { createMountSearchMatcher } from '../../utils/search';
import {
  MatingFailurePanelState,
  MatingLineSnapshot,
  clearFailSearchAfterBaby,
  closeFailurePanel,
  createInitialMatingFailurePanelState,
  getOrderedPlannedReadyLines,
  groupIncompleteLinesByGen,
  navigateFocusedMatingLine,
  popPendingFailBaby,
  resetPanelAfterReproCommit,
  resolveMatingLineTransition,
  shouldBlockDigitShortcut,
  toggleFailurePanelChevron,
} from '../../utils/matingSelection';

function getMatingAnchor(
  lineId: string,
  preferredEl?: HTMLElement | null,
  fallbackActionKey?: 'M' | 'F'
): CelebrationAnchor | undefined {
  if (typeof document === 'undefined') return undefined;
  const escapedId = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(lineId) : lineId;
  const targetEl =
    preferredEl ??
    (fallbackActionKey
      ? (document.querySelector(
          `[data-mating-action="${escapedId}-${fallbackActionKey}"]`
        ) as HTMLElement | null)
      : null) ??
    (document.querySelector(
      `[data-mating-line-id="${escapedId}"]`
    ) as HTMLElement | null);

  if (!targetEl) return undefined;
  const rect = targetEl.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return undefined;
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  };
}

export const MatingPhase: React.FC = () => {
  const {
    state,
    activeMatingLines,
    matingDiffSummary,
    lastReoptimizeEvent,
    computedPlan,
    undoEventNonce,
    recalculateMatingWave,
    setAutoReoptimizeMating,
    recordMatingAttempt,
    recordG10BonusMating,
    setActiveTab,
    openStableCaptures,
    notifyToast,
    resumeGuide,
    dismissGuideProgress,
  } = useBreedingStore();

  const sp = state.activeSpecies;
  const meta = SPECIES_REGISTRY[sp];
  const stock = state.stocks[sp];
  const ach = state.achievements[sp];
  const autoReoptimize = state.autoReoptimizeMating;
  const { locale, getMountName, getSpeciesName, getResourceName } = useI18n();
  const isEn = locale === 'en';

  const [panelUi, setPanelUi] = useState<MatingFailurePanelState>(
    createInitialMatingFailurePanelState
  );
  const {
    isFailurePanelOpen,
    focusedLineId,
    failSearch,
    failShowAllAncestors,
    failReproMode,
    pendingFailBabies,
  } = panelUi;
  const [completedOpen, setCompletedOpen] = useState(false);
  const [restingOpen, setRestingOpen] = useState(
    () => activeMatingLines.length === 0
  );
  const [highlightedLineIds, setHighlightedLineIds] = useState<Set<string>>(() => new Set());
  const [topLineFlashId, setTopLineFlashId] = useState<string | null>(null);
  const prevPlannedReadyOrderRef = useRef<string[]>([]);
  const prevLinesSnapshotRef = useRef<MatingLineSnapshot[]>([]);
  const prevReoptNonceRef = useRef<number | null>(null);
  const prevSpeciesRef = useRef(sp);
  const lastLetterKeyAtRef = useRef(0);
  const prevUndoEventNonceRef = useRef(undoEventNonce);

  const guideProgress = state.onboarding.guideProgress;
  const isGuideBreadcrumbActive = Boolean(guideProgress?.active);
  const activeGuideMeta = guideProgress
    ? GUIDE_CHAPTER_META[guideProgress.lastChapter]
    : GUIDE_CHAPTER_META[1];
  const isBeginnerStep2 =
    state.onboarding.mode === 'beginner_guide' &&
    state.onboarding.status === 'in_progress' &&
    !guideProgress?.active &&
    !state.isDemo &&
    state.onboarding.beginnerStep === 2;

  const closeFailDrawer = () => {
    setPanelUi((prev) => closeFailurePanel(prev));
  };

  const toggleFailDrawer = (lineId: string, canSelect: boolean) => {
    setPanelUi((prev) =>
      toggleFailurePanelChevron(prev, lineId, activeKeyboardLine?.id ?? null, canSelect)
    );
  };

  const hasEstimatedFecond = useMemo(
    () =>
      Object.values(stock).some(
        (sc) => sc.sexEstimated?.fecond === true && sc.fecond.M + sc.fecond.F > 0
      ),
    [stock]
  );

  const summary = useMemo(() => {
    let planned = 0;
    let completed = 0;
    let succM = 0;
    let succF = 0;
    let fails = 0;

    for (const l of activeMatingLines) {
      planned += l.plannedCount;
      completed += l.completedCount;
      succM += l.targetSuccessesM;
      succF += l.targetSuccessesF;
      fails += l.failuresCount;
    }

    let totalFecond = 0;
    let totalFertile = 0;
    let totalSterile = 0;
    for (const counts of Object.values(stock)) {
      totalFecond += counts.fecond.M + counts.fecond.F;
      totalFertile += counts.fertile.M + counts.fertile.F;
      totalSterile += counts.sterile.M + counts.sterile.F;
    }

    return {
      planned,
      completed,
      succTotal: succM + succF,
      succM,
      succF,
      fails,
      totalFecond,
      totalFertile,
      totalSterile,
    };
  }, [activeMatingLines, stock]);

  const { activeLines, completedLines } = useMemo(() => {
    const active: MatingLine[] = [];
    const completed: MatingLine[] = [];
    for (const line of activeMatingLines) {
      if (line.completedCount >= line.plannedCount) {
        completed.push(line);
      } else {
        active.push(line);
      }
    }
    return { activeLines: active, completedLines: completed };
  }, [activeMatingLines]);

  const groupedByGen = useMemo(
    () => groupIncompleteLinesByGen(activeLines),
    [activeLines]
  );

  // Actionable lines ordered as rendered (for 1/2/3 & ArrowUp/ArrowDown keyboard targeting)
  const { plannedReady, overflowReady, actionableLines } = useMemo(() => {
    const planned = getOrderedPlannedReadyLines(groupedByGen, stock);
    const overflow: MatingLine[] = [];
    if (completedOpen) {
      for (const l of completedLines) {
        const availM = stock[l.maleId]?.fecond.M ?? 0;
        const availF = stock[l.femaleId]?.fecond.F ?? 0;
        if (availM >= 1 && availF >= 1) {
          overflow.push(l);
        }
      }
    }
    return {
      plannedReady: planned,
      overflowReady: overflow,
      actionableLines: [...planned, ...overflow],
    };
  }, [groupedByGen, completedLines, completedOpen, stock]);

  // Subtle ~1.5s highlight on newly added or reallocated lines after reoptimization
  useEffect(() => {
    if (!lastReoptimizeEvent || lastReoptimizeEvent.species !== sp) {
      setHighlightedLineIds(new Set());
      return;
    }
    if (lastReoptimizeEvent.lineIds.length === 0) return;
    setHighlightedLineIds(new Set(lastReoptimizeEvent.lineIds));
    const timer = window.setTimeout(() => {
      setHighlightedLineIds(new Set());
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [lastReoptimizeEvent, sp]);

  useEffect(() => {
    if (!topLineFlashId) return;
    const timer = window.setTimeout(() => {
      setTopLineFlashId(null);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [topLineFlashId]);

  useEffect(() => {
    if (undoEventNonce === prevUndoEventNonceRef.current) return;
    prevUndoEventNonceRef.current = undoEventNonce;
    setPanelUi((prev) =>
      prev.pendingFailBabies.length === 0 && !prev.failReproMode
        ? prev
        : {
            ...prev,
            failReproMode: false,
            pendingFailBabies: [],
          }
    );
  }, [undoEventNonce]);

  useEffect(() => {
    if (activeMatingLines.length === 0) {
      setRestingOpen(true);
    }
  }, [activeMatingLines.length]);

  const effectiveG10BonusLines = useMemo(() => {
    if (!state.sessionLines[sp] || state.sessionLines[sp]!.length === 0) {
      return computedPlan.g10BonusLines;
    }
    return computeG10BonusLinesForLines({
      species: sp,
      stock,
      achievements: ach,
      lines: activeMatingLines,
      locale,
    });
  }, [
    state.sessionLines,
    sp,
    stock,
    ach,
    activeMatingLines,
    computedPlan.g10BonusLines,
    locale,
  ]);

  const effectiveRestingMounts = useMemo(() => {
    if (!state.sessionLines[sp] || state.sessionLines[sp]!.length === 0) {
      return computedPlan.restingMounts;
    }
    return computeRestingMountsForLines({
      species: sp,
      stock,
      demand: computedPlan.demand,
      lines: activeMatingLines,
      g10BonusLines: effectiveG10BonusLines,
      captureSuggestions: computedPlan.captureSuggestions,
      locale,
    });
  }, [
    state.sessionLines,
    sp,
    stock,
    activeMatingLines,
    effectiveG10BonusLines,
    computedPlan.demand,
    computedPlan.restingMounts,
    computedPlan.captureSuggestions,
    locale,
  ]);

  const g10ResourceLabel = getResourceName(sp);
  const g10BabyYield = getExtractionYield(10, 1);
  const g10BonusTotalPairs = useMemo(
    () => effectiveG10BonusLines.reduce((sum, l) => sum + l.plannedCount, 0),
    [effectiveG10BonusLines]
  );

  const restingSummary = useMemo(() => {
    const order: RestingUnblockAction[] = ['enclosure', 'cloning', 'captures', 'none'];
    const byAction: Record<RestingUnblockAction, RestingMountInfo[]> = {
      enclosure: [],
      cloning: [],
      captures: [],
      none: [],
    };
    let total = 0;
    for (const r of effectiveRestingMounts) {
      const action: RestingUnblockAction = r.diagnostic?.unblockAction ?? 'none';
      byAction[action].push(r);
      total += r.count;
    }
    const groups = order
      .map((action) => ({
        action,
        items: byAction[action],
        count: byAction[action].reduce((sum, item) => sum + item.count, 0),
      }))
      .filter((g) => g.items.length > 0);
    return { total, groups };
  }, [effectiveRestingMounts]);

  // Snap keyboard focus to top displayed incomplete line on line finish or reoptimization while keeping panel open state
  useLayoutEffect(() => {
    const speciesChanged = prevSpeciesRef.current !== sp;
    const plannedReadyIds = plannedReady.map((l) => l.id);
    const overflowReadyIds = overflowReady.map((l) => l.id);
    const linesSnapshot: MatingLineSnapshot[] = activeMatingLines.map((l) => ({
      id: l.id,
      plannedCount: l.plannedCount,
      completedCount: l.completedCount,
    }));
    const currentReoptNonce =
      lastReoptimizeEvent && lastReoptimizeEvent.species === sp
        ? lastReoptimizeEvent.nonce
        : null;

    const transition = resolveMatingLineTransition({
      speciesChanged,
      focusedLineId,
      isFailurePanelOpen,
      prevPlannedReadyIds: prevPlannedReadyOrderRef.current,
      plannedReadyIds,
      overflowReadyIds,
      prevLinesSnapshot: prevLinesSnapshotRef.current,
      linesSnapshot,
      prevReoptimizeNonce: prevReoptNonceRef.current,
      reoptimizeNonce: currentReoptNonce,
    });

    if (transition.shouldFlashTopLine && transition.nextFocusedLineId) {
      setTopLineFlashId(transition.nextFocusedLineId);
    }

    if (transition.nextFocusedLineId !== focusedLineId || transition.shouldResetFailSearch) {
      setPanelUi((prev) => ({
        ...prev,
        focusedLineId: transition.nextFocusedLineId,
        failSearch: transition.shouldResetFailSearch ? '' : prev.failSearch,
        failReproMode: transition.shouldResetFailSearch ? false : prev.failReproMode,
        pendingFailBabies: transition.shouldResetFailSearch ? [] : prev.pendingFailBabies,
      }));
    }

    prevSpeciesRef.current = sp;
    prevPlannedReadyOrderRef.current = plannedReadyIds;
    prevLinesSnapshotRef.current = linesSnapshot;
    prevReoptNonceRef.current = currentReoptNonce;
  }, [
    sp,
    activeMatingLines,
    plannedReady,
    overflowReady,
    focusedLineId,
    isFailurePanelOpen,
    lastReoptimizeEvent,
  ]);

  const activeKeyboardLine = useMemo(() => {
    if (actionableLines.length === 0) return null;
    if (focusedLineId) {
      const found = actionableLines.find((l) => l.id === focusedLineId);
      if (found) return found;
    }
    return actionableLines[0];
  }, [actionableLines, focusedLineId]);

  // Close failure drawer on Escape
  useEffect(() => {
    if (!isFailurePanelOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeFailDrawer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFailurePanelOpen]);

  // Intercept Ctrl+Z locally when 2-baby (Repro) mode has a pending baby selected
  useEffect(() => {
    if (pendingFailBabies.length === 0) return;
    const onCaptureUndo = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        e.preventDefault();
        e.stopPropagation();
        setPanelUi((prev) => popPendingFailBaby(prev));
        notifyToast(
          isEn ? 'Last pending baby removed.' : 'Dernier bébé en attente retiré.',
          'info',
          false
        );
      }
    };
    window.addEventListener('keydown', onCaptureUndo, { capture: true });
    return () => window.removeEventListener('keydown', onCaptureUndo, { capture: true });
  }, [pendingFailBabies.length, notifyToast]);

  // Fast keyboard shortcuts (1 = Cible M, 2 = Cible F, 3 = Échec drawer, Up/Down = switch target row, R = Reoptimize)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        document.querySelector(
          '[role="dialog"][aria-modal="true"], [data-tutorial-overlay="true"]'
        )
      ) {
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      const lowerKey = e.key.toLowerCase();
      if (lowerKey === 'r') {
        e.preventDefault();
        recalculateMatingWave();
        return;
      }

      if (/^[a-z]$/.test(lowerKey)) {
        lastLetterKeyAtRef.current = Date.now();
        return;
      }

      if (!activeKeyboardLine || actionableLines.length === 0) return;

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (actionableLines.length <= 1) return;
        e.preventDefault();
        const idx = actionableLines.findIndex((l) => l.id === activeKeyboardLine.id);
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx = (idx + delta + actionableLines.length) % actionableLines.length;
        const nextId = actionableLines[nextIdx].id;
        setPanelUi((prev) =>
          navigateFocusedMatingLine(prev, nextId, activeKeyboardLine.id)
        );
        return;
      }

      const lineId = activeKeyboardLine.id;
      const isLineFailOpen = isFailurePanelOpen && activeKeyboardLine.id === lineId;

      if (e.key === '1' || e.key === '2') {
        if (shouldBlockDigitShortcut(lastLetterKeyAtRef.current, Date.now())) {
          return;
        }
        e.preventDefault();
        const sex: Sex = e.key === '1' ? 'M' : 'F';
        const anchor = getMatingAnchor(lineId, null, sex);
        if (isLineFailOpen && failReproMode) {
          const next = [...pendingFailBabies, { nodeId: activeKeyboardLine.targetId, sex }];
          if (next.length >= 2) {
            commitBabiesForLine(activeKeyboardLine, next, anchor);
          } else {
            setPanelUi((prev) => ({ ...prev, pendingFailBabies: next }));
          }
        } else {
          recordMatingAttempt(lineId, sex === 'M' ? 'target_M' : 'target_F', {
            anchor,
          });
        }
      } else if (e.key === '3') {
        if (shouldBlockDigitShortcut(lastLetterKeyAtRef.current, Date.now())) {
          return;
        }
        e.preventDefault();
        setPanelUi((prev) =>
          toggleFailurePanelChevron(prev, lineId, activeKeyboardLine.id, true)
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeKeyboardLine,
    actionableLines,
    isFailurePanelOpen,
    failReproMode,
    pendingFailBabies,
    recordMatingAttempt,
    recalculateMatingWave,
  ]);

  const commitBabiesForLine = (
    line: MatingLine,
    babies: { nodeId: string; sex: Sex }[],
    anchor?: CelebrationAnchor
  ) => {
    if (babies.length === 0) {
      recordMatingAttempt(line.id, 'fail', { anchor });
      setPanelUi((prev) => resetPanelAfterReproCommit(prev));
      return;
    }
    const targetIdx = babies.findIndex((b) => b.nodeId === line.targetId);
    if (targetIdx === -1) {
      if (babies.length === 1) {
        recordMatingAttempt(line.id, 'fail', { fallbackBaby: babies[0], anchor });
      } else {
        recordMatingAttempt(line.id, 'fail', { fallbackBabies: babies, anchor });
      }
      setPanelUi((prev) => resetPanelAfterReproCommit(prev));
      return;
    }

    const primary = babies[targetIdx];
    const others = babies.filter((_, i) => i !== targetIdx);
    const outcome = primary.sex === 'M' ? 'target_M' : 'target_F';
    const extraTarget = others.find((b) => b.nodeId === line.targetId);
    const nonTargets = others.filter((b) => b.nodeId !== line.targetId);

    recordMatingAttempt(line.id, outcome, {
      reproducteurBonusSex: extraTarget?.sex ?? null,
      fallbackBabies: nonTargets.length > 0 ? nonTargets : undefined,
      anchor,
    });
    setPanelUi((prev) => resetPanelAfterReproCommit(prev));
  };

  const renderMakinaBadge = (line: MatingLine) => {
    const { makina } = line;
    if (makina.type === 'optimakina') {
      return (
        <div
          title={makina.reason}
          className="inline-flex cursor-help items-center gap-1 rounded border border-fuchsia-400/35 bg-[#0c0d10] px-2 py-0.5 text-xs font-semibold text-fuchsia-200 tabular-nums"
        >
          <DofusAssetIcon
            src="/assets/dofus/optimakina.png"
            alt="Optimakina"
            size={16}
            className="h-4 w-4"
            fallback={<Sparkles className="h-3.5 w-3.5 text-fuchsia-400" />}
          />
          <span>
            Optimakina G{makina.minMakinaGen}+ ({makina.effectiveRate}%)
          </span>
          <Info className="h-3 w-3 shrink-0 text-fuchsia-300/70" aria-hidden="true" />
        </div>
      );
    }
    if (makina.type === 'animakina_M' || makina.type === 'animakina_F') {
      const wantM = makina.type === 'animakina_M';
      return (
        <div
          title={makina.reason}
          className={`inline-flex cursor-help items-center gap-1 rounded border bg-[#0c0d10] px-2 py-0.5 text-xs font-semibold tabular-nums ${
            wantM
              ? 'border-sky-400/35 text-sky-200'
              : 'border-pink-400/35 text-pink-200'
          }`}
        >
          <DofusAssetIcon
            src="/assets/dofus/animakina.png"
            alt="Animakina"
            size={16}
            className="h-4 w-4"
            fallback={
              <Sparkles className={`h-3.5 w-3.5 ${wantM ? 'text-sky-400' : 'text-pink-400'}`} />
            }
          />
          <span className="inline-flex items-center gap-1">
            <span>Animakina G{makina.minMakinaGen}+ →</span>
            <SexIcon sex={wantM ? 'M' : 'F'} className="h-3.5 w-3.5" />
          </span>
          <Info
            className={`h-3 w-3 shrink-0 ${wantM ? 'text-sky-300/70' : 'text-pink-300/70'}`}
            aria-hidden="true"
          />
        </div>
      );
    }
    return null;
  };

  const hasBetterPlan = matingDiffSummary.hasBetterPlan;
  const reoptActionLabel =
    autoReoptimize && !hasBetterPlan
      ? isEn
        ? 'Optimal'
        : 'Optimal'
      : hasBetterPlan
      ? matingDiffSummary.newGoalLines > 0
        ? isEn
          ? `Reoptimize · +${matingDiffSummary.newGoalLines} ${
              matingDiffSummary.newGoalLines > 1 ? 'targets' : 'target'
            }`
          : `Réoptimiser · +${matingDiffSummary.newGoalLines} ${
              matingDiffSummary.newGoalLines > 1 ? 'cibles' : 'cible'
            }`
        : isEn
        ? `Reoptimize · ${matingDiffSummary.freedAttempts} ${
            matingDiffSummary.freedAttempts > 1 ? 'attempts' : 'attempt'
          }`
        : `Réoptimiser · ${matingDiffSummary.freedAttempts} ${
            matingDiffSummary.freedAttempts > 1 ? 'essais' : 'essai'
          }`
      : isEn
      ? 'Reoptimize'
      : 'Réoptimiser';

  const renderMatingLineRow = (line: MatingLine, isTutorialFirstRow = false) => {
    const maleNode = meta.byId[line.maleId];
    const femaleNode = meta.byId[line.femaleId];
    const targetNode = meta.byId[line.targetId];

    const availMale = stock[line.maleId]?.fecond.M ?? 0;
    const availFemale = stock[line.femaleId]?.fecond.F ?? 0;
    const canMateNow = availMale >= 1 && availFemale >= 1;

    const isNowObtained = !!ach.births[line.targetId];
    const unlockedEarly = line.isMissingAchievement && isNowObtained;
    const directChildren =
      isNowObtained && !unlockedEarly
        ? getDirectDependentChildren(
            sp,
            line.targetId,
            computedPlan.demand,
            ach.births
          )
        : [];
    const parentReqLabel =
      directChildren.length === 0
        ? isEn
          ? 'Required parent'
          : 'Parent requis'
        : directChildren.length === 1
        ? isEn
          ? `For G${directChildren[0].generation} ${getMountName(directChildren[0])}`
          : `Pour G${directChildren[0].generation} ${directChildren[0].name}`
        : isEn
        ? `For G${directChildren[0].generation} ${getMountName(directChildren[0])} +${
            directChildren.length - 1
          }`
        : `Pour G${directChildren[0].generation} ${directChildren[0].name} +${
            directChildren.length - 1
          }`;
    const parentReqTooltip =
      directChildren.length === 0
        ? isEn
          ? 'Achievement already completed; this cross produces a required parent for the next generation'
          : 'Succès déjà validé ; ce croisement produit un parent requis pour la génération suivante'
        : directChildren.length === 1
        ? isEn
          ? `Required parent for G${directChildren[0].generation} ${getMountName(directChildren[0])}`
          : `Parent requis pour G${directChildren[0].generation} ${directChildren[0].name}`
        : isEn
        ? `Also required for (+${directChildren.length - 1}): ${directChildren
            .slice(1)
            .map((c) => `G${c.generation} ${getMountName(c)}`)
            .join(', ')}`
        : `Aussi requis pour (+${directChildren.length - 1}) : ${directChildren
            .slice(1)
            .map((c) => `G${c.generation} ${c.name}`)
            .join(', ')}`;
    const maxTargetGen = state.settings[sp].targetNodeId
      ? meta.byId[state.settings[sp].targetNodeId!]?.generation ?? 10
      : state.settings[sp].targetGeneration ?? 10;
    const globalUnlockTooltip =
      line.unlockedTargets.length > 0
        ? isEn
          ? `Unlocks ${line.unlockedTargets.length} achievement${line.unlockedTargets.length > 1 ? 's' : ''} up to G${maxTargetGen}`
          : `Débloque ${line.unlockedTargets.length} succès jusqu'en G${maxTargetGen}`
        : undefined;
    const isCompletedByCount = line.completedCount >= line.plannedCount;
    const lineDone = isCompletedByCount || !canMateNow;
    const totalTargetBorn = line.targetSuccessesM + line.targetSuccessesF;
    const hasMakinaAdvice = line.makina.type !== 'none';
    const canTargetKeyboard = canMateNow && (!isCompletedByCount || completedOpen);
    const isKeyboardTarget = activeKeyboardLine?.id === line.id;
    const isRecentlyChanged = highlightedLineIds.has(line.id);
    const isTopFlashing = topLineFlashId === line.id;
    const isFailOpen = isFailurePanelOpen && activeKeyboardLine?.id === line.id && canMateNow;
    const failureOutcomes = isFailOpen
      ? getPossibleFailureOutcomes(
          sp,
          line.maleId,
          line.femaleId,
          line.targetId
        )
      : null;
    const qFail = failSearch.trim();
    const searchMatches =
      isFailOpen && failureOutcomes && qFail
        ? failureOutcomes.allNonTarget
            .filter(createMountSearchMatcher(qFail))
            .slice(0, 20)
        : [];

    const handlePickBaby = (
      nodeId: string,
      sex: Sex,
      sourceEl?: HTMLElement | null
    ) => {
      const anchor = getMatingAnchor(
        line.id,
        sourceEl,
        nodeId === line.targetId ? sex : undefined
      );
      if (!(isFailOpen && failReproMode)) {
        if (nodeId === line.targetId) {
          recordMatingAttempt(line.id, sex === 'M' ? 'target_M' : 'target_F', {
            anchor,
          });
        } else {
          recordMatingAttempt(line.id, 'fail', {
            fallbackBaby: { nodeId, sex },
            anchor,
          });
          setPanelUi((prev) => clearFailSearchAfterBaby(prev));
        }
        return;
      }
      const next = [...pendingFailBabies, { nodeId, sex }];
      if (next.length >= 2) {
        commitBabiesForLine(line, next, anchor);
      } else {
        setPanelUi((prev) => ({ ...prev, pendingFailBabies: next }));
      }
    };

    const renderFailOutcomeRow = (node: MountNode) => (
      <div
        key={node.id}
        className="flex items-center justify-between gap-2 rounded-md border border-white/10 bg-[#13151a] px-2.5 py-1.5"
      >
        <MountBadge node={node} compact />
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={(e) => handlePickBaby(node.id, 'M', e.currentTarget)}
            aria-label={
              isEn
                ? `Failure with ${getMountName(node)} male birth`
                : `Échec avec naissance ${node.name} mâle`
            }
            title={
              isEn
                ? `Add ${getMountName(node)} ♂ to paddock`
                : `Ajouter ${node.name} ♂ en enclos`
            }
            className="inline-flex items-center justify-center rounded border border-sky-400/35 bg-[#1a1d24] px-2 py-1 text-sky-200 transition hover:border-sky-400/60 hover:bg-sky-500/15"
          >
            <SexIcon sex="M" className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => handlePickBaby(node.id, 'F', e.currentTarget)}
            aria-label={
              isEn
                ? `Failure with ${getMountName(node)} female birth`
                : `Échec avec naissance ${node.name} femelle`
            }
            title={
              isEn
                ? `Add ${getMountName(node)} ♀ to paddock`
                : `Ajouter ${node.name} ♀ en enclos`
            }
            className="inline-flex items-center justify-center rounded border border-pink-400/35 bg-[#1a1d24] px-2 py-1 text-pink-200 transition hover:border-pink-400/60 hover:bg-pink-500/15"
          >
            <SexIcon sex="F" className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );

    return (
      <div
        key={line.id}
        data-mating-line-id={line.id}
        data-tutorial={isTutorialFirstRow ? 'mating-first-row' : undefined}
        onClick={(e) => {
          if (!canTargetKeyboard) return;
          if (
            (e.target as HTMLElement).closest(
              'button, a, input, select, textarea, summary'
            )
          ) {
            return;
          }
          setPanelUi((prev) =>
            navigateFocusedMatingLine(prev, line.id, activeKeyboardLine?.id ?? null)
          );
        }}
        className={`px-3 py-3 sm:px-4 sm:py-3.5 transition last:rounded-b-xl ${
          isKeyboardTarget
            ? 'bg-[#27272a] ring-1 ring-inset ring-white/[0.28]'
            : lineDone
            ? 'bg-[#0c0d10]/55'
            : canTargetKeyboard
            ? 'cursor-pointer hover:bg-white/[0.02]'
            : 'hover:bg-white/[0.02]'
        } ${isRecentlyChanged ? 'animate-line-reopt' : ''} ${
          isTopFlashing ? 'animate-top-line-flash' : ''
        }`}
      >
        <div className="flex flex-col gap-2.5 sm:gap-3.5 lg:flex-row lg:items-center lg:justify-between">
          {/* Couple -> Target */}
          <div className={hasMakinaAdvice ? 'space-y-2' : ''}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 sm:gap-2">
              <span className="inline-flex max-w-full items-center gap-1.5">
                <MountBadge node={maleNode} sex="M" />
                <span
                  title={isEn ? 'Total breedable stock available in stable' : 'Stock total fécond disponible en étable'}
                  className="font-mono text-xs text-zinc-400 tabular-nums cursor-help"
                >
                  ({availMale})
                </span>
              </span>
              <span className="text-sm font-bold text-zinc-400">×</span>
              <span className="inline-flex max-w-full items-center gap-1.5">
                <MountBadge node={femaleNode} sex="F" />
                <span
                  title={isEn ? 'Total breedable stock available in stable' : 'Stock total fécond disponible en étable'}
                  className="font-mono text-xs text-zinc-400 tabular-nums cursor-help"
                >
                  ({availFemale})
                </span>
              </span>
              <span className="inline-flex max-w-full flex-wrap items-center gap-1.5 sm:gap-2">
                <ArrowRight className="h-4 w-4 shrink-0 text-zinc-400" />
                <MountBadge node={targetNode} />

                {unlockedEarly ? (
                  <span
                    title={globalUnlockTooltip}
                    className="inline-flex items-center gap-1 rounded border border-emerald-400/30 bg-[#0c0d10] px-2 py-0.5 text-xs font-semibold text-emerald-300"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    {isEn ? 'Achievement unlocked!' : 'Succès obtenu !'}
                  </span>
                ) : isCompletedByCount ? (
                  <span className="inline-flex items-center gap-1 rounded border border-emerald-400/30 bg-[#0c0d10] px-2 py-0.5 text-xs font-semibold text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    {isEn ? 'Done' : 'Terminée'}
                  </span>
                ) : !isNowObtained ? (
                  <span
                    title={globalUnlockTooltip ?? (isEn ? 'Missing birth achievement' : 'Succès de naissance manquant')}
                    className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 text-xs font-medium text-zinc-300"
                  >
                    {isEn ? 'Achievement' : 'Succès'}
                  </span>
                ) : (
                  <span
                    title={parentReqTooltip}
                    className={`rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 text-xs text-zinc-300 tabular-nums ${
                      directChildren.length > 1 ? 'cursor-help' : ''
                    }`}
                  >
                    {parentReqLabel}
                  </span>
                )}
              </span>
            </div>

            {hasMakinaAdvice && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {renderMakinaBadge(line)}
              </div>
            )}
          </div>

          {/* Counters & Contiguous 1 / 2 / 3 Quick Actions */}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5 lg:shrink-0 lg:justify-end">
            <div className="flex w-full items-baseline justify-between border-t border-white/5 pt-2 sm:mr-1.5 sm:w-auto sm:flex-col sm:items-end sm:border-t-0 sm:pt-0 sm:text-right">
              <div className="font-mono text-sm font-bold text-zinc-200 tabular-nums whitespace-nowrap">
                <span
                  className={
                    isCompletedByCount ? 'text-emerald-400' : 'text-zinc-100'
                  }
                >
                  {line.completedCount}
                </span>{' '}
                / {line.plannedCount} {isEn ? 'attempts' : 'essais'}
              </div>
              <div className="inline-flex items-center gap-1 font-mono text-xs text-zinc-400 tabular-nums whitespace-nowrap">
                <span>{totalTargetBorn} ok (</span>
                <span className="inline-flex items-center gap-0.5">
                  {line.targetSuccessesM}
                  <SexIcon sex="M" className="h-3 w-3 text-sky-300" />
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-0.5">
                  {line.targetSuccessesF}
                  <SexIcon sex="F" className="h-3 w-3 text-pink-300" />
                </span>
                <span>){line.failuresCount > 0 && ` · ${line.failuresCount} ${isEn ? 'fail' : 'éch.'}`}</span>
              </div>
            </div>

            <div
              className={`flex w-full items-center gap-1.5 sm:contents ${
                isBeginnerStep2 && isTutorialFirstRow && canMateNow ? 'rounded-md animate-beginner-cue' : ''
              }`}
            >
              <button
                type="button"
                data-mating-action={`${line.id}-M`}
                disabled={!canMateNow}
                aria-label={isEn ? 'Log +1 male target' : 'Enregistrer +1 cible mâle'}
                title={isEn ? 'Log +1 male target (key 1)' : 'Enregistrer +1 cible mâle (touche 1)'}
                onClick={(e) => handlePickBaby(line.targetId, 'M', e.currentTarget)}
                className={`inline-flex min-h-9 sm:min-h-8 flex-1 sm:flex-none sm:min-w-[5.5rem] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border px-2 sm:px-3 py-1.5 text-sm font-semibold transition ${
                  canMateNow
                    ? `border-sky-400/35 bg-[#1a1d24] text-sky-100 hover:border-sky-400/60 hover:bg-sky-500/15 active:scale-[0.98] ${
                        isBeginnerStep2 && isTutorialFirstRow ? 'animate-beginner-cue' : ''
                      }`
                    : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                }`}
              >
                {isKeyboardTarget && (
                  <kbd className="hidden md:inline-block shrink-0 rounded border border-white/10 bg-[#0c0d10] px-1.5 font-mono text-xs text-sky-300">
                    1
                  </kbd>
                )}
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span>+1</span>
                  <SexIcon sex="M" className="h-3.5 w-3.5 text-sky-300" />
                </span>
              </button>

              <button
                type="button"
                data-mating-action={`${line.id}-F`}
                disabled={!canMateNow}
                aria-label={isEn ? 'Log +1 female target' : 'Enregistrer +1 cible femelle'}
                title={isEn ? 'Log +1 female target (key 2)' : 'Enregistrer +1 cible femelle (touche 2)'}
                onClick={(e) => handlePickBaby(line.targetId, 'F', e.currentTarget)}
                className={`inline-flex min-h-9 sm:min-h-8 flex-1 sm:flex-none sm:min-w-[5.5rem] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border px-2 sm:px-3 py-1.5 text-sm font-semibold transition ${
                  canMateNow
                    ? 'border-pink-400/35 bg-[#1a1d24] text-pink-100 hover:border-pink-400/60 hover:bg-pink-500/15 active:scale-[0.98]'
                    : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                }`}
              >
                {isKeyboardTarget && (
                  <kbd className="hidden md:inline-block shrink-0 rounded border border-white/10 bg-[#0c0d10] px-1.5 font-mono text-xs text-pink-300">
                    2
                  </kbd>
                )}
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span>+1</span>
                  <SexIcon sex="F" className="h-3.5 w-3.5 text-pink-300" />
                </span>
              </button>

              {/* +1 Echec & Options Chevron (Failure Baby + Repro) */}
              <div className="inline-flex shrink-0">
                <button
                  type="button"
                  disabled={!canMateNow}
                  onClick={() => toggleFailDrawer(line.id, canTargetKeyboard)}
                  title={
                    isEn
                      ? 'Open Failure drawer (no parents consumed until you pick an outcome)'
                      : 'Ouvrir le tiroir Échec (ne consomme pas de parents tant qu’un choix n’est pas cliqué)'
                  }
                  className={`inline-flex min-h-9 sm:min-h-8 sm:min-w-[6.75rem] items-center justify-center gap-1.5 whitespace-nowrap rounded-l-md border px-2.5 sm:px-3 py-1.5 text-sm font-semibold transition ${
                    canMateNow
                      ? isFailOpen
                        ? 'border-white/[0.28] bg-[#27272a] text-zinc-100'
                        : 'border-white/10 bg-[#1a1d24] text-zinc-200 hover:border-white/25 hover:bg-zinc-800'
                      : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                  }`}
                >
                  {isKeyboardTarget && (
                    <kbd className="hidden md:inline-block shrink-0 rounded border border-white/10 bg-[#0c0d10] px-1.5 font-mono text-xs text-zinc-300">
                      3
                    </kbd>
                  )}
                  <span className="whitespace-nowrap">{isEn ? '+1 Fail' : '+1 Échec'}</span>
                </button>
                <button
                  type="button"
                  disabled={!canMateNow}
                  aria-expanded={isFailOpen}
                  aria-label={
                    isEn
                      ? 'Advanced options: Repro twins or baby born on failure'
                      : "Options avancées : jumeaux Repro ou bébé né lors de l'échec"
                  }
                  title={
                    isEn
                      ? 'Advanced options: log 2 babies (Repro) or specify the baby born on failure'
                      : "Options avancées : enregistrer 2 bébés (Repro) ou préciser le bébé né lors de l'échec"
                  }
                  onClick={() => toggleFailDrawer(line.id, canTargetKeyboard)}
                  className={`inline-flex min-h-9 sm:min-h-8 items-center gap-1 rounded-r-md border-y border-r px-2 sm:px-2.5 py-1.5 text-sm font-semibold transition ${
                    !canMateNow
                      ? 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                      : isFailOpen
                      ? 'border-white/[0.28] bg-[#27272a] text-zinc-100'
                      : 'border-white/10 bg-[#1a1d24] text-zinc-300 hover:border-white/25 hover:bg-zinc-800'
                  }`}
                >
                  <ChevronDown
                    className={`h-4 w-4 transition-transform ${
                      isFailOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Inline Options Drawer: Baby Count Switch (1 vs 2 Repro) & Failure Outcomes */}
        {isFailOpen && failureOutcomes && (
          <div className="mt-3.5 rounded-lg border border-white/15 bg-[#0c0d10] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-zinc-100">
                  {isEn ? 'Baby/babies kept in Paddock:' : 'Bébé(s) gardé(s) en Enclos :'}
                </span>
                <div
                  role="group"
                  aria-label={isEn ? 'Number of babies to log' : 'Nombre de bébés à enregistrer'}
                  className="inline-flex items-center rounded-md border border-white/10 bg-[#13151a] p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={!failReproMode}
                    onClick={() => {
                      setPanelUi((prev) => ({
                        ...prev,
                        failReproMode: false,
                        pendingFailBabies: [],
                      }));
                    }}
                    className={`rounded-[4px] border px-2.5 py-1 text-xs font-semibold transition ${
                      !failReproMode
                        ? 'border-white/[0.28] bg-[#27272a] text-zinc-100'
                        : 'border-transparent bg-transparent text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {isEn ? '1 baby' : '1 bébé'}
                  </button>
                  <button
                    type="button"
                    aria-pressed={failReproMode}
                    onClick={() => {
                      setPanelUi((prev) => ({
                        ...prev,
                        failReproMode: true,
                        pendingFailBabies: [],
                      }));
                    }}
                    className={`rounded-[4px] border px-2.5 py-1 text-xs font-semibold transition ${
                      failReproMode
                        ? 'border-white/[0.28] bg-[#27272a] text-zinc-100'
                        : 'border-transparent bg-transparent text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {isEn ? '2 babies (Repro)' : '2 bébés (Repro)'}
                  </button>
                </div>
                {failReproMode && (
                  <span className="text-xs text-zinc-300 tabular-nums">
                    {pendingFailBabies.length === 0
                      ? isEn
                        ? 'Click 1st baby (0/2)'
                        : 'Clique le 1er bébé (0/2)'
                      : isEn
                      ? `1/2: ${getMountName(meta.byId[pendingFailBabies[0].nodeId])} ${
                          pendingFailBabies[0].sex === 'M' ? '♂' : '♀'
                        } — click 2nd baby`
                      : `1/2 : ${meta.byId[pendingFailBabies[0].nodeId]?.name} ${
                          pendingFailBabies[0].sex === 'M' ? '♂' : '♀'
                        } — clique le 2e bébé`}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    const anchor = getMatingAnchor(line.id, e.currentTarget);
                    recordMatingAttempt(line.id, 'fail', { anchor });
                    setPanelUi((prev) =>
                      prev.failReproMode
                        ? resetPanelAfterReproCommit(prev)
                        : clearFailSearchAfterBaby(prev, true)
                    );
                  }}
                  title={
                    isEn
                      ? 'Log a failure without keeping a baby (both parents become Sterile)'
                      : 'Enregistrer un échec sans garder de bébé (les 2 parents passent en Stériles)'
                  }
                  className="rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1 text-xs font-semibold text-zinc-300 transition hover:border-white/30 hover:bg-zinc-800 hover:text-zinc-100"
                >
                  {isEn ? 'Fail without baby' : 'Échec sans bébé'}
                </button>
                <button
                  type="button"
                  onClick={closeFailDrawer}
                  aria-label={isEn ? 'Close cross options' : 'Fermer les options de croisement'}
                  className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {failureOutcomes.parents.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    {isEn ? 'Direct parents' : 'Parents directs'}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {failureOutcomes.parents.map(renderFailOutcomeRow)}
                  </div>
                </div>
              )}

              {failureOutcomes.crossAndDirect.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    {isEn ? 'Possible crosses (other)' : 'Croisements possibles (autres)'}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {failureOutcomes.crossAndDirect.map(renderFailOutcomeRow)}
                  </div>
                </div>
              )}

              {failureOutcomes.ancestors.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                      {isEn ? 'Ancestors (grandparents)' : 'Ancêtres (grands-parents)'}
                    </span>
                    {failureOutcomes.ancestors.length > 6 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPanelUi((prev) => ({
                            ...prev,
                            failShowAllAncestors: !prev.failShowAllAncestors,
                          }))
                        }
                        className="text-xs font-semibold text-zinc-300 hover:text-zinc-100 hover:underline"
                      >
                        {failShowAllAncestors
                          ? isEn
                            ? 'Collapse'
                            : 'Réduire'
                          : isEn
                          ? `Show all (${failureOutcomes.ancestors.length})`
                          : `Tout afficher (${failureOutcomes.ancestors.length})`}
                      </button>
                    )}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {(failShowAllAncestors
                      ? failureOutcomes.ancestors
                      : failureOutcomes.ancestors.slice(0, 6)
                    ).map(renderFailOutcomeRow)}
                  </div>
                </div>
              )}
            </div>

            <div className="relative pt-0.5">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-zinc-500" />
              <input
                type="text"
                value={failSearch}
                onChange={(e) => {
                  const val = e.target.value;
                  setPanelUi((prev) => ({ ...prev, failSearch: val }));
                }}
                placeholder={
                  isEn
                    ? `Other ${getSpeciesName(sp).toLowerCase()} (extended lineage: e.g. Almond, G1, Golden...)`
                    : `Autre ${meta.label.toLowerCase()} (généalogie élargie : ex. Amande, G1, Doré...)`
                }
                className="w-full rounded-md border border-white/10 bg-[#13151a] py-2 pl-9 pr-8 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
              />
              {failSearch && (
                <button
                  type="button"
                  onClick={() => setPanelUi((prev) => ({ ...prev, failSearch: '' }))}
                  aria-label={isEn ? 'Clear search' : 'Effacer la recherche'}
                  className="absolute right-2.5 top-2.5 rounded p-0.5 text-zinc-400 hover:text-zinc-200"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {qFail && (
              <div className="space-y-2 border-t border-white/10 pt-2.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {isEn
                    ? `Results in ${getSpeciesName(sp, true)} (${searchMatches.length})`
                    : `Résultats dans ${meta.labelPlural} (${searchMatches.length})`}
                </div>
                {searchMatches.length === 0 ? (
                  <p className="text-sm text-zinc-400">
                    {isEn
                      ? `No mounts found for "${failSearch}".`
                      : `Aucune monture trouvée pour « ${failSearch} ».`}
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {searchMatches.map(renderFailOutcomeRow)}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Compact KPI + Action Bar */}
      <section
        data-tour="mating-header"
        className="rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-sm">
            <h1 className="inline-flex items-center gap-2.5 text-base font-bold text-zinc-100 mr-1">
              <span className="w-9 h-9 flex items-center justify-center shrink-0">
                <DofusAssetIcon
                  src="/assets/dofus/ui-accouplement.png"
                  alt=""
                  size={36}
                  className="w-9 h-9 object-contain"
                />
              </span>
              <span>
                {isEn ? `Matings — ${getSpeciesName(sp, true)}` : `Accouplements — ${meta.labelPlural}`}
              </span>
            </h1>
            <div className="flex items-center gap-1.5 rounded border border-white/10 bg-[#0c0d10] px-3 py-1.5 text-xs">
              <span className="text-zinc-400">{isEn ? 'Attempts' : 'Essais'}</span>
              <span className="font-mono font-bold text-zinc-100 tabular-nums">
                {summary.completed}/{summary.planned}
              </span>
            </div>
            <div className="flex items-center gap-1.5 rounded border border-white/10 bg-[#0c0d10] px-3 py-1.5 text-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  summary.succTotal > 0 ? 'bg-emerald-400' : 'bg-zinc-600'
                }`}
                aria-hidden="true"
              />
              <span className="text-zinc-400">{isEn ? 'Successes' : 'Réussis'}</span>
              <span className="font-mono font-bold text-zinc-100 tabular-nums">
                {summary.succTotal}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-xs text-zinc-400 tabular-nums">
                <span>(</span>
                <span className="inline-flex items-center gap-0.5">
                  {summary.succM}
                  <SexIcon sex="M" className="h-3 w-3 text-sky-300" />
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-0.5">
                  {summary.succF}
                  <SexIcon sex="F" className="h-3 w-3 text-pink-300" />
                </span>
                <span>)</span>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center rounded-md border border-white/10 bg-[#0c0d10] p-0.5">
              <button
                type="button"
                role="switch"
                aria-checked={autoReoptimize}
                onClick={() => setAutoReoptimizeMating(!autoReoptimize)}
                title={
                  autoReoptimize
                    ? isEn
                      ? 'Auto-reoptimize active: updates remaining lines as soon as a line finishes or unlocks its achievement'
                      : 'Réoptimisation automatique active : met à jour les lignes restantes dès qu’une ligne se termine ou débloque son succès'
                    : isEn
                    ? 'Manual reoptimize: plan stays frozen until you click Reoptimize (R)'
                    : 'Réoptimisation manuelle : le plan reste figé jusqu’à ce que vous cliquiez sur Réoptimiser (R)'
                }
                className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2.5 py-1.5 text-xs font-semibold transition ${
                  autoReoptimize
                    ? 'border-white/[0.28] bg-[#27272a] text-zinc-100'
                    : 'border-transparent bg-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    autoReoptimize ? 'bg-emerald-400' : 'bg-zinc-600'
                  }`}
                  aria-hidden="true"
                />
                <span>Auto</span>
              </button>

              <button
                type="button"
                onClick={recalculateMatingWave}
                title={
                  hasBetterPlan
                    ? isEn
                      ? 'Apply reoptimization to remaining lines (R)'
                      : 'Appliquer la réoptimisation des lignes restantes (R)'
                    : autoReoptimize
                    ? isEn
                      ? 'Mating plan is up to date'
                      : 'Le plan d’accouplement est à jour'
                    : isEn
                    ? 'Recalculate remaining lines (R)'
                    : 'Recalculer les lignes restantes (R)'
                }
                className={`inline-flex items-center gap-1.5 rounded-[4px] border px-3 py-1.5 text-xs font-semibold tabular-nums transition ${
                  hasBetterPlan && !autoReoptimize
                    ? 'border-white/[0.28] bg-[#27272a] text-zinc-100 hover:bg-zinc-700/80'
                    : autoReoptimize && !hasBetterPlan
                    ? 'border-transparent bg-transparent text-zinc-400 hover:bg-[#1a1d24] hover:text-zinc-200'
                    : 'border-transparent bg-[#1a1d24] text-zinc-200 hover:border-white/20 hover:bg-zinc-800'
                }`}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${
                    hasBetterPlan && !autoReoptimize
                      ? 'text-zinc-100'
                      : autoReoptimize && !hasBetterPlan
                      ? 'text-zinc-500'
                      : 'text-zinc-400'
                  }`}
                />
                <span>{reoptActionLabel}</span>
                {(!autoReoptimize || hasBetterPlan) && (
                  <kbd className="rounded border border-white/15 bg-[#0c0d10] px-1.5 font-mono text-xs text-zinc-200">
                    R
                  </kbd>
                )}
              </button>
            </div>

            <button
              type="button"
              data-tutorial="mating-go-cloning"
              onClick={() => setActiveTab('cloning')}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-md px-3.5 py-1.5 text-sm tabular-nums transition ${
                summary.totalSterile > 0 || (activeMatingLines.length > 0 && groupedByGen.length === 0)
                  ? 'bg-[#f5b82e] font-bold text-[#0c0d10] hover:bg-[#f7c54d]'
                  : 'border border-white/15 bg-[#1a1d24] font-semibold text-zinc-200 hover:border-white/[0.28] hover:bg-[#27272a]'
              }`}
            >
              <span>
                {isEn
                  ? `Sort & Clone (${summary.totalSterile})`
                  : `Trier & Cloner (${summary.totalSterile})`}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {hasEstimatedFecond && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/10 bg-[#0c0d10] px-3.5 py-2 text-sm text-zinc-300">
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 shrink-0 text-amber-400/90" aria-hidden="true" />
              <span>
                {isEn ? (
                  <>
                    Some breedable mounts have an estimated sex: import{' '}
                    <code className="rounded bg-[#1a1d24] px-1.5 py-0.5 font-mono text-xs text-zinc-100">
                      feconde_male
                    </code>{' '}
                    in <PhaseTag phase="stable" /> for an accurate plan.
                  </>
                ) : (
                  <>
                    Des montures fécondes ont un sexe estimé : importe{' '}
                    <code className="rounded bg-[#1a1d24] px-1.5 py-0.5 font-mono text-xs text-zinc-100">
                      feconde_male
                    </code>{' '}
                    en <PhaseTag phase="stable" /> pour un planning fiable.
                  </>
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('stable')}
              className="shrink-0 font-semibold text-zinc-200 underline decoration-white/25 underline-offset-2 hover:text-white"
            >
              {isEn ? 'Stable' : 'Étable'}
            </button>
          </div>
        )}
      </section>

      {/* Mating Lines by Target Generation */}
      {activeMatingLines.length === 0 ? (
        <section className="rounded-xl border border-dashed border-white/10 bg-[#13151a] p-10 text-center space-y-3">
          <p className="text-base font-semibold text-zinc-200">
            {isEn
              ? 'No compatible breedable pairs are ready for your remaining achievements.'
              : 'Aucun couple fécond compatible n’est prêt pour tes succès restants.'}
          </p>
          <p className="text-sm leading-relaxed text-zinc-400">
            {summary.totalFecond === 0 && summary.totalFertile === 0 ? (
              isEn ? (
                <>
                  Start by capturing or importing your first mounts in <PhaseTag phase="stable" />.
                </>
              ) : (
                <>
                  Commence par capturer ou importer tes premières montures en{' '}
                  <PhaseTag phase="stable" />.
                </>
              )
            ) : summary.totalFertile > 0 ? (
              isEn ? (
                <>
                  Mark your fertile mounts as breedable in <PhaseTag phase="enclosure" /> or adjust
                  your stock in <PhaseTag phase="stable" />.
                </>
              ) : (
                <>
                  Passe tes montures non fécondes en fécondes dans <PhaseTag phase="enclosure" /> ou
                  ajuste ton stock en <PhaseTag phase="stable" />.
                </>
              )
            ) : isEn ? (
              <>
                Add or complete pairs in <PhaseTag phase="stable" /> to unlock the mating plan.
              </>
            ) : (
              <>
                Ajoute ou complète des paires dans <PhaseTag phase="stable" /> pour débloquer le
                plan d’accouplement.
              </>
            )}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {isGuideBreadcrumbActive ? (
              <>
                <button
                  type="button"
                  onClick={resumeGuide}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#f5b82e] px-3.5 py-2 text-sm font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
                >
                  <span>
                    {isEn
                      ? `Resume Guide — Ch. ${activeGuideMeta.step} (${activeGuideMeta.name})`
                      : `Reprendre le Guide — Ch. ${activeGuideMeta.step} (${activeGuideMeta.name})`}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={dismissGuideProgress}
                  className="text-xs font-medium text-zinc-400 underline decoration-white/20 underline-offset-4 transition hover:text-zinc-200"
                >
                  {isEn ? 'Dismiss guide' : 'Ignorer le guide'}
                </button>
              </>
            ) : (
              <>
                {summary.totalFecond === 0 && summary.totalFertile === 0 && (
                  <button
                    type="button"
                    onClick={openStableCaptures}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3.5 py-2 text-sm font-semibold text-zinc-100 transition hover:border-white/[0.28] hover:bg-zinc-800"
                  >
                    <PhaseTag phase="stable" variant="bare" />
                    <span>{isEn ? '→ G1 Captures' : '→ Captures G1'}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab('stable')}
                  className="inline-flex items-center rounded-md border border-white/10 bg-[#1a1d24] px-3.5 py-2 text-sm font-semibold text-zinc-200 transition hover:border-white/25 hover:bg-zinc-800"
                >
                  <PhaseTag phase="stable" variant="bare" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('enclosure')}
                  className="inline-flex items-center rounded-md border border-white/10 bg-[#1a1d24] px-3.5 py-2 text-sm font-semibold text-zinc-100 transition hover:border-white/25 hover:bg-zinc-800"
                >
                  <PhaseTag phase="enclosure" variant="bare" />
                </button>
              </>
            )}
          </div>
        </section>
      ) : groupedByGen.length === 0 ? (
        <section className="rounded-xl border border-white/10 bg-[#13151a] px-4 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span className="font-semibold text-zinc-100">
              {isEn
                ? `All planned lines for this wave are done (${completedLines.length}).`
                : `Toutes les lignes planifiées de cette vague sont terminées (${completedLines.length}).`}
            </span>
            {hasBetterPlan && (
              <span className="text-zinc-400">
                {isEn ? 'Freed parents can still be reoptimized (' : 'Des parents libérés peuvent encore être réoptimisés ('}
                <kbd className="rounded border border-white/10 bg-[#0c0d10] px-1.5 font-mono text-xs text-zinc-200">
                  R
                </kbd>
                ).
              </span>
            )}
          </div>
        </section>
      ) : (
        groupedByGen.map(([gen, lines], groupIdx) => {
          const noneMakinaLine = lines.find((l) => l.makina.type === 'none');
          const baseRate = lines[0]?.makina.baseRate;
          const groupCompleted = lines.reduce((a, l) => a + l.completedCount, 0);
          const groupPlanned = lines.reduce((a, l) => a + l.plannedCount, 0);

          return (
            <section
              key={gen}
              data-tutorial={groupIdx === 0 ? 'mating-first-group' : undefined}
              className="rounded-xl border border-white/10 bg-[#13151a]"
            >
              <div
                data-tutorial={groupIdx === 0 ? 'mating-first-group-header' : undefined}
                className="flex flex-wrap items-center justify-between gap-2 rounded-t-xl border-b border-white/10 bg-[#0c0d10] px-4 py-2.5"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="rounded border border-white/10 bg-[#1a1d24] px-2.5 py-0.5 font-mono text-xs font-bold text-zinc-100 tabular-nums">
                    {isEn ? `Target G${gen}` : `Cible G${gen}`}
                  </span>
                  {noneMakinaLine ? (
                    <span
                      title={noneMakinaLine.makina.reason}
                      className="inline-flex cursor-help items-center gap-1 rounded border border-white/10 bg-[#13151a] px-2 py-0.5 font-mono text-xs text-zinc-400 tabular-nums"
                    >
                      <span>
                        {isEn
                          ? `No Makina (${noneMakinaLine.makina.effectiveRate}%)`
                          : `Sans Makina (${noneMakinaLine.makina.effectiveRate}%)`}
                      </span>
                      <Info className="h-3.5 w-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
                    </span>
                  ) : baseRate !== undefined ? (
                    <span
                      title={
                        isEn
                          ? `Base rate without Makina: ${baseRate}%`
                          : `Taux de base sans Makina : ${baseRate}%`
                      }
                      className="inline-flex items-center gap-1 rounded border border-white/10 bg-[#13151a] px-2 py-0.5 font-mono text-xs text-zinc-400 tabular-nums"
                    >
                      <span>Base {baseRate}%</span>
                    </span>
                  ) : null}
                </div>
                <span className="font-mono text-sm text-zinc-400 tabular-nums">
                  {groupCompleted} / {groupPlanned} {isEn ? 'done' : 'réalisés'}
                </span>
              </div>

              <div className="divide-y divide-white/5">
                {lines.map((line, lineIdx) =>
                  renderMatingLineRow(line, groupIdx === 0 && lineIdx === 0)
                )}
              </div>
            </section>
          );
        })
      )}

      {/* G10 Extraction Bonus Lines */}
      {effectiveG10BonusLines.length > 0 && (
        <section
          aria-label={isEn ? 'G10 extraction bonus' : 'Bonus extraction G10'}
          className="rounded-xl border border-amber-400/20 bg-[#13151a]"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 rounded-t-xl border-b border-white/10 bg-[#0c0d10] px-4 py-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-zinc-100">
                  {isEn
                    ? 'G10 extraction bonus (+50% resources)'
                    : 'Bonus extraction G10 (+50 % ressources)'}
                </span>
                <span className="rounded border border-amber-400/25 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs text-amber-200 tabular-nums">
                  {isEn
                    ? `100% G10 baby · +${g10BabyYield} ${g10ResourceLabel}`
                    : `100 % bébé G10 · +${g10BabyYield} ${g10ResourceLabel}`}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-zinc-400">
                {isEn
                  ? `Mate your already breedable G10s one last time before extracting them into ${g10ResourceLabel}: both parents become sterile (value kept) and the G10 baby goes straight to extraction.`
                  : `Accouple tes G10 déjà fécondes une dernière fois avant de les extraire en ${g10ResourceLabel} : les 2 parents passent stériles (valeur conservée) et le bébé G10 part directement à l'extraction.`}
              </p>
            </div>
            <span className="shrink-0 font-mono text-xs text-zinc-400 tabular-nums">
              {g10BonusTotalPairs} {isEn ? (g10BonusTotalPairs > 1 ? 'pairs' : 'pair') : g10BonusTotalPairs > 1 ? 'paires' : 'paire'} · +
              {g10BonusTotalPairs * g10BabyYield} {g10ResourceLabel}
            </span>
          </div>

          <div className="divide-y divide-white/5">
            {effectiveG10BonusLines.map((line) => {
              const maleNode = meta.byId[line.maleId];
              const femaleNode = meta.byId[line.femaleId];
              if (!maleNode || !femaleNode) return null;
              const isSameColor = line.maleId === line.femaleId;
              const availMale = stock[line.maleId]?.fecond.M ?? 0;
              const availFemale = stock[line.femaleId]?.fecond.F ?? 0;
              const canMateNow = availMale >= 1 && availFemale >= 1;

              return (
                <div
                  key={line.id}
                  className="flex flex-col gap-2.5 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4"
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                    <span className="inline-flex max-w-full items-center gap-1.5">
                      <MountBadge node={maleNode} sex="M" compact />
                      <span className="font-mono text-xs text-zinc-400 tabular-nums">
                        ({availMale})
                      </span>
                    </span>
                    <span className="text-sm font-bold text-zinc-400">×</span>
                    <span className="inline-flex max-w-full items-center gap-1.5">
                      <MountBadge node={femaleNode} sex="F" compact />
                      <span className="font-mono text-xs text-zinc-400 tabular-nums">
                        ({availFemale})
                      </span>
                    </span>
                    <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs text-zinc-300 tabular-nums">
                      ×{line.plannedCount}
                    </span>
                    <span className="text-xs text-zinc-400 tabular-nums">
                      {isEn
                        ? `100% G10 baby · +${g10BabyYield} ${g10ResourceLabel}`
                        : `100 % bébé G10 · +${g10BabyYield} ${g10ResourceLabel}`}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                    {isSameColor ? (
                      <>
                        <button
                          type="button"
                          disabled={!canMateNow}
                          onClick={() =>
                            recordG10BonusMating(line.maleId, line.femaleId, line.maleId, 'M')
                          }
                          aria-label={isEn ? `Log G10 bonus ${getMountName(maleNode)} male` : `Enregistrer bonus G10 ${maleNode.name} mâle`}
                          className={`inline-flex min-h-8 items-center justify-center gap-1 rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
                            canMateNow
                              ? 'border-sky-400/35 bg-[#1a1d24] text-sky-100 hover:border-sky-400/60 hover:bg-sky-500/15 active:scale-[0.98]'
                              : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                          }`}
                        >
                          <span>+1</span>
                          <SexIcon sex="M" className="h-3.5 w-3.5 text-sky-300" />
                        </button>
                        <button
                          type="button"
                          disabled={!canMateNow}
                          onClick={() =>
                            recordG10BonusMating(line.maleId, line.femaleId, line.maleId, 'F')
                          }
                          aria-label={isEn ? `Log G10 bonus ${getMountName(maleNode)} female` : `Enregistrer bonus G10 ${maleNode.name} femelle`}
                          className={`inline-flex min-h-8 items-center justify-center gap-1 rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
                            canMateNow
                              ? 'border-pink-400/35 bg-[#1a1d24] text-pink-100 hover:border-pink-400/60 hover:bg-pink-500/15 active:scale-[0.98]'
                              : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                          }`}
                        >
                          <span>+1</span>
                          <SexIcon sex="F" className="h-3.5 w-3.5 text-pink-300" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={!canMateNow}
                          onClick={() =>
                            recordG10BonusMating(line.maleId, line.femaleId, line.maleId)
                          }
                          aria-label={isEn ? `Log G10 bonus baby ${getMountName(maleNode)}` : `Enregistrer bonus G10 bébé ${maleNode.name}`}
                          className={`inline-flex min-h-8 items-center justify-center gap-1 rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
                            canMateNow
                              ? 'border-white/15 bg-[#1a1d24] text-zinc-100 hover:border-amber-400/40 hover:bg-zinc-800 active:scale-[0.98]'
                              : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                          }`}
                        >
                          <span>+1 {getMountName(maleNode)}</span>
                        </button>
                        <button
                          type="button"
                          disabled={!canMateNow}
                          onClick={() =>
                            recordG10BonusMating(line.maleId, line.femaleId, line.femaleId)
                          }
                          aria-label={isEn ? `Log G10 bonus baby ${getMountName(femaleNode)}` : `Enregistrer bonus G10 bébé ${femaleNode.name}`}
                          className={`inline-flex min-h-8 items-center justify-center gap-1 rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
                            canMateNow
                              ? 'border-white/15 bg-[#1a1d24] text-zinc-100 hover:border-amber-400/40 hover:bg-zinc-800 active:scale-[0.98]'
                              : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                          }`}
                        >
                          <span>+1 {getMountName(femaleNode)}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Completed Lines */}
      {completedLines.length > 0 && (
        <details
          open={completedOpen}
          onToggle={(e) => setCompletedOpen(e.currentTarget.open)}
          className="rounded-xl border border-white/10 bg-[#13151a]"
        >
          <summary className="flex cursor-pointer items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-zinc-300 select-none hover:text-zinc-100">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span>
                {isEn
                  ? `Completed (${completedLines.length})`
                  : `Terminées (${completedLines.length})`}
              </span>
            </span>
            <span className="font-mono text-xs text-zinc-400 tabular-nums">
              {completedLines.reduce((a, l) => a + l.completedCount, 0)}{' '}
              {isEn ? 'attempts done' : 'essais réalisés'}
            </span>
          </summary>
          <div className="divide-y divide-white/5 border-t border-white/10">
            {completedLines.map((line) => renderMatingLineRow(line))}
          </div>
        </details>
      )}

      {/* Resting Fecond Mounts */}
      {effectiveRestingMounts.length > 0 && (
        <details
          open={restingOpen}
          onToggle={(e) => setRestingOpen(e.currentTarget.open)}
          className="rounded-xl border border-white/10 bg-[#13151a] p-4"
        >
          <summary className="cursor-pointer text-sm font-semibold text-zinc-300 tabular-nums select-none hover:text-zinc-100">
            <span>
              {isEn
                ? `Breedable mounts resting this cycle (${restingSummary.total} with no immediate partner)`
                : `Montures fécondes au repos ce tour (${restingSummary.total} sans partenaire immédiat)`}
            </span>
            {restingSummary.groups.some((g) => g.action !== 'none') && (
              <span className="ml-2 inline-flex flex-wrap items-center gap-1.5 font-mono text-xs font-normal text-zinc-400 align-middle">
                {restingSummary.groups
                  .filter((g) => g.action !== 'none')
                  .map((g) => (
                    <span key={g.action} className="inline-flex items-center gap-1">
                      <span>· {g.count} →</span>
                      {g.action === 'enclosure' ? (
                        <PhaseTag phase="enclosure" />
                      ) : g.action === 'cloning' ? (
                        <PhaseTag phase="cloning" />
                      ) : (
                        <span>{isEn ? 'G1 Captures' : 'Captures G1'}</span>
                      )}
                    </span>
                  ))}
              </span>
            )}
          </summary>

          <div className="mt-3 space-y-3.5">
            {restingSummary.groups.map((group) => {
              const groupMeta =
                group.action === 'enclosure'
                  ? {
                      title: isEn ? 'Unblock via 2 Paddock' : 'Débloquer via 2 Enclos',
                      actionLabel: isEn ? '2 Paddock' : '2 Enclos',
                      onAction: () => setActiveTab('enclosure'),
                    }
                  : group.action === 'cloning'
                  ? {
                      title: isEn ? 'Unblock via 4 Clone' : 'Débloquer via 4 Cloner',
                      actionLabel: isEn ? '4 Clone' : '4 Cloner',
                      onAction: () => setActiveTab('cloning'),
                    }
                  : group.action === 'captures'
                  ? {
                      title: isEn ? 'Unblock via G1 Captures' : 'Débloquer via Captures G1',
                      actionLabel: isEn ? 'G1 Captures' : 'Captures G1',
                      onAction: () => openStableCaptures(),
                    }
                  : {
                      title: isEn
                        ? 'Branches completed / quota reached'
                        : 'Branches terminées / quota atteint',
                      actionLabel: null,
                      onAction: null,
                    };

              return (
                <div key={group.action} className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/10 bg-[#0c0d10] px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-zinc-300 tabular-nums">
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        {renderWithPhaseTags(groupMeta.title)}
                      </span>
                      <span className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-zinc-200">
                        {group.count}
                      </span>
                    </div>
                    {groupMeta.actionLabel && groupMeta.onAction && (
                      <button
                        type="button"
                        onClick={groupMeta.onAction}
                        className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1 text-xs font-semibold text-zinc-200 transition hover:border-white/[0.28] hover:bg-[#27272a] hover:text-zinc-100"
                      >
                        {renderWithPhaseTags(groupMeta.actionLabel, 'bare')}
                        <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
                      </button>
                    )}
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {group.items.map((r, i) => {
                      const node = meta.byId[r.nodeId];
                      return (
                        <div
                          key={`${r.nodeId}_${r.sex}_${i}`}
                          className="flex items-start justify-between gap-2 rounded-md border border-white/10 bg-[#0c0d10] px-3 py-2.5 text-sm"
                        >
                          <div className="min-w-0 flex-1">
                            <MountBadge node={node} sex={r.sex} compact />
                            <p
                              className={`mt-1.5 text-xs leading-snug tabular-nums ${
                                group.action === 'none'
                                  ? 'text-zinc-400'
                                  : 'text-zinc-300'
                              }`}
                            >
                              {r.reason}
                            </p>
                          </div>
                          <span className="shrink-0 rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-bold text-zinc-200 tabular-nums">
                            ×{r.count}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </details>
      )}
    </div>
  );
};


