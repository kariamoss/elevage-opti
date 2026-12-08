import { describe, expect, it } from 'vitest';
import { resolveMatingLineTransition } from '../utils/matingSelection';

describe('resolveMatingLineTransition', () => {
  it('keeps the current line and pinned fail drawer while the line remains active', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: 'L1',
      failDrawerPinned: true,
      prevPlannedReadyIds: ['L1', 'L2', 'L3'],
      plannedReadyIds: ['L1', 'L2', 'L3'],
      overflowReadyIds: [],
    });

    expect(res).toEqual({
      nextSelectedLineId: 'L1',
      nextFailDrawerPinned: true,
      shouldResetFailInputs: false,
    });
  });

  it('advances selection and keeps the fail drawer open on the next line when the current line finishes', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: 'L1',
      failDrawerPinned: true,
      prevPlannedReadyIds: ['L1', 'L2', 'L3'],
      plannedReadyIds: ['L2', 'L3'],
      overflowReadyIds: ['L1'],
    });

    expect(res).toEqual({
      nextSelectedLineId: 'L2',
      nextFailDrawerPinned: true,
      shouldResetFailInputs: true,
    });
  });

  it('advances to the line immediately following a middle line when the middle line finishes', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: 'L2',
      failDrawerPinned: true,
      prevPlannedReadyIds: ['L1', 'L2', 'L3'],
      plannedReadyIds: ['L1', 'L3'],
      overflowReadyIds: [],
    });

    expect(res).toEqual({
      nextSelectedLineId: 'L3',
      nextFailDrawerPinned: true,
      shouldResetFailInputs: true,
    });
  });

  it('wraps back to the first remaining ready line when the last line in the list finishes', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: 'L3',
      failDrawerPinned: true,
      prevPlannedReadyIds: ['L1', 'L2', 'L3'],
      plannedReadyIds: ['L1', 'L2'],
      overflowReadyIds: [],
    });

    expect(res).toEqual({
      nextSelectedLineId: 'L1',
      nextFailDrawerPinned: true,
      shouldResetFailInputs: true,
    });
  });

  it('moves to the first newly reoptimized line when reoptimization replaces the current line', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: 'L1',
      failDrawerPinned: true,
      prevPlannedReadyIds: ['L1', 'L2'],
      plannedReadyIds: ['L4', 'L5'],
      overflowReadyIds: [],
    });

    expect(res).toEqual({
      nextSelectedLineId: 'L4',
      nextFailDrawerPinned: true,
      shouldResetFailInputs: true,
    });
  });

  it('closes the fail drawer cleanly when the last planned ready line finishes (even if overflow lines are visible)', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: 'L1',
      failDrawerPinned: true,
      prevPlannedReadyIds: ['L1'],
      plannedReadyIds: [],
      overflowReadyIds: ['L1'],
    });

    expect(res).toEqual({
      nextSelectedLineId: null,
      nextFailDrawerPinned: false,
      shouldResetFailInputs: true,
    });
  });

  it('does not open the fail drawer if it was closed before the line finished', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: 'L1',
      failDrawerPinned: false,
      prevPlannedReadyIds: ['L1', 'L2'],
      plannedReadyIds: ['L2'],
      overflowReadyIds: [],
    });

    expect(res).toEqual({
      nextSelectedLineId: 'L2',
      nextFailDrawerPinned: false,
      shouldResetFailInputs: false,
    });
  });

  it('keeps an explicitly opened completed overflow line open while it remains visible and ready', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: 'L_done',
      failDrawerPinned: true,
      prevPlannedReadyIds: ['L1', 'L2'],
      plannedReadyIds: ['L1', 'L2'],
      overflowReadyIds: ['L_done'],
    });

    expect(res).toEqual({
      nextSelectedLineId: 'L_done',
      nextFailDrawerPinned: true,
      shouldResetFailInputs: false,
    });
  });

  it('closes the fail drawer when an overflow line disappears or runs out of parents', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: false,
      selectedLineId: 'L_done',
      failDrawerPinned: true,
      prevPlannedReadyIds: ['L1', 'L2'],
      plannedReadyIds: ['L1', 'L2'],
      overflowReadyIds: [],
    });

    expect(res).toEqual({
      nextSelectedLineId: 'L1',
      nextFailDrawerPinned: false,
      shouldResetFailInputs: true,
    });
  });

  it('resets selection and closes the fail drawer when switching species', () => {
    const res = resolveMatingLineTransition({
      speciesChanged: true,
      selectedLineId: 'L1',
      failDrawerPinned: true,
      prevPlannedReadyIds: ['L1', 'L2'],
      plannedReadyIds: ['M1'],
      overflowReadyIds: [],
    });

    expect(res).toEqual({
      nextSelectedLineId: null,
      nextFailDrawerPinned: false,
      shouldResetFailInputs: true,
    });
  });
});
