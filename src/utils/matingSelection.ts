import { MatingLine, Sex, SpeciesStock } from '../types/breeding';

export interface MatingFailurePanelState {
  isFailurePanelOpen: boolean;
  focusedLineId: string | null;
  failSearch: string;
  failShowAllAncestors: boolean;
  failReproMode: boolean;
  pendingFailBabies: { nodeId: string; sex: Sex }[];
}

export function createInitialMatingFailurePanelState(): MatingFailurePanelState {
  return {
    isFailurePanelOpen: false,
    focusedLineId: null,
    failSearch: '',
    failShowAllAncestors: false,
    failReproMode: false,
    pendingFailBabies: [],
  };
}

export const DIGIT_SHORTCUT_AFTER_LETTER_COOLDOWN_MS = 700;

export function shouldBlockDigitShortcut(
  lastLetterKeyAt: number,
  now: number,
  cooldownMs = DIGIT_SHORTCUT_AFTER_LETTER_COOLDOWN_MS
): boolean {
  if (lastLetterKeyAt <= 0) return false;
  const elapsed = now - lastLetterKeyAt;
  return elapsed >= 0 && elapsed < cooldownMs;
}

export function openFailurePanelOnFailAction(
  state: MatingFailurePanelState,
  lineId: string,
  canSelect: boolean
): MatingFailurePanelState {
  const switchingLine = canSelect && lineId !== state.focusedLineId;
  return {
    ...state,
    isFailurePanelOpen: true,
    focusedLineId: canSelect ? lineId : state.focusedLineId,
    failSearch: switchingLine ? '' : state.failSearch,
    failReproMode: switchingLine ? false : state.failReproMode,
    pendingFailBabies: switchingLine ? [] : state.pendingFailBabies,
  };
}

export function toggleFailurePanelChevron(
  state: MatingFailurePanelState,
  lineId: string,
  activeLineId: string | null,
  canSelect: boolean
): MatingFailurePanelState {
  if (state.isFailurePanelOpen && activeLineId === lineId) {
    return closeFailurePanel(state);
  }
  const switchingLine = canSelect && lineId !== activeLineId;
  return {
    ...state,
    isFailurePanelOpen: true,
    focusedLineId: canSelect ? lineId : state.focusedLineId,
    failSearch: switchingLine ? '' : state.failSearch,
    failReproMode: switchingLine ? false : state.failReproMode,
    pendingFailBabies: switchingLine ? [] : state.pendingFailBabies,
  };
}

export function resetPanelAfterReproCommit(
  state: MatingFailurePanelState
): MatingFailurePanelState {
  return {
    ...state,
    failSearch: '',
    failReproMode: false,
    pendingFailBabies: [],
  };
}

export function popPendingFailBaby(
  state: MatingFailurePanelState
): MatingFailurePanelState {
  if (state.pendingFailBabies.length === 0) return state;
  return {
    ...state,
    pendingFailBabies: state.pendingFailBabies.slice(0, -1),
  };
}

export function closeFailurePanel(
  state: MatingFailurePanelState
): MatingFailurePanelState {
  return {
    ...state,
    isFailurePanelOpen: false,
    failSearch: '',
    failShowAllAncestors: false,
    failReproMode: false,
    pendingFailBabies: [],
  };
}

export function clearFailSearchAfterBaby(
  state: MatingFailurePanelState,
  clearPendingBabies = false
): MatingFailurePanelState {
  return {
    ...state,
    failSearch: '',
    pendingFailBabies: clearPendingBabies ? [] : state.pendingFailBabies,
  };
}

export function navigateFocusedMatingLine(
  state: MatingFailurePanelState,
  nextLineId: string,
  currentActiveLineId: string | null
): MatingFailurePanelState {
  if (nextLineId === currentActiveLineId && state.focusedLineId === nextLineId) {
    return state;
  }
  const changed = nextLineId !== currentActiveLineId;
  return {
    ...state,
    focusedLineId: nextLineId,
    failSearch: changed ? '' : state.failSearch,
    failReproMode: changed ? false : state.failReproMode,
    pendingFailBabies: changed ? [] : state.pendingFailBabies,
  };
}

export interface MatingLineSnapshot {
  id: string;
  plannedCount: number;
  completedCount: number;
}

/**
 * Groups incomplete mating lines by `targetGeneration` descending (`Cible Gx`
 * display order), preserving relative order within each generation group.
 */
export function groupIncompleteLinesByGen(
  activeLines: MatingLine[]
): [number, MatingLine[]][] {
  const map = new Map<number, MatingLine[]>();
  for (const line of activeLines) {
    if (line.completedCount >= line.plannedCount) continue;
    const list = map.get(line.targetGeneration) ?? [];
    list.push(line);
    map.set(line.targetGeneration, list);
  }
  return Array.from(map.entries()).sort((a, b) => b[0] - a[0]);
}

/**
 * Returns the ordered list of incomplete, actionable mating lines exactly as
 * rendered in `Cible Gx` groups on screen.
 */
export function getOrderedPlannedReadyLines(
  groupedByGen: [number, MatingLine[]][],
  stock: SpeciesStock
): MatingLine[] {
  const planned: MatingLine[] = [];
  for (const [, lines] of groupedByGen) {
    for (const l of lines) {
      const availM = stock[l.maleId]?.fecond.M ?? 0;
      const availF = stock[l.femaleId]?.fecond.F ?? 0;
      if (availM >= 1 && availF >= 1) {
        planned.push(l);
      }
    }
  }
  return planned;
}

