import { describe, expect, it } from 'vitest';
import { parseStableImportJson } from '../engine/importExport';
import { createDemoBreedingState } from '../store/demoTutorialState';
import {
  applyFullBackupImportToAtom,
  applyManualStockEdit,
  applyMutationWithUndo,
  applyUndoTransition,
  createInitialStoreAtom,
  hydratePersistedState,
  sanitizeCaptureSession,
  shouldPersistBreedingState,
} from '../store/useBreedingStore';
import { mergeCaptureSessionSuggestions } from '../utils/captureSuggestions';
import { SpeciesId, SpeciesStock } from '../types/breeding';

describe('Persistence, OCR hardening, demo isolation & UX no-op safety', () => {
  it('P0-4a: rejects invalid OCR counts like "18?" without ever producing NaN', () => {
    const unified = parseStableImportJson(
      JSON.stringify({
        batches: {
          feconde: [
            { label: 'Dragodinde Amande', count: '18?' },
            { label: 'Dragodinde Dorée', count: 6 },
          ],
          feconde_male: [{ label: 'Dragodinde Dorée', count: 3 }],
        },
      }),
      { currentSpecies: 'dragodinde' }
    );

    expect(unified.entries.some((e) => Number.isNaN(e.males) || Number.isNaN(e.females))).toBe(false);
    expect(unified.entries.find((e) => e.nodeId === 'amande')).toBeUndefined();
    expect(unified.entries.find((e) => e.nodeId === 'doree')).toMatchObject({
      males: 3,
      females: 3,
      malesEstimated: false,
    });
    expect(unified.warnings.some((w) => w.includes('18?'))).toBe(true);

    const legacy = parseStableImportJson(
      JSON.stringify({
        species: 'dragodinde',
        entries: [
          { node_id: 'amande', count: '12?' },
          { node_id: 'doree', males: 'x', females: 2 },
        ],
      }),
      { currentSpecies: 'dragodinde' }
    );
    expect(legacy.entries).toHaveLength(0);
    expect(legacy.warnings).toHaveLength(2);
  });

  it('P1-4: in OCR keep mode, falls back to 50/50 estimated when prevTotal === 0 and marks estimated on changed totals', () => {
    const existingStocks: Record<SpeciesId, SpeciesStock> = {
      dragodinde: {
        amande: {
          fecond: { M: 2, F: 2 },
          fertile: { M: 0, F: 0 },
          sterile: { M: 0, F: 0 },
        },
        doree: {
          fecond: { M: 0, F: 0 },
          fertile: { M: 3, F: 1 },
          sterile: { M: 0, F: 0 },
        },
      },
      muldo: {},
      volkorne: {},
    };

    const res = parseStableImportJson(
      JSON.stringify({
        batches: {
          fertile: [
            { label: 'Dragodinde Amande', count: 10 }, // prevTotal === 0 -> 50/50 estimated
            { label: 'Dragodinde Dorée', count: 4 }, // same exact total (3/1) -> exact
          ],
          sterile: [
            { label: 'Dragodinde Dorée', count: 4 }, // missing node bucket -> 50/50 estimated
          ],
        },
      }),
      {
        currentSpecies: 'dragodinde',
        maleFallbackMode: 'keep',
        existingStocks,
      }
    );

    expect(res.entries.find((e) => e.nodeId === 'amande' && e.status === 'fertile')).toMatchObject({
      males: 5,
      females: 5,
      malesEstimated: true,
    });
    expect(res.entries.find((e) => e.nodeId === 'doree' && e.status === 'fertile')).toMatchObject({
      males: 3,
      females: 1,
      malesEstimated: false,
    });
    expect(res.entries.find((e) => e.nodeId === 'doree' && e.status === 'sterile')).toMatchObject({
      males: 2,
      females: 2,
      malesEstimated: true,
    });
  });

  it('P0-4b/c + P2-6e: defensively hydrates corrupted localStorage state and invalid backup JSON', () => {
    const hydrated = hydratePersistedState({
      activeSpecies: 'licorne' as SpeciesId,
      stocks: {
        dragodinde: {
          amande: {
            fecond: { M: -5, F: Number.NaN },
            fertile: null,
          },
          badEntry: 'oops',
        },
        muldo: [],
      } as unknown as Record<SpeciesId, SpeciesStock>,
      achievements: {
        dragodinde: { births: { amande_doree: true } },
      } as unknown as ReturnType<typeof hydratePersistedState>['achievements'],
      settings: {
        dragodinde: {
          parentLevel: 999,
          targetGeneration: 99,
          enclosureCount: -2,
        },
      } as unknown as ReturnType<typeof hydratePersistedState>['settings'],
      sessionLines: {
        dragodinde: [
          {
            id: 'bad_line',
            maleId: 'unknown_mount',
            femaleId: 'amande',
            targetId: 'amande_doree',
            targetGeneration: 2,
            plannedCount: 2,
            completedCount: 0,
            targetSuccessesM: 0,
            targetSuccessesF: 0,
            failuresCount: 0,
            isMissingAchievement: true,
            unlockedTargets: [],
            makina: {
              type: 'none',
              minMakinaGen: 7,
              effectiveRate: 42,
              baseRate: 42,
              reason: '',
              optimalLevelFor100: 167,
            },
            expectedGenetonsPerSuccess: 1,
          },
        ],
        muldo: null,
        volkorne: null,
      },
    });

    expect(hydrated.activeSpecies).toBe('dragodinde');
    expect(hydrated.stocks.dragodinde.amande).toEqual({
      fecond: { M: 0, F: 0 },
      fertile: { M: 0, F: 0 },
      sterile: { M: 0, F: 0 },
    });
    expect(hydrated.stocks.dragodinde.badEntry).toBeUndefined();
    expect(hydrated.stocks.muldo).toEqual({});
    expect(hydrated.achievements.dragodinde.captures).toEqual({});
    expect(hydrated.achievements.dragodinde.births.amande_doree).toBe(true);
    expect(hydrated.settings.dragodinde.parentLevel).toBe(200);
    expect(hydrated.settings.dragodinde.targetGeneration).toBe(10);
    expect(hydrated.settings.dragodinde.enclosureCount).toBe(1);
    expect(hydrated.sessionLines.dragodinde).toBeNull();

    // importFullBackupJson rejects array stocks and non-object stocks
    const baseAtom = createInitialStoreAtom(hydratePersistedState({}));
    expect(applyFullBackupImportToAtom(baseAtom, JSON.stringify({ stocks: [] })).ok).toBe(false);
    expect(applyFullBackupImportToAtom(baseAtom, JSON.stringify({ stocks: 'bad' })).ok).toBe(false);
    expect(applyFullBackupImportToAtom(baseAtom, JSON.stringify({ stocks: null })).ok).toBe(false);
  });

  it('P0-5a: importing a backup from demo mode clears undoStack so undo never leaks demo stocks or actionLog', () => {
    const demoState = createDemoBreedingState();
    const atom0 = createInitialStoreAtom(demoState, []);
    // Push a demo mutation first so undoStack is non-empty before restoring backup
    const atomWithDemoUndo = applyMutationWithUndo(atom0, 'Action démo', (draft) => {
      draft.stocks.muldo.dore.fecond.M += 1;
    });
    expect(shouldPersistBreedingState(atomWithDemoUndo.present)).toBe(false);
    expect(atomWithDemoUndo.undoStack.length).toBe(1);

    const backupJson = JSON.stringify({
      activeSpecies: 'dragodinde',
      stocks: {
        dragodinde: {
          amande: {
            fecond: { M: 2, F: 2 },
            fertile: { M: 0, F: 0 },
            sterile: { M: 0, F: 0 },
          },
        },
      },
      achievements: { dragodinde: { captures: { amande: true } } },
    });

    const imported = applyFullBackupImportToAtom(atomWithDemoUndo, backupJson);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    expect(imported.clearedDemoUndo).toBe(true);
    expect(imported.next.present.isDemo).toBe(false);
    expect(imported.next.present.stocks.muldo).toEqual({});
    expect(imported.next.present.stocks.dragodinde.amande.fecond).toEqual({ M: 2, F: 2 });
    expect(imported.next.undoStack).toHaveLength(0);
    expect(imported.next.actionLog).toHaveLength(0);

    // Calling undo() after restoring from demo must be a complete no-op
    const afterUndo = applyUndoTransition(imported.next);
    expect(afterUndo).toBe(imported.next);
    expect(afterUndo.present.stocks.muldo).toEqual({});
    expect(afterUndo.actionLog).toHaveLength(0);
  });

  it('P2-4: clicking "-" on 0 (no-op manual edit) preserves sexEstimated and pushes no undo entry', () => {
    const baseState = hydratePersistedState({
      stocks: {
        dragodinde: {
          amande: {
            fecond: { M: 0, F: 4 },
            fertile: { M: 0, F: 0 },
            sterile: { M: 0, F: 0 },
            sexEstimated: { fecond: true },
          },
        },
        muldo: {},
        volkorne: {},
      },
    });
    const atom0 = createInitialStoreAtom(baseState, []);

    const atomAfterNoOp = applyMutationWithUndo(atom0, 'Stock Amande', (draft) =>
      applyManualStockEdit(draft, 'dragodinde', 'amande', 'fecond', 'M', {
        mode: 'delta',
        delta: -1,
      })
    );

    expect(atomAfterNoOp).toBe(atom0);
    expect(atomAfterNoOp.undoStack).toHaveLength(0);
    expect(atomAfterNoOp.actionLog).toHaveLength(0);
    expect(atomAfterNoOp.present.stocks.dragodinde.amande.sexEstimated?.fecond).toBe(true);
  });

  it('V2 P0-1 + P2-1: sanitizes captureSessions, drops unknown stock IDs, caps plannedCount <= 999, and validates makina fields', () => {
    const hydrated = hydratePersistedState({
      stocks: {
        dragodinde: {
          unknown_id: {
            fecond: { M: 5, F: 2 },
            fertile: { M: 1, F: 0 },
            sterile: { M: 0, F: 0 },
          },
          amande: {
            fecond: { M: 2, F: 1 },
            fertile: { M: 0, F: 0 },
            sterile: { M: 0, F: 0 },
          },
        },
        muldo: {},
        volkorne: {},
      },
      sessionLines: {
        dragodinde: [
          {
            id: 'bad-makina',
            maleId: 'amande',
            femaleId: 'rousse',
            targetId: 'amande_rousse',
            targetGeneration: 2,
            plannedCount: 2,
            completedCount: 0,
            targetSuccessesM: 0,
            targetSuccessesF: 0,
            failuresCount: 0,
            isMissingAchievement: true,
            unlockedTargets: [],
            makina: {} as never,
            expectedGenetonsPerSuccess: 1,
          },
        ],
        muldo: [
          {
            id: 'valid-clamped',
            maleId: 'ebene',
            femaleId: 'indigo',
            targetId: 'ebene_indigo',
            targetGeneration: 2,
            plannedCount: 999999,
            completedCount: -1,
            targetSuccessesM: 0,
            targetSuccessesF: 0,
            failuresCount: 0,
            isMissingAchievement: true,
            unlockedTargets: [],
            makina: {
              type: 'none',
              minMakinaGen: 1,
              effectiveRate: 42,
              baseRate: 42,
              reason: '',
              optimalLevelFor100: 167,
            },
            expectedGenetonsPerSuccess: 1,
          },
        ],
        volkorne: null,
      },
      captureSessions: {
        dragodinde: {} as never,
        muldo: {
          order: ['ebene_M', 'missing_key', 'ebene_M'],
          targets: {
            ebene_M: {
              nodeId: 'ebene',
              sex: 'M',
              target: 3,
              done: 1,
              urgency: 'immediate',
              reason: 'test',
              impactLabel: 'Urgent',
              recommendedCount: 3,
              proportionPercent: 50,
            },
          },
        },
        volkorne: null,
      },
    });

    // P2-1: unknown stock ID dropped, valid ID kept
    expect(hydrated.stocks.dragodinde.unknown_id).toBeUndefined();
    expect(hydrated.stocks.dragodinde.amande.fecond).toEqual({ M: 2, F: 1 });

    // P2-1: invalid makina resets sessionLines to null; valid line clamps plannedCount <= 999
    expect(hydrated.sessionLines.dragodinde).toBeNull();
    expect(hydrated.sessionLines.muldo?.[0].plannedCount).toBe(999);
    expect(hydrated.sessionLines.muldo?.[0].completedCount).toBe(0);

    // P0-1: empty/corrupted captureSession becomes null and never crashes mergeCaptureSessionSuggestions
    expect(hydrated.captureSessions.dragodinde).toBeNull();
    expect(sanitizeCaptureSession('dragodinde', {})).toBeNull();
    expect(() =>
      mergeCaptureSessionSuggestions([], hydrated.captureSessions.dragodinde)
    ).not.toThrow();

    // Valid captureSession is cleaned and deduplicated
    expect(hydrated.captureSessions.muldo?.order).toEqual(['ebene_M']);
  });

  it('V2 P2-2: OCR parseStrictCount rejects negative and non-integer values with warnings', () => {
    const res = parseStableImportJson(
      JSON.stringify({
        batches: {
          feconde: [
            { label: 'Dragodinde Amande', count: '-3' },
            { label: 'Dragodinde Rousse', count: '1.5' },
            { label: 'Dragodinde Dorée', count: -2 },
            { label: 'Dragodinde Ébène', count: 2.5 },
            { label: 'Dragodinde Indigo', count: '4 ' },
          ],
        },
      }),
      { currentSpecies: 'dragodinde' }
    );

    expect(res.entries).toHaveLength(1);
    expect(res.entries[0].nodeId).toBe('indigo');
    expect(res.entries[0].males + res.entries[0].females).toBe(4);
    expect(res.warnings).toHaveLength(4);
    expect(res.warnings.every((w) => w.includes('Compteur invalide'))).toBe(true);
  });
});
