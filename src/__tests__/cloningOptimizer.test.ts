import { describe, expect, it } from 'vitest';
import { stabilizeCloningPairsOrder } from '../components/phases/CloningPhase';
import { SPECIES_REGISTRY } from '../data';
import {
  buildCloningPlan,
  getCloningPairDisplayBucket,
} from '../engine/cloningOptimizer';
import { analyzeSpeciesDemand, DemandAnalysis, getDirectDependentChildren } from '../engine/demandSolver';
import { MakinaPolicy, SpeciesAchievements, SpeciesSettings, SpeciesStock } from '../types/breeding';

function allBirthsExcept(species: 'dragodinde' | 'muldo' | 'volkorne', missingIds: string[]): Record<string, boolean> {
  const missing = new Set(missingIds);
  const births: Record<string, boolean> = {};
  for (const node of SPECIES_REGISTRY[species].nodes) {
    if (node.generation >= 2 && !missing.has(node.id)) {
      births[node.id] = true;
    }
  }
  return births;
}

const POLICY: MakinaPolicy = {
  optimakinaMinGen: 7,
  enableOddG5Optimakina: true,
  optimakinaMaxBaseRate: 85,
  enableAnimakinaOnBlock: true,
  almanaxBonusActive: false,
};

const SETTINGS: SpeciesSettings = {
  parentLevel: 40,
  enclosureCount: 6,
  targetNodeId: null,
  targetGeneration: null,
  salvageOddSterile5050: false,
};

