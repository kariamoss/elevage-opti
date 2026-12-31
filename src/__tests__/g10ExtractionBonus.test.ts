import { describe, expect, it } from 'vitest';
import { SPECIES_REGISTRY } from '../data';
import { buildCloningPlan } from '../engine/cloningOptimizer';
import { analyzeSpeciesDemand } from '../engine/demandSolver';
import {
  buildMatingPlan,
  computeG10BonusLinesForLines,
  computeReoptimizedRemainingLines,
  computeRestingMountsForLines,
} from '../engine/matingPlanner';
import {
  applyG10BonusMatingToDraft,
  applyMutationWithUndo,
  applyUndoTransition,
  createDefaultOnboarding,
  createInitialStoreAtom,
  PersistedState,
} from '../store/useBreedingStore';
import { MakinaPolicy, SpeciesSettings, SpeciesStock } from '../types/breeding';

const DEFAULT_POLICY: MakinaPolicy = {
  optimakinaMinGen: 7,
  enableOddG5Optimakina: true,
  optimakinaMaxBaseRate: 85,
  enableAnimakinaOnBlock: true,
  almanaxBonusActive: false,
};

const DEFAULT_SETTINGS: SpeciesSettings = {
  parentLevel: 40,
  enclosureCount: 6,
  targetNodeId: null,
  targetGeneration: null,
  salvageOddSterile5050: false,
};

function makeEmptyState(stock: SpeciesStock): PersistedState {
  const defaultStats = () => ({
    totalMatings: 0,
    totalClones: 0,
    totalExtractedMounts: 0,
    totalExtractedResources: 0,
    totalEstimatedGenetons: 0,
  });
  return {
    version: 2,
    activeSpecies: 'dragodinde',
    activeTab: 'mating',
    isDemo: false,
    onboarding: createDefaultOnboarding('completed', 'none', 0),
    stocks: { dragodinde: stock, muldo: {}, volkorne: {} },
    genetonCarriers: { dragodinde: {}, muldo: {}, volkorne: {} },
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
      dragodinde: {
        optimakinaMinGen: 7,
        enableOddG5Optimakina: true,
        optimakinaMaxBaseRate: 85,
        enableAnimakinaOnBlock: true,
      },
      muldo: {
        optimakinaMinGen: 7,
        enableOddG5Optimakina: true,
        optimakinaMaxBaseRate: 85,
        enableAnimakinaOnBlock: true,
      },
      volkorne: {
        optimakinaMinGen: 7,
        enableOddG5Optimakina: true,
        optimakinaMaxBaseRate: 85,
        enableAnimakinaOnBlock: true,
      },
    },
    almanaxBonusActive: false,
    autoReoptimizeMating: true,
    sessionLines: { dragodinde: null, muldo: null, volkorne: null },
    captureSessions: { dragodinde: null, muldo: null, volkorne: null },
    stats: {
      dragodinde: defaultStats(),
      muldo: defaultStats(),
      volkorne: defaultStats(),
    },
  };
}

function getG10Ids(count = 3): string[] {
  const g10 = SPECIES_REGISTRY.dragodinde.nodes.filter((n) => n.generation === 10);
  expect(g10.length).toBeGreaterThanOrEqual(count);
  return g10.slice(0, count).map((n) => n.id);
}

