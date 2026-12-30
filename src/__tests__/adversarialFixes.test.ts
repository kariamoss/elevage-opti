import { describe, expect, it } from 'vitest';
import { SPECIES_REGISTRY } from '../data';
import { buildCloningPlan } from '../engine/cloningOptimizer';
import {
  analyzeSpeciesDemand,
  getDirectDependentChildren,
} from '../engine/demandSolver';
import {
  buildMatingPlan,
  computeReoptimizedRemainingLines,
  computeRestingMountsForLines,
} from '../engine/matingPlanner';
import { evaluateMakinaRecommendation } from '../engine/probabilities';
import {
  DEFAULT_SPECIES_MAKINA_POLICY,
  MatingAttemptDraft,
  applyMatingAttemptToDraft,
} from '../store/useBreedingStore';
import {
  MakinaPolicy,
  SpeciesAchievements,
  SpeciesId,
  SpeciesSettings,
  SpeciesStock,
} from '../types/breeding';

const DEFAULT_SETTINGS: SpeciesSettings = {
  parentLevel: 40,
  enclosureCount: 6,
  targetNodeId: null,
  targetGeneration: null,
  salvageOddSterile5050: false,
};

const DEFAULT_POLICY: MakinaPolicy = {
  ...DEFAULT_SPECIES_MAKINA_POLICY,
  almanaxBonusActive: false,
};

function allBirthsExcept(species: SpeciesId, missingIds: string[]): SpeciesAchievements {
  const missing = new Set(missingIds);
  const births: Record<string, boolean> = {};
  for (const n of SPECIES_REGISTRY[species].nodes) {
    if (n.generation >= 2 && !missing.has(n.id)) {
      births[n.id] = true;
    }
  }
  return { captures: {}, births };
}

