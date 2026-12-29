import { describe, expect, it } from 'vitest';
import {
  buildMatingPlan,
  computeReoptimizedRemainingLines,
} from '../engine/matingPlanner';
import { DEFAULT_SPECIES_MAKINA_POLICY } from '../store/useBreedingStore';
import { MakinaPolicy, SpeciesSettings, SpeciesStock } from '../types/breeding';
import {
  clearFailSearchAfterBaby,
  closeFailurePanel,
  createInitialMatingFailurePanelState,
  getOrderedPlannedReadyLines,
  groupIncompleteLinesByGen,
  navigateFocusedMatingLine,
  openFailurePanelOnFailAction,
  resolveMatingLineTransition,
  toggleFailurePanelChevron,
} from '../utils/matingSelection';

const DEFAULT_POLICY: MakinaPolicy = {
  ...DEFAULT_SPECIES_MAKINA_POLICY,
  almanaxBonusActive: false,
};

const DEFAULT_SETTINGS: SpeciesSettings = {
  parentLevel: 40,
  enclosureCount: 6,
  targetNodeId: null,
  targetGeneration: 2,
  salvageOddSterile5050: false,
};

describe('resolveMatingLineTransition', () => {
  it('keeps the current focused line and open failure panel while the line remains active without completion or reoptimization', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      focusedLineId: 'L1',
      isFailurePanelOpen: true,
      prevPlannedReadyIds: ['L1', 'L2', 'L3'],
      plannedReadyIds: ['L1', 'L2', 'L3'],
      overflowReadyIds: [],
      prevLinesSnapshot: [
        { id: 'L1', plannedCount: 3, completedCount: 0 },
        { id: 'L2', plannedCount: 3, completedCount: 0 },
        { id: 'L3', plannedCount: 2, completedCount: 0 },
      ],
      linesSnapshot: [
        { id: 'L1', plannedCount: 3, completedCount: 1 },
        { id: 'L2', plannedCount: 3, completedCount: 0 },
        { id: 'L3', plannedCount: 2, completedCount: 0 },
      ],
    });

    expect(res).toEqual({
      nextFocusedLineId: 'L1',
      nextIsFailurePanelOpen: true,
      shouldResetFailSearch: false,
      shouldFlashTopLine: false,
    });
  });

  it('snaps focus to the first incomplete line in display order and keeps the failure panel open when the focused line finishes', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      focusedLineId: 'L1',
      isFailurePanelOpen: true,
      prevPlannedReadyIds: ['L1', 'L2', 'L3'],
      plannedReadyIds: ['L2', 'L3'],
      overflowReadyIds: ['L1'],
      prevLinesSnapshot: [
        { id: 'L1', plannedCount: 3, completedCount: 2 },
        { id: 'L2', plannedCount: 3, completedCount: 0 },
        { id: 'L3', plannedCount: 2, completedCount: 0 },
      ],
      linesSnapshot: [
        { id: 'L1', plannedCount: 3, completedCount: 3 },
        { id: 'L2', plannedCount: 3, completedCount: 0 },
        { id: 'L3', plannedCount: 2, completedCount: 0 },
      ],
    });

    expect(res).toEqual({
      nextFocusedLineId: 'L2',
      nextIsFailurePanelOpen: true,
      shouldResetFailSearch: true,
      shouldFlashTopLine: true,
    });
  });

  it('snaps focus back to the first incomplete line when a user-focused middle line finishes while keeping the failure panel open', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      focusedLineId: 'L2',
      isFailurePanelOpen: true,
      prevPlannedReadyIds: ['L1', 'L2', 'L3'],
      plannedReadyIds: ['L1', 'L3'],
      overflowReadyIds: [],
      prevLinesSnapshot: [
        { id: 'L1', plannedCount: 3, completedCount: 0 },
        { id: 'L2', plannedCount: 2, completedCount: 1 },
        { id: 'L3', plannedCount: 2, completedCount: 0 },
      ],
      linesSnapshot: [
        { id: 'L1', plannedCount: 3, completedCount: 0 },
        { id: 'L2', plannedCount: 2, completedCount: 2 },
        { id: 'L3', plannedCount: 2, completedCount: 0 },
      ],
    });

    expect(res).toEqual({
      nextFocusedLineId: 'L1',
      nextIsFailurePanelOpen: true,
      shouldResetFailSearch: true,
      shouldFlashTopLine: false,
    });
  });

  it('moves focus to the first incomplete line and keeps the failure panel open when reoptimization replaces or inserts a higher-priority line', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      focusedLineId: 'L2',
      isFailurePanelOpen: true,
      prevPlannedReadyIds: ['L1', 'L2'],
      plannedReadyIds: ['L_new', 'L2'],
      overflowReadyIds: ['L1'],
      prevLinesSnapshot: [
        { id: 'L1', plannedCount: 3, completedCount: 0 },
        { id: 'L2', plannedCount: 3, completedCount: 0 },
      ],
      linesSnapshot: [
        { id: 'L1', plannedCount: 1, completedCount: 1 },
        { id: 'L_new', plannedCount: 2, completedCount: 0 },
        { id: 'L2', plannedCount: 3, completedCount: 0 },
      ],
      prevReoptimizeNonce: 1,
      reoptimizeNonce: 2,
    });

    expect(res).toEqual({
      nextFocusedLineId: 'L_new',
      nextIsFailurePanelOpen: true,
      shouldResetFailSearch: true,
      shouldFlashTopLine: true,
    });
  });

  it('snaps focus back to the top line and keeps the failure panel open when reoptimization reorders lines', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      focusedLineId: 'L1',
      isFailurePanelOpen: true,
      prevPlannedReadyIds: ['L1', 'L2'],
      plannedReadyIds: ['L2', 'L1'],
      overflowReadyIds: [],
    });

    expect(res).toEqual({
      nextFocusedLineId: 'L2',
      nextIsFailurePanelOpen: true,
      shouldResetFailSearch: true,
      shouldFlashTopLine: true,
    });
  });

  it('clears focus when the last planned ready line finishes while preserving the persistent failure panel toggle', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      focusedLineId: 'L1',
      isFailurePanelOpen: true,
      prevPlannedReadyIds: ['L1'],
      plannedReadyIds: [],
      overflowReadyIds: ['L1'],
    });

    expect(res).toEqual({
      nextFocusedLineId: null,
      nextIsFailurePanelOpen: true,
      shouldResetFailSearch: true,
      shouldFlashTopLine: false,
    });
  });

  it('keeps the failure panel open when the user navigates focus to another active line', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      focusedLineId: 'L2',
      isFailurePanelOpen: true,
      prevPlannedReadyIds: ['L1', 'L2'],
      plannedReadyIds: ['L1', 'L2'],
      overflowReadyIds: [],
    });

    expect(res).toEqual({
      nextFocusedLineId: 'L2',
      nextIsFailurePanelOpen: true,
      shouldResetFailSearch: false,
      shouldFlashTopLine: false,
    });
  });

  it('keeps an explicitly focused completed overflow line open while it remains visible and ready', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      focusedLineId: 'L_done',
      isFailurePanelOpen: true,
      prevPlannedReadyIds: ['L1', 'L2'],
      plannedReadyIds: ['L1', 'L2'],
      overflowReadyIds: ['L_done'],
    });

    expect(res).toEqual({
      nextFocusedLineId: 'L_done',
      nextIsFailurePanelOpen: true,
      shouldResetFailSearch: false,
      shouldFlashTopLine: false,
    });
  });

  it('snaps back to the top incomplete line while keeping the panel open when an overflow line disappears', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      focusedLineId: 'L_done',
      isFailurePanelOpen: true,
      prevPlannedReadyIds: ['L1', 'L2'],
      plannedReadyIds: ['L1', 'L2'],
      overflowReadyIds: [],
    });

    expect(res).toEqual({
      nextFocusedLineId: 'L1',
      nextIsFailurePanelOpen: true,
      shouldResetFailSearch: true,
      shouldFlashTopLine: false,
    });
  });

  it('snaps focus to the first active line of the new species while keeping the persistent panel state and resetting search', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: true,
      focusedLineId: 'L1',
      isFailurePanelOpen: true,
      prevPlannedReadyIds: ['L1', 'L2'],
      plannedReadyIds: ['M1'],
      overflowReadyIds: [],
    });

    expect(res).toEqual({
      nextFocusedLineId: 'M1',
      nextIsFailurePanelOpen: true,
      shouldResetFailSearch: true,
    });
  });
});

