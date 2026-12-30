import { describe, expect, it } from 'vitest';
import { SPECIES_REGISTRY } from '../data';
import { buildCloningPlan } from '../engine/cloningOptimizer';
import {
  analyzeSpeciesDemand,
  getDirectDependentChildren,
} from '../engine/demandSolver';
import { buildMatingPlan } from '../engine/matingPlanner';
import {
  MakinaPolicy,
  SpeciesAchievements,
  SpeciesSettings,
  SpeciesStock,
} from '../types/breeding';

const DEFAULT_SETTINGS: SpeciesSettings = {
  parentLevel: 100,
  enclosureCount: 6,
  targetGeneration: 10,
  targetNodeId: null,
  salvageOddSterile5050: false,
};

const DEFAULT_POLICY: MakinaPolicy = {
  optimakinaMinGen: 7,
  enableOddG5Optimakina: true,
  optimakinaMaxBaseRate: 85,
  enableAnimakinaOnBlock: true,
  almanaxBonusActive: false,
};

describe('alternate recipe demand & destruction safety (Muldo G6 Ébène-Ivoire)', () => {
  it('selects the recipe with an already-owned active parent even after its birth achievement is validated', () => {
    const stock: SpeciesStock = {
      ebene_ivoire: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 1 },
        sterile: { M: 0, F: 0 },
      },
    };
    const achievements: SpeciesAchievements = {
      captures: {},
      births: {
        ebene_ivoire: true, // birth achievement already unlocked, other 3 recipes still missing
      },
    };

    const demand = analyzeSpeciesDemand(
      'muldo',
      stock,
      achievements,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    const pruneChosen = demand.byNode['prune'].chosenRecipe;
    expect(pruneChosen).toBeTruthy();
    expect([...pruneChosen!].sort()).toEqual(['ebene_ivoire', 'pourpre_turquoise']);

    const ebeneIvoire = demand.byNode['ebene_ivoire'];
    expect(ebeneIvoire.downstreamGrossNeed).toBeGreaterThan(0);
    expect(ebeneIvoire.hasActiveChildInAnyRecipe).toBe(true);
    expect(ebeneIvoire.isUsefulDownstream).toBe(true);

    const cloning = buildCloningPlan('muldo', stock, demand, DEFAULT_SETTINGS);
    const allFertileExtractions = cloning.flatMap((g) => g.fertileExtractions);
    const allSterileExtractions = cloning.flatMap((g) => g.extractions);
    expect(allFertileExtractions).toHaveLength(0);
    expect(allSterileExtractions).toHaveLength(0);

    // Enclosure eligibility uses isUsefulDownstream & generation < 10
    const node = SPECIES_REGISTRY.muldo.byId['ebene_ivoire'];
    expect(node.generation < 10 && ebeneIvoire.isUsefulDownstream).toBe(true);
  });

  it('protects a mount belonging to an unchosen alternate recipe without inflating downstreamGrossNeed', () => {
    const stock: SpeciesStock = {
      indigo_ivoire: {
        fecond: { M: 1, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
      orchidee_turquoise: {
        fecond: { M: 0, F: 1 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
      ebene_ivoire: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 1 },
        sterile: { M: 0, F: 0 },
      },
    };
    const achievements: SpeciesAchievements = {
      captures: {},
      births: {
        ebene_ivoire: true,
        indigo_ivoire: true,
        orchidee_turquoise: true,
      },
    };

    const demand = analyzeSpeciesDemand(
      'muldo',
      stock,
      achievements,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );

    // Chosen recipe is Indigo-Ivoire x Turquoise-Orchidée
    expect([...demand.byNode['prune'].chosenRecipe!].sort()).toEqual([
      'indigo_ivoire',
      'orchidee_turquoise',
    ]);

    // Ébène-Ivoire gets 0 propagated downstreamGrossNeed (no x4 blowup into G5),
    // yet remains marked useful because G7 Prune still needs births.
    const ebeneIvoire = demand.byNode['ebene_ivoire'];
    expect(ebeneIvoire.downstreamGrossNeed).toBe(0);
    expect(ebeneIvoire.hasActiveChildInAnyRecipe).toBe(true);
    expect(ebeneIvoire.isUsefulDownstream).toBe(true);
    expect(ebeneIvoire.idealUsefulSex.F).toBeGreaterThanOrEqual(1);

    // Cloning plan must NOT propose Ébène-Ivoire for destruction or label it "Branche terminée"
    const cloning = buildCloningPlan('muldo', stock, demand, DEFAULT_SETTINGS);
    const allExtractions = cloning.flatMap((g) => [
      ...g.fertileExtractions,
      ...g.extractions,
    ]);
    expect(allExtractions.find((e) => e.nodeId === 'ebene_ivoire')).toBeUndefined();
    expect(
      allExtractions.some((e) => e.reasonLabel.includes('Branche terminée'))
    ).toBe(false);

    // EnclosurePhase displays alternate parent explanation via getDirectDependentChildren
    const altChildren = getDirectDependentChildren('muldo', 'ebene_ivoire', demand);
    expect(altChildren.some((c) => c.id === 'prune')).toBe(true);

    // When promoted to fecond without its partner, matingPlanner must NOT say "Branche terminée"
    const fecondStock: SpeciesStock = {
      ...stock,
      ebene_ivoire: {
        fecond: { M: 0, F: 1 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
    };
    const mating = buildMatingPlan(
      'muldo',
      fecondStock,
      achievements,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    const resting = mating.restingMounts.find((r) => r.nodeId === 'ebene_ivoire');
    expect(resting).toBeDefined();
    expect(resting!.reason).not.toContain('Branche terminée');
  });

  it('also keeps steriles of an alternate recipe parent from being purged as completed branch', () => {
    const stock: SpeciesStock = {
      indigo_ivoire: {
        fecond: { M: 1, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
      orchidee_turquoise: {
        fecond: { M: 0, F: 1 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
      ebene_ivoire: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 2 },
      },
    };
    const achievements: SpeciesAchievements = {
      captures: {},
      births: { ebene_ivoire: true },
    };

    const demand = analyzeSpeciesDemand(
      'muldo',
      stock,
      achievements,
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    expect(demand.byNode['ebene_ivoire'].downstreamGrossNeed).toBe(0);
    expect(demand.byNode['ebene_ivoire'].hasActiveChildInAnyRecipe).toBe(true);
    expect(demand.byNode['ebene_ivoire'].idealUsefulSex.F).toBe(1);

    const cloning = buildCloningPlan('muldo', stock, demand, DEFAULT_SETTINGS);
    const g6Plan = cloning.find((p) => p.generation === 6)!;
    expect(g6Plan.extractions.find((e) => e.nodeId === 'ebene_ivoire')).toBeUndefined();
    expect(
      g6Plan.pairs.some(
        (p) => p.left.nodeId === 'ebene_ivoire' && p.right.nodeId === 'ebene_ivoire'
      )
    ).toBe(true);
  });

  it('marks G6 Ébène-Ivoire as completed branch only when G7 Prune and all descendants are done (or targetGeneration <= 6)', () => {
    const meta = SPECIES_REGISTRY.muldo;
    const stock: SpeciesStock = {
      ebene_ivoire: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 1 },
        sterile: { M: 0, F: 0 },
      },
    };

    // Case A: targetGeneration = 6 -> Prune is out of focus, but still missing in species achievements!
    // Under P0-2 safety, it must NOT be sent to branch_completed extractions.
    const cappedSettings: SpeciesSettings = {
      ...DEFAULT_SETTINGS,
      targetGeneration: 6,
    };
    const cappedDemand = analyzeSpeciesDemand(
      'muldo',
      stock,
      { captures: {}, births: { ebene_ivoire: true } },
      cappedSettings,
      DEFAULT_POLICY
    );
    expect(cappedDemand.byNode['ebene_ivoire'].hasActiveChildInAnyRecipe).toBe(false);
    expect(cappedDemand.byNode['ebene_ivoire'].isUsefulDownstream).toBe(false);
    expect(cappedDemand.byNode['ebene_ivoire'].isUsefulForAnyMissingAchievement).toBe(true);

    const cappedCloning = buildCloningPlan(
      'muldo',
      stock,
      cappedDemand,
      cappedSettings
    );
    expect(cappedCloning.flatMap((g) => g.fertileExtractions)).toEqual([]);

    // Case B: All births from G7..G10 achieved (Prune and all descendants done)
    const allBirthsDone: Record<string, boolean> = { ebene_ivoire: true };
    for (const n of meta.nodes) {
      if (n.generation >= 7) {
        allBirthsDone[n.id] = true;
      }
    }
    const doneDemand = analyzeSpeciesDemand(
      'muldo',
      stock,
      { captures: {}, births: allBirthsDone },
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    expect(doneDemand.byNode['prune'].netBirthsToProduce).toBe(0);
    expect(doneDemand.byNode['ebene_ivoire'].hasActiveChildInAnyRecipe).toBe(false);
    expect(doneDemand.byNode['ebene_ivoire'].isUsefulDownstream).toBe(false);

    const doneCloning = buildCloningPlan(
      'muldo',
      stock,
      doneDemand,
      DEFAULT_SETTINGS
    );
    expect(doneCloning.flatMap((g) => g.fertileExtractions)).toEqual([
      expect.objectContaining({
        nodeId: 'ebene_ivoire',
        sex: 'F',
        count: 1,
        status: 'fertile',
        reason: 'branch_completed',
      }),
    ]);
  });
});