export interface MatingLineTransitionInput {
  speciesChanged: boolean;
  focusedLineId: string | null;
  isFailurePanelOpen: boolean;
  prevPlannedReadyIds: string[];
  plannedReadyIds: string[];
  overflowReadyIds: string[];
  prevLinesSnapshot?: MatingLineSnapshot[];
  linesSnapshot?: MatingLineSnapshot[];
  prevReoptimizeNonce?: number | null;
  reoptimizeNonce?: number | null;
}

export interface MatingLineTransitionResult {
  nextFocusedLineId: string | null;
  nextIsFailurePanelOpen: boolean;
  shouldResetFailSearch: boolean;
  shouldFlashTopLine?: boolean;
}

/**
 * Resolves which mating line holds keyboard focus (always anchored by `line.id`
 * in displayed `Cible Gx` order) while preserving `isFailurePanelOpen` across
 * attempts, line completions, and automatic reoptimizations.
 */
export function resolveMatingLineTransition({
  speciesChanged,
  focusedLineId,
  isFailurePanelOpen,
  prevPlannedReadyIds,
  plannedReadyIds,
  overflowReadyIds,
  prevLinesSnapshot,
  linesSnapshot,
  prevReoptimizeNonce,
  reoptimizeNonce,
}: MatingLineTransitionInput): MatingLineTransitionResult {
  const firstIncompleteId = plannedReadyIds[0] ?? null;

  if (speciesChanged) {
    return {
      nextFocusedLineId: firstIncompleteId,
      nextIsFailurePanelOpen: isFailurePanelOpen,
      shouldResetFailSearch: true,
    };
  }

  const nextReadySet = new Set(plannedReadyIds);
  const prevReadySet = new Set(prevPlannedReadyIds);
  const overflowSet = new Set(overflowReadyIds);

  const didReoptNonceChange =
    reoptimizeNonce !== undefined &&
    prevReoptimizeNonce !== undefined &&
    reoptimizeNonce !== null &&
    reoptimizeNonce !== prevReoptimizeNonce;

  let anyLineCompleted = false;
  let linesModifiedByReopt = didReoptNonceChange;

  if (prevLinesSnapshot && linesSnapshot) {
    const prevById = new Map(prevLinesSnapshot.map((l) => [l.id, l]));
    const nextById = new Map(linesSnapshot.map((l) => [l.id, l]));

    for (const l of linesSnapshot) {
      const prev = prevById.get(l.id);
      const isNowDone = l.completedCount >= l.plannedCount;
      const wasDone = prev ? prev.completedCount >= prev.plannedCount : false;
      if (isNowDone && !wasDone) {
        anyLineCompleted = true;
      }
      if (!prev && !isNowDone && prevLinesSnapshot.length > 0) {
        linesModifiedByReopt = true;
      }
      if (prev && prev.plannedCount !== l.plannedCount && !isNowDone) {
        linesModifiedByReopt = true;
      }
    }

    for (const p of prevLinesSnapshot) {
      if (p.completedCount < p.plannedCount && !nextById.has(p.id)) {
        linesModifiedByReopt = true;
      }
    }
  } else {
    if (
      prevPlannedReadyIds.length > 0 &&
      plannedReadyIds.some((id) => !prevReadySet.has(id))
    ) {
      linesModifiedByReopt = true;
    }
    if (
      prevPlannedReadyIds.some(
        (id) => !nextReadySet.has(id) && overflowSet.has(id)
      )
    ) {
      anyLineCompleted = true;
    }
  }

  // Detect relative order change or newly added lines in plannedReadyIds
  if (prevPlannedReadyIds.length > 0) {
    const survivingPrev = prevPlannedReadyIds.filter((id) => nextReadySet.has(id));
    const survivingNext = plannedReadyIds.filter((id) => prevReadySet.has(id));
    if (survivingPrev.some((id, idx) => survivingNext[idx] !== id)) {
      linesModifiedByReopt = true;
    }
    if (plannedReadyIds.some((id) => !prevReadySet.has(id))) {
      linesModifiedByReopt = true;
    }
  }

  // Resolve next keyboard focus strictly by line.id
  let nextFocusedLineId: string | null;

  if (!focusedLineId) {
    nextFocusedLineId = firstIncompleteId;
  } else if (anyLineCompleted || linesModifiedByReopt) {
    // Any line completion or auto-reoptimization snaps focus back to the top displayed incomplete line
    nextFocusedLineId = firstIncompleteId;
  } else {
    const wasExplicitOverflowSelection =
      !prevReadySet.has(focusedLineId) && overflowSet.has(focusedLineId);

    if (wasExplicitOverflowSelection) {
      nextFocusedLineId = focusedLineId;
    } else if (!nextReadySet.has(focusedLineId)) {
      nextFocusedLineId = firstIncompleteId;
    } else {
      nextFocusedLineId = focusedLineId;
    }
  }

  const prevTopLineId = prevPlannedReadyIds[0] ?? null;
  const shouldFlashTopLine = Boolean(
    (anyLineCompleted || linesModifiedByReopt) &&
      nextFocusedLineId !== null &&
      nextFocusedLineId !== prevTopLineId
  );

  return {
    nextFocusedLineId,
    nextIsFailurePanelOpen: isFailurePanelOpen,
    shouldResetFailSearch: nextFocusedLineId !== focusedLineId,
    shouldFlashTopLine,
  };
}