describe('Cloning & Sterile Extraction Optimizer', () => {
  it('sends G10 sterile mounts and completed-branch mounts to Extraction while forming 100% identical pairs on useful mounts', () => {
    // Suppose only G3 Indigo is missing on Dragodindes (all other achievements obtained!)
    // Indigo requires amande_doree x amande_rousse -> so doree_rousse has 0 downstream demand!
    const births = allBirthsExcept('dragodinde', ['indigo']);
    // Target specifically 'indigo' so only indigo's ancestors are useful
    const targetedSettings: SpeciesSettings = {
      ...SETTINGS,
      targetNodeId: 'indigo',
    };

    const stock: SpeciesStock = {
      // Useful G2: 4 female amande_doree sterile -> should form 2 identical 100% pairs!
      amande_doree: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 4 },
      },
      // Useless G2 for Indigo: doree_rousse sterile -> should go to Red Extraction list!
      doree_rousse: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 1 },
      },
      // Terminal G10 sterile -> should always go to Red Extraction list (10 neurones each)!
      amande_emeraude: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 1, F: 1 },
      },
    };

    const ach: SpeciesAchievements = { captures: {}, births };
    const demand = analyzeSpeciesDemand('dragodinde', stock, ach, targetedSettings, POLICY);
    const cloning = buildCloningPlan('dragodinde', stock, demand, targetedSettings);

    const g10Plan = cloning.find((p) => p.generation === 10);
    expect(g10Plan).toBeDefined();
    expect(g10Plan!.pairs).toHaveLength(0);
    expect(g10Plan!.extractions.reduce((s, e) => s + e.count, 0)).toBe(2);
    expect(g10Plan!.extractions.reduce((s, e) => s + e.expectedResources, 0)).toBe(20);

    const g2Plan = cloning.find((p) => p.generation === 2);
    expect(g2Plan).toBeDefined();
    // doree_rousse (3 mounts) must be in branch_completed extractions,
    // and the 2 surplus amande_doree F (beyond idealF * 2 = 2) go to sex_surplus!
    const doreeExtractions = g2Plan!.extractions.filter((e) => e.nodeId === 'doree_rousse');
    expect(doreeExtractions.reduce((s, e) => s + e.count, 0)).toBe(3);
    const surplusAmandeDoree = g2Plan!.extractions.filter(
      (e) => e.nodeId === 'amande_doree' && e.reason === 'sex_surplus'
    );
    expect(surplusAmandeDoree.reduce((s, e) => s + e.count, 0)).toBe(2);

    // amande_doree keeps 2 F steriles (1 identical F cloning pair)
    expect(g2Plan!.pairs).toHaveLength(1);
    expect(g2Plan!.pairs[0].kind).toBe('identical');
    expect(g2Plan!.pairs[0].left).toEqual({ nodeId: 'amande_doree', sex: 'F' });
    expect(g2Plan!.pairs[0].repeatCount).toBe(1);
    expect(g2Plan!.pairs[0].priorityHint).toBe('0 ♀ actif');
  });

  it('holds an odd useful sterile mount for next cycle by default, or pairs 50/50 when salvageOddSterile5050 is enabled', () => {
    const targetedSettings: SpeciesSettings = {
      ...SETTINGS,
      targetNodeId: 'indigo',
      salvageOddSterile5050: false,
    };

    const stock: SpeciesStock = {
      amande_doree: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 1, F: 0 }, // 1 odd useful sterile
      },
      doree_rousse: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 0 }, // 2 useless steriles
      },
    };

    const demand = analyzeSpeciesDemand(
      'dragodinde',
      stock,
      { captures: {}, births: allBirthsExcept('dragodinde', ['indigo']) },
      targetedSettings,
      POLICY
    );

    const safePlan = buildCloningPlan('dragodinde', stock, demand, targetedSettings);
    const g2Safe = safePlan.find((p) => p.generation === 2)!;
    expect(g2Safe.heldForNextCycle).toEqual([{ nodeId: 'amande_doree', sex: 'M' }]);
    expect(g2Safe.extractions.reduce((s, e) => s + e.count, 0)).toBe(2);

    const salvagePlan = buildCloningPlan('dragodinde', stock, demand, {
      ...targetedSettings,
      salvageOddSterile5050: true,
    });
    const g2Salvage = salvagePlan.find((p) => p.generation === 2)!;
    expect(g2Salvage.heldForNextCycle).toHaveLength(0);
    expect(g2Salvage.pairs).toHaveLength(1);
    expect(g2Salvage.pairs[0].kind).toBe('salvage_50_50');
    expect(g2Salvage.extractions.reduce((s, e) => s + e.count, 0)).toBe(1);
  });

  it('extracts all steriles of a sex when idealUsefulSex for that sex is 0 (no +2 buffer)', () => {
    // Only G3 Indigo is missing (1 birth -> grossDown=1 for amande_doree and amande_rousse).
    // Partner amande_rousse has 2 active males and 0 females -> amande_doree has idealUsefulSex = { M: 0, F: 1 }.
    const targetedSettings: SpeciesSettings = {
      ...SETTINGS,
      targetNodeId: 'indigo',
      parentLevel: 200, // 90% rate -> rawAttempts = 2 -> parentDemandPerSide = ceil(2 * 0.5) = 1
    };

    const stock: SpeciesStock = {
      amande_rousse: {
        fecond: { M: 2, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
      amande_doree: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 0 }, // 2 useless M steriles since idealM === 0!
      },
    };

    const demand = analyzeSpeciesDemand(
      'dragodinde',
      stock,
      { captures: {}, births: allBirthsExcept('dragodinde', ['indigo']) },
      targetedSettings,
      POLICY
    );
    expect(demand.byNode['amande_doree'].idealUsefulSex.M).toBe(0);

    const cloning = buildCloningPlan('dragodinde', stock, demand, targetedSettings);
    const g2Plan = cloning.find((p) => p.generation === 2)!;
    expect(g2Plan.pairs).toHaveLength(0);
    expect(g2Plan.extractions).toHaveLength(1);
    expect(g2Plan.extractions[0].nodeId).toBe('amande_doree');
    expect(g2Plan.extractions[0].sex).toBe('M');
    expect(g2Plan.extractions[0].count).toBe(2);
    expect(g2Plan.extractions[0].reasonLabel).toBe(
      'Sexe non requis pour les prochains croisements.'
    );
  });

  it('sorts cloning pairs deterministically by display bucket (0..4), keeping priorityScore intact', () => {
    const targetedSettings: SpeciesSettings = {
      ...SETTINGS,
      targetNodeId: 'ebene',
      salvageOddSterile5050: true,
    };

    const stock: SpeciesStock = {
      amande: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 3, F: 3 }, // id M, id F, same_color
      },
      doree: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 3, F: 3 }, // id M, id F, same_color
      },
      rousse: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 3 }, // id M, id F, odd F
      },
    };

    const demand = analyzeSpeciesDemand(
      'dragodinde',
      stock,
      { captures: {}, births: allBirthsExcept('dragodinde', ['indigo']) },
      targetedSettings,
      POLICY
    );
    const cloning = buildCloningPlan('dragodinde', stock, demand, targetedSettings);
    const g1Plan = cloning.find((p) => p.generation === 1)!;

    // Buckets are non-decreasing: identical F (0) -> identical M (1) -> same_color (2)
    for (let i = 1; i < g1Plan.pairs.length; i++) {
      expect(getCloningPairDisplayBucket(g1Plan.pairs[i - 1])).toBeLessThanOrEqual(
        getCloningPairDisplayBucket(g1Plan.pairs[i])
      );
    }

    // All identical F precede all identical M, then same_color; within each bucket tie-break by priorityScore DESC
    expect(
      g1Plan.pairs.map((p) =>
        p.kind === 'identical' ? `identical_${p.left.sex}_${p.left.nodeId}` : `${p.kind}_${p.left.nodeId}`
      )
    ).toEqual([
      'identical_F_doree',
      'identical_F_amande',
      'identical_F_rousse',
      'identical_M_doree',
      'identical_M_amande',
      'identical_M_rousse',
      'same_color_doree',
      'same_color_amande',
    ]);

    // priorityScore is still preserved accurately (doree M has higher score than rousse F)
    const rousseF = g1Plan.pairs.find((p) => p.id === 'clone_id_1_rousse_F')!;
    const doreeM = g1Plan.pairs.find((p) => p.id === 'clone_id_1_doree_M')!;
    expect(doreeM.priorityScore).toBeGreaterThan(rousseF.priorityScore);
  });

  it('orders G1 pairs by bucket (identical F then M) while preserving exception-only priorityHint badges', () => {
    // Full-species demand:
    // 1. All identical F appear before all identical M regardless of priorityHint
    // 2. Exception-only badges (0 actif / Équilibre) remain attached to the right pairs
    // 3. G2-G9 pairs without shortage/imbalance show 'Pour G{gen+1} {Nom}'
    const stock: SpeciesStock = {
      amande: {
        fecond: { M: 2, F: 2 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 0 },
      },
      doree: {
        fecond: { M: 1, F: 4 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 2 },
      },
      rousse: {
        fecond: { M: 1, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 2 },
      },
      amande_doree: {
        fecond: { M: 1, F: 1 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 2 },
      },
    };

    const demand = analyzeSpeciesDemand(
      'dragodinde',
      stock,
      { captures: {}, births: {} },
      SETTINGS,
      POLICY
    );
    const cloning = buildCloningPlan('dragodinde', stock, demand, SETTINGS);

    const g1Plan = cloning.find((p) => p.generation === 1)!;
    const g1Labels = g1Plan.pairs.map((p) => `${p.left.nodeId}_${p.left.sex}`);

    // Bucket 0 (identical F): rousse_F (0 ♀ actif) then doree_F (routine)
    // Bucket 1 (identical M): doree_M (Équilibre ♂) ahead of routine M pairs
    expect(g1Labels[0]).toBe('rousse_F');
    expect(g1Plan.pairs[0].priorityHint).toBe('0 ♀ actif');
    expect(g1Plan.pairs[0].decisionHint).toBeUndefined();

    expect(g1Labels[1]).toBe('doree_F');
    expect(g1Plan.pairs[1].priorityHint).toBeUndefined();
    expect(g1Plan.pairs[1].decisionHint).toBeUndefined();

    expect(g1Labels[2]).toBe('doree_M');
    expect(g1Plan.pairs[2].priorityHint).toBe('Équilibre ♂');
    expect(g1Plan.pairs[2].decisionHint).toBeUndefined();

    // Remaining routine G1 pairs have NO priorityHint and NO decisionHint, and higher deficit details in explanation
    const routinePairs = g1Plan.pairs.slice(3);
    for (const p of routinePairs) {
      expect(p.priorityHint).toBeUndefined();
      expect(p.decisionHint).toBeUndefined();
      expect(p.explanation).toContain('Manque');
    }

    // Check G2 amande_doree F gets concise 'Pour G3 ...' without '+98' noise
    const g2Plan = cloning.find((p) => p.generation === 2)!;
    expect(g2Plan.pairs[0].priorityHint).toBeUndefined();
    expect(g2Plan.pairs[0].decisionHint).toMatch(/^Pour G3 /);
    expect(g2Plan.pairs[0].decisionHint).not.toContain('→');
  });

  it('orders all 5 display buckets (repeatCount DESC, F before M in bucket 3, mixed_useful before salvage_50_50) and overrides higher priorityScore on 50/50 pairs', () => {
    // 1) Direct bucket mapping contract
    const makeStub = (
      kind: 'identical' | 'same_color' | 'mixed_useful' | 'salvage_50_50',
      leftSex: 'M' | 'F',
      rightSex: 'M' | 'F'
    ) => ({
      id: `${kind}_${leftSex}_${rightSex}`,
      generation: 4,
      kind,
      left: { nodeId: 'amande_ebene', sex: leftSex },
      right: { nodeId: 'doree_ebene', sex: rightSex },
      repeatCount: 1,
      explanation: '',
      priorityScore: 0,
    });
    expect(getCloningPairDisplayBucket(makeStub('identical', 'F', 'F'))).toBe(0);
    expect(getCloningPairDisplayBucket(makeStub('identical', 'M', 'M'))).toBe(1);
    expect(getCloningPairDisplayBucket(makeStub('same_color', 'M', 'F'))).toBe(2);
    expect(getCloningPairDisplayBucket(makeStub('mixed_useful', 'F', 'F'))).toBe(3);
    expect(getCloningPairDisplayBucket(makeStub('mixed_useful', 'M', 'M'))).toBe(3);
    expect(getCloningPairDisplayBucket(makeStub('salvage_50_50', 'F', 'F'))).toBe(3);
    expect(getCloningPairDisplayBucket(makeStub('salvage_50_50', 'M', 'M'))).toBe(3);
    expect(getCloningPairDisplayBucket(makeStub('mixed_useful', 'F', 'M'))).toBe(4);
    expect(getCloningPairDisplayBucket(makeStub('salvage_50_50', 'F', 'M'))).toBe(4);

    // 2) End-to-end on Muldo G1 (5 real active nodes):
    //    identical F (repeatCount 2 before 1) -> identical M (repeatCount 2 before 1) -> same_color -> mixed_useful FF
    //    even though same_color and mixed_useful have 0 active mounts (much higher priorityScore!)
    const muldoG1Stock: SpeciesStock = {
      ebene: {
        fecond: { M: 2, F: 2 }, // lower priorityScore, repeatCount 1
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 2 },
      },
      pourpre: {
        fecond: { M: 2, F: 2 }, // lower priorityScore, repeatCount 2 (must precede repeatCount 1!)
        fertile: { M: 0, F: 0 },
        sterile: { M: 4, F: 4 },
      },
      indigo: {
        fecond: { M: 0, F: 0 }, // 0 active -> huge priorityScore (~3000+), still bucket 2!
        fertile: { M: 0, F: 0 },
        sterile: { M: 1, F: 1 },
      },
      orchidee: {
        fecond: { M: 0, F: 0 }, // odd F, 0 active
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 1 },
      },
      dore: {
        fecond: { M: 0, F: 0 }, // odd F, 0 active
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 1 },
      },
    };

    const muldoDemand = analyzeSpeciesDemand(
      'muldo',
      muldoG1Stock,
      { captures: {}, births: {} },
      SETTINGS,
      POLICY
    );
    const muldoG1Plan = buildCloningPlan('muldo', muldoG1Stock, muldoDemand, SETTINGS).find(
      (p) => p.generation === 1
    )!;

    expect(
      muldoG1Plan.pairs.map((p) => ({
        bucket: getCloningPairDisplayBucket(p),
        kind: p.kind,
        sexes: `${p.left.sex}${p.right.sex}`,
        count: p.repeatCount,
      }))
    ).toEqual([
      { bucket: 0, kind: 'identical', sexes: 'FF', count: 2 },
      { bucket: 0, kind: 'identical', sexes: 'FF', count: 1 },
      { bucket: 1, kind: 'identical', sexes: 'MM', count: 2 },
      { bucket: 1, kind: 'identical', sexes: 'MM', count: 1 },
      { bucket: 2, kind: 'same_color', sexes: 'MF', count: 1 },
      { bucket: 3, kind: 'mixed_useful', sexes: 'FF', count: 1 },
    ]);

    // Confirm 50/50 pairs really have higher priorityScore than identical pairs yet sort after them
    expect(muldoG1Plan.pairs[4].priorityScore).toBeGreaterThan(muldoG1Plan.pairs[0].priorityScore);
    expect(muldoG1Plan.pairs[5].priorityScore).toBeGreaterThan(muldoG1Plan.pairs[0].priorityScore);

    // 3) Confirm stabilizeCloningPairsOrder preserves initial order without jumping when repeatCount drops (2 -> 1)
    const initialAnchored = stabilizeCloningPairsOrder(muldoG1Plan.pairs, undefined);
    const initialIds = initialAnchored.orderedPairs.map((p) => p.id);
    expect(initialIds[0]).toBe('clone_id_1_pourpre_F');

    const stockAfterOneClone: SpeciesStock = {
      ...muldoG1Stock,
      pourpre: {
        fecond: { M: 2, F: 2 },
        fertile: { M: 0, F: 1 },
        sterile: { M: 4, F: 2 }, // pourpre F drops from 2 pairs to 1 pair
      },
    };
    const demandAfter = analyzeSpeciesDemand(
      'muldo',
      stockAfterOneClone,
      { captures: {}, births: {} },
      SETTINGS,
      POLICY
    );
    const muldoG1After = buildCloningPlan('muldo', stockAfterOneClone, demandAfter, SETTINGS).find(
      (p) => p.generation === 1
    )!;
    const stabilizedAfter = stabilizeCloningPairsOrder(
      muldoG1After.pairs,
      initialAnchored.nextAnchoredIds
    );
    expect(stabilizedAfter.orderedPairs.map((p) => p.id)).toEqual(initialIds);
    expect(stabilizedAfter.orderedPairs[0].repeatCount).toBe(1);

    // 4) Confirm oddUnits pairs same-sex first (F×F, M×M) and leaves at most one F×M pair (bucket 4),
    //    and confirm mixed_useful precedes salvage_50_50 inside bucket 3
    const makeDemandForNodes = (usefulIds: string[]) => ({
      activeGoalIds: [],
      activePairPriorities: {},
      byNode: Object.fromEntries(
        usefulIds.map((nodeId) => [
          nodeId,
          {
            nodeId,
            isGoalBirth: false,
            downstreamGrossNeed: 10,
            hasActiveChildInAnyRecipe: true,
            isUsefulDownstream: true,
            isUsefulForAnyMissingAchievement: true,
            netBirthsToProduce: 0,
            chosenRecipe: null,
            rankedRecipes: [],
            unlockedTargets: ['dummy_target'],
            idealUsefulSex: { M: 5, F: 5 },
          },
        ])
      ),
    });

    const oddPairingIds = [
      'ebene_roux',
      'indigo_roux',
      'pourpre_roux',
      'orchidee_roux',
      'dore_roux',
      'amande_ebene',
    ];
    const oddPairingStock: SpeciesStock = {
      ebene_roux: { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 1 } },    // F
      indigo_roux: { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 1 } },   // F
      pourpre_roux: { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 1 } },  // leftover F
      orchidee_roux: { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 1, F: 0 } }, // M
      dore_roux: { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 1, F: 0 } },     // M
      amande_ebene: { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 1, F: 0 } },  // leftover M
    };
    const oddPlan = buildCloningPlan(
      'muldo',
      oddPairingStock,
      makeDemandForNodes(oddPairingIds),
      SETTINGS
    ).find((p) => p.generation === 4)!;
    expect(
      oddPlan.pairs.map((p) => ({
        bucket: getCloningPairDisplayBucket(p),
        kind: p.kind,
        sexes: `${p.left.sex}${p.right.sex}`,
      }))
    ).toEqual([
      { bucket: 3, kind: 'mixed_useful', sexes: 'FF' },
      { bucket: 3, kind: 'mixed_useful', sexes: 'MM' },
      { bucket: 4, kind: 'mixed_useful', sexes: 'FM' },
    ]);

    // Bucket 3 F before M + mixed_useful before salvage_50_50 (same-sex M×M salvage with surplus M donor)
    const salvageSettings: SpeciesSettings = { ...SETTINGS, salvageOddSterile5050: true };
    const salvageStock: SpeciesStock = {
      ebene_roux: { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 1 } },    // F useful
      indigo_roux: { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 1 } },   // F useful
      orchidee_roux: { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 1, F: 0 } }, // M useful
      dore_roux: { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 1, F: 0 } },     // M useful
      amande_ebene: { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 1, F: 0 } },  // lone M useful -> salvage
      amande_roux: { fecond: { M: 10, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 1, F: 0 } },  // M sex_surplus donor
    };
    const salvagePlan = buildCloningPlan(
      'muldo',
      salvageStock,
      makeDemandForNodes([
        'ebene_roux',
        'indigo_roux',
        'orchidee_roux',
        'dore_roux',
        'amande_ebene',
        'amande_roux',
      ]),
      salvageSettings
    ).find((p) => p.generation === 4)!;
    expect(
      salvagePlan.pairs.map((p) => ({
        bucket: getCloningPairDisplayBucket(p),
        kind: p.kind,
        sexes: `${p.left.sex}${p.right.sex}`,
      }))
    ).toEqual([
      { bucket: 3, kind: 'mixed_useful', sexes: 'FF' },
      { bucket: 3, kind: 'mixed_useful', sexes: 'MM' },
      { bucket: 3, kind: 'salvage_50_50', sexes: 'MM' },
    ]);
  });

  it('getDirectDependentChildren returns all direct recipe children including cross-gen jumps', () => {
    const demand = analyzeSpeciesDemand(
      'dragodinde',
      {},
      { captures: {}, births: {} },
      SETTINGS,
      POLICY
    );
    const direct = getDirectDependentChildren('dragodinde', 'amande', demand);
    expect(direct.length).toBeGreaterThan(0);
    const expectedIds = new Set(
      (SPECIES_REGISTRY.dragodinde.childrenByParentId['amande'] ?? []).map((c) => c.id)
    );
    expect(direct.every((c) => expectedIds.has(c.id))).toBe(true);
    expect(direct.some((c) => c.generation > 2)).toBe(true);
  });

  it('stabilizeCloningPairsOrder prevents rows from jumping when Valider +1 lowers priorityScore', () => {
    const targetedSettings: SpeciesSettings = {
      ...SETTINGS,
      targetNodeId: 'ebene',
      parentLevel: 40,
    };

    const stockBefore: SpeciesStock = {
      doree: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 4 }, // doree F has x2 (0 F active)
      },
      rousse: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 2 }, // rousse F has x1 (0 F active)
      },
    };

    const demandBefore = analyzeSpeciesDemand(
      'dragodinde',
      stockBefore,
      { captures: {}, births: {} },
      targetedSettings,
      POLICY
    );
    const g1Before = buildCloningPlan('dragodinde', stockBefore, demandBefore, targetedSettings).find(
      (p) => p.generation === 1
    )!;
    const initial = stabilizeCloningPairsOrder(g1Before.pairs, undefined);
    const initialIds = initial.orderedPairs.map((p) => p.id);
    expect(initialIds[0]).toBe('clone_id_1_doree_F');

    // Click "Valider +1" on doree_F: activeF goes 0 -> 1, so engine priorityScore drops below rousse_F
    const stockAfter: SpeciesStock = {
      ...stockBefore,
      doree: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 1 },
        sterile: { M: 2, F: 2 }, // x1 remaining
      },
    };
    const demandAfter = analyzeSpeciesDemand(
      'dragodinde',
      stockAfter,
      { captures: {}, births: {} },
      targetedSettings,
      POLICY
    );
    const g1After = buildCloningPlan('dragodinde', stockAfter, demandAfter, targetedSettings).find(
      (p) => p.generation === 1
    )!;

    // Engine puts rousse_F ahead of doree_F now, but UI stabilizer keeps doree_F pinned in slot 0!
    expect(g1After.pairs[0].id).not.toBe('clone_id_1_doree_F');
    const stabilized = stabilizeCloningPairsOrder(g1After.pairs, initial.nextAnchoredIds);
    expect(stabilized.orderedPairs.map((p) => p.id)).toEqual(initialIds);
    expect(stabilized.orderedPairs[0].repeatCount).toBe(1);

    // Finish doree_F (0 steriles left), then Ctrl+Z back -> restored to slot 0 via tombstone
    const withoutDoree = g1After.pairs.filter((p) => p.id !== 'clone_id_1_doree_F');
    const afterDone = stabilizeCloningPairsOrder(withoutDoree, stabilized.nextAnchoredIds);
    expect(afterDone.orderedPairs.some((p) => p.id === 'clone_id_1_doree_F')).toBe(false);
    const afterUndo = stabilizeCloningPairsOrder(g1After.pairs, afterDone.nextAnchoredIds);
    expect(afterUndo.orderedPairs[0].id).toBe('clone_id_1_doree_F');
  });

  it('computes idealUsefulSex proportionally to partner actives and own active deficit', () => {
    // 1) grossDown === 1 and partnerActiveM === partnerActiveF -> tie-break toward own sex with fewer actives
    const settingsOne: SpeciesSettings = {
      ...SETTINGS,
      targetNodeId: 'indigo',
      parentLevel: 200, // grossDown = 1 for amande_doree & amande_rousse
    };
    const stockTieBreak: SpeciesStock = {
      amande_rousse: {
        fecond: { M: 1, F: 1 }, // partner balanced
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
      amande_doree: {
        fecond: { M: 2, F: 0 }, // 2 own M vs 0 own F -> should want F only
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
    };
    const demandOne = analyzeSpeciesDemand(
      'dragodinde',
      stockTieBreak,
      { captures: {}, births: {} },
      settingsOne,
      POLICY
    );
    expect(demandOne.byNode['amande_doree'].idealUsefulSex).toEqual({ M: 0, F: 1 });

    // 2) grossDown >= 2 and wantF + wantM <= grossDown:
    // parentLevel 1 -> rate 30.3% -> rawAttempts = 4 -> parentDemandPerSide = 2 (grossDown = 2)
    // Wait: let's use ebene (G3) or parentLevel 1 with grossDown = 4 via multiple children, or parentLevel 1 on indigo -> grossDown = 2
    // Actually with parentLevel 40 on indigo, grossDown = 2. If partner has 1 M, 0 F: wantF = 1, wantM = 0, rem = 1 -> goes to sex with fewer own actives.
    const stockRemOdd: SpeciesStock = {
      amande_rousse: {
        fecond: { M: 1, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
      amande_doree: {
        fecond: { M: 1, F: 0 }, // own M=1, own F=0 -> odd rem (+1) goes to F!
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
    };
    const demandRemOdd = analyzeSpeciesDemand(
      'dragodinde',
      stockRemOdd,
      { captures: {}, births: {} },
      { ...SETTINGS, targetNodeId: 'indigo', parentLevel: 40 },
      POLICY
    );
    expect(demandRemOdd.byNode['amande_doree'].downstreamGrossNeed).toBe(2);
    expect(demandRemOdd.byNode['amande_doree'].idealUsefulSex).toEqual({ M: 0, F: 2 });

    // 3) grossDown >= 2 and wantF + wantM > grossDown: proportional with floor of 1
    // Target multiple G3 births sharing amande_doree to get grossDown >= 4
    const stockProportional: SpeciesStock = {
      // Partners of amande_doree in G3 recipes: amande_rousse (for indigo), etc.
      amande_rousse: {
        fecond: { M: 10, F: 1 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
      amande_doree: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
    };
    // parentLevel 1 on indigo: rate 30.3% -> rawAttempts = ceil(1/0.303) = 4 -> grossDown = 2
    // wantF = min(2, 10) = 2, wantM = min(2, 1) = 1 -> wantF + wantM = 3 > 2
    // ratioF = 10/11 -> round(2 * 10/11) = 2, clamped to maxF = 2 - 1 = 1 -> { M: 1, F: 1 }
    const demandProp2 = analyzeSpeciesDemand(
      'dragodinde',
      stockProportional,
      { captures: {}, births: {} },
      { ...SETTINGS, targetNodeId: 'indigo', parentLevel: 1 },
      POLICY
    );
    expect(demandProp2.byNode['amande_doree'].downstreamGrossNeed).toBe(2);
    expect(demandProp2.byNode['amande_doree'].idealUsefulSex).toEqual({ M: 1, F: 1 });

    // With targetGeneration: 3 (multiple G3 nodes using amande_doree), grossDown is larger (>= 4)
    const demandPropLarge = analyzeSpeciesDemand(
      'dragodinde',
      stockProportional,
      { captures: {}, births: {} },
      { ...SETTINGS, targetGeneration: 3, parentLevel: 40 },
      POLICY
    );
    const dAmandeDoree = demandPropLarge.byNode['amande_doree'];
    expect(dAmandeDoree.downstreamGrossNeed).toBeGreaterThanOrEqual(4);
    expect(dAmandeDoree.idealUsefulSex.M).toBeGreaterThanOrEqual(1);
    expect(dAmandeDoree.idealUsefulSex.F).toBeGreaterThan(dAmandeDoree.idealUsefulSex.M);
    expect(dAmandeDoree.idealUsefulSex.M + dAmandeDoree.idealUsefulSex.F).toBe(
      dAmandeDoree.downstreamGrossNeed
    );
  });

  it('eliminates +2 buffer on covered sexes and keeps full-male before full-female order with priorityHint metadata', () => {
    const targetedSettings: SpeciesSettings = {
      ...SETTINGS,
      targetNodeId: 'ebene',
      parentLevel: 40,
    };

    const stock: SpeciesStock = {
      // amande has 2 active males (covered if idealM <= 2) and 0 active females (critical deficit!)
      amande: {
        fecond: { M: 2, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 2 }, // 2 M steriles should become sex_surplus (no +2 buffer!), 2 F steriles form 100% F pair
      },
      // rousse has 1 active female and 0 active males
      rousse: {
        fecond: { M: 0, F: 1 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 0 },
      },
    };

    const demand = analyzeSpeciesDemand(
      'dragodinde',
      stock,
      { captures: {}, births: allBirthsExcept('dragodinde', ['indigo']) },
      targetedSettings,
      POLICY
    );
    const cloning = buildCloningPlan('dragodinde', stock, demand, targetedSettings);
    const g1Plan = cloning.find((p) => p.generation === 1)!;

    // amande M is covered (activeM >= idealM), so its 2 M steriles must go to sex_surplus extraction
    const amandeSurplusM = g1Plan.extractions.find(
      (e) => e.nodeId === 'amande' && e.sex === 'M' && e.reason === 'sex_surplus'
    );
    expect(amandeSurplusM).toBeDefined();
    expect(amandeSurplusM!.count).toBe(2);

    // No identical_M_amande pair should be generated
    expect(
      g1Plan.pairs.some((p) => p.left.nodeId === 'amande' && p.left.sex === 'M')
    ).toBe(false);

    // Priority sort places amande F (oppActive=2, higher priorityScore) before rousse M (oppActive=1)
    expect(g1Plan.pairs[0].kind).toBe('identical');
    expect(g1Plan.pairs[0].left).toEqual({ nodeId: 'amande', sex: 'F' });
    expect(g1Plan.pairs[0].priorityHint).toBe('0 ♀ actif');

    expect(g1Plan.pairs[1].kind).toBe('identical');
    expect(g1Plan.pairs[1].left).toEqual({ nodeId: 'rousse', sex: 'M' });
    expect(g1Plan.pairs[1].priorityHint).toBe('0 ♂ actif');
    expect(g1Plan.pairs[0].priorityScore).toBeGreaterThan(g1Plan.pairs[1].priorityScore);
  });

  it('selects smart donor in Pass 4 (same nodeId sex_surplus first, then other sex_surplus, never breaking identical pairs)', () => {
    const targetedSettings: SpeciesSettings = {
      ...SETTINGS,
      targetNodeId: 'indigo',
      parentLevel: 40, // grossDown = 2 -> idealM = 1, idealF = 1
      salvageOddSterile5050: true,
    };

    // Case A: doree_rousse (branch_completed) appears earlier in G2 nodes, while amande_doree has sex_surplus M
    // and 1 odd useful F + 2 useful F (1 identical pair that must NOT be broken!).
    const stockSameColorDonor: SpeciesStock = {
      doree_rousse: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 0 }, // branch_completed (not sex_surplus)
      },
      amande_doree: {
        fecond: { M: 1, F: 0 }, // activeM = 1 covers idealM (1), activeF = 0 (deficitF = 2? wait grossDown=2, partnerActive=0 -> idealM=1, idealF=1)
        fertile: { M: 0, F: 0 },
        sterile: { M: 1, F: 1 }, // M is sex_surplus, F is lone useful
      },
    };

    const demandA = analyzeSpeciesDemand(
      'dragodinde',
      stockSameColorDonor,
      { captures: {}, births: {} },
      targetedSettings,
      POLICY
    );
    const cloningA = buildCloningPlan('dragodinde', stockSameColorDonor, demandA, targetedSettings);
    const g2A = cloningA.find((p) => p.generation === 2)!;

    expect(g2A.pairs).toHaveLength(1);
    const salvageA = g2A.pairs[0];
    expect(salvageA.kind).toBe('salvage_50_50');
    expect(salvageA.left).toEqual({ nodeId: 'amande_doree', sex: 'F' });
    // Must prefer amande_doree M (same nodeId sex_surplus) over doree_rousse!
    expect(salvageA.right).toEqual({ nodeId: 'amande_doree', sex: 'M' });
    expect(salvageA.explanation).toContain('même couleur');
    expect(salvageA.priorityHint).toBe('0 ♀ actif');
    expect(salvageA.decisionHint).toBeUndefined();

    // Case B: Other node's sex_surplus is preferred over branch_completed extraction, and identical pairs stay intact
    const stockOtherSurplus: SpeciesStock = {
      doree_rousse: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 1, F: 0 }, // branch_completed
      },
      amande_rousse: {
        fecond: { M: 1, F: 0 }, // activeM=1 covers idealM=1
        fertile: { M: 0, F: 0 },
        sterile: { M: 1, F: 2 }, // 1 M sex_surplus, 2 F identical pair (must stay intact!)
      },
      amande_doree: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 1 }, // 1 lone F useful
      },
    };

    const demandB = analyzeSpeciesDemand(
      'dragodinde',
      stockOtherSurplus,
      { captures: {}, births: {} },
      targetedSettings,
      POLICY
    );
    const cloningB = buildCloningPlan('dragodinde', stockOtherSurplus, demandB, targetedSettings);
    const g2B = cloningB.find((p) => p.generation === 2)!;

    const identicalPair = g2B.pairs.find((p) => p.kind === 'identical');
    expect(identicalPair).toBeDefined();
    expect(identicalPair!.left).toEqual({ nodeId: 'amande_rousse', sex: 'F' });
    expect(identicalPair!.repeatCount).toBe(1);

    const salvageB = g2B.pairs.find((p) => p.kind === 'salvage_50_50')!;
    expect(salvageB.left).toEqual({ nodeId: 'amande_doree', sex: 'F' });
    // Must pick amande_rousse M (sex_surplus) over doree_rousse M (branch_completed)
    expect(salvageB.right).toEqual({ nodeId: 'amande_rousse', sex: 'M' });
  });

  it('isolates estimated steriles with downstream demand from sex_surplus and exact pairs while still extracting G10 / completed branches', () => {
    const targetedSettings: SpeciesSettings = {
      ...SETTINGS,
      targetNodeId: 'indigo', // needs amande_doree + amande_rousse in G2; doree_rousse is completed
      salvageOddSterile5050: true,
    };

    const stock: SpeciesStock = {
      // Useful G2 with estimated sterile sexes (even with active quota covered, must NEVER go to sex_surplus or pairs!)
      amande_doree: {
        fecond: { M: 2, F: 2 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 1 },
        sexEstimated: { sterile: true },
      },
      // Useful G2 with exact sterile sexes (1 odd M) -> must NOT mix with estimated amande_doree
      amande_rousse: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 1, F: 0 },
      },
      // Completed branch G2 with estimated sterile sexes -> sex doesn't matter, extract normally!
      doree_rousse: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 1, F: 1 },
        sexEstimated: { sterile: true },
      },
      // Terminal G10 with estimated sterile sexes -> extract normally!
      amande_emeraude: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 1 },
        sexEstimated: { sterile: true },
      },
    };

    const demand = analyzeSpeciesDemand(
      'dragodinde',
      stock,
      { captures: {}, births: allBirthsExcept('dragodinde', ['indigo']) },
      targetedSettings,
      POLICY
    );
    const cloning = buildCloningPlan('dragodinde', stock, demand, targetedSettings);

    const g10Plan = cloning.find((p) => p.generation === 10)!;
    expect(g10Plan.estimatedSteriles).toHaveLength(0);
    expect(g10Plan.extractions.reduce((s, e) => s + e.count, 0)).toBe(3);

    const g2Plan = cloning.find((p) => p.generation === 2)!;
    expect(g2Plan.estimatedSteriles).toEqual([
      { nodeId: 'amande_doree', total: 3, estM: 2, estF: 1 },
    ]);
    // amande_doree must NOT appear in extractions or pairs
    expect(g2Plan.extractions.some((e) => e.nodeId === 'amande_doree')).toBe(false);
    expect(
      g2Plan.pairs.some(
        (p) => p.left.nodeId === 'amande_doree' || p.right.nodeId === 'amande_doree'
      )
    ).toBe(false);
    // doree_rousse (completed branch) MUST be in extractions (1 left in extractions + 1 used as salvage donor for amande_rousse!)
    expect(
      g2Plan.extractions
        .filter((e) => e.nodeId === 'doree_rousse')
        .reduce((s, e) => s + e.count, 0)
    ).toBe(1);
    expect(
      g2Plan.pairs.some(
        (p) =>
          p.kind === 'salvage_50_50' &&
          p.left.nodeId === 'amande_rousse' &&
          p.right.nodeId === 'doree_rousse'
      )
    ).toBe(true);

    // Without salvageOddSterile5050, all 2 doree_rousse remain in extractions
    const noSalvagePlan = buildCloningPlan('dragodinde', stock, demand, {
      ...targetedSettings,
      salvageOddSterile5050: false,
    });
    const g2NoSalvage = noSalvagePlan.find((p) => p.generation === 2)!;
    expect(
      g2NoSalvage.extractions
        .filter((e) => e.nodeId === 'doree_rousse')
        .reduce((s, e) => s + e.count, 0)
    ).toBe(2);
  });

  it('sorts estimatedSteriles by downstream priority', () => {
    const stock: SpeciesStock = {
      doree: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 1, F: 1 },
        sexEstimated: { sterile: true },
      },
      amande: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 1, F: 1 },
        sexEstimated: { sterile: true },
      },
      rousse: {
        fecond: { M: 1, F: 1 }, // already has active mounts, so lower urgency than 0-active
        fertile: { M: 0, F: 0 },
        sterile: { M: 1, F: 1 },
        sexEstimated: { sterile: true },
      },
    };

    const demand = analyzeSpeciesDemand(
      'dragodinde',
      stock,
      { captures: {}, births: {} },
      SETTINGS,
      POLICY
    );
    const cloning = buildCloningPlan('dragodinde', stock, demand, SETTINGS);
    const g1Plan = cloning.find((p) => p.generation === 1)!;

    // amande has higher downstream demand than doree; both have 0 active, ahead of rousse (1M/1F active)
    expect(g1Plan.estimatedSteriles.map((e) => e.nodeId)).toEqual([
      'amande',
      'doree',
      'rousse',
    ]);
  });

  it('includes completed-branch and G10 fertile mounts in fertileExtractions without treating them as sterile salvage donors', () => {
    const targetedSettings: SpeciesSettings = {
      ...SETTINGS,
      targetNodeId: 'indigo', // needs amande_doree + amande_rousse in G2; doree_rousse & G4 amande_ebene are completed
      salvageOddSterile5050: true,
    };

    const stock: SpeciesStock = {
      amande_doree: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 1 }, // 1 odd useful sterile in G2
      },
      doree_rousse: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 1, F: 1 }, // completed G2 fertile mounts
        sterile: { M: 0, F: 0 },
      },
      amande_ebene: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 1 }, // completed G4 fertile mount (0 steriles in G4!)
        sterile: { M: 0, F: 0 },
      },
      amande_emeraude: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 1, F: 0 }, // G10 terminal fertile mount
        sterile: { M: 0, F: 0 },
      },
    };

    const demand = analyzeSpeciesDemand(
      'dragodinde',
      stock,
      { captures: {}, births: allBirthsExcept('dragodinde', ['indigo']) },
      targetedSettings,
      POLICY
    );
    const cloning = buildCloningPlan('dragodinde', stock, demand, targetedSettings);

    // G2: doree_rousse fertile mounts must go to fertileExtractions (never salvage donors for amande_doree!)
    const g2Plan = cloning.find((p) => p.generation === 2)!;
    expect(g2Plan.pairs).toHaveLength(0);
    expect(g2Plan.heldForNextCycle).toEqual([{ nodeId: 'amande_doree', sex: 'F' }]);
    expect(g2Plan.extractions).toHaveLength(0);
    expect(g2Plan.fertileExtractions).toHaveLength(2);
    expect(g2Plan.fertileExtractions.every((e) => e.status === 'fertile')).toBe(true);
    expect(g2Plan.fertileExtractions.reduce((s, e) => s + e.count, 0)).toBe(2);

    // G4: 0 steriles, 1 completed fertile mount -> generation still appears with fertileExtractions
    const g4Plan = cloning.find((p) => p.generation === 4)!;
    expect(g4Plan).toBeDefined();
    expect(g4Plan.totalSterile).toBe(0);
    expect(g4Plan.fertileExtractions).toEqual([
      expect.objectContaining({
        nodeId: 'amande_ebene',
        sex: 'F',
        count: 1,
        generation: 4,
        status: 'fertile',
        reason: 'branch_completed',
        expectedResources: 4,
      }),
    ]);

    // G10: terminal fertile mount
    const g10Plan = cloning.find((p) => p.generation === 10)!;
    expect(g10Plan).toBeDefined();
    expect(g10Plan.fertileExtractions).toEqual([
      expect.objectContaining({
        nodeId: 'amande_emeraude',
        sex: 'M',
        count: 1,
        generation: 10,
        status: 'fertile',
        reason: 'g10_terminal',
        expectedResources: 10,
      }),
    ]);
  });

  describe('3-level surplus separation (immediate clone / reserve / true sex_surplus)', () => {
    const makeDemand = (
      idealM: number,
      idealF: number,
      withPartnerPair = false
    ): DemandAnalysis => {
      const activePairPriorities: DemandAnalysis['activePairPriorities'] = withPartnerPair
        ? { 'ebene_orchidee|indigo_pourpre': { targetIds: ['amande'], priorityScore: 1000 } }
        : {};
      return {
        activeGoalIds: [],
        activePairPriorities,
        byNode: {
          indigo_pourpre: {
            nodeId: 'indigo_pourpre',
            isGoalBirth: false,
            downstreamGrossNeed: idealM + idealF,
            hasActiveChildInAnyRecipe: true,
            isUsefulDownstream: true,
            isUsefulForAnyMissingAchievement: true,
            netBirthsToProduce: 0,
            chosenRecipe: null,
            rankedRecipes: [],
            unlockedTargets: ['amande'],
            idealUsefulSex: { M: idealM, F: idealF },
          },
        },
      };
    };

    it('G2 Indigo-Pourpre: holds useful steriles in reserve instead of sending them to sex_surplus when partner is missing', () => {
      const stock: SpeciesStock = {
        indigo_pourpre: {
          fecond: { M: 4, F: 1 },
          fertile: { M: 0, F: 0 },
          sterile: { M: 3, F: 0 },
        },
      };

      const cloning = buildCloningPlan('muldo', stock, makeDemand(6, 1), {
        ...SETTINGS,
        salvageOddSterile5050: true,
      });
      const g2Plan = cloning.find((p) => p.generation === 2)!;

      // activeM=4 < idealM=6, pauseCap=4 -> 0 sex_surplus extraction, 0 cloning pair, all 3 M held in reserve
      expect(g2Plan.extractions.filter((e) => e.reason === 'sex_surplus')).toHaveLength(0);
      expect(g2Plan.pairs).toHaveLength(0);
      expect(g2Plan.heldForNextCycle).toEqual([
        {
          nodeId: 'indigo_pourpre',
          sex: 'M',
          count: 3,
          reason: '4 ♂ non stériles, sans partenaire',
        },
      ]);
    });

    it('sends steriles to sex_surplus with clear copy when active already covers ideal (true surplus)', () => {
      const stock: SpeciesStock = {
        indigo_pourpre: {
          fecond: { M: 4, F: 1 },
          fertile: { M: 0, F: 0 },
          sterile: { M: 3, F: 0 },
        },
      };

      const cloning = buildCloningPlan('muldo', stock, makeDemand(4, 1), SETTINGS);
      const g2Plan = cloning.find((p) => p.generation === 2)!;

      expect(g2Plan.pairs).toHaveLength(0);
      expect(g2Plan.heldForNextCycle).toHaveLength(0);
      expect(g2Plan.extractions).toEqual([
        expect.objectContaining({
          nodeId: 'indigo_pourpre',
          sex: 'M',
          count: 3,
          reason: 'sex_surplus',
          reasonLabel: 'Quota couvert : 4 ♂ non stériles déjà conservés (4 requis).',
        }),
      ]);
    });

    it('explains surplus beyond treeDeficit * 2 clearly when active < ideal', () => {
      const stock: SpeciesStock = {
        indigo_pourpre: {
          fecond: { M: 4, F: 1 },
          fertile: { M: 0, F: 0 },
          sterile: { M: 5, F: 0 }, // treeDeficit=2 -> maxUsefulForTree=4 -> 1 true surplus, 4 in reserve
        },
      };

      const cloning = buildCloningPlan('muldo', stock, makeDemand(6, 1), SETTINGS);
      const g2Plan = cloning.find((p) => p.generation === 2)!;

      expect(g2Plan.pairs).toHaveLength(0);
      expect(g2Plan.heldForNextCycle).toEqual([
        {
          nodeId: 'indigo_pourpre',
          sex: 'M',
          count: 4,
          reason: '4 ♂ non stériles, sans partenaire',
        },
      ]);
      expect(g2Plan.extractions).toEqual([
        expect.objectContaining({
          nodeId: 'indigo_pourpre',
          sex: 'M',
          count: 1,
          reason: 'sex_surplus',
          reasonLabel: 'Surplus stérile : 4 stériles conservées pour combler 2 ♂ manquants.',
        }),
      ]);
    });

    it('has no cliff at totalActive = 6 (4M + 1F vs 4M + 2F behaves identically for M)', () => {
      const demand = makeDemand(6, 2);

      const stockTotal5: SpeciesStock = {
        indigo_pourpre: {
          fecond: { M: 4, F: 1 }, // totalActive = 5
          fertile: { M: 0, F: 0 },
          sterile: { M: 3, F: 0 },
        },
      };
      const stockTotal6: SpeciesStock = {
        indigo_pourpre: {
          fecond: { M: 4, F: 2 }, // totalActive = 6
          fertile: { M: 0, F: 0 },
          sterile: { M: 3, F: 0 },
        },
      };

      const g2At5 = buildCloningPlan('muldo', stockTotal5, demand, SETTINGS).find(
        (p) => p.generation === 2
      )!;
      const g2At6 = buildCloningPlan('muldo', stockTotal6, demand, SETTINGS).find(
        (p) => p.generation === 2
      )!;

      expect(g2At5.extractions).toHaveLength(0);
      expect(g2At6.extractions).toHaveLength(0);
      expect(g2At5.pairs).toHaveLength(0);
      expect(g2At6.pairs).toHaveLength(0);
      expect(g2At6.heldForNextCycle).toEqual(g2At5.heldForNextCycle);
    });

    it('automatically promotes reserved steriles back to cloning pairs when partner arrives or activeM drops', () => {
      // Case A: partnerActiveOpp(M) goes from 0 to 3 -> pauseCap becomes max(4, 3 + 2) = 5 -> cloneDeficitM = 1 -> keepNowM = 2
      const stockWithPartner: SpeciesStock = {
        indigo_pourpre: {
          fecond: { M: 4, F: 1 },
          fertile: { M: 0, F: 0 },
          sterile: { M: 3, F: 0 },
        },
        ebene_orchidee: {
          fecond: { M: 0, F: 3 },
          fertile: { M: 0, F: 0 },
          sterile: { M: 0, F: 0 },
        },
      };
      const g2WithPartner = buildCloningPlan(
        'muldo',
        stockWithPartner,
        makeDemand(6, 1, true),
        SETTINGS
      ).find((p) => p.generation === 2)!;

      expect(g2WithPartner.extractions).toHaveLength(0);
      expect(g2WithPartner.pairs).toHaveLength(1);
      expect(g2WithPartner.pairs[0].kind).toBe('identical');
      expect(g2WithPartner.pairs[0].left).toEqual({ nodeId: 'indigo_pourpre', sex: 'M' });
      expect(g2WithPartner.pairs[0].repeatCount).toBe(1); // 2 steriles cloned now
      expect(g2WithPartner.heldForNextCycle).toEqual([
        {
          nodeId: 'indigo_pourpre',
          sex: 'M',
          count: 1,
          reason: '4 ♂ non stériles, sans partenaire',
        },
      ]);

      // Case B: activeM drops from 4 to 2 (without partner) -> pauseCap=4 -> cloneDeficitM=2 -> keepNowM=3 (1 pair + 1 odd held)
      const stockLowerActive: SpeciesStock = {
        indigo_pourpre: {
          fecond: { M: 2, F: 1 },
          fertile: { M: 0, F: 0 },
          sterile: { M: 3, F: 0 },
        },
      };
      const g2LowerActive = buildCloningPlan(
        'muldo',
        stockLowerActive,
        makeDemand(6, 1),
        SETTINGS
      ).find((p) => p.generation === 2)!;

      expect(g2LowerActive.extractions).toHaveLength(0);
      expect(g2LowerActive.pairs).toHaveLength(1);
      expect(g2LowerActive.pairs[0].kind).toBe('identical');
      expect(g2LowerActive.pairs[0].left).toEqual({ nodeId: 'indigo_pourpre', sex: 'M' });
      expect(g2LowerActive.pairs[0].repeatCount).toBe(1);
      expect(g2LowerActive.heldForNextCycle).toEqual([
        { nodeId: 'indigo_pourpre', sex: 'M' }, // 1 odd useful sterile kept safe
      ]);
    });
  });
});