describe('MatingPhase persistent failure panel & top-line focus', () => {
  it('stays open after baby selection, line completion, and auto-reoptimization, always tracks the top line, and only closes on explicit user close', () => {
    const initialStock: SpeciesStock = {
      amande: { fecond: { M: 6, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      doree: { fecond: { M: 3, F: 3 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      rousse: { fecond: { M: 0, F: 6 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const initialPlan = buildMatingPlan(
      'dragodinde',
      initialStock,
      { captures: {}, births: {} },
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    const prevPlannedReady = getOrderedPlannedReadyLines(
      groupIncompleteLinesByGen(initialPlan.lines),
      initialStock
    );
    const prevPlannedReadyIds = prevPlannedReady.map((l) => l.id);
    expect(prevPlannedReadyIds.length).toBeGreaterThanOrEqual(3);
    const topLineId = prevPlannedReadyIds[0];
    const lastLineId = prevPlannedReadyIds[prevPlannedReadyIds.length - 1];

    // 1. Starts closed; opening via +1 Échec / key 3 opens the panel on the top line
    let ui = createInitialMatingFailurePanelState();
    expect(ui.isFailurePanelOpen).toBe(false);

    ui = openFailurePanelOnFailAction(ui, topLineId, true);
    expect(ui.isFailurePanelOpen).toBe(true);
    expect(ui.focusedLineId).toBe(topLineId);

    // 2. Typing a search + enabling toggles, then picking a failure baby resets ONLY failSearch
    ui = {
      ...ui,
      failSearch: 'ama',
      failShowAllAncestors: true,
      failReproMode: true,
    };
    ui = clearFailSearchAfterBaby(ui, false);
    expect(ui.isFailurePanelOpen).toBe(true);
    expect(ui.failSearch).toBe('');
    expect(ui.failShowAllAncestors).toBe(true);
    expect(ui.failReproMode).toBe(true);

    // 3. Player intentionally navigates to a lower line; panel remains open there until next reopt/completion
    ui = navigateFocusedMatingLine(ui, lastLineId, topLineId);
    expect(ui.isFailurePanelOpen).toBe(true);
    expect(ui.focusedLineId).toBe(lastLineId);

    // 4. First line completes target -> auto-reopt modifies/reorders lines:
    //    focus MUST snap back to first incomplete line at top, and failure panel MUST remain open
    const topLine = initialPlan.lines.find((l) => l.id === topLineId)!;
    const afterStock: SpeciesStock = {
      amande: { ...initialStock.amande, fecond: { ...initialStock.amande.fecond } },
      doree: { ...initialStock.doree, fecond: { ...initialStock.doree.fecond } },
      rousse: { ...initialStock.rousse, fecond: { ...initialStock.rousse.fecond } },
      [topLine.targetId]: { fecond: { M: 0, F: 0 }, fertile: { M: 1, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    afterStock[topLine.maleId].fecond.M = Math.max(0, afterStock[topLine.maleId].fecond.M - 1);
    afterStock[topLine.femaleId].fecond.F = Math.max(0, afterStock[topLine.femaleId].fecond.F - 1);
    const updatedLines = initialPlan.lines.map((l) =>
      l.id === topLine.id ? { ...l, completedCount: 1, targetSuccessesM: 1 } : l
    );
    const reopt = computeReoptimizedRemainingLines(
      'dragodinde',
      updatedLines,
      afterStock,
      { captures: {}, births: { [topLine.targetId]: true } },
      DEFAULT_SETTINGS,
      DEFAULT_POLICY,
      { actedLineId: topLine.id, wasMissingAchievement: true }
    );
    const nextPlannedReady = getOrderedPlannedReadyLines(
      groupIncompleteLinesByGen(reopt.lines),
      afterStock
    );
    const nextPlannedReadyIds = nextPlannedReady.map((l) => l.id);
    expect(nextPlannedReadyIds.length).toBeGreaterThanOrEqual(1);

    const transition = resolveMatingLineTransition({
      speciesChanged: false,
      focusedLineId: ui.focusedLineId,
      isFailurePanelOpen: ui.isFailurePanelOpen,
      prevPlannedReadyIds,
      plannedReadyIds: nextPlannedReadyIds,
      overflowReadyIds: [],
      prevLinesSnapshot: initialPlan.lines.map((l) => ({
        id: l.id,
        plannedCount: l.plannedCount,
        completedCount: l.completedCount,
      })),
      linesSnapshot: reopt.lines.map((l) => ({
        id: l.id,
        plannedCount: l.plannedCount,
        completedCount: l.completedCount,
      })),
    });

    expect(transition.nextFocusedLineId).toBe(nextPlannedReadyIds[0]);
    expect(transition.nextIsFailurePanelOpen).toBe(true);
    expect(transition.shouldResetFailSearch).toBe(true);

    // 5. Explicit close via × / Escape or chevron fold on the active line closes the panel
    const closedByButtonOrEscape = closeFailurePanel({
      ...ui,
      focusedLineId: transition.nextFocusedLineId,
      isFailurePanelOpen: transition.nextIsFailurePanelOpen,
    });
    expect(closedByButtonOrEscape.isFailurePanelOpen).toBe(false);

    const reopenedByChevron = toggleFailurePanelChevron(
      closedByButtonOrEscape,
      nextPlannedReadyIds[0],
      nextPlannedReadyIds[0],
      true
    );
    expect(reopenedByChevron.isFailurePanelOpen).toBe(true);

    const foldedByChevron = toggleFailurePanelChevron(
      reopenedByChevron,
      nextPlannedReadyIds[0],
      nextPlannedReadyIds[0],
      true
    );
    expect(foldedByChevron.isFailurePanelOpen).toBe(false);
  });
});
