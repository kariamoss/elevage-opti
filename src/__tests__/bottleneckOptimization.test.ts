import { describe, expect, it } from 'vitest';
import { buildCloningPlan } from '../engine/cloningOptimizer';
import {
  analyzeSpeciesDemand,
  computeStockScarcityAdjustment,
} from '../engine/demandSolver';
import { buildMatingPlan } from '../engine/matingPlanner';
import {
  MakinaPolicy,
  SpeciesAchievements,
  SpeciesSettings,
  SpeciesStock,
} from '../types/breeding';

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

describe('End-to-end bottleneck optimization (demand, captures, resting, cloning)', () => {
  it('computes progressive stock scarcity bonus and penalizes saturated G2 colors in demandSolver', () => {
    expect(computeStockScarcityAdjustment(0)).toBe(180);
    expect(computeStockScarcityAdjustment(1)).toBe(100);
    expect(computeStockScarcityAdjustment(2)).toBe(40);
    expect(computeStockScarcityAdjustment(3)).toBe(0);
    expect(computeStockScarcityAdjustment(4)).toBe(-45);
    expect(computeStockScarcityAdjustment(11)).toBe(-360);

    // Saturated amande_rousse (11) vs scarce amande_doree (0) and doree_rousse (3)
    const stock: SpeciesStock = {
      amande_rousse: {
        fecond: { M: 2, F: 9 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
      doree_rousse: {
        fecond: { M: 2, F: 1 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
    };
    const demand = analyzeSpeciesDemand(
      'dragodinde',
      stock,
      { captures: {}, births: { amande_rousse: true, doree_rousse: true } },
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );

    const amandeDoreePrio =
      demand.activePairPriorities['amande|doree']?.priorityScore ?? 0;
    const doreeRoussePrio =
      demand.activePairPriorities['doree|rousse']?.priorityScore ?? 0;
    const amandeRoussePrio =
      demand.activePairPriorities['amande|rousse']?.priorityScore ?? 0;

    expect(amandeDoreePrio).toBeGreaterThan(amandeRoussePrio);
    expect(doreeRoussePrio).toBeGreaterThan(amandeRoussePrio);
    expect(amandeRoussePrio).toBeGreaterThanOrEqual(10);
  });

  it('handles the exact 29-active + 20-sterile Dragodinde deadlock scenario end-to-end', () => {
    // 19 resting fecond mounts:
    // - 11 G2 amande_rousse (2M / 9F)
    // - 3 G2 doree_rousse (2M / 1F)
    // - 5 G1 M (2 amande M, 3 rousse M)
    // + 10 fertile mounts in enclosure (= 29 active total)
    // + 20 sterile mounts across G1/G2
    const stock: SpeciesStock = {
      amande_rousse: {
        fecond: { M: 2, F: 9 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 4, F: 6 }, // 10 steriles on saturated G2
      },
      doree_rousse: {
        fecond: { M: 2, F: 1 },
        fertile: { M: 1, F: 1 },
        sterile: { M: 2, F: 0 }, // 2 steriles
      },
      amande_doree: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 1, F: 0 }, // 1 M in enclosure -> g2ProjM = 2 with 2 steriles
        sterile: { M: 2, F: 0 }, // 2 steriles
      },
      amande: {
        fecond: { M: 2, F: 0 },
        fertile: { M: 3, F: 2 },
        sterile: { M: 2, F: 2 }, // 4 G1 steriles (uncloned)
      },
      rousse: {
        fecond: { M: 3, F: 0 },
        fertile: { M: 1, F: 1 },
        sterile: { M: 2, F: 0 }, // 2 G1 steriles
      },
    };
    const achievements: SpeciesAchievements = {
      captures: { amande: true, rousse: true },
      births: { amande_rousse: true, doree_rousse: true },
    };

    const plan = buildMatingPlan(
      'dragodinde',
      stock,
      achievements,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );

    // 0 immediate matings possible -> all 19 fecond mounts are resting
    expect(plan.lines).toHaveLength(0);
    const totalResting = plan.restingMounts.reduce((s, r) => s + r.count, 0);
    expect(totalResting).toBe(19);

    // 1) Level 1 inPipeline must NOT deduct uncloned G1 steriles:
    //    G1 M waiting for doree F + Level 2a relay need gives the true uncapped total (8),
    //    and adding 4 uncloned doree F steriles (2 projected) only reduces Level 2a by 2 (down to 6).
    const doreeF = plan.captureSuggestions.find(
      (c) => c.nodeId === 'doree' && c.sex === 'F'
    );
    expect(doreeF).toBeDefined();
    expect(doreeF?.urgency).toBe('immediate');
    expect(doreeF?.immediateCount).toBe(8);

    // Even if doree F had 4 uncloned steriles, Level 1 must still keep all 5 immediate captures
    // (whereas 4 fertile in enclosure drops immediateNeed to 5 - 4 = 1).
    const stockWithG1Steriles: SpeciesStock = {
      ...stock,
      doree: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 4 },
      },
    };
    const planWithG1Steriles = buildMatingPlan(
      'dragodinde',
      stockWithG1Steriles,
      achievements,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    const doreeFWithSteriles = planWithG1Steriles.captureSuggestions.find(
      (c) => c.nodeId === 'doree' && c.sex === 'F'
    );
    expect(doreeFWithSteriles?.urgency).toBe('immediate');
    expect(doreeFWithSteriles?.immediateCount).toBe(6);

    const stockWithG1Fertile: SpeciesStock = {
      ...stock,
      doree: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 4 },
        sterile: { M: 0, F: 0 },
      },
    };
    const planWithG1Fertile = buildMatingPlan(
      'dragodinde',
      stockWithG1Fertile,
      achievements,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    const doreeFWithFertile = planWithG1Fertile.captureSuggestions.find(
      (c) => c.nodeId === 'doree' && c.sex === 'F'
    );
    expect(doreeFWithFertile?.urgency).toBe('immediate');
    expect(doreeFWithFertile?.immediateCount).toBeLessThan(6);

    // 2) Captures G1 must NOT push urgent Amande F for saturated amande_rousse;
    //    instead it pushes doree F (immediate) and ranks amande_doree / doree_rousse relays ahead of amande_rousse.
    const amandeF = plan.captureSuggestions.find(
      (c) => c.nodeId === 'amande' && c.sex === 'F'
    );
    const rousseF = plan.captureSuggestions.find(
      (c) => c.nodeId === 'rousse' && c.sex === 'F'
    );
    expect(amandeF?.urgency).not.toBe('immediate');
    expect(doreeF!.priorityScore).toBeGreaterThan(
      rousseF?.priorityScore ?? -1
    );

    // 3) restingMounts must report exact missing partner + pipeline + unblockAction
    const restingAmandeRousseF = plan.restingMounts.find(
      (r) => r.nodeId === 'amande_rousse' && r.sex === 'F'
    );
    expect(restingAmandeRousseF).toBeDefined();
    expect(restingAmandeRousseF?.count).toBe(9);
    expect(restingAmandeRousseF?.reason).toBe(
      'Attend G2 Amande-Dorée ♂ — 0 fécond · 1 en enclos · 2 stériles'
    );
    expect(restingAmandeRousseF?.diagnostic).toEqual(
      expect.objectContaining({
        partnerNodeId: 'amande_doree',
        partnerSex: 'M',
        fecondCount: 0,
        fertileCount: 1,
        sterileCount: 2,
        unblockAction: 'enclosure',
      })
    );

    const restingDoreeRousseM = plan.restingMounts.find(
      (r) => r.nodeId === 'doree_rousse' && r.sex === 'M'
    );
    expect(restingDoreeRousseM).toBeDefined();
    expect(restingDoreeRousseM?.reason).toBe(
      'Attend G2 Amande-Dorée ♀ — 0 fécond · 0 en enclos · 0 stérile'
    );
    expect(restingDoreeRousseM?.diagnostic?.unblockAction).toBe('captures');

    const restingAmandeM = plan.restingMounts.find(
      (r) => r.nodeId === 'amande' && r.sex === 'M'
    );
    expect(restingAmandeM).toBeDefined();
    expect(restingAmandeM?.reason).toBe('Attend G1 Dorée ♀ → à capturer');
    expect(restingAmandeM?.diagnostic?.unblockAction).toBe('captures');

    // 4) cloningOptimizer separates true surplus / immediate cloning (pauseCap=4, no totalActive>=6 cliff) / reserve:
    //    amande_rousse has ideal={M:12, F:12}, active={M:2, F:9}, sterile={M:4, F:6}:
    //    - F (9 >= pauseCap 4, 9 < ideal 12): 6 steriles kept in reserve (never destroyed, never cloned yet)
    //    - M (2 < pauseCap 4): 2 identical M cloning pairs allowed up to 4
    //    - rare G2 steriles (amande_doree, doree_rousse) still form identical cloning pairs
    const cloning = buildCloningPlan(
      'dragodinde',
      stock,
      plan.demand,
      DEFAULT_SETTINGS
    );
    const g2Cloning = cloning.find((g) => g.generation === 2);
    expect(g2Cloning).toBeDefined();
    expect(
      g2Cloning!.extractions.some(
        (e) => e.nodeId === 'amande_rousse' && e.reason === 'sex_surplus'
      )
    ).toBe(false);
    expect(g2Cloning!.heldForNextCycle).toEqual([
      {
        nodeId: 'amande_rousse',
        sex: 'F',
        count: 6,
        reason: '9 ♀ non stériles, sans partenaire',
      },
    ]);
    expect(
      g2Cloning!.pairs.some(
        (p) =>
          p.left.nodeId === 'amande_rousse' &&
          p.left.sex === 'F'
      )
    ).toBe(false);
    expect(
      g2Cloning!.pairs.some(
        (p) =>
          p.kind === 'identical' &&
          p.left.nodeId === 'amande_rousse' &&
          p.left.sex === 'M' &&
          p.repeatCount === 2
      )
    ).toBe(true);

    // amande_doree and doree_rousse pairs are preserved and prioritized
    expect(g2Cloning!.pairs.length).toBeGreaterThanOrEqual(2);
    expect(
      g2Cloning!.pairs.some((p) => p.left.nodeId === 'amande_doree')
    ).toBe(true);
    expect(
      g2Cloning!.pairs.some((p) => p.left.nodeId === 'doree_rousse')
    ).toBe(true);
  });

  it('triggers Level 2a quantitative deficit relay even when G2 projected > 0 and adapts cycleTargetCap', () => {
    // 9 G2 amande_rousse F + 1 G2 doree_rousse F waiting (need 10 amande_doree M)
    // amande_doree already has 1 M in enclosure + 2 M steriles (g2ProjM = 2 > 0, but 2 < 10 -> deficit = 8)
    // G1 pools are empty so Passe 2 allocates balanced G1 relay captures for amande_doree.
    const stock: SpeciesStock = {
      amande_rousse: {
        fecond: { M: 2, F: 9 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
      doree_rousse: {
        fecond: { M: 2, F: 1 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
      amande_doree: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 1, F: 0 },
        sterile: { M: 2, F: 0 },
      },
    };
    const plan = buildMatingPlan(
      'dragodinde',
      stock,
      { captures: {}, births: { amande_rousse: true, doree_rousse: true } },
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );

    const amandeM = plan.captureSuggestions.find(
      (c) => c.nodeId === 'amande' && c.sex === 'M'
    );
    const doreeF = plan.captureSuggestions.find(
      (c) => c.nodeId === 'doree' && c.sex === 'F'
    );
    const amandeF = plan.captureSuggestions.find(
      (c) => c.nodeId === 'amande' && c.sex === 'F'
    );
    const doreeM = plan.captureSuggestions.find(
      (c) => c.nodeId === 'doree' && c.sex === 'M'
    );

    expect(amandeM?.urgency).toBe('pipeline');
    expect(doreeF?.urgency).toBe('pipeline');
    expect(amandeF?.urgency).toBe('pipeline');
    expect(doreeM?.urgency).toBe('pipeline');
    // cycleTargetCap adapted up to 6 -> split 3 + 3 across orientations
    expect((amandeM?.immediateCount ?? 0) + (amandeF?.immediateCount ?? 0)).toBe(6);
    expect(amandeF?.reason).toBe(
      'Débloque 8 G2 Amande-Rousse ♀ — manque G2 Amande-Dorée ♂'
    );
  });

  it('uses cloning unblockAction when partner has 0 fertile and >= 2 steriles, and salvages odd scarce G2 with saturated G2 donor', () => {
    const stock: SpeciesStock = {
      amande_rousse: {
        fecond: { M: 2, F: 9 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 1, F: 3 },
      },
      amande_doree: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 1, F: 0 }, // odd scarce sterile (needs cloning/salvage)
      },
      doree_rousse: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 0 }, // 2 steriles (0 fertile) -> cloning unblock
      },
    };
    const salvageSettings: SpeciesSettings = {
      ...DEFAULT_SETTINGS,
      salvageOddSterile5050: true,
    };

    const plan = buildMatingPlan(
      'dragodinde',
      stock,
      { captures: {}, births: { amande_rousse: true } },
      salvageSettings,
      DEFAULT_POLICY
    );

    const restingRousseF = plan.restingMounts.find(
      (r) => r.nodeId === 'amande_rousse' && r.sex === 'F'
    );
    // amande_doree has 0 fertile, 1 sterile M, 0 sterile F -> needs captures (odd sterile alone cannot clone)
    expect(restingRousseF?.diagnostic?.unblockAction).toBe('captures');

    // When amande_doree has 2 M steriles (0 fertile), unblockAction must be 'cloning'
    const stockWithPair: SpeciesStock = {
      ...stock,
      amande_doree: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 0 },
      },
    };
    const planWithPair = buildMatingPlan(
      'dragodinde',
      stockWithPair,
      { captures: {}, births: { amande_rousse: true } },
      salvageSettings,
      DEFAULT_POLICY
    );
    const restingWithPair = planWithPair.restingMounts.find(
      (r) => r.nodeId === 'amande_rousse' && r.sex === 'F'
    );
    expect(restingWithPair?.reason).toBe(
      'Attend G2 Amande-Dorée ♂ — 0 fécond · 0 en enclos · 2 stériles'
    );
    expect(restingWithPair?.diagnostic?.unblockAction).toBe('cloning');

    // Cloning keeps amande_rousse F (active 9 < ideal 12) in reserve (never destroyed as salvage donor),
    // and pairs odd amande_doree M (1) with useful amande_rousse M (1, since active 2 < pauseCap 4) as mixed_useful!
    const cloning = buildCloningPlan(
      'dragodinde',
      stock,
      plan.demand,
      salvageSettings
    );
    const g2 = cloning.find((g) => g.generation === 2)!;
    expect(g2.extractions).toHaveLength(0);
    expect(g2.heldForNextCycle).toEqual([
      {
        nodeId: 'amande_rousse',
        sex: 'F',
        count: 3,
        reason: '9 ♀ non stériles, sans partenaire',
      },
    ]);
    const mixedPair = g2.pairs.find((p) => p.kind === 'mixed_useful');
    expect(mixedPair).toBeDefined();
    expect([mixedPair?.left, mixedPair?.right]).toEqual([
      { nodeId: 'amande_doree', sex: 'M' },
      { nodeId: 'amande_rousse', sex: 'M' },
    ]);
  });

  it('prevents saturated G2 bias and reports clear resting diagnostics on Muldos and Volkornes', () => {
    // Muldo: saturated G2 dore_pourpre (11 active: 2M/9F) waiting for scarce G2 dore_indigo (0 active, 1 M in enclosure)
    const muldoStock: SpeciesStock = {
      dore_pourpre: {
        fecond: { M: 2, F: 9 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 4 },
      },
      dore_indigo: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 1, F: 0 },
        sterile: { M: 2, F: 0 },
      },
    };
    const muldoPlan = buildMatingPlan(
      'muldo',
      muldoStock,
      { captures: {}, births: { dore_pourpre: true } },
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    const muldoRestingF = muldoPlan.restingMounts.find(
      (r) => r.nodeId === 'dore_pourpre' && r.sex === 'F'
    );
    expect(muldoRestingF?.reason).toContain('Attend G2');
    expect(muldoRestingF?.reason).toContain('1 en enclos · 2 stériles');
    expect(muldoRestingF?.diagnostic?.unblockAction).toBe('enclosure');

    const muldoCloning = buildCloningPlan(
      'muldo',
      muldoStock,
      muldoPlan.demand,
      DEFAULT_SETTINGS
    );
    const muldoG2 = muldoCloning.find((g) => g.generation === 2)!;
    // dore_pourpre F (9 active >= ideal 6) goes to true sex_surplus extraction, never cloned
    expect(
      muldoG2.pairs.some(
        (p) => p.left.nodeId === 'dore_pourpre' && p.left.sex === 'F'
      )
    ).toBe(false);
    expect(muldoG2.extractions).toEqual([
      expect.objectContaining({
        nodeId: 'dore_pourpre',
        sex: 'F',
        count: 4,
        reason: 'sex_surplus',
      }),
    ]);
    // dore_pourpre M (2 active < pauseCap 4) and dore_indigo M both form identical pairs
    expect(
      muldoG2.pairs.some(
        (p) => p.left.nodeId === 'dore_pourpre' && p.left.sex === 'M'
      )
    ).toBe(true);
    expect(
      muldoG2.pairs.some((p) => p.left.nodeId === 'dore_indigo')
    ).toBe(true);

    // Volkorne: saturated G2 orchidee_pourpre (2M/9F) waiting for scarce G2 indigo_pourpre (0 active, 2 M steriles)
    const volkorneStock: SpeciesStock = {
      orchidee_pourpre: {
        fecond: { M: 2, F: 9 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 2 },
      },
      indigo_pourpre: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 0 },
      },
    };
    const volkPlan = buildMatingPlan(
      'volkorne',
      volkorneStock,
      { captures: {}, births: { orchidee_pourpre: true } },
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    const volkRestingF = volkPlan.restingMounts.find(
      (r) => r.nodeId === 'orchidee_pourpre' && r.sex === 'F'
    );
    expect(volkRestingF?.reason).toContain('Attend G2');
    expect(volkRestingF?.reason).toContain('0 en enclos · 2 stériles');
    expect(volkRestingF?.diagnostic?.unblockAction).toBe('cloning');

    const volkCloning = buildCloningPlan(
      'volkorne',
      volkorneStock,
      volkPlan.demand,
      DEFAULT_SETTINGS
    );
    const volkG2 = volkCloning.find((g) => g.generation === 2)!;
    // orchidee_pourpre F (9 active < ideal 12) stays in reserve (not destroyed, not cloned)
    expect(
      volkG2.pairs.some(
        (p) => p.left.nodeId === 'orchidee_pourpre' && p.left.sex === 'F'
      )
    ).toBe(false);
    expect(volkG2.heldForNextCycle).toEqual([
      {
        nodeId: 'orchidee_pourpre',
        sex: 'F',
        count: 2,
        reason: '9 ♀ non stériles, sans partenaire',
      },
    ]);
    expect(
      volkG2.pairs.some((p) => p.left.nodeId === 'indigo_pourpre')
    ).toBe(true);
  });
});
