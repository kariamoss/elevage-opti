import { describe, expect, it } from 'vitest';
import {
  buildMatingPlan,
  computeReoptimizedRemainingLines,
} from '../engine/matingPlanner';
import { DEFAULT_SPECIES_MAKINA_POLICY } from '../store/useBreedingStore';
import { MakinaPolicy, SpeciesSettings, SpeciesStock } from '../types/breeding';
import {
  getOrderedPlannedReadyLines,
  groupIncompleteLinesByGen,
  resolveMatingLineTransition,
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
  it('keeps the current line and open failure drawer while the line remains active without completion or reoptimization', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: 'L1',
      expandedFailureLineId: 'L1',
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
      nextSelectedLineId: 'L1',
      nextExpandedFailureLineId: 'L1',
      shouldResetFailInputs: false,
    });
  });

  it('snaps focus to the first incomplete line in display order and closes the failure drawer when the focused line finishes', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: 'L1',
      expandedFailureLineId: 'L1',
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
      nextSelectedLineId: 'L2',
      nextExpandedFailureLineId: null,
      shouldResetFailInputs: true,
    });
  });

  it('snaps focus back to the first incomplete line when a middle line finishes and closes the failure drawer', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: 'L2',
      expandedFailureLineId: 'L2',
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
      nextSelectedLineId: 'L1',
      nextExpandedFailureLineId: null,
      shouldResetFailInputs: true,
    });
  });

  it('moves to the first incomplete line and closes the failure drawer when reoptimization replaces or inserts a higher-priority line', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: 'L2',
      expandedFailureLineId: 'L2',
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
      nextSelectedLineId: 'L_new',
      nextExpandedFailureLineId: null,
      shouldResetFailInputs: true,
    });
  });

  it('snaps to the first incomplete line and closes the failure drawer when reoptimization reorders lines', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: 'L1',
      expandedFailureLineId: 'L1',
      prevPlannedReadyIds: ['L1', 'L2'],
      plannedReadyIds: ['L2', 'L1'],
      overflowReadyIds: [],
    });

    expect(res).toEqual({
      nextSelectedLineId: 'L2',
      nextExpandedFailureLineId: null,
      shouldResetFailInputs: true,
    });
  });

  it('closes the failure drawer cleanly when the last planned ready line finishes', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: 'L1',
      expandedFailureLineId: 'L1',
      prevPlannedReadyIds: ['L1'],
      plannedReadyIds: [],
      overflowReadyIds: ['L1'],
    });

    expect(res).toEqual({
      nextSelectedLineId: null,
      nextExpandedFailureLineId: null,
      shouldResetFailInputs: true,
    });
  });

  it('closes the failure drawer when focus changes to another line', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: 'L2',
      expandedFailureLineId: 'L1',
      prevPlannedReadyIds: ['L1', 'L2'],
      plannedReadyIds: ['L1', 'L2'],
      overflowReadyIds: [],
    });

    expect(res).toEqual({
      nextSelectedLineId: 'L2',
      nextExpandedFailureLineId: null,
      shouldResetFailInputs: true,
    });
  });

  it('keeps an explicitly opened completed overflow line open while it remains visible and ready', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: 'L_done',
      expandedFailureLineId: 'L_done',
      prevPlannedReadyIds: ['L1', 'L2'],
      plannedReadyIds: ['L1', 'L2'],
      overflowReadyIds: ['L_done'],
    });

    expect(res).toEqual({
      nextSelectedLineId: 'L_done',
      nextExpandedFailureLineId: 'L_done',
      shouldResetFailInputs: false,
    });
  });

  it('closes the failure drawer when an overflow line disappears or runs out of parents', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: 'L_done',
      expandedFailureLineId: 'L_done',
      prevPlannedReadyIds: ['L1', 'L2'],
      plannedReadyIds: ['L1', 'L2'],
      overflowReadyIds: [],
    });

    expect(res).toEqual({
      nextSelectedLineId: 'L1',
      nextExpandedFailureLineId: null,
      shouldResetFailInputs: true,
    });
  });

  it('resets selection and closes the failure drawer when switching species', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: true,
      selectedLineId: 'L1',
      expandedFailureLineId: 'L1',
      prevPlannedReadyIds: ['L1', 'L2'],
      plannedReadyIds: ['M1'],
      overflowReadyIds: [],
    });

    expect(res).toEqual({
      nextSelectedLineId: null,
      nextExpandedFailureLineId: null,
      shouldResetFailInputs: true,
    });
  });

  it('MatingPhase coherence: reoptimization after closing line 1 snaps focus to first displayed Cible Gx line and closes failure drawer', () => {
    const initialStock: SpeciesStock = {
      amande: { fecond: { M: 3, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      doree: { fecond: { M: 0, F: 3 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      rousse: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const initialPlan = buildMatingPlan(
      'dragodinde',
      initialStock,
      { captures: {}, births: { amande_rousse: true } },
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    const adLine = initialPlan.lines.find((l) => l.targetId === 'amande_doree')!;
    const prevPlannedReady = getOrderedPlannedReadyLines(
      groupIncompleteLinesByGen(initialPlan.lines),
      initialStock
    );
    const prevPlannedReadyIds = prevPlannedReady.map((l) => l.id);
    expect(prevPlannedReadyIds[0]).toBe(adLine.id);

    // User opens failure drawer on first line, then achieves amande_doree on 1st attempt -> auto-reopt
    const afterStock: SpeciesStock = {
      amande: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 1, F: 0 } },
      doree: { fecond: { M: 0, F: 2 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 1 } },
      rousse: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      amande_doree: { fecond: { M: 0, F: 0 }, fertile: { M: 1, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const updatedLines = initialPlan.lines.map((l) =>
      l.id === adLine.id ? { ...l, completedCount: 1, targetSuccessesM: 1 } : l
    );
    const reopt = computeReoptimizedRemainingLines(
      'dragodinde',
      updatedLines,
      afterStock,
      { captures: {}, births: { amande_rousse: true, amande_doree: true } },
      DEFAULT_SETTINGS,
      DEFAULT_POLICY,
      { actedLineId: adLine.id, wasMissingAchievement: true }
    );
    const nextPlannedReady = getOrderedPlannedReadyLines(
      groupIncompleteLinesByGen(reopt.lines),
      afterStock
    );
    const nextPlannedReadyIds = nextPlannedReady.map((l) => l.id);
    expect(nextPlannedReadyIds.length).toBeGreaterThanOrEqual(1);

    const transition = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: adLine.id,
      expandedFailureLineId: adLine.id,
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

    // Focus snaps to the first incomplete line in Cible Gx order, and failure drawer is closed on the fresh 0/N line
    expect(transition.nextSelectedLineId).toBe(nextPlannedReadyIds[0]);
    expect(transition.nextExpandedFailureLineId).toBeNull();
    expect(transition.shouldResetFailInputs).toBe(true);
  });
});
