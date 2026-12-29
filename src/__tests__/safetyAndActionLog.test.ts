import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SPECIES_MAKINA_POLICY,
  applyMatingAttemptToDraft,
  applyMutationWithUndo,
  applyUndoTransition,
  createInitialStoreAtom,
} from '../store/useBreedingStore';
import { createEmptyBreedingState } from '../store/demoTutorialState';
import {
  DIGIT_SHORTCUT_AFTER_LETTER_COOLDOWN_MS,
  createInitialMatingFailurePanelState,
  navigateFocusedMatingLine,
  openFailurePanelOnFailAction,
  popPendingFailBaby,
  resetPanelAfterReproCommit,
  shouldBlockDigitShortcut,
  toggleFailurePanelChevron,
} from '../utils/matingSelection';
import {
  ActionLogEntry,
  MAX_ACTION_LOG_ENTRIES,
  appendActionLogEntry,
  computeStockDeltas,
  createActionLogEntry,
} from '../utils/actionLog';
import { parseStableImportJson } from '../engine/importExport';

describe('Mating safety & failure drawer regressions', () => {
  it('toggles/opens failure drawer without consuming parents and consumes exactly 1 pair on fail without baby', () => {
    const base = createEmptyBreedingState('volkorne');
    base.stocks.volkorne = {
      pourpre: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      orchidee: { fecond: { M: 0, F: 2 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const atom0 = createInitialStoreAtom(base);

    // Opening/toggling drawer via +1 Échec or key 3 only updates local UI state (no mutation)
    let ui = createInitialMatingFailurePanelState();
    ui = toggleFailurePanelChevron(ui, 'L1', 'L1', true);
    expect(ui.isFailurePanelOpen).toBe(true);
    expect(atom0.present.stocks.volkorne.pourpre.fecond.M).toBe(2);
    expect(atom0.present.stocks.volkorne.orchidee.fecond.F).toBe(2);

    // Choosing "Échec sans bébé" performs exactly 1 mating attempt
    const atom1 = applyMutationWithUndo(
      atom0,
      'Accouplement → Autre/Échec',
      (draft) => {
        const res = applyMatingAttemptToDraft(
          draft,
          'volkorne',
          'pourpre__M__orchidee__F__orchidee_pourpre',
          'fail'
        );
        return { applied: res.applied };
      },
      { logKind: 'mating' }
    );

    expect(atom1.present.stocks.volkorne.pourpre.fecond.M).toBe(1);
    expect(atom1.present.stocks.volkorne.orchidee.fecond.F).toBe(1);
    expect(atom1.present.stocks.volkorne.pourpre.sterile.M).toBe(1);
    expect(atom1.present.stocks.volkorne.orchidee.sterile.F).toBe(1);
    expect(atom1.undoStack).toHaveLength(1);
  });

  it('blocks digit shortcuts 1/2/3 for 700ms after a letter key press outside input', () => {
    const t0 = 10_000;
    expect(shouldBlockDigitShortcut(0, t0)).toBe(false);
    expect(shouldBlockDigitShortcut(t0, t0)).toBe(true);
    expect(shouldBlockDigitShortcut(t0, t0 + 150)).toBe(true);
    expect(shouldBlockDigitShortcut(t0, t0 + DIGIT_SHORTCUT_AFTER_LETTER_COOLDOWN_MS - 1)).toBe(true);
    expect(shouldBlockDigitShortcut(t0, t0 + DIGIT_SHORTCUT_AFTER_LETTER_COOLDOWN_MS)).toBe(false);
    expect(shouldBlockDigitShortcut(t0, t0 + 1200)).toBe(false);
  });

  it('pops pending repro baby cleanly and resets failReproMode after repro commit or line switch', () => {
    let ui = openFailurePanelOnFailAction(createInitialMatingFailurePanelState(), 'L1', true);
    ui = {
      ...ui,
      failReproMode: true,
      failSearch: 'ebene',
      pendingFailBabies: [{ nodeId: 'ebene', sex: 'M' }],
    };

    // Ctrl+Z with pending baby pops only the pending baby
    ui = popPendingFailBaby(ui);
    expect(ui.pendingFailBabies).toEqual([]);
    expect(ui.isFailurePanelOpen).toBe(true);

    // After committing a Repro attempt, failReproMode resets to false while drawer stays open
    ui = {
      ...ui,
      failReproMode: true,
      failSearch: 'indigo',
      pendingFailBabies: [
        { nodeId: 'ebene', sex: 'M' },
        { nodeId: 'indigo', sex: 'F' },
      ],
    };
    ui = resetPanelAfterReproCommit(ui);
    expect(ui.isFailurePanelOpen).toBe(true);
    expect(ui.failReproMode).toBe(false);
    expect(ui.pendingFailBabies).toEqual([]);
    expect(ui.failSearch).toBe('');

    // Switching active line resets failReproMode, pendingFailBabies, and failSearch
    ui = {
      ...ui,
      failReproMode: true,
      failSearch: 'pourpre',
      pendingFailBabies: [{ nodeId: 'pourpre', sex: 'F' }],
    };
    ui = navigateFocusedMatingLine(ui, 'L2', 'L1');
    expect(ui.focusedLineId).toBe('L2');
    expect(ui.failReproMode).toBe(false);
    expect(ui.pendingFailBabies).toEqual([]);
    expect(ui.failSearch).toBe('');
  });
});

describe('Pure atomic undo & real-diff actionLog regressions', () => {
  it('produces exactly 1 undo entry even if updater is double-invoked (StrictMode), and ignores applied:false', () => {
    const base = createEmptyBreedingState('volkorne');
    base.stocks.volkorne = {
      pourpre: { fecond: { M: 1, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      orchidee: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const atom0 = createInitialStoreAtom(base);

    const mutate = () =>
      applyMutationWithUndo(
        atom0,
        'Accouplement → Pourpre-Orchidée ♂',
        (draft) => {
          const res = applyMatingAttemptToDraft(
            draft,
            'volkorne',
            'pourpre__M__orchidee__F__orchidee_pourpre',
            'target_M'
          );
          return { applied: res.applied };
        },
        { logKind: 'mating' }
      );

    // Simulate React StrictMode double invocation with same prev state
    const run1 = mutate();
    const run2 = mutate();
    expect(run1.undoStack).toHaveLength(1);
    expect(run2.undoStack).toHaveLength(1);
    expect(run1.actionLog).toHaveLength(1);
    expect(run2.actionLog).toHaveLength(1);

    // Second attempt when out of parents returns applied:false -> no undo, no log, no toast
    const afterNoOp = applyMutationWithUndo(
      run1,
      'Accouplement → Pourpre-Orchidée ♂',
      (draft) => {
        const res = applyMatingAttemptToDraft(
          draft,
          'volkorne',
          'pourpre__M__orchidee__F__orchidee_pourpre',
          'target_M'
        );
        return { applied: res.applied };
      },
      { logKind: 'mating' }
    );
    expect(afterNoOp).toBe(run1);
    expect(afterNoOp.undoStack).toHaveLength(1);
    expect(afterNoOp.actionLog).toHaveLength(1);

    // Pure undo restores state atomically and logs an undo entry
    const undone = applyUndoTransition(run1);
    expect(undone.undoStack).toHaveLength(0);
    expect(undone.present.stocks.volkorne.pourpre.fecond.M).toBe(1);
    expect(undone.present.stocks.volkorne.orchidee.fecond.F).toBe(1);
    expect(undone.present.stocks.volkorne.orchidee_pourpre?.fertile.M ?? 0).toBe(0);
    expect(undone.actionLog).toHaveLength(2);
    expect(undone.actionLog[1].kind).toBe('undo');
  });

  it('triggers auto-reoptimization when a fallback baby unlocks a missing birth achievement', () => {
    const base = createEmptyBreedingState('volkorne');
    base.autoReoptimizeMating = true;
    base.makinaPolicyBySpecies.volkorne = { ...DEFAULT_SPECIES_MAKINA_POLICY };
    base.stocks.volkorne = {
      pourpre: { fecond: { M: 3, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      orchidee: { fecond: { M: 0, F: 3 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const draft = JSON.parse(JSON.stringify(base));
    const res = applyMatingAttemptToDraft(
      draft,
      'volkorne',
      'pourpre__M__orchidee__F__orchidee_pourpre',
      'fail',
      { fallbackBaby: { nodeId: 'ebene_indigo', sex: 'M' } }
    );
    expect(res.applied).toBe(true);
    expect(draft.achievements.volkorne.births.ebene_indigo).toBe(true);
    expect(draft.stocks.volkorne.ebene_indigo.fertile.M).toBe(1);
  });

  it('computes exact fecond/fertile/sterile deltas and caps circular buffer at 100 entries', () => {
    const before = {
      pourpre: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      orchidee: { fecond: { M: 0, F: 2 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const after = {
      pourpre: { fecond: { M: 1, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 1, F: 0 } },
      orchidee: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 1 } },
      orchidee_pourpre: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 1, F: 0 },
        sterile: { M: 0, F: 0 },
      },
    };

    const deltas = computeStockDeltas('volkorne', before, after);
    expect(deltas).toEqual([
      { nodeId: 'orchidee', nodeName: 'Orchidée', status: 'fecond', sex: 'F', delta: -1 },
      { nodeId: 'pourpre', nodeName: 'Pourpre', status: 'fecond', sex: 'M', delta: -1 },
      {
        nodeId: 'orchidee_pourpre',
        nodeName: 'Pourpre-Orchidée',
        status: 'fertile',
        sex: 'M',
        delta: 1,
      },
      { nodeId: 'orchidee', nodeName: 'Orchidée', status: 'sterile', sex: 'F', delta: 1 },
      { nodeId: 'pourpre', nodeName: 'Pourpre', status: 'sterile', sex: 'M', delta: 1 },
    ]);

    let entries: ActionLogEntry[] = [];
    for (let i = 0; i < MAX_ACTION_LOG_ENTRIES + 25; i++) {
      entries = appendActionLogEntry(
        entries,
        createActionLogEntry({
          id: `e-${i}`,
          timestamp: 1000 + i,
          species: 'volkorne',
          kind: 'manual',
          summary: `op-${i}`,
          deltas: [],
        })
      );
    }
    expect(entries).toHaveLength(MAX_ACTION_LOG_ENTRIES);
    expect(entries[0].id).toBe('e-25');
    expect(entries[entries.length - 1].id).toBe(`e-${MAX_ACTION_LOG_ENTRIES + 24}`);
  });

  it('uses vFeconde when feconde batch is present so omitted mounts resolve to 0 in merge mode', () => {
    const json = JSON.stringify({
      batches: {
        feconde: [{ label: 'Volkorne Pourpre', count: 2 }],
        feconde_male: [{ label: 'Volkorne Pourpre', count: 1 }],
        sterile: [{ label: 'Volkorne Orchidée', count: 3 }],
        sterile_male: [{ label: 'Volkorne Orchidée', count: 1 }],
      },
    });
    const res = parseStableImportJson(json, {
      currentSpecies: 'volkorne',
      maleFallbackMode: 'smart',
    });
    const orchFecond = res.entries.find(
      (e) => e.species === 'volkorne' && e.nodeId === 'orchidee' && e.status === 'fecond'
    );
    expect(orchFecond).toMatchObject({ males: 0, females: 0, malesEstimated: false });
  });
});