describe('G10 extraction bonus', () => {
  it('conserves fecond stock strictly across progression, g10BonusLines, and restingMounts', () => {
    const [g10A, g10B, g10C] = getG10Ids(3);

    const stock: SpeciesStock = {
      // Progression pair (G1 -> G2)
      amande: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      doree: { fecond: { M: 0, F: 2 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      // G10 same-color (2 pairs) + 1 extra M to pair cross-color
      [g10A]: { fecond: { M: 3, F: 2 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      // G10 cross-color partner (1 F)
      [g10B]: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      // G10 odd leftover (2 M, no remaining G10 F)
      [g10C]: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };

    const plan = buildMatingPlan(
      'dragodinde',
      stock,
      { captures: {}, births: {} },
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );

    // Progression lines stay untouched by G10 bonus
    expect(plan.lines.every((l) => l.targetGeneration < 10 || l.id.startsWith('g10bonus__') === false)).toBe(true);
    expect(plan.lines.some((l) => l.maleId === g10A || l.femaleId === g10A)).toBe(false);

    // Pass 1 (same color) + Pass 2 (cross color)
    expect(plan.g10BonusLines).toHaveLength(2);
    const sameColorLine = plan.g10BonusLines.find(
      (l) => l.maleId === g10A && l.femaleId === g10A
    );
    expect(sameColorLine).toBeDefined();
    expect(sameColorLine?.plannedCount).toBe(2);
    expect(sameColorLine?.fallbackTargetId).toBeUndefined();

    const crossColorLine = plan.g10BonusLines.find(
      (l) => l.maleId === g10A && l.femaleId === g10B
    );
    expect(crossColorLine).toBeDefined();
    expect(crossColorLine?.plannedCount).toBe(1);
    expect(crossColorLine?.targetId).toBe(g10A);
    expect(crossColorLine?.fallbackTargetId).toBe(g10B);

    // Odd G10 mounts remain in restingMounts with exact G10-specific message
    const restingC = plan.restingMounts.find((r) => r.nodeId === g10C && r.sex === 'M');
    expect(restingC).toBeDefined();
    expect(restingC?.count).toBe(2);
    expect(restingC?.reason).toBe(
      "G10 sans partenaire du sexe opposé · en attente d'un dernier accouplement G10 ou extraction directe"
    );

    // Strict conservation: sum(planned) + sum(g10Bonus) + sum(resting) === stock.fecond
    const totalM: Record<string, number> = {};
    const totalF: Record<string, number> = {};
    for (const l of [...plan.lines, ...plan.g10BonusLines]) {
      const rem = l.plannedCount - l.completedCount;
      totalM[l.maleId] = (totalM[l.maleId] ?? 0) + rem;
      totalF[l.femaleId] = (totalF[l.femaleId] ?? 0) + rem;
    }
    for (const r of plan.restingMounts) {
      if (r.sex === 'M') totalM[r.nodeId] = (totalM[r.nodeId] ?? 0) + r.count;
      else totalF[r.nodeId] = (totalF[r.nodeId] ?? 0) + r.count;
    }

    for (const [nodeId, sc] of Object.entries(stock)) {
      expect(totalM[nodeId] ?? 0).toBe(sc.fecond.M);
      expect(totalF[nodeId] ?? 0).toBe(sc.fecond.F);
    }

    // Reoptimization ignores g10BonusLines
    const reopt = computeReoptimizedRemainingLines(
      'dragodinde',
      plan.lines,
      stock,
      { captures: {}, births: {} },
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    expect(reopt.lines.some((l) => l.id.startsWith('g10bonus__'))).toBe(false);

    // Helpers for frozen sessionLines preserve the same exact G10 bonus lines and resting mounts
    const recomputedBonus = computeG10BonusLinesForLines({
      species: 'dragodinde',
      stock,
      achievements: { captures: {}, births: {} },
      lines: plan.lines,
    });
    expect(recomputedBonus).toEqual(plan.g10BonusLines);
    const recomputedResting = computeRestingMountsForLines({
      species: 'dragodinde',
      stock,
      demand: plan.demand,
      lines: plan.lines,
      g10BonusLines: recomputedBonus,
      captureSuggestions: plan.captureSuggestions,
    });
    expect(recomputedResting).toEqual(plan.restingMounts);
  });

  it('never recommends Makina on g10BonusLines even under aggressive policy', () => {
    const [g10A, g10B] = getG10Ids(2);
    const stock: SpeciesStock = {
      [g10A]: { fecond: { M: 2, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      [g10B]: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };

    const plan = buildMatingPlan(
      'dragodinde',
      stock,
      { captures: {}, births: {} },
      { ...DEFAULT_SETTINGS, parentLevel: 1 },
      {
        optimakinaMinGen: 2,
        enableOddG5Optimakina: true,
        optimakinaMaxBaseRate: 100,
        enableAnimakinaOnBlock: true,
        almanaxBonusActive: false,
      }
    );

    expect(plan.g10BonusLines.length).toBe(2);
    for (const line of plan.g10BonusLines) {
      expect(line.makina.type).toBe('none');
      expect(line.expectedGenetonsPerSuccess).toBe(0);
    }
  });

  it('records G10 bonus matings, unlocks missing achievements, logs undoable diffs, and routes babies to extraction only', () => {
    const [g10A, g10B] = getG10Ids(2);

    const stock: SpeciesStock = {
      [g10A]: { fecond: { M: 2, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      [g10B]: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };

    const atom0 = createInitialStoreAtom(makeEmptyState(stock));

    // 1. Same-color with explicit sex 'F'
    const atom1 = applyMutationWithUndo(
      atom0,
      `Bonus G10 → ${g10A} ♀`,
      (draft) => applyG10BonusMatingToDraft(draft, 'dragodinde', g10A, g10A, g10A, 'F'),
      { logKind: 'mating' }
    );

    expect(atom1.present.stocks.dragodinde[g10A].fecond).toEqual({ M: 1, F: 0 });
    expect(atom1.present.stocks.dragodinde[g10A].sterile).toEqual({ M: 1, F: 1 });
    expect(atom1.present.stocks.dragodinde[g10A].fertile).toEqual({ M: 0, F: 1 });
    expect(atom1.present.stocks.dragodinde[g10A].sexEstimated?.fertile).toBeFalsy();
    expect(atom1.present.achievements.dragodinde.births[g10A]).toBe(true);
    expect(atom1.present.stats.dragodinde.totalMatings).toBe(1);
    expect(atom1.actionLog).toHaveLength(1);
    expect(atom1.actionLog[0].kind).toBe('mating');

    // Baby G10 fertile appears in CloningPhase -> fertileExtractions (and NOT in Enclosure useful list)
    const demand1 = analyzeSpeciesDemand(
      'dragodinde',
      atom1.present.stocks.dragodinde,
      atom1.present.achievements.dragodinde,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    const cloning1 = buildCloningPlan(
      'dragodinde',
      atom1.present.stocks.dragodinde,
      demand1,
      DEFAULT_SETTINGS
    );
    const g10Plan = cloning1.find((p) => p.generation === 10);
    expect(g10Plan).toBeDefined();
    expect(
      g10Plan?.fertileExtractions.some(
        (e) => e.nodeId === g10A && e.sex === 'F' && e.count === 1 && e.expectedResources === 10
      )
    ).toBe(true);
    expect(g10Plan?.pairs).toHaveLength(0);
    // EnclosurePhase excludes any node with generation === 10
    expect(SPECIES_REGISTRY.dragodinde.byId[g10A].generation).toBe(10);

    // 2. Cross-color without explicit sex -> defaults to 'M' and flags sexEstimated.fertile = true
    const atom2 = applyMutationWithUndo(
      atom1,
      `Bonus G10 → ${g10B}`,
      (draft) => applyG10BonusMatingToDraft(draft, 'dragodinde', g10A, g10B, g10B),
      { logKind: 'mating' }
    );

    expect(atom2.present.stocks.dragodinde[g10A].fecond).toEqual({ M: 0, F: 0 });
    expect(atom2.present.stocks.dragodinde[g10A].sterile).toEqual({ M: 2, F: 1 });
    expect(atom2.present.stocks.dragodinde[g10B].fecond).toEqual({ M: 0, F: 0 });
    expect(atom2.present.stocks.dragodinde[g10B].sterile).toEqual({ M: 0, F: 1 });
    expect(atom2.present.stocks.dragodinde[g10B].fertile).toEqual({ M: 1, F: 0 });
    expect(atom2.present.stocks.dragodinde[g10B].sexEstimated?.fertile).toBe(true);
    expect(atom2.present.achievements.dragodinde.births[g10B]).toBe(true);
    expect(atom2.present.stats.dragodinde.totalMatings).toBe(2);

    // 3. Returns false / no-op when parents are exhausted
    const atom3 = applyMutationWithUndo(
      atom2,
      'Bonus G10 vide',
      (draft) => applyG10BonusMatingToDraft(draft, 'dragodinde', g10A, g10B, g10A),
      { logKind: 'mating' }
    );
    expect(atom3).toBe(atom2);

    // 4. Undo cleanly restores previous stock and achievements
    const undone = applyUndoTransition(atom2);
    expect(undone.present.stocks.dragodinde[g10A].fecond).toEqual({ M: 1, F: 0 });
    expect(undone.present.stocks.dragodinde[g10B].fecond).toEqual({ M: 0, F: 1 });
    expect(undone.present.stocks.dragodinde[g10B].fertile).toEqual({ M: 0, F: 0 });
    expect(undone.present.achievements.dragodinde.births[g10B]).toBeFalsy();
  });
});