function makeDraft(overrides?: Partial<MatingAttemptDraft>): MatingAttemptDraft {
  return {
    stocks: { dragodinde: {}, muldo: {}, volkorne: {} },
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
    sessionLines: { dragodinde: null, muldo: null, volkorne: null },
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

describe('Adversarial audit fixes', () => {
  it('P0-1 + P2-1: keeps Volkorne G6 emeraude_prune useful for cross-gen G9 jade across all phases', () => {
    const ach = allBirthsExcept('volkorne', ['jade']);
    const stock: SpeciesStock = {
      dore_prune: { fecond: { M: 1, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      dore_roux: { fecond: { M: 1, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      dore_pourpre: { fecond: { M: 1, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      emeraude_prune: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 1 }, sterile: { M: 0, F: 2 } },
    };

    const plan = buildMatingPlan('volkorne', stock, ach, DEFAULT_SETTINGS, DEFAULT_POLICY);
    const dInfo = plan.demand.byNode.emeraude_prune;
    expect(dInfo.hasActiveChildInAnyRecipe).toBe(true);
    expect(dInfo.isUsefulDownstream).toBe(true);
    expect(dInfo.isUsefulForAnyMissingAchievement).toBe(true);

    const directChildren = getDirectDependentChildren('volkorne', 'emeraude_prune', plan.demand);
    expect(directChildren.some((c) => c.id === 'jade')).toBe(true);

    const cloning = buildCloningPlan('volkorne', stock, plan.demand, DEFAULT_SETTINGS);
    const g6 = cloning.find((p) => p.generation === 6)!;
    // Active F (2) already covers ideal F (1), so steriles may be sex_surplus, NEVER branch_completed!
    expect(g6.extractions.filter((e) => e.reason === 'branch_completed')).toHaveLength(0);
    expect(g6.fertileExtractions).toHaveLength(0);

    // Even when dore_pourpre is not fecond, resting emeraude_prune must not say "Branche terminée"
    const restingPlan = buildMatingPlan(
      'volkorne',
      {
        ...stock,
        dore_pourpre: { fecond: { M: 0, F: 0 }, fertile: { M: 1, F: 0 }, sterile: { M: 0, F: 0 } },
      },
      ach,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    const resting = restingPlan.restingMounts.find((r) => r.nodeId === 'emeraude_prune');
    expect(resting).toBeDefined();
    expect(resting!.reason).not.toContain('Branche terminée');
  });

  it('P0-2: never extracts mounts as branch_completed when only excluded by targetGeneration or targetNodeId', () => {
    const ach: SpeciesAchievements = { captures: {}, births: {} };
    // Use G5 pourpre and G6 indigo_pourpre (both genuinely required for G7+ ivoire / turquoise / emeraude / prune!)
    const stock: SpeciesStock = {
      pourpre: { fecond: { M: 0, F: 0 }, fertile: { M: 1, F: 0 }, sterile: { M: 2, F: 0 } },
      indigo_pourpre: { fecond: { M: 1, F: 0 }, fertile: { M: 1, F: 0 }, sterile: { M: 2, F: 0 } },
    };

    // Case A: targetGeneration = 5
    const settingsG5: SpeciesSettings = { ...DEFAULT_SETTINGS, targetGeneration: 5 };
    const planG5 = buildMatingPlan('dragodinde', stock, ach, settingsG5, DEFAULT_POLICY);
    const cloningG5 = buildCloningPlan('dragodinde', stock, planG5.demand, settingsG5);

    expect(planG5.demand.byNode.pourpre.isUsefulForAnyMissingAchievement).toBe(true);
    expect(planG5.demand.byNode.indigo_pourpre.isUsefulForAnyMissingAchievement).toBe(true);
    expect(cloningG5.flatMap((g) => [...g.extractions, ...g.fertileExtractions])).toHaveLength(0);

    const g5Plan = cloningG5.find((g) => g.generation === 5)!;
    const g6Plan = cloningG5.find((g) => g.generation === 6)!;
    expect(g5Plan.heldForNextCycle).toEqual([
      {
        nodeId: 'pourpre',
        sex: 'M',
        count: 2,
        reason: 'Hors objectif courant · conservée pour les générations suivantes',
      },
    ]);
    expect(g6Plan.heldForNextCycle).toEqual([
      {
        nodeId: 'indigo_pourpre',
        sex: 'M',
        count: 2,
        reason: 'Hors objectif courant · conservée pour les générations suivantes',
      },
    ]);
    const g6Resting = planG5.restingMounts.find((r) => r.nodeId === 'indigo_pourpre');
    expect(g6Resting?.reason).toContain('Hors objectif courant');

    // Case B: targetNodeId = 'indigo' with all other births still missing
    const settingsTarget: SpeciesSettings = { ...DEFAULT_SETTINGS, targetNodeId: 'indigo' };
    const planTarget = buildMatingPlan('dragodinde', stock, ach, settingsTarget, DEFAULT_POLICY);
    const cloningTarget = buildCloningPlan('dragodinde', stock, planTarget.demand, settingsTarget);
    expect(
      cloningTarget.flatMap((g) => [...g.extractions, ...g.fertileExtractions])
    ).toHaveLength(0);
  });

  it('P0-3: breaks G2+ mono-sex deadlocks without inflating non-blocked couples', () => {
    // Scenario A: G4 ebene_indigo (6F/0M) x G2 amande_rousse (4F/0M) for G5 pourpre
    const achA = allBirthsExcept('dragodinde', ['pourpre']);
    const stockA: SpeciesStock = {
      ebene_indigo: { fecond: { M: 0, F: 6 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      amande_rousse: { fecond: { M: 0, F: 4 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      ebene: { fecond: { M: 2, F: 2 }, fertile: { M: 0, F: 0 }, sterile: { M: 2, F: 0 } },
      indigo: { fecond: { M: 2, F: 2 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 2 } },
    };
    const planA = buildMatingPlan('dragodinde', stockA, achA, DEFAULT_SETTINGS, DEFAULT_POLICY);
    expect(planA.lines.length).toBeGreaterThan(0);
    expect(planA.lines.some((l) => l.targetId === 'ebene_indigo')).toBe(true);
    const cloningA = buildCloningPlan('dragodinde', stockA, planA.demand, DEFAULT_SETTINGS);
    const g3BranchCompleted = cloningA
      .find((g) => g.generation === 3)
      ?.extractions.filter((e) => e.reason === 'branch_completed') ?? [];
    expect(g3BranchCompleted).toHaveLength(0);

    // Scenario B: G2 mono-sex (amande_rousse 6F/0M, amande_doree 2F/0M) for G3 indigo
    // Once G1s are raised to fecond, 3 Accoupler must plan G1xG1 matings instead of resting them as "Branche terminée"
    const achB = allBirthsExcept('dragodinde', ['indigo']);
    const stockB: SpeciesStock = {
      amande_rousse: { fecond: { M: 0, F: 6 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      amande_doree: { fecond: { M: 0, F: 2 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      amande: { fecond: { M: 3, F: 3 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      rousse: { fecond: { M: 3, F: 3 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      doree: { fecond: { M: 3, F: 3 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const planB = buildMatingPlan('dragodinde', stockB, achB, DEFAULT_SETTINGS, DEFAULT_POLICY);
    expect(planB.lines.length).toBeGreaterThan(0);
    expect(
      planB.restingMounts.some(
        (r) =>
          ['amande', 'rousse', 'doree'].includes(r.nodeId) &&
          r.reason.includes('Branche terminée')
      )
    ).toBe(false);

    // Non-blocked couple 2M x 2F must NOT inflate netBirthsToProduce
    const stockOk: SpeciesStock = {
      ebene_indigo: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      amande_rousse: { fecond: { M: 0, F: 2 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const demandOk = analyzeSpeciesDemand('dragodinde', stockOk, achA, DEFAULT_SETTINGS, DEFAULT_POLICY);
    expect(demandOk.byNode.ebene_indigo.netBirthsToProduce).toBe(0);
    expect(demandOk.byNode.amande_rousse.netBirthsToProduce).toBe(0);
  });

  it('P1-1: keeps chosenRecipe stable when dore_pourpre x dore_indigo parents rotate from fecond to sterile', () => {
    const ach = allBirthsExcept('muldo', ['roux']);
    const stockBefore: SpeciesStock = {
      dore_pourpre: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      dore_indigo: { fecond: { M: 0, F: 2 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      dore_ebene: { fecond: { M: 1, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const stockAfter: SpeciesStock = {
      dore_pourpre: { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 2, F: 0 } },
      dore_indigo: { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 2 } },
      dore_ebene: { fecond: { M: 1, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };

    const before = analyzeSpeciesDemand('muldo', stockBefore, ach, DEFAULT_SETTINGS, DEFAULT_POLICY);
    const after = analyzeSpeciesDemand('muldo', stockAfter, ach, DEFAULT_SETTINGS, DEFAULT_POLICY);

    expect([...before.byNode.roux.chosenRecipe!].sort()).toEqual(['dore_indigo', 'dore_pourpre']);
    expect([...after.byNode.roux.chosenRecipe!].sort()).toEqual(['dore_indigo', 'dore_pourpre']);
    expect(after.byNode.dore_indigo.downstreamGrossNeed).toBeGreaterThan(0);
  });

  it('P1-2: recognizes clonable G1 steriles on G1 x G2+ crossings without requesting urgent G1 captures', () => {
    const ach = allBirthsExcept('dragodinde', ['amande_ebene']);
    const stock: SpeciesStock = {
      ebene: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      amande: { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 4 } },
    };

    const plan = buildMatingPlan('dragodinde', stock, ach, DEFAULT_SETTINGS, DEFAULT_POLICY);
    const urgentAmandeF = plan.captureSuggestions.find(
      (c) => c.nodeId === 'amande' && c.sex === 'F' && c.urgency === 'immediate'
    );
    expect(urgentAmandeF).toBeUndefined();
  });

  it('P1-3: prevents double-allocation on reopt, clears stale Animakina on kept lines, normalizes overflow, and syncs restingMounts', () => {
    // 1) Reopt subtracts alreadyPlannedAttemptsByTarget from desiredAttempts (never inflates 0/1 to 0/3)
    const ach = allBirthsExcept('dragodinde', ['amande_doree']);
    const stockInit: SpeciesStock = {
      amande: { fecond: { M: 3, F: 3 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      doree: { fecond: { M: 3, F: 3 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const initPlan = buildMatingPlan('dragodinde', stockInit, ach, DEFAULT_SETTINGS, DEFAULT_POLICY);
    expect(initPlan.lines.map((l) => `${l.id}:${l.plannedCount}`)).toEqual([
      'amande__M__doree__F__amande_doree:2',
      'doree__M__amande__F__amande_doree:1',
    ]);

    const linesAfter1Fail = JSON.parse(JSON.stringify(initPlan.lines));
    linesAfter1Fail[0].completedCount = 1;
    linesAfter1Fail[0].failuresCount = 1;
    const stockAfter1Fail: SpeciesStock = {
      amande: { fecond: { M: 2, F: 3 }, fertile: { M: 0, F: 0 }, sterile: { M: 1, F: 0 } },
      doree: { fecond: { M: 3, F: 2 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 1 } },
    };
    const reopt = computeReoptimizedRemainingLines(
      'dragodinde',
      linesAfter1Fail,
      stockAfter1Fail,
      ach,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    const totalRemaining = reopt.lines.reduce(
      (sum, l) => sum + Math.max(0, l.plannedCount - l.completedCount),
      0
    );
    expect(totalRemaining).toBe(3);
    expect(
      reopt.lines.find((l) => l.id === 'doree__M__amande__F__amande_doree')?.plannedCount
    ).toBe(2);

    // When remaining already covers desiredAttempts (e.g. 1/3 + 0/1 = 3 remaining), hasBetterPlan stays false
    const alreadyCoveredLines = [
      { ...initPlan.lines[0], plannedCount: 3, completedCount: 1, failuresCount: 1 },
      { ...initPlan.lines[1], plannedCount: 1, completedCount: 0 },
    ];
    const reoptCovered = computeReoptimizedRemainingLines(
      'dragodinde',
      alreadyCoveredLines,
      stockAfter1Fail,
      ach,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    expect(reoptCovered.diffSummary.hasBetterPlan).toBe(false);

    // 2) Stale Animakina disappears as soon as missing sex is born (both closure & recomputed keptLine)
    const achAnim = allBirthsExcept('dragodinde', ['pourpre', 'orchidee']);
    const stockAnim: SpeciesStock = {
      ebene: { fecond: { M: 4, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      indigo: { fecond: { M: 0, F: 4 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      ebene_indigo: { fecond: { M: 3, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      amande_rousse: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const initAnimPlan = buildMatingPlan(
      'dragodinde',
      stockAnim,
      achAnim,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    const animLine = initAnimPlan.lines.find((l) => l.targetId === 'ebene_indigo')!;
    expect(animLine.makina.type).toBe('animakina_F');

    const draft = makeDraft({
      stocks: { dragodinde: JSON.parse(JSON.stringify(stockAnim)), muldo: {}, volkorne: {} },
      achievements: {
        dragodinde: JSON.parse(JSON.stringify(achAnim)),
        muldo: { captures: {}, births: {} },
        volkorne: { captures: {}, births: {} },
      },
      sessionLines: {
        dragodinde: JSON.parse(JSON.stringify(initAnimPlan.lines)),
        muldo: null,
        volkorne: null,
      },
    });
    applyMatingAttemptToDraft(draft, 'dragodinde', animLine.id, 'target_F');
    const keptAfterFirstBirth = draft.sessionLines.dragodinde!.find(
      (l) => l.id === animLine.id
    )!;
    // With 1 cross-pair (possibleCrossPairs=1 < 2), Animakina clears immediately to 'none'
    expect(keptAfterFirstBirth.makina.type).toBe('none');

    // Second F birth gives 2 cross-pairs -> netNeed drops to 0 and line auto-closes
    applyMatingAttemptToDraft(draft, 'dragodinde', animLine.id, 'target_F');
    const keptAfterSecondBirth = draft.sessionLines.dragodinde!.find(
      (l) => l.id === animLine.id
    )!;
    expect(keptAfterSecondBirth.plannedCount).toBe(keptAfterSecondBirth.completedCount);

    // Also verify Animakina turns to 'none' on an in-progress line that STILL stays open (netNeed > 0)
    const stockStillOpen: SpeciesStock = {
      ebene: { fecond: { M: 4, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      indigo: { fecond: { M: 0, F: 4 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      ebene_indigo: { fecond: { M: 3, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      amande_rousse: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const reoptOpen = computeReoptimizedRemainingLines(
      'dragodinde',
      [{ ...animLine, plannedCount: 3, completedCount: 1, targetSuccessesF: 1 }],
      stockStillOpen,
      allBirthsExcept('dragodinde', ['pourpre', 'orchidee', 'ebene_indigo']),
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    expect(reoptOpen.lines.find((l) => l.id === animLine.id)?.makina.type).toBe('none');

    // 3) Overflow click normalizes plannedCount >= completedCount
    const overflowDraft = makeDraft({
      autoReoptimizeMating: false,
      stocks: {
        dragodinde: {
          amande: { fecond: { M: 1, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
          doree: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
        },
        muldo: {},
        volkorne: {},
      },
      sessionLines: {
        dragodinde: [{ ...initPlan.lines[0], plannedCount: 1, completedCount: 1 }],
        muldo: null,
        volkorne: null,
      },
    });
    applyMatingAttemptToDraft(overflowDraft, 'dragodinde', initPlan.lines[0].id, 'fail');
    expect(overflowDraft.sessionLines.dragodinde![0].completedCount).toBe(2);
    expect(overflowDraft.sessionLines.dragodinde![0].plannedCount).toBe(2);

    // 4) computeRestingMountsForLines aligns restingMounts with frozen lines
    const frozenResting = computeRestingMountsForLines({
      species: 'dragodinde',
      stock: stockInit,
      demand: initPlan.demand,
      lines: [{ ...initPlan.lines[0], plannedCount: 1, completedCount: 0 }],
      captureSuggestions: initPlan.captureSuggestions,
    });
    expect(frozenResting.find((r) => r.nodeId === 'amande' && r.sex === 'M')?.count).toBe(2);
    expect(frozenResting.find((r) => r.nodeId === 'doree' && r.sex === 'F')?.count).toBe(2);
  });

  it('P1-6: honors optimakinaMinGen = 11 (Jamais) even when enableOddG5Optimakina is true', () => {
    const rec = evaluateMakinaRecommendation({
      targetGen: 5,
      isOddMonocolorJump: true,
      isMissingAchievement: true,
      plannedAttemptsForTarget: 1,
      parentLevel: 40,
      policy: {
        ...DEFAULT_POLICY,
        optimakinaMinGen: 11,
        enableOddG5Optimakina: true,
      },
      criticalMissingSexOnTarget: null,
    });
    expect(rec.type).toBe('none');
  });

  it('P2-6a: demandSolver & matingPlanner skip Optimakina rate boost when baseRate >= optimakinaMaxBaseRate', () => {
    // G7 ivoire needed for 4 G8 children -> netBirths = 4.
    // At parentLevel = 160 (baseRate = 78%, optiRate = 98%):
    // - with optimakinaMaxBaseRate = 75: baseRate (78%) >= 75% -> useOpti = false -> ceil(4/0.78) = 6 attempts
    // - with optimakinaMaxBaseRate = 85: baseRate (78%) < 85% -> useOpti = true -> ceil(4/0.98) = 5 attempts
    const ach = allBirthsExcept('dragodinde', [
      'ivoire',
      'amande_ivoire',
      'doree_ivoire',
      'ebene_ivoire',
      'indigo_ivoire',
    ]);
    const stock: SpeciesStock = {
      indigo_pourpre: { fecond: { M: 6, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      orchidee_pourpre: { fecond: { M: 0, F: 6 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const settings160: SpeciesSettings = { ...DEFAULT_SETTINGS, parentLevel: 160 };

    const planNoOpti = buildMatingPlan('dragodinde', stock, ach, settings160, {
      ...DEFAULT_POLICY,
      optimakinaMaxBaseRate: 75,
    });
    const planWithOpti = buildMatingPlan('dragodinde', stock, ach, settings160, {
      ...DEFAULT_POLICY,
      optimakinaMaxBaseRate: 85,
    });

    const lineNoOpti = planNoOpti.lines.find((l) => l.targetId === 'ivoire')!;
    const lineWithOpti = planWithOpti.lines.find((l) => l.targetId === 'ivoire')!;
    expect(lineNoOpti.makina.type).toBe('none');
    expect(lineWithOpti.makina.type).toBe('optimakina');
    expect(lineNoOpti.plannedCount).toBeGreaterThan(lineWithOpti.plannedCount);
  });

  it('V2 P1-2: computeReoptimizedRemainingLines uses demandOverride on real stock so fallback unlock drops obsolete lines', () => {
    const ach = allBirthsExcept('dragodinde', ['ebene_indigo', 'amande_rousse']);
    const stock: SpeciesStock = {
      ebene: { fecond: { M: 4, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      indigo: { fecond: { M: 0, F: 4 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      amande: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      rousse: { fecond: { M: 0, F: 2 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const initPlan = buildMatingPlan('dragodinde', stock, ach, DEFAULT_SETTINGS, DEFAULT_POLICY);
    const ebeneIndigoLine = initPlan.lines.find((l) => l.targetId === 'ebene_indigo')!;
    expect(initPlan.lines.some((l) => l.targetId === 'amande_rousse')).toBe(true);

    const draft = makeDraft({
      autoReoptimizeMating: false,
      stocks: { dragodinde: JSON.parse(JSON.stringify(stock)), muldo: {}, volkorne: {} },
      achievements: {
        dragodinde: JSON.parse(JSON.stringify(ach)),
        muldo: { captures: {}, births: {} },
        volkorne: { captures: {}, births: {} },
      },
      sessionLines: {
        dragodinde: JSON.parse(JSON.stringify(initPlan.lines)),
        muldo: null,
        volkorne: null,
      },
    });

    // Fail on ebene_indigo births fallback amande_rousse -> unlocks amande_rousse
    applyMatingAttemptToDraft(draft, 'dragodinde', ebeneIndigoLine.id, 'fail', {
      fallbackBaby: { nodeId: 'amande_rousse', sex: 'M' },
    });

    const reopt = computeReoptimizedRemainingLines(
      'dragodinde',
      draft.sessionLines.dragodinde!,
      draft.stocks.dragodinde,
      draft.achievements.dragodinde,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    expect(reopt.diffSummary.hasBetterPlan).toBe(true);
    expect(reopt.lines.some((l) => l.targetId === 'amande_rousse')).toBe(false);
  });

  it('V2 P1-3: Scenario B never flips chosenRecipe when birthing and unlocking an already-owned parent (Muldo & Volkorne)', () => {
    // Muldo amande (G3)
    const muldoAchBefore = allBirthsExcept('muldo', ['amande', 'indigo_pourpre', 'ebene_pourpre']);
    const muldoAchAfter = {
      ...muldoAchBefore,
      births: { ...muldoAchBefore.births, indigo_pourpre: true },
    };
    const muldoBefore = analyzeSpeciesDemand(
      'muldo',
      {
        indigo_pourpre: { fecond: { M: 1, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
        ebene_pourpre: { fecond: { M: 1, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      },
      muldoAchBefore,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    const muldoAfter = analyzeSpeciesDemand(
      'muldo',
      {
        indigo_pourpre: { fecond: { M: 1, F: 0 }, fertile: { M: 1, F: 0 }, sterile: { M: 0, F: 0 } },
        ebene_pourpre: { fecond: { M: 1, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      },
      muldoAchAfter,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    expect(muldoBefore.byNode.amande.chosenRecipe).toEqual([
      'indigo_pourpre',
      'ebene_orchidee',
    ]);
    expect(muldoAfter.byNode.amande.chosenRecipe).toEqual([
      'indigo_pourpre',
      'ebene_orchidee',
    ]);

    // Volkorne dore (G7)
    const volkAchBefore = allBirthsExcept('volkorne', ['dore', 'pourpre_prune', 'orchidee_prune']);
    const volkAchAfter = {
      ...volkAchBefore,
      births: { ...volkAchBefore.births, pourpre_prune: true },
    };
    const volkBefore = analyzeSpeciesDemand(
      'volkorne',
      {
        pourpre_prune: { fecond: { M: 1, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
        orchidee_prune: { fecond: { M: 1, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      },
      volkAchBefore,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    const volkAfter = analyzeSpeciesDemand(
      'volkorne',
      {
        pourpre_prune: { fecond: { M: 1, F: 0 }, fertile: { M: 1, F: 0 }, sterile: { M: 0, F: 0 } },
        orchidee_prune: { fecond: { M: 1, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      },
      volkAchAfter,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    expect(volkAfter.byNode.dore.chosenRecipe).toEqual(
      volkBefore.byNode.dore.chosenRecipe
    );
  });

  it('V2 P1-4: sorts g2Entries by pairScore before consuming shared remPartnerWaitM/F in Volkorne', () => {
    const meta = SPECIES_REGISTRY.volkorne;
    const rouxChildren = (meta.childrenByParentId.roux ?? []).map((c) => c.id);
    const ach = allBirthsExcept('volkorne', ['roux', 'turquoise', ...rouxChildren]);
    const stock: SpeciesStock = {
      orchidee_pourpre: { fecond: { M: 0, F: 2 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };

    const plan = buildMatingPlan('volkorne', stock, ach, DEFAULT_SETTINGS, DEFAULT_POLICY);
    // Higher-priority roux branch (ebene_pourpre / indigo_pourpre) must claim the 2 waiting orchidee_pourpre F
    // instead of lower-priority turquoise (ebene_orchidee) merely appearing earlier in meta.nodes
    const unblockReasons = plan.captureSuggestions
      .map((c) => c.reason)
      .filter((r) => r.includes('Pourpre-Orchidée'));
    expect(unblockReasons.length).toBeGreaterThan(0);
    expect(unblockReasons.every((r) => !r.includes('Orchidée-Ébène'))).toBe(true);
  });

  it('V2 P1-6: sets partial mono-sex floor = max(0, min(parentDemandPerSide, 2) - possibleCrossPairs)', () => {
    const ach = allBirthsExcept('dragodinde', ['pourpre', 'indigo_pourpre', 'ebene_pourpre']);
    // 1M 4F vs 0M 4F -> possibleCrossPairs = 1, parentDemandPerSide >= 2 -> floor = 1
    const demandPartial = analyzeSpeciesDemand(
      'dragodinde',
      {
        ebene_indigo: { fecond: { M: 1, F: 4 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
        amande_rousse: { fecond: { M: 0, F: 4 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      },
      ach,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    expect(demandPartial.byNode.ebene_indigo.netBirthsToProduce).toBeGreaterThanOrEqual(1);
    expect(demandPartial.byNode.amande_rousse.netBirthsToProduce).toBeGreaterThanOrEqual(1);

    // 2M 4F vs 0M 4F -> possibleCrossPairs = 2 -> floor = 0 (no extra inflation)
    const demandEnough = analyzeSpeciesDemand(
      'dragodinde',
      {
        ebene_indigo: { fecond: { M: 2, F: 4 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
        amande_rousse: { fecond: { M: 0, F: 4 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      },
      allBirthsExcept('dragodinde', ['pourpre']),
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    expect(demandEnough.byNode.ebene_indigo.netBirthsToProduce).toBe(0);
    expect(demandEnough.byNode.amande_rousse.netBirthsToProduce).toBe(0);
  });

  it('V2 P1-1: separates useful in-focus fertile mounts from out-of-focus protected mounts consistently', () => {
    const ach: SpeciesAchievements = { captures: {}, births: {} };
    const stock: SpeciesStock = {
      amande: { fecond: { M: 0, F: 0 }, fertile: { M: 2, F: 0 }, sterile: { M: 0, F: 0 } },
      indigo_pourpre: { fecond: { M: 0, F: 0 }, fertile: { M: 2, F: 1 }, sterile: { M: 0, F: 0 } },
      emeraude_prune: { fecond: { M: 0, F: 0 }, fertile: { M: 1, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const settingsG5: SpeciesSettings = { ...DEFAULT_SETTINGS, targetGeneration: 5 };
    const demand = analyzeSpeciesDemand('dragodinde', stock, ach, settingsG5, DEFAULT_POLICY);
    const meta = SPECIES_REGISTRY.dragodinde;

    let usefulFertile = 0;
    let outOfFocusProtected = 0;
    let terminalFertile = 0;
    for (const [id, sc] of Object.entries(stock)) {
      const node = meta.byId[id];
      const d = demand.byNode[id];
      const cnt = sc.fertile.M + sc.fertile.F;
      if (node.generation < 10 && d.isUsefulDownstream) {
        usefulFertile += cnt;
      } else if (node.generation < 10 && d.isUsefulForAnyMissingAchievement) {
        outOfFocusProtected += cnt;
      } else {
        terminalFertile += cnt;
      }
    }

    expect(usefulFertile).toBe(2); // amande G1
    expect(outOfFocusProtected).toBe(3); // indigo_pourpre G6
    expect(terminalFertile).toBe(1); // emeraude_prune G10
  });
});
