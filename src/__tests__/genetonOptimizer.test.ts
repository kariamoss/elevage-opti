import { describe, expect, it } from 'vitest';
import { SPECIES_REGISTRY } from '../data';
import {
  GENETON_G8_G8_GAIN,
  GENETON_G9_G1_GAIN,
  GENETON_G9_G9_GAIN,
  POWERFUL_SCROLL_GENETON_COST,
  SMALL_SCROLL_GENETON_COST,
  buildGenetonPlan,
  findCrossG10Id,
} from '../engine/genetonOptimizer';
import { computeTargetGenRate } from '../engine/probabilities';
import { createDemoBreedingState } from '../store/demoTutorialState';
import {
  applyExecuteAllGuaranteedGenetonClonesToDraft,
  applyFullBackupImportToAtom,
  applyGenetonCarrierCloneMixedToDraft,
  applyGenetonCarrierCloneToDraft,
  applyGenetonCarrierEdit,
  applyGenetonDuplicationCarrierToDraft,
  applyGenetonDuplicationG9ToDraft,
  applyGenetonMatingToDraft,
  applyMutationWithUndo,
  applyPromoteAllGenetonCarriersToDraft,
  applyPromoteGenetonCarrierToDraft,
  applyUndoTransition,
  createInitialStoreAtom,
  hydratePersistedState,
  sanitizeGenetonCarriers,
} from '../store/useBreedingStore';
import {
  GENETON_PARENT_VALUE,
  GenetonCarriersStock,
  SpeciesSettings,
  SpeciesStock,
  computeGenetonGain,
} from '../types/breeding';

const BASE_SETTINGS: SpeciesSettings = {
  parentLevel: 50,
  enclosureCount: 6,
  targetNodeId: null,
  targetGeneration: null,
  salvageOddSterile5050: false,
  plannerMode: 'geneton',
  genetonTargetG10Id: null,
  genetonSeedFloor: 4,
  genetonEnableDuplication: true,
};

function stockEntry(
  fecondM = 0,
  fecondF = 0,
  fertileM = 0,
  fertileF = 0,
  sterileM = 0,
  sterileF = 0
) {
  return {
    fecond: { M: fecondM, F: fecondF },
    fertile: { M: fertileM, F: fertileF },
    sterile: { M: sterileM, F: sterileF },
  };
}

