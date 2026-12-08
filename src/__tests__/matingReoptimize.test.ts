import { describe, expect, it } from 'vitest';
import {
  buildMatingPlan,
  computeReoptimizedRemainingLines,
} from '../engine/matingPlanner';
import {
  DEFAULT_SPECIES_MAKINA_POLICY,
  MatingAttemptDraft,
  applyMatingAttemptToDraft,
  hydratePersistedState,
} from '../store/useBreedingStore';
import {
  MakinaPolicy,
  SpeciesAchievements,
  SpeciesSettings,
  SpeciesStock,
} from '../types/breeding';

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

function makeDraft(overrides?: Partial<MatingAttemptDraft>): MatingAttemptDraft {
  return {
    stocks: {
      dragodinde: {},
      muldo: {},
      volkorne: {},
    },
    achievements: {
      dragodinde: { captures: {}, births: {} },
      muldo: { captures: {}, births: {} },
      volkorne: { captures: {}, births: {} },
    },
    settings: {
      dragodinde: { ...DEFAULT_SETTINGS },
      muldo: { ...DEFAULT_SETTINGS },
      volkorne: { ...DEFAULT_SETTINGS },
    },
    makinaPolicyBySpecies: {
      dragodinde: { ...DEFAULT_SPECIES_MAKINA_POLICY },
      muldo: { ...DEFAULT_SPECIES_MAKINA_POLICY },
      volkorne: { ...DEFAULT_SPECIES_MAKINA_POLICY },
    },
    almanaxBonusActive: false,
    autoReoptimizeMating: true,
    sessionLines: {
      dragodinde: null,
      muldo: null,
      volkorne: null,
    },
    stats: {
      dragodinde: {
        totalMatings: 0,
        totalClones: 0,
        totalExtractedMounts: 0,
        totalExtractedResources: 0,
        totalEstimatedGenetons: 0,
      },
      muldo: {
        totalMatings: 0,
        totalClones: 0,
        totalExtractedMounts: 0,
        totalExtractedResources: 0,
        totalEstimatedGenetons: 0,
      },
      volkorne: {
        totalMatings: 0,
        totalClones: 0,
        totalExtractedMounts: 0,
        totalExtractedResources: 0,
        totalEstimatedGenetons: 0,
      },
    },
    ...overrides,
  };
}

