import { MatingLine, SpeciesStock } from '../types/breeding';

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
  selectedLineId: string | null;
  expandedFailureLineId: string | null;
  prevPlannedReadyIds: string[];
  plannedReadyIds: string[];
  overflowReadyIds: string[];
  prevLinesSnapshot?: MatingLineSnapshot[];
  linesSnapshot?: MatingLineSnapshot[];
  prevReoptimizeNonce?: number | null;
  reoptimizeNonce?: number | null;
}

export interface MatingLineTransitionResult {
  nextSelectedLineId: string | null;
  nextExpandedFailureLineId: string | null;
  shouldResetFailInputs: boolean;
}

/**
 * Resolves which mating line holds keyboard focus (always anchored by `line.id`
 * in displayed `Cible Gx` order) and closes the failure drawer whenever lines
 * are modified by reoptimization, a line completes, or focus changes.
 */
export function resolveMatingLineTransition({
  speciesChanged,
  selectedLineId,
  expandedFailureLineId,
  prevPlannedReadyIds,
  plannedReadyIds,
  overflowReadyIds,
  prevLinesSnapshot,
  linesSnapshot,
  prevReoptimizeNonce,
  reoptimizeNonce,
}: MatingLineTransitionInput): MatingLineTransitionResult {
  if (speciesChanged) {
    return {
      nextSelectedLineId: null,
      nextExpandedFailureLineId: null,
      shouldResetFailInputs: true,
    };
  }

  const nextReadySet = new Set(plannedReadyIds);
  const prevReadySet = new Set(prevPlannedReadyIds);
  const overflowSet = new Set(overflowReadyIds);
  const firstIncompleteId = plannedReadyIds[0] ?? null;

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
    // Fallback detection when snapshots are not supplied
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

  // Detect relative order change among surviving ready incomplete lines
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
  let nextSelectedLineId: string | null;

  if (!selectedLineId) {
    nextSelectedLineId = null;
  } else {
    const wasExplicitOverflowSelection =
      !prevReadySet.has(selectedLineId) && overflowSet.has(selectedLineId);

    if (
      wasExplicitOverflowSelection &&
      !linesModifiedByReopt &&
      !anyLineCompleted
    ) {
      nextSelectedLineId = selectedLineId;
    } else if (!nextReadySet.has(selectedLineId) || linesModifiedByReopt) {
      // Focused line finished, disappeared, or reoptimization replaced/reordered lines ->
      // snap back to the first incomplete line in display order.
      nextSelectedLineId = firstIncompleteId;
    } else {
      nextSelectedLineId = selectedLineId;
    }
  }

  // Resolve expanded failure drawer strictly by line.id
  const effectiveFocusedId =
    nextSelectedLineId ?? firstIncompleteId ?? overflowReadyIds[0] ?? null;
  const focusChanged = nextSelectedLineId !== selectedLineId;
  const focusedLineDisappeared =
    expandedFailureLineId !== null &&
    !nextReadySet.has(expandedFailureLineId) &&
    !overflowSet.has(expandedFailureLineId);

  let nextExpandedFailureLineId = expandedFailureLineId;
  if (
    expandedFailureLineId !== null &&
    (linesModifiedByReopt ||
      anyLineCompleted ||
      focusChanged ||
      focusedLineDisappeared ||
      expandedFailureLineId !== effectiveFocusedId)
  ) {
    nextExpandedFailureLineId = null;
  }

  const shouldResetFailInputs =
    expandedFailureLineId !== nextExpandedFailureLineId;

  return {
    nextSelectedLineId,
    nextExpandedFailureLineId,
    shouldResetFailInputs,
  };
}
