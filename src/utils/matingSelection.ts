export interface MatingLineTransitionInput {
  speciesChanged: boolean;
  selectedLineId: string | null;
  failDrawerPinned: boolean;
  prevPlannedReadyIds: string[];
  plannedReadyIds: string[];
  overflowReadyIds: string[];
}

export interface MatingLineTransitionResult {
  nextSelectedLineId: string | null;
  nextFailDrawerPinned: boolean;
  shouldResetFailInputs: boolean;
}

/**
 * Resolves which mating line should hold focus and whether the failure/options
 * drawer remains pinned when lines finish, run out of parents, or reoptimize.
 */
export function resolveMatingLineTransition({
  speciesChanged,
  selectedLineId,
  failDrawerPinned,
  prevPlannedReadyIds,
  plannedReadyIds,
  overflowReadyIds,
}: MatingLineTransitionInput): MatingLineTransitionResult {
  if (speciesChanged) {
    return {
      nextSelectedLineId: null,
      nextFailDrawerPinned: false,
      shouldResetFailInputs: true,
    };
  }

  const nextReadySet = new Set(plannedReadyIds);

  if (!selectedLineId) {
    if (failDrawerPinned && plannedReadyIds.length === 0) {
      return {
        nextSelectedLineId: null,
        nextFailDrawerPinned: false,
        shouldResetFailInputs: true,
      };
    }
    return {
      nextSelectedLineId: null,
      nextFailDrawerPinned: failDrawerPinned,
      shouldResetFailInputs: false,
    };
  }

  if (nextReadySet.has(selectedLineId)) {
    return {
      nextSelectedLineId: selectedLineId,
      nextFailDrawerPinned: failDrawerPinned,
      shouldResetFailInputs: false,
    };
  }

  const prevIdx = prevPlannedReadyIds.indexOf(selectedLineId);
  const wasActiveBefore = prevIdx !== -1;

  if (wasActiveBefore) {
    const nextAfterCurrent = prevPlannedReadyIds
      .slice(prevIdx + 1)
      .find((id) => nextReadySet.has(id));
    const nextLineId = nextAfterCurrent ?? plannedReadyIds[0] ?? null;

    if (nextLineId === null) {
      return {
        nextSelectedLineId: null,
        nextFailDrawerPinned: false,
        shouldResetFailInputs: failDrawerPinned,
      };
    }

    return {
      nextSelectedLineId: nextLineId,
      nextFailDrawerPinned: failDrawerPinned,
      shouldResetFailInputs: failDrawerPinned,
    };
  }

  if (overflowReadyIds.includes(selectedLineId)) {
    return {
      nextSelectedLineId: selectedLineId,
      nextFailDrawerPinned: failDrawerPinned,
      shouldResetFailInputs: false,
    };
  }

  return {
    nextSelectedLineId: plannedReadyIds[0] ?? null,
    nextFailDrawerPinned: false,
    shouldResetFailInputs: failDrawerPinned,
  };
}