describe('Anchored mating reoptimization', () => {
  it('defaults autoReoptimizeMating to true and preserves persisted false', () => {
    const hydratedDefault = hydratePersistedState({ version: 2 });
    expect(hydratedDefault.autoReoptimizeMating).toBe(true);

    const hydratedManual = hydratePersistedState({
      version: 2,
      autoReoptimizeMating: false,
    });
    expect(hydratedManual.autoReoptimizeMating).toBe(false);
  });

  it('closes an in-progress line on unlocked achievement when netBirthsToProduce === 0 and reallocates freed parents', () => {
    // 3 Amande M, 3 Doree F, 2 Rousse M.
    // All 3 Doree F are initially taken by Amande x Doree -> Amande-Doree (plannedCount: 3),
    // leaving Rousse M at rest.
    const initialStock: SpeciesStock = {
      amande: { fecond: { M: 3, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      doree: { fecond: { M: 0, F: 3 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      rousse: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const initialAch: SpeciesAchievements = {
      captures: {},
      births: { amande_rousse: true },
    };

    const initialPlan = buildMatingPlan(
      'dragodinde',
      initialStock,
      initialAch,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    const adLine = initialPlan.lines.find((l) => l.targetId === 'amande_doree');
    expect(adLine).toBeDefined();
    expect(adLine?.plannedCount).toBe(3);
    expect(initialPlan.lines.some((l) => l.targetId === 'doree_rousse')).toBe(false);

    // Simulate 1 successful attempt: 1 Amande M + 1 Doree F -> sterile, amande_doree birth achieved
    const afterStock: SpeciesStock = {
      amande: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 1, F: 0 } },
      doree: { fecond: { M: 0, F: 2 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 1 } },
      rousse: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      amande_doree: { fecond: { M: 0, F: 0 }, fertile: { M: 1, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const afterAch: SpeciesAchievements = {
      captures: {},
      births: { amande_rousse: true, amande_doree: true },
    };
    const updatedLines = initialPlan.lines.map((l) =>
      l.id === adLine!.id
        ? { ...l, completedCount: 1, targetSuccessesM: 1 }
        : l
    );

    const reopt = computeReoptimizedRemainingLines(
      'dragodinde',
      updatedLines,
      afterStock,
      afterAch,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY,
      { actedLineId: adLine!.id, wasMissingAchievement: true }
    );

    expect(reopt.closedActedLine).toBe(true);
    const closedAd = reopt.lines.find((l) => l.id === adLine!.id);
    expect(closedAd?.plannedCount).toBe(1);
    expect(closedAd?.completedCount).toBe(1);

    const newDrLine = reopt.lines.find((l) => l.targetId === 'doree_rousse');
    expect(newDrLine).toBeDefined();
    expect(newDrLine?.plannedCount).toBe(2);
    expect(reopt.diffSummary.hasBetterPlan).toBe(true);
    expect(reopt.diffSummary.freedAttempts).toBe(2);
    expect(reopt.diffSummary.newGoalLines).toBe(1);
    expect(reopt.diffSummary.changedLineIds).toContain(newDrLine!.id);
  });

  it('keeps completed and still-useful in-progress lines intact without mid-series disruption', () => {
    const draft = makeDraft({
      stocks: {
        dragodinde: {
          amande: { fecond: { M: 5, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
          doree: { fecond: { M: 0, F: 5 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
          rousse: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
        },
        muldo: {},
        volkorne: {},
      },
      achievements: {
        dragodinde: { captures: {}, births: { doree_rousse: true, amande_rousse: true } },
        muldo: { captures: {}, births: {} },
        volkorne: { captures: {}, births: {} },
      },
      autoReoptimizeMating: true,
    });

    const initialPlan = buildMatingPlan(
      'dragodinde',
      draft.stocks.dragodinde,
      draft.achievements.dragodinde,
      draft.settings.dragodinde,
      DEFAULT_POLICY
    );
    const adLine = initialPlan.lines.find((l) => l.targetId === 'amande_doree')!;
    expect(adLine.plannedCount).toBe(3);

    // Mid-series failure (1/3): must NOT reoptimize or spawn duplicate lines from resting parents
    const res1 = applyMatingAttemptToDraft(
      draft,
      'dragodinde',
      adLine.id,
      'fail',
      undefined,
      initialPlan.lines
    );
    expect(res1.applied).toBe(true);
    expect(res1.reoptimized).toBe(false);
    expect(draft.sessionLines.dragodinde?.length).toBe(initialPlan.lines.length);
    expect(draft.sessionLines.dragodinde?.[0].completedCount).toBe(1);
    expect(draft.sessionLines.dragodinde?.[0].plannedCount).toBe(3);

    // Also test direct helper call mid-series: no duplicate line created from resting 2 Amande M x 2 Doree F
    const midPreview = computeReoptimizedRemainingLines(
      'dragodinde',
      draft.sessionLines.dragodinde!,
      draft.stocks.dragodinde,
      draft.achievements.dragodinde,
      draft.settings.dragodinde,
      DEFAULT_POLICY
    );
    expect(midPreview.diffSummary.hasBetterPlan).toBe(false);
    expect(midPreview.lines.length).toBe(1);
  });

  it('auto-reoptimizes in a single draft mutation when achievement unlocks, and stays frozen when auto is off', () => {
    // Auto = true scenario
    const autoDraft = makeDraft({
      stocks: {
        dragodinde: {
          amande: { fecond: { M: 3, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
          doree: { fecond: { M: 0, F: 3 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
          rousse: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
        },
        muldo: {},
        volkorne: {},
      },
      achievements: {
        dragodinde: { captures: {}, births: { amande_rousse: true } },
        muldo: { captures: {}, births: {} },
        volkorne: { captures: {}, births: {} },
      },
      autoReoptimizeMating: true,
    });

    const plan = buildMatingPlan(
      'dragodinde',
      autoDraft.stocks.dragodinde,
      autoDraft.achievements.dragodinde,
      autoDraft.settings.dragodinde,
      DEFAULT_POLICY
    );
    const adLine = plan.lines.find((l) => l.targetId === 'amande_doree')!;

    const autoRes = applyMatingAttemptToDraft(
      autoDraft,
      'dragodinde',
      adLine.id,
      'target_M',
      undefined,
      plan.lines
    );

    expect(autoRes.reoptimized).toBe(true);
    expect(autoRes.closedActedLine).toBe(true);
    expect(autoRes.changedLineIds.length).toBe(1);
    expect(autoDraft.sessionLines.dragodinde?.find((l) => l.id === adLine.id)?.plannedCount).toBe(1);
    expect(autoDraft.sessionLines.dragodinde?.some((l) => l.targetId === 'doree_rousse')).toBe(true);

    // Auto = false scenario: keeps plan frozen and exposes diffSummary
    const manualDraft = makeDraft({
      stocks: {
        dragodinde: {
          amande: { fecond: { M: 3, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
          doree: { fecond: { M: 0, F: 3 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
          rousse: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
        },
        muldo: {},
        volkorne: {},
      },
      achievements: {
        dragodinde: { captures: {}, births: { amande_rousse: true } },
        muldo: { captures: {}, births: {} },
        volkorne: { captures: {}, births: {} },
      },
      autoReoptimizeMating: false,
    });

    const manualRes = applyMatingAttemptToDraft(
      manualDraft,
      'dragodinde',
      adLine.id,
      'target_M',
      undefined,
      plan.lines
    );
    expect(manualRes.reoptimized).toBe(false);
    expect(manualDraft.sessionLines.dragodinde?.find((l) => l.id === adLine.id)?.plannedCount).toBe(3);
    expect(manualDraft.sessionLines.dragodinde?.some((l) => l.targetId === 'doree_rousse')).toBe(false);

    const manualPreview = computeReoptimizedRemainingLines(
      'dragodinde',
      manualDraft.sessionLines.dragodinde!,
      manualDraft.stocks.dragodinde,
      manualDraft.achievements.dragodinde,
      manualDraft.settings.dragodinde,
      DEFAULT_POLICY
    );
    expect(manualPreview.diffSummary.hasBetterPlan).toBe(true);
    expect(manualPreview.diffSummary.newGoalLines).toBe(1);
    expect(manualPreview.diffSummary.freedAttempts).toBe(2);
  });

  it('disambiguates IDs when a completed line and a new wave line share the same parents and target', () => {
    const stock: SpeciesStock = {
      amande: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 1, F: 0 } },
      doree: { fecond: { M: 0, F: 2 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 1 } },
    };
    const ach: SpeciesAchievements = { captures: {}, births: {} };
    const completedLine = {
      id: 'amande__M__doree__F__amande_doree',
      maleId: 'amande',
      femaleId: 'doree',
      targetId: 'amande_doree',
      targetGeneration: 2,
      plannedCount: 1,
      completedCount: 1,
      targetSuccessesM: 0,
      targetSuccessesF: 0,
      failuresCount: 1,
      isMissingAchievement: true,
      unlockedTargets: [],
      makina: {
        type: 'none' as const,
        minMakinaGen: 7,
        effectiveRate: 42,
        baseRate: 42,
        reason: '',
        optimalLevelFor100: 167,
      },
      expectedGenetonsPerSuccess: 1,
    };

    const reopt = computeReoptimizedRemainingLines(
      'dragodinde',
      [completedLine],
      stock,
      ach,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );

    expect(reopt.lines.length).toBe(2);
    expect(reopt.lines[0].id).toBe('amande__M__doree__F__amande_doree');
    expect(reopt.lines[1].id).toBe('amande__M__doree__F__amande_doree__2');
    expect(reopt.lines[1].plannedCount).toBe(2);
    expect(reopt.diffSummary.hasBetterPlan).toBe(true);
  });

  it('records both babies when Repro produces 1 target + 1 non-target or 2 targets', () => {
    const draft = makeDraft({
      autoReoptimizeMating: false,
      stocks: {
        dragodinde: {
          amande: { fecond: { M: 3, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
          doree: { fecond: { M: 0, F: 3 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
        },
        muldo: {},
        volkorne: {},
      },
      sessionLines: {
        dragodinde: [
          {
            id: 'amande__M__doree__F__amande_doree',
            maleId: 'amande',
            femaleId: 'doree',
            targetId: 'amande_doree',
            targetGeneration: 2,
            plannedCount: 3,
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

    applyMatingAttemptToDraft(draft, 'dragodinde', 'amande__M__doree__F__amande_doree', 'target_M', {
      fallbackBabies: [{ nodeId: 'amande', sex: 'F' }],
    });
    expect(draft.stocks.dragodinde.amande_doree?.fertile.M).toBe(1);
    expect(draft.stocks.dragodinde.amande?.fertile.F).toBe(1);
    expect(draft.achievements.dragodinde.births.amande_doree).toBe(true);
    expect(draft.sessionLines.dragodinde?.[0].targetSuccessesM).toBe(1);
    expect(draft.sessionLines.dragodinde?.[0].failuresCount).toBe(0);

    applyMatingAttemptToDraft(draft, 'dragodinde', 'amande__M__doree__F__amande_doree', 'target_M', {
      reproducteurBonusSex: 'F',
    });
    expect(draft.stocks.dragodinde.amande_doree?.fertile.M).toBe(2);
    expect(draft.stocks.dragodinde.amande_doree?.fertile.F).toBe(1);
  });
});
