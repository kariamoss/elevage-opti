import { describe, expect, it } from 'vitest';
import { parseStableImportJson } from '../engine/importExport';
import {
  PersistedState,
  applyCloneEstimatedSameColor,
  applyConfirmSterileSexSplit,
  applyExtractionItemToDraft,
  applyManualStockEdit,
  applyUnifiedImportToDraft,
} from '../store/useBreedingStore';

function createTestDraft(): Pick<PersistedState, 'stocks' | 'sessionLines' | 'stats'> {
  const emptyStats = () => ({
    totalMatings: 0,
    totalClones: 0,
    totalExtractedMounts: 0,
    totalExtractedResources: 0,
    totalEstimatedGenetons: 0,
  });

  return {
    stocks: {
      dragodinde: {},
      muldo: {},
      volkorne: {},
    },
    sessionLines: {
      dragodinde: null,
      muldo: null,
      volkorne: null,
    },
    stats: {
      dragodinde: emptyStats(),
      muldo: emptyStats(),
      volkorne: emptyStats(),
    },
  };
}

describe('Estimated sex store actions', () => {
  it('records sexEstimated flags on import (false when total === 0) and clears them on manual edits', () => {
    const draft = createTestDraft();
    const res = parseStableImportJson(
      JSON.stringify({
        batches: {
          feconde: [{ label: 'Dragodinde Amande', count: 4 }],
          sterile: [
            { label: 'Dragodinde Dorée', count: 3 },
            { label: 'Dragodinde Rousse', count: 0 },
          ],
        },
      }),
      { currentSpecies: 'dragodinde' }
    );

    applyUnifiedImportToDraft(draft, res, true);

    expect(draft.stocks.dragodinde.amande.sexEstimated?.fecond).toBe(true);
    expect(draft.stocks.dragodinde.doree.sexEstimated?.sterile).toBe(true);
    expect(draft.stocks.dragodinde.rousse.sexEstimated?.sterile).toBe(false);

    // Manual edit in 1 Étable forces sexEstimated[status] = false
    applyManualStockEdit(draft, 'dragodinde', 'amande', 'fecond', 'M', {
      mode: 'set',
      value: 1,
    });
    expect(draft.stocks.dragodinde.amande.fecond.M).toBe(1);
    expect(draft.stocks.dragodinde.amande.sexEstimated?.fecond).toBe(false);

    applyManualStockEdit(draft, 'dragodinde', 'doree', 'sterile', 'F', {
      mode: 'delta',
      delta: 1,
    });
    expect(draft.stocks.dragodinde.doree.sexEstimated?.sterile).toBe(false);
  });

  it('confirmSterileSexSplit preserves total, updates M/F, and sets sexEstimated.sterile = false', () => {
    const draft = createTestDraft();
    draft.stocks.muldo.dore = {
      fecond: { M: 0, F: 0 },
      fertile: { M: 0, F: 0 },
      sterile: { M: 3, F: 2 },
      sexEstimated: { sterile: true },
    };

    applyConfirmSterileSexSplit(draft, 'muldo', 'dore', 1);

    expect(draft.stocks.muldo.dore.sterile).toEqual({ M: 1, F: 4 });
    expect(draft.stocks.muldo.dore.sexEstimated?.sterile).toBe(false);
  });

  it('cloneEstimatedSameColor removes 2 steriles safely, adds +1 fertile, and clears sexEstimated.sterile at 0', () => {
    const draft = createTestDraft();
    draft.stocks.muldo.pourpre = {
      fecond: { M: 0, F: 0 },
      fertile: { M: 0, F: 0 },
      sterile: { M: 2, F: 1 },
      sexEstimated: { sterile: true },
    };

    // First clone: 3 -> 1 sterile, +1 fertile F, still estimated
    const ok1 = applyCloneEstimatedSameColor(draft, 'muldo', 'pourpre', 'F');
    expect(ok1).toBe(true);
    expect(draft.stocks.muldo.pourpre.sterile.M + draft.stocks.muldo.pourpre.sterile.F).toBe(1);
    expect(draft.stocks.muldo.pourpre.sterile.M).toBeGreaterThanOrEqual(0);
    expect(draft.stocks.muldo.pourpre.sterile.F).toBeGreaterThanOrEqual(0);
    expect(draft.stocks.muldo.pourpre.fertile).toEqual({ M: 0, F: 1 });
    expect(draft.stocks.muldo.pourpre.sexEstimated?.sterile).toBe(true);
    expect(draft.stats.muldo.totalClones).toBe(1);

    // Cannot clone when total < 2
    const ok2 = applyCloneEstimatedSameColor(draft, 'muldo', 'pourpre', 'M');
    expect(ok2).toBe(false);

    // Exact 2 -> 0 clears sexEstimated.sterile
    draft.stocks.muldo.dore = {
      fecond: { M: 0, F: 0 },
      fertile: { M: 0, F: 0 },
      sterile: { M: 1, F: 1 },
      sexEstimated: { sterile: true },
    };
    const ok3 = applyCloneEstimatedSameColor(draft, 'muldo', 'dore', 'M');
    expect(ok3).toBe(true);
    expect(draft.stocks.muldo.dore.sterile).toEqual({ M: 0, F: 0 });
    expect(draft.stocks.muldo.dore.fertile).toEqual({ M: 1, F: 0 });
    expect(draft.stocks.muldo.dore.sexEstimated?.sterile).toBe(false);
  });

  it('applyExtractionItemToDraft decrements the right bucket (sterile or fertile), updates stats, and clears sexEstimated when empty', () => {
    const draft = createTestDraft();
    draft.stocks.dragodinde.amande_ebene = {
      fecond: { M: 0, F: 0 },
      fertile: { M: 0, F: 1 },
      sterile: { M: 2, F: 0 },
      sexEstimated: { fertile: true, sterile: true },
    };

    const removedFertile = applyExtractionItemToDraft(draft, 'dragodinde', {
      nodeId: 'amande_ebene',
      sex: 'F',
      count: 1,
      generation: 4,
      status: 'fertile',
    });

    expect(removedFertile).toBe(1);
    expect(draft.stocks.dragodinde.amande_ebene.fertile).toEqual({ M: 0, F: 0 });
    expect(draft.stocks.dragodinde.amande_ebene.sterile).toEqual({ M: 2, F: 0 });
    expect(draft.stocks.dragodinde.amande_ebene.sexEstimated?.fertile).toBe(false);
    expect(draft.stocks.dragodinde.amande_ebene.sexEstimated?.sterile).toBe(true);
    expect(draft.stats.dragodinde.totalExtractedMounts).toBe(1);
    expect(draft.stats.dragodinde.totalExtractedResources).toBe(4);

    const removedSterile = applyExtractionItemToDraft(draft, 'dragodinde', {
      nodeId: 'amande_ebene',
      sex: 'M',
      count: 2,
      generation: 4,
      status: 'sterile',
    });

    expect(removedSterile).toBe(2);
    expect(draft.stocks.dragodinde.amande_ebene.sterile).toEqual({ M: 0, F: 0 });
    expect(draft.stocks.dragodinde.amande_ebene.sexEstimated?.sterile).toBe(false);
    expect(draft.stats.dragodinde.totalExtractedMounts).toBe(3);
    expect(draft.stats.dragodinde.totalExtractedResources).toBe(12);
  });
});
