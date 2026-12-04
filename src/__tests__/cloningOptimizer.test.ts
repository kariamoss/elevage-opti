import { describe, expect, it } from 'vitest';
import { stabilizeCloningPairsOrder } from '../components/phases/CloningPhase';
import { buildCloningPlan } from '../engine/cloningOptimizer';
import { analyzeSpeciesDemand, getDirectDependentChildren } from '../engine/demandSolver';
import { MakinaPolicy, SpeciesAchievements, SpeciesSettings, SpeciesStock } from '../types/breeding';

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
    const births: Record<string, boolean> = {};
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
      { captures: {}, births: {} },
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
      { captures: {}, births: {} },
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
    expect(g2Plan.extractions[0].reasonLabel).toContain('besoin 0 ♂');
  });

  it('sorts cloning pairs by priorityScore DESC (shortage > imbalance > real deficit) then kind without M-before-F bias', () => {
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
      { captures: {}, births: {} },
      targetedSettings,
      POLICY
    );
    const cloning = buildCloningPlan('dragodinde', stock, demand, targetedSettings);
    const g1Plan = cloning.find((p) => p.generation === 1)!;

    for (let i = 1; i < g1Plan.pairs.length; i++) {
      expect(g1Plan.pairs[i - 1].priorityScore).toBeGreaterThanOrEqual(
        g1Plan.pairs[i].priorityScore
      );
    }

    // All identical pairs precede same_color when all share 0 active; doree ranks highest (most targets),
    // and F precedes M alphabetically (no M-before-F bias!)
    expect(
      g1Plan.pairs.map((p) =>
        p.kind === 'identical' ? `identical_${p.left.sex}_${p.left.nodeId}` : `${p.kind}_${p.left.nodeId}`
      )
    ).toEqual([
      'identical_F_doree',
      'identical_M_doree',
      'identical_F_amande',
      'identical_M_amande',
      'identical_F_rousse',
      'identical_M_rousse',
      'same_color_doree',
      'same_color_amande',
    ]);
  });

  it('orders G1 routine pairs by real deficit (Dorée ♀ higher deficit beats Amande ♂) and shows exception-only badges', () => {
    // Full-species demand where G1 nodes have large deficits, active > 0 on all sides,
    // and we verify:
    // 1. 0 active > Équilibre (oppActive - active >= 3) > routine deficit (higher deficit first, no M-before-F bias)
    // 2. Routine G1 pairs have NO priorityHint and NO decisionHint (numbers live in explanation tooltip)
    // 3. G2-G9 pairs without shortage/imbalance show 'Pour G{gen+1} {Nom}'
    const stock: SpeciesStock = {
      // G1 amande: 2M, 2F active -> routine (large deficit, slightly smaller than doree)
      amande: {
        fecond: { M: 2, F: 2 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 0 },
      },
      // G1 doree: 1M, 4F active -> oppActive(4) - active(1) = 3 => Équilibre ♂!
      // Wait: let's also make rousse have 0 F active -> 0 ♀ actif beats Équilibre ♂ beats routine!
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
      // G2 amande_doree: 1M, 1F active (no shortage/imbalance) -> should show 'Pour G3 ...'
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

    // 1st: rousse_F ('0 ♀ actif')
    expect(g1Labels[0]).toBe('rousse_F');
    expect(g1Plan.pairs[0].priorityHint).toBe('0 ♀ actif');
    expect(g1Plan.pairs[0].decisionHint).toBeUndefined();

    // 2nd: doree_M ('Équilibre ♂' since 4 F vs 1 M -> oppActive - active = 3)
    expect(g1Labels[1]).toBe('doree_M');
    expect(g1Plan.pairs[1].priorityHint).toBe('Équilibre ♂');
    expect(g1Plan.pairs[1].decisionHint).toBeUndefined();

    // Remaining routine G1 pairs have NO priorityHint and NO decisionHint, and higher deficit beats M-first!
    const routinePairs = g1Plan.pairs.slice(2);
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

  it('getDirectDependentChildren returns only G+1 active children (never G10 totals)', () => {
    const demand = analyzeSpeciesDemand(
      'dragodinde',
      {},
      { captures: {}, births: {} },
      SETTINGS,
      POLICY
    );
    const direct = getDirectDependentChildren('dragodinde', 'amande', demand);
    expect(direct.length).toBeGreaterThan(0);
    expect(direct.every((c) => c.generation === 2)).toBe(true);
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
      { captures: {}, births: {} },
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
      { captures: {}, births: {} },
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
      { captures: {}, births: {} },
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
});