describe('Geneton Mode (Level 2 stationary G9 -> G10 loop)', () => {
  it('exposes the official Dofus 3.7+ GENETON_PARENT_VALUE scale and gain formula', () => {
    expect(GENETON_PARENT_VALUE).toEqual({
      1: 2,
      2: 4,
      3: 8,
      4: 16,
      5: 30,
      6: 60,
      7: 120,
      8: 240,
      9: 500,
      10: 0,
    });
    expect(computeGenetonGain(9, 9)).toBe(1000);
    expect(computeGenetonGain(8, 8)).toBe(480);
    expect(computeGenetonGain(9, 1)).toBe(502);
    expect(GENETON_G9_G9_GAIN).toBe(1000);
    expect(GENETON_G8_G8_GAIN).toBe(480);
    expect(GENETON_G9_G1_GAIN).toBe(502);
  });

  it('strictly conserves stocks and genetonCarriers fecond counts with zero double allocation', () => {
    // Dragodinde G9s: emeraude, prune -> G10 emeraude_prune
    // G8 feeding emeraude: ivoire_pourpre, ivoire_turquoise
    // G10 bonus: amande_emeraude
    const stock: SpeciesStock = {
      emeraude: stockEntry(4, 3, 1, 0, 3, 2),
      prune: stockEntry(3, 4, 0, 1, 2, 1),
      amande: stockEntry(5, 5, 2, 1, 0, 0),
      ivoire_pourpre: stockEntry(2, 1, 0, 0, 2, 0),
      ivoire_turquoise: stockEntry(1, 2, 0, 0, 0, 2),
      amande_emeraude: stockEntry(2, 2, 1, 1, 2, 1),
    };
    const carriers: GenetonCarriersStock = {
      emeraude: stockEntry(2, 1, 1, 0, 3, 2),
      prune: stockEntry(1, 2, 0, 1, 1, 2),
    };

    const plan = buildGenetonPlan('dragodinde', stock, carriers, BASE_SETTINGS);

    const usedStockM: Record<string, number> = {};
    const usedStockF: Record<string, number> = {};
    const usedCarrierM: Record<string, number> = {};
    const usedCarrierF: Record<string, number> = {};

    const addStock = (nodeId: string, sex: 'M' | 'F', n: number) => {
      if (sex === 'M') usedStockM[nodeId] = (usedStockM[nodeId] ?? 0) + n;
      else usedStockF[nodeId] = (usedStockF[nodeId] ?? 0) + n;
    };
    const addCarrier = (g9Id: string, sex: 'M' | 'F', n: number) => {
      if (sex === 'M') usedCarrierM[g9Id] = (usedCarrierM[g9Id] ?? 0) + n;
      else usedCarrierF[g9Id] = (usedCarrierF[g9Id] ?? 0) + n;
    };

    for (const l of plan.productionLines) {
      addStock(l.maleId, 'M', l.plannedCount);
      addStock(l.femaleId, 'F', l.plannedCount);
    }
    for (const l of plan.duplicationG9Lines) {
      addStock(l.g9NodeId, l.g9Sex, l.plannedCount);
      addStock(l.g1NodeId, l.g1Sex, l.plannedCount);
    }
    for (const l of plan.duplicationCarrierLines) {
      addCarrier(l.g9NodeId, l.carrierSex, l.plannedCount);
      addStock(l.g1NodeId, l.g1Sex, l.plannedCount);
    }
    for (const l of plan.g8FallbackLines) {
      addStock(l.maleId, 'M', l.plannedCount);
      addStock(l.femaleId, 'F', l.plannedCount);
    }
    for (const l of plan.g10BonusLines) {
      addStock(l.maleId, 'M', l.plannedCount);
      addStock(l.femaleId, 'F', l.plannedCount);
    }
    for (const r of plan.restingMounts) {
      if (r.isCarrier) addCarrier(r.nodeId, r.sex, r.count);
      else addStock(r.nodeId, r.sex, r.count);
    }

    for (const [nodeId, sc] of Object.entries(stock)) {
      expect(usedStockM[nodeId] ?? 0).toBe(sc.fecond.M);
      expect(usedStockF[nodeId] ?? 0).toBe(sc.fecond.F);
    }
    for (const [g9Id, sc] of Object.entries(carriers)) {
      expect(usedCarrierM[g9Id] ?? 0).toBe(sc.fecond.M);
      expect(usedCarrierF[g9Id] ?? 0).toBe(sc.fecond.F);
    }

    // Enclosure strictly excludes all G10 and follows g9 -> carrier -> g8 -> neutral_g1 order
    expect(
      plan.enclosureItems.every(
        (item) =>
          item.isCarrier || SPECIES_REGISTRY.dragodinde.byId[item.nodeId]?.generation !== 10
      )
    ).toBe(true);
    const priorities = plan.enclosureItems.map((i) => i.priority);
    expect(priorities).toEqual([...priorities].sort((a, b) => a - b));

    // Carrier cloning never mixes different G9 IDs or pure G1
    for (const cp of plan.carrierCloningPairs) {
      expect(SPECIES_REGISTRY.dragodinde.byId[cp.g9NodeId]?.generation).toBe(9);
      expect(cp.repeatCount).toBeGreaterThan(0);
    }
    expect(
      plan.carrierCloningPairs.find((c) => c.g9NodeId === 'emeraude' && c.sex === 'M')
        ?.repeatCount
    ).toBe(1);
    expect(
      plan.carrierCloningPairs.find((c) => c.g9NodeId === 'emeraude' && c.sex === 'F')
        ?.repeatCount
    ).toBe(1);
    expect(
      plan.carrierCloningPairs.find((c) => c.g9NodeId === 'prune' && c.sex === 'F')
        ?.repeatCount
    ).toBe(1);

    // G10 bonus lines give 0 genetons and +50% extraction resources
    expect(plan.g10BonusLines).toHaveLength(1);
    expect(plan.g10BonusLines[0].plannedCount).toBe(2);
    expect(plan.g10BonusLines[0].expectedGenetonsTotal).toBe(0);
    expect(plan.g10BonusLines[0].bonusResourcesPercent).toBe(50);
  });

  it('never sends non-G10 out-of-loop mounts (G2-G9 Achievements herd) to extraction', () => {
    const stock: SpeciesStock = {
      emeraude: stockEntry(2, 2, 0, 0, 0, 0),
      prune: stockEntry(2, 2, 0, 0, 0, 0),
      amande: stockEntry(4, 4, 0, 0, 0, 0), // chosen neutral G1
      doree: stockEntry(1, 1, 1, 1, 3, 2), // other G1 out of loop
      rousse: stockEntry(0, 0, 2, 2, 4, 4), // other G1 out of loop
      ebene: stockEntry(1, 1, 1, 1, 3, 3), // G3
      pourpre: stockEntry(0, 2, 1, 0, 5, 5), // G5
      ivoire: stockEntry(1, 0, 0, 1, 4, 4), // G7
      ebene_pourpre: stockEntry(0, 0, 0, 0, 6, 6), // G6
      emeraude_prune: stockEntry(0, 0, 1, 1, 2, 1), // G10 -> MUST be extracted
    };

    const plan = buildGenetonPlan('dragodinde', stock, {}, BASE_SETTINGS);

    // Only G10 (and surplus sterile neutral G1 if any) may appear in extractions
    for (const ext of plan.extractions) {
      const node = SPECIES_REGISTRY.dragodinde.byId[ext.nodeId];
      const isG10 = node?.generation === 10;
      const isNeutralG1Sterile =
        ext.nodeId === plan.neutralG1Id && ext.status === 'sterile' && ext.generation === 1;
      expect(isG10 || isNeutralG1Sterile).toBe(true);
    }

    // Specific check: none of doree, rousse, ebene, pourpre, ivoire, ebene_pourpre extracted
    const forbidden = new Set([
      'doree',
      'rousse',
      'ebene',
      'pourpre',
      'ivoire',
      'ebene_pourpre',
    ]);
    expect(plan.extractions.some((e) => forbidden.has(e.nodeId))).toBe(false);

    // And all of them are preserved as protectedOutOfLoop in heldForNextCycle
    for (const id of forbidden) {
      expect(
        plan.protectedOutOfLoop.some(
          (h) =>
            h.nodeId === id &&
            h.isProtectedOutOfLoop &&
            h.reason === 'Hors boucle Généton (conservée par défaut)'
        )
      ).toBe(true);
    }
    expect(
      plan.heldForNextCycle.some(
        (h) => h.nodeId === 'pourpre' && h.isProtectedOutOfLoop
      )
    ).toBe(true);
  });

  it('handles neutralG1Id selection with cross-G10 fallback and 502*p expectation across all species', () => {
    for (const species of ['dragodinde', 'muldo', 'volkorne'] as const) {
      const meta = SPECIES_REGISTRY[species];
      const g9s = meta.nodes.filter((n) => n.generation === 9);
      const g1s = meta.nodes.filter((n) => n.generation === 1);
      const [g9A, g9B] = [g9s[0].id, g9s[1].id];
      const preferredG1 = g1s[g1s.length - 1].id;

      const stock: SpeciesStock = {
        [g9A]: stockEntry(1, 1),
        [g9B]: stockEntry(1, 1),
        [g1s[0].id]: stockEntry(1, 0),
        [preferredG1]: stockEntry(4, 3, 2, 1), // highest fecond + fertile
      };

      const plan = buildGenetonPlan(species, stock, {}, {
        ...BASE_SETTINGS,
        genetonSeedFloor: 4,
        parentLevel: 60,
      });

      expect(plan.neutralG1Id).toBe(preferredG1);

      const hasCleanG1 = g1s.some(
        (g1) =>
          findCrossG10Id(species, g9A, g1.id) === null &&
          findCrossG10Id(species, g9B, g1.id) === null
      );

      if (hasCleanG1) {
        expect(plan.hasCrossG10Recipe).toBe(false);
        expect(findCrossG10Id(species, g9A, plan.neutralG1Id!)).toBeNull();
        expect(findCrossG10Id(species, g9B, plan.neutralG1Id!)).toBeNull();
      } else {
        // Real Dofus 3.7 data: every G1 forms a G10 bicolor with every G9
        expect(plan.hasCrossG10Recipe).toBe(true);
        const crossA = findCrossG10Id(species, g9A, preferredG1);
        const crossB = findCrossG10Id(species, g9B, preferredG1);
        expect(crossA).not.toBeNull();
        expect(crossB).not.toBeNull();
        expect(plan.crossG10IdByG9[g9A]).toBe(crossA);
        expect(plan.crossG10IdByG9[g9B]).toBe(crossB);

        // Duplication G9 x G1 uses genetonDuplicationLevel (default 1 -> 30.3% rate)
        const pDup = computeTargetGenRate(1, 1, false, false) / 100;
        expect(plan.duplicationG9Lines.length).toBeGreaterThan(0);
        for (const dupLine of plan.duplicationG9Lines) {
          const expectedCross = findCrossG10Id(species, dupLine.g9NodeId, preferredG1);
          expect(dupLine.crossG10Id).toBe(expectedCross);
          expect(dupLine.duplicationLevel).toBe(1);
          expect(dupLine.expectedGenetonsPerMating).toBeCloseTo(502 * pDup, 2);
          expect(dupLine.expectedG9PerMating).toBeCloseTo(pDup, 2);
          expect(dupLine.expectedCarrierPerMating).toBeCloseTo(1 - pDup, 2);
        }
      }
    }
  });

  it('respects genetonSeedFloor to protect seed stock before running G9xG9->G10 production', () => {
    const p = computeTargetGenRate(50, 50, false, false) / 100; // 0.45

    // Case 1: 2 of each G9 with seedFloor = 4 -> 0 production, prioritize duplication G9 x G1
    const smallStock: SpeciesStock = {
      emeraude: stockEntry(1, 1),
      prune: stockEntry(1, 1),
      amande: stockEntry(4, 4),
    };
    const smallPlan = buildGenetonPlan('dragodinde', smallStock, {}, {
      ...BASE_SETTINGS,
      parentLevel: 50,
      genetonSeedFloor: 4,
      genetonEnableDuplication: true,
    });

    expect(smallPlan.productionLines).toHaveLength(0);
    expect(smallPlan.summary.productionMatings).toBe(0);
    expect(smallPlan.summary.duplicationG9Matings).toBe(4);
    expect(smallPlan.loopStatus).toBe('bootstrapping');

    // Case 2: 6 of each G9 (3M/3F) with seedFloor = 4 -> 2 G9xG9->G10 matings (1000 * p each) + 4 left per G9 for duplication
    const largerStock: SpeciesStock = {
      emeraude: stockEntry(3, 3),
      prune: stockEntry(3, 3),
      amande: stockEntry(6, 6),
    };
    const largerPlan = buildGenetonPlan('dragodinde', largerStock, {}, {
      ...BASE_SETTINGS,
      parentLevel: 50,
      genetonSeedFloor: 4,
      genetonEnableDuplication: true,
    });

    expect(largerPlan.loopStatus).toBe('producing');
    expect(largerPlan.summary.productionMatings).toBe(2);
    expect(largerPlan.productionLines.reduce((s, l) => s + l.expectedGenetonsTotal, 0)).toBeCloseTo(
      2 * 1000 * p,
      2
    );
    for (const pl of largerPlan.productionLines) {
      expect(pl.expectedGenetonsPerMating).toBeCloseTo(1000 * p, 2);
      expect(pl.makina.type).toBe('none');
    }
    // Remaining 4 emeraude + 4 prune feed duplicationG9Lines
    expect(largerPlan.summary.duplicationG9Matings).toBe(8);
    expect(largerPlan.summary.highLevelWarning).toBe(false);
    expect(largerPlan.summary.equivalentPowerfulScrolls).toBe(
      Math.round((largerPlan.summary.expectedGenetonsTotal / POWERFUL_SCROLL_GENETON_COST) * 10) /
        10
    );
    expect(largerPlan.summary.equivalentSmallScrolls).toBe(
      Math.round((largerPlan.summary.expectedGenetonsTotal / SMALL_SCROLL_GENETON_COST) * 10) / 10
    );

    // Case 3: highLevelWarning triggers above level 100
    const highLvlPlan = buildGenetonPlan('dragodinde', largerStock, {}, {
      ...BASE_SETTINGS,
      parentLevel: 120,
    });
    expect(highLvlPlan.summary.highLevelWarning).toBe(true);

    // Case 4: genetonEnableDuplication = false spends all G9 pairs in production without duplication
    const noDupPlan = buildGenetonPlan('dragodinde', smallStock, {}, {
      ...BASE_SETTINGS,
      genetonEnableDuplication: false,
    });
    expect(noDupPlan.summary.productionMatings).toBe(2);
    expect(noDupPlan.duplicationG9Lines).toHaveLength(0);
    expect(noDupPlan.duplicationCarrierLines).toHaveLength(0);
    expect(noDupPlan.captureSuggestions).toHaveLength(0);
  });

  it('reports loopStatus diagnostics (single_g9, no_g9 with G8 fallback) and exact G1 capture needs', () => {
    // single_g9: no Animakina on G9 x G1 when cross G10 recipe exists
    const singleStock: SpeciesStock = {
      emeraude: stockEntry(2, 0, 1, 0), // only M
      amande: stockEntry(0, 1), // only 1 F ready -> missing 1 F now + 1 F pipeline
    };
    const singlePlan = buildGenetonPlan('dragodinde', singleStock, {}, BASE_SETTINGS);
    expect(singlePlan.loopStatus).toBe('single_g9');
    expect(singlePlan.missingG9Ids).toEqual(['prune']);
    expect(singlePlan.duplicationG9Lines[0]?.makina.type).toBe('none');

    const capF = singlePlan.captureSuggestions.find(
      (c) => c.nodeId === 'amande' && c.sex === 'F'
    );
    expect(capF).toBeDefined();
    expect(capF?.immediateCount).toBe(1);
    expect(capF?.relayCount).toBe(1);
    expect(capF?.recommendedCount).toBe(2);

    // no_g9 with available G8 -> G9 fallback (480 * p)
    const g8Stock: SpeciesStock = {
      ivoire_pourpre: stockEntry(1, 0),
      ivoire_turquoise: stockEntry(0, 1),
    };
    const g8Plan = buildGenetonPlan('dragodinde', g8Stock, {}, {
      ...BASE_SETTINGS,
      parentLevel: 50,
    });
    const p = computeTargetGenRate(50, 50, false, false) / 100;
    expect(g8Plan.loopStatus).toBe('no_g9');
    expect(g8Plan.g8FallbackLines).toHaveLength(1);
    expect(g8Plan.g8FallbackLines[0].targetG9Id).toBe('emeraude');
    expect(g8Plan.g8FallbackLines[0].expectedGenetonsPerMating).toBeCloseTo(480 * p, 2);
  });

  it('runs the full carrier lifecycle: G9xG1 (carrier/g9/g10), CarrierxG1 (g9/diluted), and Carrier cloning', () => {
    const baseState = hydratePersistedState({
      activeSpecies: 'dragodinde',
      stocks: {
        dragodinde: {
          emeraude: stockEntry(3, 0),
          amande: stockEntry(0, 5),
        },
        muldo: {},
        volkorne: {},
      },
      genetonCarriers: {
        dragodinde: {
          emeraude: stockEntry(2, 0, 0, 0, 2, 0),
        },
        muldo: {},
        volkorne: {},
      },
    });
    const atom0 = createInitialStoreAtom(baseState, []);

    // 1. G9 x G1 -> fail produces +1 carrier fertile in genetonCarriers
    const atom1 = applyMutationWithUndo(atom0, 'Dup G9 → porteuse', (draft) =>
      applyGenetonDuplicationG9ToDraft(
        draft,
        'dragodinde',
        'emeraude',
        'M',
        'amande',
        'carrier',
        'F'
      )
    );
    expect(atom1.present.stocks.dragodinde.emeraude.fecond.M).toBe(2);
    expect(atom1.present.stocks.dragodinde.emeraude.sterile.M).toBe(1);
    expect(atom1.present.stocks.dragodinde.amande.fecond.F).toBe(4);
    expect(atom1.present.stocks.dragodinde.amande.sterile.F).toBe(1);
    expect(atom1.present.genetonCarriers.dragodinde.emeraude.fertile.F).toBe(1);

    // 2. G9 x G1 -> success 'g9' produces +1 G9 fertile in stocks
    const atom2 = applyMutationWithUndo(atom1, 'Dup G9 → G9', (draft) =>
      applyGenetonDuplicationG9ToDraft(
        draft,
        'dragodinde',
        'emeraude',
        'M',
        'amande',
        'g9',
        'F'
      )
    );
    expect(atom2.present.stocks.dragodinde.emeraude.fertile.F).toBe(1);
    expect(atom2.present.stocks.dragodinde.emeraude.fecond.M).toBe(1);
    expect(atom2.present.stocks.dragodinde.amande.fecond.F).toBe(3);

    // 3. G9 x G1 -> 'g10' produces +1 crossG10Id (amande_emeraude) fertile, unlocks birth, +502 genetons
    const atom3 = applyMutationWithUndo(atom2, 'Dup G9 → G10', (draft) =>
      applyGenetonDuplicationG9ToDraft(
        draft,
        'dragodinde',
        'emeraude',
        'M',
        'amande',
        'g10',
        'F'
      )
    );
    expect(atom3.present.stocks.dragodinde.amande_emeraude.fertile.F).toBe(1);
    expect(atom3.present.achievements.dragodinde.births.amande_emeraude).toBe(true);
    expect(atom3.present.stats.dragodinde.totalEstimatedGenetons).toBe(502);
    expect(atom3.present.stocks.dragodinde.amande.fecond.F).toBe(2);

    // 4. Carrier x G1 -> 'diluted' goes strictly into stocks[amande].fertile, NOT genetonCarriers
    const atom4 = applyMutationWithUndo(atom3, 'Porteuse × G1 → diluée', (draft) =>
      applyGenetonDuplicationCarrierToDraft(
        draft,
        'dragodinde',
        'emeraude',
        'M',
        'amande',
        'diluted',
        'M'
      )
    );
    expect(atom4.present.genetonCarriers.dragodinde.emeraude.fecond.M).toBe(1);
    expect(atom4.present.genetonCarriers.dragodinde.emeraude.sterile.M).toBe(3);
    expect(atom4.present.genetonCarriers.dragodinde.emeraude.fertile.M).toBe(0);
    expect(atom4.present.stocks.dragodinde.amande.fertile.M).toBe(1);
    expect(atom4.present.stocks.dragodinde.amande.fecond.F).toBe(1);
    expect(atom4.present.stocks.dragodinde.amande.sterile.F).toBe(4);

    // 5. Carrier x G1 -> 'g9' produces +1 G9 fertile in stocks
    const atom5 = applyMutationWithUndo(atom4, 'Porteuse × G1 → G9', (draft) =>
      applyGenetonDuplicationCarrierToDraft(
        draft,
        'dragodinde',
        'emeraude',
        'M',
        'amande',
        'g9',
        'M'
      )
    );
    expect(atom5.present.genetonCarriers.dragodinde.emeraude.fecond.M).toBe(0);
    expect(atom5.present.genetonCarriers.dragodinde.emeraude.sterile.M).toBe(4);
    expect(atom5.present.stocks.dragodinde.emeraude.fertile.M).toBe(1);
    expect(atom5.present.stocks.dragodinde.amande.fecond.F).toBe(0);

    // 6. Carrier clone: 2 sterile carriers -> 1 fertile carrier (never mixes with pure G1)
    const atom6 = applyMutationWithUndo(atom5, 'Clonage porteuse', (draft) =>
      applyGenetonCarrierCloneToDraft(draft, 'dragodinde', 'emeraude', 'M')
    );
    expect(atom6.present.genetonCarriers.dragodinde.emeraude.sterile.M).toBe(2);
    expect(atom6.present.genetonCarriers.dragodinde.emeraude.fertile.M).toBe(1);
    expect(atom6.present.stats.dragodinde.totalClones).toBe(1);
    // Pure G1 amande sterile untouched by carrier clone
    expect(atom6.present.stocks.dragodinde.amande.sterile.F).toBe(5);
  });

  it('hydrates genetonCarriers defensively, supports Ctrl+Z and actionLog, and isolates demo mode', () => {
    // Reject non-G9 keys and sanitize invalid numbers
    expect(
      sanitizeGenetonCarriers('dragodinde', {
        amande: stockEntry(2, 2), // G1 -> rejected
        amande_doree: stockEntry(1, 1), // G2 -> rejected
        unknown_id: stockEntry(3, 3), // unknown -> rejected
        emeraude: {
          fecond: { M: -4, F: 2.6 },
          fertile: null,
          sterile: { M: Number.NaN, F: 5 },
        },
      })
    ).toEqual({
      emeraude: {
        fecond: { M: 0, F: 3 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 5 },
      },
    });

    const hydrated = hydratePersistedState({
      settings: {
        dragodinde: {
          parentLevel: 60,
          enclosureCount: 6,
          targetNodeId: null,
          targetGeneration: null,
          salvageOddSterile5050: false,
          plannerMode: 'geneton',
          genetonTargetG10Id: 'amande', // not G10 -> reset to null
          genetonSeedFloor: 99, // clamped to 20
          genetonEnableDuplication: false,
        },
      } as never,
      genetonCarriers: {
        dragodinde: {
          doree: stockEntry(5, 5), // non-G9 -> dropped
          prune: stockEntry(1, 2, 0, 1, 2, 0),
        },
        muldo: [] as never,
        volkorne: null as never,
      },
    });

    expect(hydrated.settings.dragodinde.plannerMode).toBe('geneton');
    expect(hydrated.settings.dragodinde.genetonTargetG10Id).toBeNull();
    expect(hydrated.settings.dragodinde.genetonSeedFloor).toBe(20);
    expect(hydrated.settings.dragodinde.genetonEnableDuplication).toBe(false);
    expect(hydrated.genetonCarriers.dragodinde.doree).toBeUndefined();
    expect(hydrated.genetonCarriers.dragodinde.prune).toEqual(stockEntry(1, 2, 0, 1, 2, 0));
    expect(hydrated.genetonCarriers.muldo).toEqual({});
    expect(hydrated.genetonCarriers.volkorne).toEqual({});

    // Edit carrier + verify actionLog delta + undo (Ctrl+Z)
    const atom0 = createInitialStoreAtom(hydrated, []);
    const atom1 = applyMutationWithUndo(
      atom0,
      'Ajout porteuse',
      (draft) =>
        applyGenetonCarrierEdit(draft, 'dragodinde', 'emeraude', 'fertile', 'M', {
          mode: 'delta',
          delta: 3,
        }),
      { logKind: 'manual' }
    );
    expect(atom1.present.genetonCarriers.dragodinde.emeraude.fertile.M).toBe(3);
    expect(atom1.actionLog).toHaveLength(1);
    expect(atom1.actionLog[0].deltas.some((d) => d.isCarrier && d.delta === 3)).toBe(true);

    // Reject edit on non-G9 carrier key
    const atomNoOp = applyMutationWithUndo(atom1, 'Invalide', (draft) =>
      applyGenetonCarrierEdit(draft, 'dragodinde', 'amande', 'fertile', 'M', {
        mode: 'set',
        value: 5,
      })
    );
    expect(atomNoOp).toBe(atom1);

    // Ctrl+Z cleanly restores genetonCarriers and logs undo
    const undone = applyUndoTransition(atom1);
    expect(undone.present.genetonCarriers.dragodinde.emeraude).toBeUndefined();
    expect(undone.actionLog).toHaveLength(2);
    expect(undone.actionLog[1].kind).toBe('undo');

    // Demo mode isolation: backup import with genetonCarriers clears demo undo & never logs demo carrier edits
    const demoAtom = createInitialStoreAtom(createDemoBreedingState(), []);
    const demoMutated = applyMutationWithUndo(demoAtom, 'Demo carrier', (draft) =>
      applyGenetonCarrierEdit(draft, 'muldo', 'ambre', 'fecond', 'M', {
        mode: 'set',
        value: 2,
      })
    );
    expect(demoMutated.actionLog).toHaveLength(0);

    const backup = JSON.stringify({
      activeSpecies: 'dragodinde',
      stocks: { dragodinde: { emeraude: stockEntry(2, 2) } },
      genetonCarriers: { dragodinde: { emeraude: stockEntry(1, 0) } },
    });
    const imported = applyFullBackupImportToAtom(demoMutated, backup);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.clearedDemoUndo).toBe(true);
    expect(imported.next.present.genetonCarriers.muldo).toEqual({});
    expect(imported.next.present.genetonCarriers.dragodinde.emeraude.fecond.M).toBe(1);
    expect(applyUndoTransition(imported.next)).toBe(imported.next);
  });

  it('supports promoteGenetonCarrier, promoteAllGenetonCarriers, and recordGenetonMating atomically with Ctrl+Z and sessionLines isolation', () => {
    const sentinelSessionLines = [
      {
        id: 'sentinel_line',
        maleId: 'amande',
        femaleId: 'doree',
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
          type: 'none' as const,
          minMakinaGen: 7,
          effectiveRate: 45,
          baseRate: 45,
          reason: '',
          optimalLevelFor100: 167,
        },
        expectedGenetonsPerSuccess: 4,
      },
    ];

    const state0 = hydratePersistedState({
      activeSpecies: 'dragodinde',
      stocks: {
        dragodinde: {
          emeraude: stockEntry(2, 1),
          prune: stockEntry(1, 2),
          ivoire_pourpre: stockEntry(1, 0),
          ivoire_turquoise: stockEntry(0, 1),
        },
        muldo: {},
        volkorne: {},
      },
      genetonCarriers: {
        dragodinde: {
          emeraude: stockEntry(0, 0, 2, 1),
          prune: stockEntry(0, 0, 1, 2),
        },
        muldo: {},
        volkorne: {},
      },
      sessionLines: {
        dragodinde: sentinelSessionLines,
        muldo: null,
        volkorne: null,
      },
    });
    const atom0 = createInitialStoreAtom(state0, []);

    // 1. promoteGenetonCarrier moves exact count from fertile -> fecond (undoable + logged)
    const atom1 = applyMutationWithUndo(
      atom0,
      'Promote carrier',
      (draft) => applyPromoteGenetonCarrierToDraft(draft, 'dragodinde', 'emeraude', 'M', 1),
      { logKind: 'promote' }
    );
    expect(atom1.present.genetonCarriers.dragodinde.emeraude.fertile.M).toBe(1);
    expect(atom1.present.genetonCarriers.dragodinde.emeraude.fecond.M).toBe(1);
    expect(atom1.actionLog).toHaveLength(1);
    expect(atom1.actionLog[0].kind).toBe('promote');
    expect(atom1.actionLog[0].deltas.some((d) => d.isCarrier)).toBe(true);

    // No-op when non-G9 or empty fertile
    const atomNoOp = applyMutationWithUndo(atom1, 'Promote invalid', (draft) =>
      applyPromoteGenetonCarrierToDraft(draft, 'dragodinde', 'amande', 'M', 1)
    );
    expect(atomNoOp).toBe(atom1);

    // 2. promoteAllGenetonCarriers promotes remaining fertile carriers of allowed G9 IDs
    const atom2 = applyMutationWithUndo(
      atom1,
      'Promote all carriers',
      (draft) =>
        applyPromoteAllGenetonCarriersToDraft(draft, 'dragodinde', ['emeraude', 'prune']) > 0,
      { logKind: 'promote' }
    );
    expect(atom2.present.genetonCarriers.dragodinde.emeraude.fertile).toEqual({ M: 0, F: 0 });
    expect(atom2.present.genetonCarriers.dragodinde.emeraude.fecond).toEqual({ M: 2, F: 1 });
    expect(atom2.present.genetonCarriers.dragodinde.prune.fertile).toEqual({ M: 0, F: 0 });
    expect(atom2.present.genetonCarriers.dragodinde.prune.fecond).toEqual({ M: 1, F: 2 });

    // 3. recordGenetonMating G9 x G9 -> G10 (+1000 genetons, unlocks birth, leaves sessionLines intact)
    const atom3 = applyMutationWithUndo(
      atom2,
      'G9xG9 -> G10',
      (draft) =>
        applyGenetonMatingToDraft(draft, 'dragodinde', 'emeraude', 'prune', 'emeraude_prune', 'F'),
      { logKind: 'mating' }
    );
    expect(atom3.present.stocks.dragodinde.emeraude.fecond.M).toBe(1);
    expect(atom3.present.stocks.dragodinde.emeraude.sterile.M).toBe(1);
    expect(atom3.present.stocks.dragodinde.prune.fecond.F).toBe(1);
    expect(atom3.present.stocks.dragodinde.prune.sterile.F).toBe(1);
    expect(atom3.present.stocks.dragodinde.emeraude_prune.fertile.F).toBe(1);
    expect(atom3.present.stocks.dragodinde.emeraude_prune.sexEstimated?.fertile).toBeFalsy();
    expect(atom3.present.achievements.dragodinde.births.emeraude_prune).toBe(true);
    expect(atom3.present.stats.dragodinde.totalEstimatedGenetons).toBe(1000);
    expect(atom3.present.sessionLines.dragodinde).toEqual(sentinelSessionLines);

    // 4. recordGenetonMating G9 x G9 -> G9 failure without explicit sex (+0 genetons, sexEstimated = true)
    const atom4 = applyMutationWithUndo(
      atom3,
      'G9xG9 -> fail G9',
      (draft) => applyGenetonMatingToDraft(draft, 'dragodinde', 'emeraude', 'prune', 'emeraude'),
      { logKind: 'mating' }
    );
    expect(atom4.present.stocks.dragodinde.emeraude.fertile.M).toBe(1);
    expect(atom4.present.stocks.dragodinde.emeraude.sexEstimated?.fertile).toBe(true);
    expect(atom4.present.stats.dragodinde.totalEstimatedGenetons).toBe(1000);
    expect(atom4.present.sessionLines.dragodinde).toEqual(sentinelSessionLines);

    // 5. recordGenetonMating G8 x G8 -> G9 (+480 genetons)
    const atom5 = applyMutationWithUndo(
      atom4,
      'G8xG8 -> G9',
      (draft) =>
        applyGenetonMatingToDraft(
          draft,
          'dragodinde',
          'ivoire_pourpre',
          'ivoire_turquoise',
          'emeraude',
          'F'
        ),
      { logKind: 'mating' }
    );
    expect(atom5.present.stats.dragodinde.totalEstimatedGenetons).toBe(1480);
    expect(atom5.present.achievements.dragodinde.births.emeraude).toBe(true);

    // Ctrl+Z restores previous state cleanly
    const undone = applyUndoTransition(atom5);
    expect(undone.present.stats.dragodinde.totalEstimatedGenetons).toBe(1000);
    expect(undone.present.stocks.dragodinde.ivoire_pourpre.fecond.M).toBe(1);
    expect(undone.present.stocks.dragodinde.ivoire_turquoise.fecond.F).toBe(1);
  });

  it('clones neutralG1Id steriles up to max(2 * need, 4) buffer and separates extractions (>0 res) from releaseItems (0 res)', () => {
    // 2 emeraude F + 1 carrier prune F -> totalDuplicationNeed = 3 -> bufferTarget(M) = max(2*3, 4) = 6
    // amande has 0 fecond M, 1 fertile M -> clonesNeeded(M) = 5 -> with 13 sterile M:
    //   5 pairs cloned (10 sterile), remaining 3 sterile -> goes strictly to releaseItems (NOT extractions!)
    // amande F: totalDuplicationNeed = 0 -> bufferTarget(F) = 4, active F = 0 -> clonesNeeded(F) = 4
    //   with 10 sterile F: 4 pairs cloned (8 sterile), 2 sterile -> releaseItems
    // G10 emeraude_prune has 1 sterile M -> goes strictly to extractions (+10 resources)
    const stock: SpeciesStock = {
      emeraude: stockEntry(0, 2),
      amande: stockEntry(0, 0, 1, 0, 13, 10),
      emeraude_prune: stockEntry(0, 0, 0, 0, 1, 0),
    };
    const carriers: GenetonCarriersStock = {
      prune: stockEntry(0, 1),
    };

    const plan = buildGenetonPlan('dragodinde', stock, carriers, {
      ...BASE_SETTINGS,
      genetonTargetG10Id: 'emeraude_prune',
      genetonEnableDuplication: true,
    });

    expect(plan.neutralG1Id).toBe('amande');
    const g1CloneM = plan.cloningPairs.find(
      (p) => p.nodeId === 'amande' && p.generation === 1 && p.sex === 'M'
    );
    expect(g1CloneM?.repeatCount).toBe(5);
    expect(g1CloneM?.priority).toBe(3);

    const g1CloneF = plan.cloningPairs.find(
      (p) => p.nodeId === 'amande' && p.generation === 1 && p.sex === 'F'
    );
    expect(g1CloneF?.repeatCount).toBe(4);

    // Strictly separated: extractions only holds G10 (> 0 resources); G1 surplus goes to releaseItems (0 resource)
    expect(plan.extractions.every((e) => e.expectedResources > 0)).toBe(true);
    expect(plan.extractions.find((e) => e.nodeId === 'amande')).toBeUndefined();
    expect(plan.extractions.find((e) => e.nodeId === 'emeraude_prune')?.count).toBe(1);

    expect(plan.releaseItems.every((r) => r.expectedResources === 0)).toBe(true);
    expect(
      plan.releaseItems.find((r) => r.nodeId === 'amande' && r.sex === 'M')?.count
    ).toBe(3);
    expect(
      plan.releaseItems.find((r) => r.nodeId === 'amande' && r.sex === 'F')?.count
    ).toBe(2);

    // Odd sterile below buffer stays in heldForNextCycle (not released)
    const oddPlan = buildGenetonPlan(
      'dragodinde',
      {
        emeraude: stockEntry(0, 2),
        amande: stockEntry(0, 0, 0, 0, 3, 0),
      },
      {},
      {
        ...BASE_SETTINGS,
        genetonTargetG10Id: 'emeraude_prune',
        genetonEnableDuplication: true,
      }
    );
    expect(
      oddPlan.cloningPairs.find((p) => p.nodeId === 'amande' && p.sex === 'M')?.repeatCount
    ).toBe(1);
    expect(
      oddPlan.heldForNextCycle.find(
        (h) =>
          h.nodeId === 'amande' &&
          h.status === 'sterile' &&
          h.sex === 'M' &&
          !h.isProtectedOutOfLoop
      )?.count
    ).toBe(1);
    expect(oddPlan.releaseItems).toEqual([]);
    expect(oddPlan.extractions).toEqual([]);
  });

  it('deducts fecond + fertile + floor(sterile/2) from neutralG1Id captureSuggestions immediately', () => {
    const carriers: GenetonCarriersStock = {
      emeraude: stockEntry(2, 2), // 2M + 2F fecond carriers -> demand 2M + 2F neutral G1
    };

    // 1. 0 G1 owned -> suggests +2M and +2F
    const plan0 = buildGenetonPlan('dragodinde', {}, carriers, {
      ...BASE_SETTINGS,
      genetonTargetG10Id: 'emeraude_prune',
      genetonEnableDuplication: true,
    });
    expect(plan0.neutralG1Id).toBe('amande');
    expect(
      plan0.captureSuggestions.find((c) => c.nodeId === 'amande' && c.sex === 'M')
        ?.immediateCount
    ).toBe(2);
    expect(
      plan0.captureSuggestions.find((c) => c.nodeId === 'amande' && c.sex === 'F')
        ?.immediateCount
    ).toBe(2);

    // 2. +1 Enclos (fertile M += 1) -> M drops to +1, F remains +2
    const plan1 = buildGenetonPlan(
      'dragodinde',
      { amande: stockEntry(0, 0, 1, 0) },
      carriers,
      {
        ...BASE_SETTINGS,
        genetonTargetG10Id: 'emeraude_prune',
        genetonEnableDuplication: true,
      }
    );
    expect(
      plan1.captureSuggestions.find((c) => c.nodeId === 'amande' && c.sex === 'M')
        ?.immediateCount
    ).toBe(1);
    expect(
      plan1.captureSuggestions.find((c) => c.nodeId === 'amande' && c.sex === 'F')
        ?.immediateCount
    ).toBe(2);

    // 3. 2M + 2F in fertile -> captureSuggestions becomes empty
    const plan2 = buildGenetonPlan(
      'dragodinde',
      { amande: stockEntry(0, 0, 2, 2) },
      carriers,
      {
        ...BASE_SETTINGS,
        genetonTargetG10Id: 'emeraude_prune',
        genetonEnableDuplication: true,
      }
    );
    expect(plan2.captureSuggestions).toEqual([]);

    // 4. 4M sterile (= 2 clones) + 2F fertile -> captureSuggestions also becomes empty
    const plan3 = buildGenetonPlan(
      'dragodinde',
      { amande: stockEntry(0, 0, 0, 2, 4, 0) },
      carriers,
      {
        ...BASE_SETTINGS,
        genetonTargetG10Id: 'emeraude_prune',
        genetonEnableDuplication: true,
      }
    );
    expect(plan3.captureSuggestions).toEqual([]);
  });

  it('distinguishes bootstrapping vs producing, suppresses Animakina without G9 pair deadlock, marks carriers as heredity rolls, and honors genetonDuplicationG1Id', () => {
    // 1. 2 Emeraude F + 2 Prune M under Plancher / G9 = 4 -> bootstrapping + ZERO Animakina symmetrically
    const bootstrapStock: SpeciesStock = {
      emeraude: stockEntry(0, 2),
      prune: stockEntry(2, 0),
      amande: stockEntry(4, 4),
      doree: stockEntry(1, 1),
    };
    const bootstrapCarriers: GenetonCarriersStock = {
      emeraude: stockEntry(1, 0),
    };

    const bootPlan = buildGenetonPlan('dragodinde', bootstrapStock, bootstrapCarriers, {
      ...BASE_SETTINGS,
      genetonTargetG10Id: 'emeraude_prune',
      genetonSeedFloor: 4,
      genetonEnableDuplication: true,
    });

    expect(bootPlan.loopStatus).toBe('bootstrapping');
    expect(bootPlan.g9ActiveCounts).toEqual({ emeraude: 2, prune: 2 });
    expect(bootPlan.productionLines).toHaveLength(0);
    expect(bootPlan.duplicationG9Lines.length).toBeGreaterThan(0);
    // Symmetric zero Animakina on both Emeraude F and Prune M (they form valid cross pairs together!)
    for (const line of bootPlan.duplicationG9Lines) {
      expect(line.makina.type).toBe('none');
    }

    // 2. Carrier duplication line is strictly marked as genetic heredity roll (no p(L) rate)
    expect(bootPlan.duplicationCarrierLines).toHaveLength(1);
    expect(bootPlan.duplicationCarrierLines[0].isGeneticHeredityRoll).toBe(true);
    expect(bootPlan.duplicationCarrierLines[0].probabilityModel).toBe('genetic_heredity');
    expect(bootPlan.duplicationCarrierLines[0].targetRatePercent).toBeNull();

    // 3. Above Plancher / G9 -> producing
    const prodPlan = buildGenetonPlan(
      'dragodinde',
      {
        emeraude: stockEntry(0, 5),
        prune: stockEntry(5, 0),
        amande: stockEntry(4, 4),
      },
      {},
      {
        ...BASE_SETTINGS,
        genetonTargetG10Id: 'emeraude_prune',
        genetonSeedFloor: 4,
      }
    );
    expect(prodPlan.loopStatus).toBe('producing');
    expect(prodPlan.summary.productionMatings).toBe(1);

    // 4. Explicit genetonDuplicationG1Id locks the G1 color even when another G1 has more stock
    const lockedG1Plan = buildGenetonPlan('dragodinde', bootstrapStock, {}, {
      ...BASE_SETTINGS,
      genetonTargetG10Id: 'emeraude_prune',
      genetonDuplicationG1Id: 'doree',
    });
    expect(lockedG1Plan.neutralG1Id).toBe('doree');
    expect(lockedG1Plan.duplicationG9Lines.every((l) => l.g1NodeId === 'doree')).toBe(true);

    // 5. Hydration sanitizes invalid genetonDuplicationG1Id (rejects non-G1) and preserves valid G1
    const hydrated = hydratePersistedState({
      settings: {
        dragodinde: { ...BASE_SETTINGS, genetonDuplicationG1Id: 'emeraude' }, // G9 -> rejected
        muldo: { ...BASE_SETTINGS, genetonDuplicationG1Id: 'dore' }, // G1 -> kept
      } as never,
    });
    expect(hydrated.settings.dragodinde.genetonDuplicationG1Id).toBeNull();
    expect(hydrated.settings.muldo.genetonDuplicationG1Id).toBe('dore');

    // 6. True mono-sex deadlock between BOTH G9s triggers symmetric Animakina on G8 -> G9 fallback
    const deadlockPlan = buildGenetonPlan(
      'dragodinde',
      {
        emeraude: stockEntry(2, 0), // only M
        prune: stockEntry(2, 0), // only M -> 0 cross pairs possible!
        ivoire_pourpre: stockEntry(1, 0),
        ivoire_turquoise: stockEntry(0, 1),
        orchidee_turquoise: stockEntry(1, 0),
      },
      {},
      {
        ...BASE_SETTINGS,
        genetonTargetG10Id: 'emeraude_prune',
      }
    );
    expect(deadlockPlan.g8FallbackLines.length).toBeGreaterThan(0);
    for (const g8Line of deadlockPlan.g8FallbackLines) {
      expect(g8Line.makina.type).toBe('animakina_F');
    }
  });

  it('uses genetonDuplicationLevel for G9xG1, forms 50/50 mixed clones, and executes guaranteed clones atomically with Ctrl+Z', () => {
    const pProd = computeTargetGenRate(60, 60, false, false) / 100; // 48%
    const pDup = computeTargetGenRate(1, 1, false, false) / 100; // 30.3%

    const stock: SpeciesStock = {
      emeraude: stockEntry(3, 2, 0, 0, 3, 1), // 1 guaranteed M pair + 1 mixed M+F (50/50)
      prune: stockEntry(3, 2, 0, 0, 2, 0), // 1 guaranteed M pair
      amande: stockEntry(4, 4),
    };
    const carriers: GenetonCarriersStock = {
      emeraude: stockEntry(0, 0, 0, 0, 1, 1), // 1 mixed carrier M+F (50/50), 0 held!
      prune: stockEntry(0, 0, 0, 0, 2, 0), // 1 guaranteed carrier M pair
    };

    const plan = buildGenetonPlan('dragodinde', stock, carriers, {
      ...BASE_SETTINGS,
      parentLevel: 60,
      genetonSeedFloor: 4,
      genetonDuplicationLevel: 1,
      genetonTargetG10Id: 'emeraude_prune',
    });

    // 1. Production uses parentLevel (60 -> 48%), duplication uses genetonDuplicationLevel (1 -> 30.3%)
    expect(plan.productionLines.length).toBeGreaterThan(0);
    expect(plan.productionLines[0].expectedGenetonsPerMating).toBeCloseTo(1000 * pProd, 2);
    expect(plan.duplicationG9Lines.length).toBeGreaterThan(0);
    for (const dupLine of plan.duplicationG9Lines) {
      expect(dupLine.duplicationLevel).toBe(1);
      expect(dupLine.targetRatePercent).toBeCloseTo(pDup * 100, 2);
      expect(dupLine.expectedGenetonsPerMating).toBeCloseTo(502 * pDup, 2);
    }

    // 2. Mixed 50/50 cloning pairs formed for Emeraude (G9) & Emeraude carrier, nothing held!
    expect(
      plan.mixedCloningPairs.find((p) => p.nodeId === 'emeraude' && !p.isCarrier)
    ).toBeDefined();
    expect(
      plan.mixedCloningPairs.find((p) => p.nodeId === 'emeraude' && p.isCarrier)
    ).toBeDefined();
    expect(plan.heldForNextCycle.filter((h) => !h.isProtectedOutOfLoop)).toEqual([]);

    // 3. Hydration clamps genetonDuplicationLevel into 1..200 and defaults to 1
    const hydrated = hydratePersistedState({
      settings: {
        dragodinde: { ...BASE_SETTINGS, genetonDuplicationLevel: 999 },
        muldo: { ...BASE_SETTINGS, genetonDuplicationLevel: undefined },
      } as never,
    });
    expect(hydrated.settings.dragodinde.genetonDuplicationLevel).toBe(200);
    expect(hydrated.settings.muldo.genetonDuplicationLevel).toBe(1);

    // 4. executeAllGuaranteedGenetonClones clones ONLY 100% same-sex pairs in 1 undo entry
    const baseState = hydratePersistedState({
      activeSpecies: 'dragodinde',
      stocks: { dragodinde: stock, muldo: {}, volkorne: {} },
      genetonCarriers: { dragodinde: carriers, muldo: {}, volkorne: {} },
    });
    const atom0 = createInitialStoreAtom(baseState, []);
    const atomBulk = applyMutationWithUndo(
      atom0,
      'Clonage groupé',
      (draft) => applyExecuteAllGuaranteedGenetonClonesToDraft(draft, 'dragodinde', plan) > 0,
      { logKind: 'cloning' }
    );
    // Guaranteed pairs: emeraude G9 M (1), prune G9 M (1), prune carrier M (1) = 3 total clones
    expect(atomBulk.present.stats.dragodinde.totalClones).toBe(3);
    expect(atomBulk.present.stocks.dragodinde.emeraude.sterile).toEqual({ M: 1, F: 1 });
    expect(atomBulk.present.stocks.dragodinde.emeraude.fertile).toEqual({ M: 1, F: 0 });
    expect(atomBulk.present.stocks.dragodinde.prune.sterile).toEqual({ M: 0, F: 0 });
    expect(atomBulk.present.stocks.dragodinde.prune.fertile).toEqual({ M: 1, F: 0 });
    expect(atomBulk.present.genetonCarriers.dragodinde.prune.sterile).toEqual({ M: 0, F: 0 });
    expect(atomBulk.present.genetonCarriers.dragodinde.prune.fertile).toEqual({ M: 1, F: 0 });
    // Mixed carrier pair left untouched for manual M/F choice
    expect(atomBulk.present.genetonCarriers.dragodinde.emeraude.sterile).toEqual({ M: 1, F: 1 });

    // 5. recordGenetonCarrierCloneMixed resolves the 1M + 1F carrier pair into fertile F
    const atomMixed = applyMutationWithUndo(
      atomBulk,
      'Clonage mixte porteuse',
      (draft) => applyGenetonCarrierCloneMixedToDraft(draft, 'dragodinde', 'emeraude', 'F'),
      { logKind: 'cloning' }
    );
    expect(atomMixed.present.genetonCarriers.dragodinde.emeraude.sterile).toEqual({ M: 0, F: 0 });
    expect(atomMixed.present.genetonCarriers.dragodinde.emeraude.fertile).toEqual({ M: 0, F: 1 });
    expect(atomMixed.present.stats.dragodinde.totalClones).toBe(4);

    // 6. Ctrl+Z cleanly undoes mixed clone, then bulk clone
    const undoneMixed = applyUndoTransition(atomMixed);
    expect(undoneMixed.present.genetonCarriers.dragodinde.emeraude.sterile).toEqual({ M: 1, F: 1 });
    const undoneBulk = applyUndoTransition(undoneMixed);
    expect(undoneBulk.present.stats.dragodinde.totalClones).toBe(0);
    expect(undoneBulk.present.stocks.dragodinde.emeraude.sterile).toEqual({ M: 3, F: 1 });
    expect(undoneBulk.present.genetonCarriers.dragodinde.prune.sterile).toEqual({ M: 2, F: 0 });
  });
});
