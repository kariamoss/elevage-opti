import { describe, expect, it } from 'vitest';
import { SPECIES_REGISTRY } from '../data';
import {
  DEFAULT_SPECIES_MAKINA_POLICY,
  MatingAttemptDraft,
  applyMatingAttemptToDraft,
  detectAchievementCelebration,
} from '../store/useBreedingStore';
import { ensureVibrantOnDark } from '../components/common/ConfettiOverlay';
import { SpeciesAchievements } from '../types/breeding';

function makeEmptyAch(): SpeciesAchievements {
  return { captures: {}, births: {} };
}

function makeAllDoneAch(species: 'dragodinde' | 'muldo' | 'volkorne'): SpeciesAchievements {
  const ach = makeEmptyAch();
  for (const n of SPECIES_REGISTRY[species].nodes) {
    if (n.generation === 1) ach.captures[n.id] = true;
    else ach.births[n.id] = true;
  }
  return ach;
}

describe('Celebration detection', () => {
  it('returns null when no new achievement is unlocked or when unchecking', () => {
    const prev: SpeciesAchievements = {
      captures: { amande: true },
      births: { amande_doree: true },
    };
    const same: SpeciesAchievements = {
      captures: { amande: true },
      births: { amande_doree: true },
    };
    const unchecked: SpeciesAchievements = {
      captures: {},
      births: { amande_doree: true },
    };

    expect(detectAchievementCelebration('dragodinde', prev, same)).toBeNull();
    expect(detectAchievementCelebration('dragodinde', prev, unchecked)).toBeNull();
  });

  it('triggers small mount celebration on first G1 capture or first G2+ birth', () => {
    const prev = makeEmptyAch();
    const afterG1: SpeciesAchievements = {
      captures: { amande: true },
      births: {},
    };
    const resG1 = detectAchievementCelebration('dragodinde', prev, afterG1);
    expect(resG1).not.toBeNull();
    expect(resG1?.kind).toBe('mount');
    expect(resG1?.unlockedNodeIds).toEqual(['amande']);
    expect(resG1?.completedGenerations).toEqual([]);
    expect(resG1?.completedSpecies).toBe(false);

    const afterG2: SpeciesAchievements = {
      captures: { amande: true },
      births: { amande_doree: true },
    };
    const resG2 = detectAchievementCelebration('dragodinde', afterG1, afterG2);
    expect(resG2?.kind).toBe('mount');
    expect(resG2?.unlockedNodeIds).toEqual(['amande_doree']);
    expect(resG2?.completedGenerations).toEqual([]);
  });

  it('triggers big achievement celebration when the last mount of a generation is validated', () => {
    const g1Nodes = SPECIES_REGISTRY.dragodinde.nodes.filter((n) => n.generation === 1);
    expect(g1Nodes.length).toBe(3);

    const prev: SpeciesAchievements = {
      captures: {
        [g1Nodes[0].id]: true,
        [g1Nodes[1].id]: true,
      },
      births: {},
    };
    const next: SpeciesAchievements = {
      captures: {
        [g1Nodes[0].id]: true,
        [g1Nodes[1].id]: true,
        [g1Nodes[2].id]: true,
      },
      births: {},
    };

    const res = detectAchievementCelebration('dragodinde', prev, next);
    expect(res).not.toBeNull();
    expect(res?.kind).toBe('achievement');
    expect(res?.completedGenerations).toEqual([1]);
    expect(res?.completedSpecies).toBe(false);
    expect(res?.title).toContain('Succès G1 validé');
  });

  it('triggers species finale celebration with completedSpecies when all mounts of a species are validated', () => {
    const g10Node = SPECIES_REGISTRY.dragodinde.nodes.find((n) => n.generation === 10)!;
    const prev = makeAllDoneAch('dragodinde');
    delete prev.births[g10Node.id];
    const next = makeAllDoneAch('dragodinde');

    const res = detectAchievementCelebration('dragodinde', prev, next);
    expect(res).not.toBeNull();
    expect(res?.kind).toBe('species');
    expect(res?.completedGenerations).toEqual([10]);
    expect(res?.completedSpecies).toBe(true);
    expect(res?.title).toContain('Dragodindes');
  });

  it('unlocks birth achievement only on first birth during mating attempts (and not on repeat)', () => {
    const draft: MatingAttemptDraft = {
      stocks: {
        dragodinde: {
          amande: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
          doree: { fecond: { M: 0, F: 2 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
        },
        muldo: {},
        volkorne: {},
      },
      achievements: {
        dragodinde: makeEmptyAch(),
        muldo: makeEmptyAch(),
        volkorne: makeEmptyAch(),
      },
      settings: {
        dragodinde: {
          parentLevel: 40,
          enclosureCount: 6,
          targetNodeId: null,
          targetGeneration: 2,
          salvageOddSterile5050: false,
        },
        muldo: {
          parentLevel: 40,
          enclosureCount: 6,
          targetNodeId: null,
          targetGeneration: null,
          salvageOddSterile5050: false,
        },
        volkorne: {
          parentLevel: 40,
          enclosureCount: 6,
          targetNodeId: null,
          targetGeneration: null,
          salvageOddSterile5050: false,
        },
      },
      makinaPolicyBySpecies: {
        dragodinde: { ...DEFAULT_SPECIES_MAKINA_POLICY },
        muldo: { ...DEFAULT_SPECIES_MAKINA_POLICY },
        volkorne: { ...DEFAULT_SPECIES_MAKINA_POLICY },
      },
      almanaxBonusActive: false,
      autoReoptimizeMating: false,
      sessionLines: {
        dragodinde: [
          {
            id: 'line_1',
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
              type: 'none',
              minMakinaGen: 1,
              effectiveRate: 50,
              baseRate: 50,
              reason: '',
              optimalLevelFor100: 100,
            },
            expectedGenetonsPerSuccess: 0,
          },
        ],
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
    };

    const achBefore = JSON.parse(JSON.stringify(draft.achievements.dragodinde));
    applyMatingAttemptToDraft(draft, 'dragodinde', 'line_1', 'target_M');
    const firstEvent = detectAchievementCelebration(
      'dragodinde',
      achBefore,
      draft.achievements.dragodinde
    );
    expect(firstEvent?.kind).toBe('mount');
    expect(firstEvent?.unlockedNodeIds).toEqual(['amande_doree']);

    const achAfterFirst = JSON.parse(JSON.stringify(draft.achievements.dragodinde));
    applyMatingAttemptToDraft(draft, 'dragodinde', 'line_1', 'target_F');
    const secondEvent = detectAchievementCelebration(
      'dragodinde',
      achAfterFirst,
      draft.achievements.dragodinde
    );
    expect(secondEvent).toBeNull();
  });

  it('unlocks birth achievement on first G2+ fallback baby born during a failed attempt', () => {
    const draft: MatingAttemptDraft = {
      stocks: {
        dragodinde: {
          amande_doree: { fecond: { M: 1, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
          doree_rousse: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
        },
        muldo: {},
        volkorne: {},
      },
      achievements: {
        dragodinde: makeEmptyAch(),
        muldo: makeEmptyAch(),
        volkorne: makeEmptyAch(),
      },
      settings: {
        dragodinde: {
          parentLevel: 40,
          enclosureCount: 6,
          targetNodeId: null,
          targetGeneration: 3,
          salvageOddSterile5050: false,
        },
        muldo: {
          parentLevel: 40,
          enclosureCount: 6,
          targetNodeId: null,
          targetGeneration: null,
          salvageOddSterile5050: false,
        },
        volkorne: {
          parentLevel: 40,
          enclosureCount: 6,
          targetNodeId: null,
          targetGeneration: null,
          salvageOddSterile5050: false,
        },
      },
      makinaPolicyBySpecies: {
        dragodinde: { ...DEFAULT_SPECIES_MAKINA_POLICY },
        muldo: { ...DEFAULT_SPECIES_MAKINA_POLICY },
        volkorne: { ...DEFAULT_SPECIES_MAKINA_POLICY },
      },
      almanaxBonusActive: false,
      autoReoptimizeMating: false,
      sessionLines: {
        dragodinde: [
          {
            id: 'line_ebene',
            maleId: 'amande_doree',
            femaleId: 'doree_rousse',
            targetId: 'ebene',
            targetGeneration: 3,
            plannedCount: 1,
            completedCount: 0,
            targetSuccessesM: 0,
            targetSuccessesF: 0,
            failuresCount: 0,
            isMissingAchievement: true,
            unlockedTargets: [],
            makina: {
              type: 'none',
              minMakinaGen: 1,
              effectiveRate: 50,
              baseRate: 50,
              reason: '',
              optimalLevelFor100: 100,
            },
            expectedGenetonsPerSuccess: 0,
          },
        ],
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
    };

    const achBefore = JSON.parse(JSON.stringify(draft.achievements.dragodinde));
    applyMatingAttemptToDraft(draft, 'dragodinde', 'line_ebene', 'fail', {
      fallbackBaby: { nodeId: 'amande_rousse', sex: 'M' },
    });
    const ev = detectAchievementCelebration(
      'dragodinde',
      achBefore,
      draft.achievements.dragodinde
    );
    expect(ev?.kind).toBe('mount');
    expect(ev?.unlockedNodeIds).toEqual(['amande_rousse']);
  });

  it('lifts very dark mount colors so confetti stays visible on the dark canvas', () => {
    const lifted = ensureVibrantOnDark('#1c1917');
    expect(lifted).not.toBe('#1c1917');
    expect(ensureVibrantOnDark('#f5b82e')).toBe('#f5b82e');
  });
});
