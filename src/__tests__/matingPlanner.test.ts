import { describe, expect, it } from 'vitest';
import {
  computeLevelFor100Percent,
  computeTargetGenRate,
  evaluateMakinaRecommendation,
} from '../engine/probabilities';
import { buildMatingPlan } from '../engine/matingPlanner';
import {
  mergeCaptureSessionSuggestions,
  stabilizeCaptureSuggestionsOrder,
} from '../utils/captureSuggestions';
import {
  applyCapturedG1ToDraft,
  applyCloneEstimatedSameColor,
  applyExtractionItemToDraft,
  applyMatingAttemptToDraft,
  applyUnifiedImportToDraft,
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

describe('Dofus 3.7 Probabilities & Makina Advisor', () => {
  it('computes exact target generation rates (42% at lvl 40, 90% at lvl 200, 100% at lvl 167 + Optimakina)', () => {
    expect(computeTargetGenRate(40, 40, false, false)).toBe(42);
    expect(computeTargetGenRate(200, 200, false, false)).toBe(90);
    expect(computeTargetGenRate(167, 167, true, false)).toBe(100);
    expect(computeLevelFor100Percent(true, false)).toBe(167);
  });

  it('never recommends Makinas by default on G2-G4 without sex block', () => {
    const rec = evaluateMakinaRecommendation({
      targetGen: 3,
      isOddMonocolorJump: true,
      isMissingAchievement: true,
      plannedAttemptsForTarget: 1,
      parentLevel: 40,
      policy: DEFAULT_POLICY,
      criticalMissingSexOnTarget: null,
    });
    expect(rec.type).toBe('none');
  });

  it('recommends Optimakina on scarce G5 odd jump and on G7+, but never Animakina on G10', () => {
    const g5Scarce = evaluateMakinaRecommendation({
      targetGen: 5,
      isOddMonocolorJump: true,
      isMissingAchievement: true,
      plannedAttemptsForTarget: 1,
      parentLevel: 40,
      policy: DEFAULT_POLICY,
      criticalMissingSexOnTarget: null,
    });
    expect(g5Scarce.type).toBe('optimakina');
    expect(g5Scarce.effectiveRate).toBe(62);

    const g10EvenWithSex = evaluateMakinaRecommendation({
      targetGen: 10,
      isOddMonocolorJump: false,
      isMissingAchievement: true,
      plannedAttemptsForTarget: 1,
      parentLevel: 150,
      policy: DEFAULT_POLICY,
      criticalMissingSexOnTarget: 'F',
    });
    expect(g10EvenWithSex.type).not.toBe('animakina_F');
  });

  it('recommends Animakina when an intermediate breeder has a strict sex block', () => {
    const rec = evaluateMakinaRecommendation({
      targetGen: 6,
      isOddMonocolorJump: false,
      isMissingAchievement: false,
      plannedAttemptsForTarget: 2,
      parentLevel: 100,
      policy: DEFAULT_POLICY,
      criticalMissingSexOnTarget: 'F',
    });
    expect(rec.type).toBe('animakina_F');
  });

  it('builds optimal mating lines from fecond stock and chooses stocked Muldo recipe', () => {
    const stock: SpeciesStock = {
      dore_pourpre: { fecond: { M: 2, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      dore_indigo: { fecond: { M: 0, F: 2 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };

    const plan = buildMatingPlan(
      'muldo',
      stock,
      { captures: {}, births: {} },
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );

    expect(plan.lines.length).toBeGreaterThan(0);
    const rouxLine = plan.lines.find((l) => l.targetId === 'roux');
    expect(rouxLine).toBeDefined();
    expect(rouxLine?.maleId).toBe('dore_pourpre');
    expect(rouxLine?.femaleId).toBe('dore_indigo');
    expect(rouxLine?.plannedCount).toBe(2);
  });

  it('prioritizes Level 1 immediate G1 captures for waiting G3 mounts and deducts pipeline stock', () => {
    const stock: SpeciesStock = {
      ebene: { fecond: { M: 0, F: 2 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      doree: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      rousse: { fecond: { M: 0, F: 0 }, fertile: { M: 1, F: 0 }, sterile: { M: 0, F: 0 } },
    };

    const plan = buildMatingPlan(
      'dragodinde',
      stock,
      { captures: {}, births: {} },
      { ...DEFAULT_SETTINGS, targetNodeId: 'amande_ebene' },
      DEFAULT_POLICY
    );

    const amandeM = plan.captureSuggestions.find(
      (c) => c.nodeId === 'amande' && c.sex === 'M'
    );
    expect(amandeM).toBeDefined();
    expect(amandeM?.urgency).toBe('immediate');
    expect(amandeM?.immediateCount).toBe(2);
    expect(amandeM?.impactLabel).toBe('Débloque G4 Amande-Ébène');
    expect(amandeM?.reason).toContain('2 G3 Ébène ♀ en attente');
  });

  it('avoids double counting between Level 1 waiting and Level 2a G2 pipeline shortage', () => {
    const stock: SpeciesStock = {
      doree: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 2 }, sterile: { M: 0, F: 0 } },
    };

    const plan = buildMatingPlan(
      'dragodinde',
      stock,
      { captures: {}, births: {} },
      { ...DEFAULT_SETTINGS, targetNodeId: 'amande_doree' },
      DEFAULT_POLICY
    );

    const amandeM = plan.captureSuggestions.find(
      (c) => c.nodeId === 'amande' && c.sex === 'M'
    );
    expect(amandeM).toBeDefined();
    // 1 waiting fecond doree F (Level 1 = 1) + 2 fertile doree F (Level 2a neededAttempts=ceil(1/0.42)=3, capacity with L1=1 -> shortfall=2)
    expect(amandeM?.urgency).toBe('immediate');
    expect(amandeM?.immediateCount).toBe(3);
  });

  it('detects Level 2b post-cloning extinction and keeps longterm immediateCount at 0', () => {
    const stock: SpeciesStock = {
      amande: { fecond: { M: 1, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      ebene: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 4 } },
    };

    const plan = buildMatingPlan(
      'dragodinde',
      stock,
      { captures: {}, births: {} },
      { ...DEFAULT_SETTINGS, targetNodeId: 'amande_ebene' },
      DEFAULT_POLICY
    );

    const amandeM = plan.captureSuggestions.find(
      (c) => c.nodeId === 'amande' && c.sex === 'M'
    );
    expect(amandeM).toBeDefined();
    expect(amandeM?.urgency).toBe('pipeline');
    expect(amandeM?.immediateCount).toBe(2);
    expect(amandeM?.reason).toBe('Stock épuisé après clonage');

    // Check urgency ordering & longterm invariant across a fresh species (no cap at 6)
    const freshPlan = buildMatingPlan(
      'dragodinde',
      {},
      { captures: {}, births: {} },
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    for (const cap of freshPlan.captureSuggestions) {
      if (cap.urgency === 'longterm') {
        expect(cap.immediateCount).toBe(0);
      }
      expect(cap.recommendedCount).toBeGreaterThanOrEqual(cap.immediateCount);
    }
  });

  it('combines Level 2a Pass 1 partner matching with Pass 2 balanced complement and formats G3 goal vs pivot reason', () => {
    // 2 sterile doree F (projected = 1, active = 0): Pass 1 matches 1 amande M, Pass 2 adds balanced complement
    const stock: SpeciesStock = {
      doree: { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 2 } },
    };

    const g3GoalPlan = buildMatingPlan(
      'dragodinde',
      stock,
      { captures: {}, births: {} },
      { ...DEFAULT_SETTINGS, targetNodeId: 'ebene' },
      DEFAULT_POLICY
    );
    const amandeGoal = g3GoalPlan.captureSuggestions.find(
      (c) => c.nodeId === 'amande' && c.sex === 'M'
    );
    expect(amandeGoal?.urgency).toBe('pipeline');
    expect(amandeGoal?.immediateCount).toBe(2);
    expect(amandeGoal?.reason).toContain('(succès G3)');

    // When G3 ebene birth is already achieved and we target G4 amande_ebene -> pivot reason!
    const pivotPlan = buildMatingPlan(
      'dragodinde',
      stock,
      { captures: {}, births: { ebene: true } },
      { ...DEFAULT_SETTINGS, targetNodeId: 'amande_ebene' },
      DEFAULT_POLICY
    );
    const amandePivot = pivotPlan.captureSuggestions.find(
      (c) => c.nodeId === 'amande' && c.sex === 'M'
    );
    expect(amandePivot?.urgency).toBe('pipeline');
    expect(amandePivot?.immediateCount).toBe(2);
    expect(amandePivot?.reason).toContain('(pivot G3 → G4+)');
  });

  it('allocates Level 2a to all unmatched candidates on a tie and deducts consumed partners across G2s', () => {
    // Both amande M (2 sterile -> proj 1) and doree M (2 sterile -> proj 1) create a tie on unmatched = 1 for amande F and doree F
    const tieStock: SpeciesStock = {
      amande: { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 2, F: 0 } },
      doree: { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 2, F: 0 } },
    };

    const tiePlan = buildMatingPlan(
      'dragodinde',
      tieStock,
      { captures: {}, births: {} },
      { ...DEFAULT_SETTINGS, targetNodeId: 'amande_doree' },
      DEFAULT_POLICY
    );

    const amandeF = tiePlan.captureSuggestions.find(
      (c) => c.nodeId === 'amande' && c.sex === 'F'
    );
    const doreeF = tiePlan.captureSuggestions.find(
      (c) => c.nodeId === 'doree' && c.sex === 'F'
    );
    // Pass 1 allocates +1 to both amande F and doree F; Pass 2 adds remaining=1 to dir1
    expect(amandeF?.urgency).toBe('pipeline');
    expect(doreeF?.urgency).toBe('pipeline');
    expect(amandeF?.immediateCount).toBeGreaterThanOrEqual(1);
    expect(doreeF?.immediateCount).toBeGreaterThanOrEqual(1);
    expect((amandeF?.immediateCount ?? 0) + (doreeF?.immediateCount ?? 0)).toBe(3);

    // When 1 projected doree F (2 steriles) is already consumed in Pass 1 by amande_doree, doree_rousse must not double-count it for rousse M
    const sharedStock: SpeciesStock = {
      doree: { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 2 } },
    };
    const sharedPlan = buildMatingPlan(
      'dragodinde',
      sharedStock,
      { captures: {}, births: {} },
      { ...DEFAULT_SETTINGS, targetNodeId: 'ebene' },
      DEFAULT_POLICY
    );
    const rousseM = sharedPlan.captureSuggestions.find(
      (c) => c.nodeId === 'rousse' && c.sex === 'M'
    );
    // doree_rousse sees 0 available doree F (consumed by amande_doree in Pass 1), so Pass 2 allocates balanced dir2 (2)
    expect(rousseM?.urgency).toBe('pipeline');
    expect(rousseM?.immediateCount).toBe(2);
  });

  it('gives scarcity priority bonus to unowned nodes in activePairPriorities', () => {
    // Both amande_doree (owned=0) and doree_rousse (owned=2) are G2, neither is goal,
    // wait: give both same target gen and compare activePairPriorities!
    // ebene needs amande_doree x doree_rousse; indigo needs amande_doree x amande_rousse.
    // Suppose ebene is already owned (2) and indigo is unowned (0): indigo pair must outrank ebene pair!
    const stock: SpeciesStock = {
      ebene: { fecond: { M: 1, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const plan = buildMatingPlan(
      'dragodinde',
      stock,
      { captures: {}, births: {} },
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    const indigoPrio = plan.demand.activePairPriorities['amande_doree|amande_rousse']?.priorityScore ?? 0;
    const ebenePrio = plan.demand.activePairPriorities['amande_doree|doree_rousse']?.priorityScore ?? 0;
    expect(indigoPrio).toBeGreaterThan(ebenePrio);
  });

  it('never recommends Animakina for Case 1 imbalance on G2/G3 targets', () => {
    const stock: SpeciesStock = {
      amande: { fecond: { M: 1, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      doree: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      // G2 amande_doree has 3 males and 0 females (Case 1 trigger if <G4 wasn't guarded!)
      amande_doree: { fecond: { M: 3, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };

    const plan = buildMatingPlan(
      'dragodinde',
      stock,
      { captures: {}, births: {} },
      DEFAULT_SETTINGS,
      DEFAULT_POLICY
    );
    const g2Line = plan.lines.find((l) => l.targetId === 'amande_doree');
    expect(g2Line).toBeDefined();
    expect(g2Line?.makina.type).toBe('none');
  });

  it('stabilizeCaptureSuggestionsOrder keeps capture cards pinned across clicks and restores on undo', () => {
    const stockBefore: SpeciesStock = {
      doree: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const planBefore = buildMatingPlan(
      'dragodinde',
      stockBefore,
      { captures: {}, births: {} },
      { ...DEFAULT_SETTINGS, targetNodeId: 'ebene' },
      DEFAULT_POLICY
    );
    const initial = stabilizeCaptureSuggestionsOrder(planBefore.captureSuggestions, undefined);
    const initialKeys = initial.orderedSuggestions.map((c) => `${c.nodeId}_${c.sex}`);
    expect(initialKeys[0]).toBe('amande_M');

    // Click "+1 Féconde" on amande_M -> immediate need disappears and engine re-ranks amande_M downward
    const stockAfter: SpeciesStock = {
      ...stockBefore,
      amande: { fecond: { M: 1, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const planAfter = buildMatingPlan(
      'dragodinde',
      stockAfter,
      { captures: {}, births: {} },
      { ...DEFAULT_SETTINGS, targetNodeId: 'ebene' },
      DEFAULT_POLICY
    );
    expect(`${planAfter.captureSuggestions[0].nodeId}_${planAfter.captureSuggestions[0].sex}`).not.toBe('amande_M');

    const stabilized = stabilizeCaptureSuggestionsOrder(
      planAfter.captureSuggestions,
      initial.nextAnchoredKeys
    );
    expect(stabilized.orderedSuggestions.map((c) => `${c.nodeId}_${c.sex}`)).toEqual(initialKeys);

    // If amande_M is completely satisfied and temporarily leaves the list, undo restores it to slot 0
    const withoutAmandeM = planAfter.captureSuggestions.filter(
      (c) => !(c.nodeId === 'amande' && c.sex === 'M')
    );
    const afterDone = stabilizeCaptureSuggestionsOrder(withoutAmandeM, stabilized.nextAnchoredKeys);
    expect(afterDone.orderedSuggestions.some((c) => c.nodeId === 'amande' && c.sex === 'M')).toBe(false);

    const afterUndo = stabilizeCaptureSuggestionsOrder(
      planBefore.captureSuggestions,
      afterDone.nextAnchoredKeys
    );
    expect(`${afterUndo.orderedSuggestions[0].nodeId}_${afterUndo.orderedSuggestions[0].sex}`).toBe('amande_M');
  });

  it('guarantees monotone decreasing immediateCount when capturing G1 mounts step by step', () => {
    const getImmediate = (stock: SpeciesStock, nodeId: string, sex: 'M' | 'F') =>
      buildMatingPlan(
        'muldo',
        stock,
        { captures: {}, births: {} },
        { ...DEFAULT_SETTINGS, targetNodeId: 'ebene_indigo' },
        DEFAULT_POLICY
      ).captureSuggestions.find((c) => c.nodeId === nodeId && c.sex === sex)?.immediateCount ?? 0;

    // Repeatedly capturing indigo M (fertile) must never increase indigo M's immediateCount
    const counts: number[] = [];
    for (let k = 0; k <= 5; k++) {
      counts.push(
        getImmediate(
          {
            indigo: { fecond: { M: 0, F: 0 }, fertile: { M: k, F: 0 }, sterile: { M: 0, F: 0 } },
          },
          'indigo',
          'M'
        )
      );
    }
    for (let i = 1; i < counts.length; i++) {
      expect(counts[i]).toBeLessThanOrEqual(counts[i - 1]);
    }
    expect(counts[counts.length - 1]).toBe(0);
  });

  it('freezes capture session targets on first capture, tracks progress, and resets on mating/cloning/purge/import', () => {
    const initialPlan = buildMatingPlan(
      'dragodinde',
      {
        doree: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      },
      { captures: {}, births: {} },
      { ...DEFAULT_SETTINGS, targetNodeId: 'ebene' },
      DEFAULT_POLICY
    );

    const makeDraft = (): PersistedState => ({
      version: 2,
      activeSpecies: 'dragodinde',
      activeTab: 'enclosure',
      onboarding: { status: 'completed', mode: 'none', beginnerStep: 0 },
      stocks: {
        dragodinde: {
          doree: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
        },
        muldo: {},
        volkorne: {},
      },
      genetonCarriers: { dragodinde: {}, muldo: {}, volkorne: {} },
      achievements: {
        dragodinde: { captures: {}, births: {} },
        muldo: { captures: {}, births: {} },
        volkorne: { captures: {}, births: {} },
      },
      settings: {
        dragodinde: { ...DEFAULT_SETTINGS, targetNodeId: 'ebene' },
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
        dragodinde: { totalMatings: 0, totalClones: 0, totalExtractedMounts: 0, totalExtractedResources: 0, totalEstimatedGenetons: 0 },
        muldo: { totalMatings: 0, totalClones: 0, totalExtractedMounts: 0, totalExtractedResources: 0, totalEstimatedGenetons: 0 },
        volkorne: { totalMatings: 0, totalClones: 0, totalExtractedMounts: 0, totalExtractedResources: 0, totalEstimatedGenetons: 0 },
      },
    });

    const draft = makeDraft();
    applyCapturedG1ToDraft(
      draft,
      'dragodinde',
      'amande',
      'M',
      1,
      false,
      initialPlan.captureSuggestions
    );
    const session = draft.captureSessions.dragodinde!;
    expect(session).not.toBeNull();
    const initialTarget = session.targets['amande__M'].target;
    expect(session.targets['amande__M'].done).toBe(1);

    // Second capture increments done without changing frozen target
    const nextPlan = buildMatingPlan(
      'dragodinde',
      draft.stocks.dragodinde,
      draft.achievements.dragodinde,
      draft.settings.dragodinde,
      DEFAULT_POLICY
    );
    applyCapturedG1ToDraft(
      draft,
      'dragodinde',
      'amande',
      'M',
      1,
      false,
      nextPlan.captureSuggestions
    );
    expect(draft.captureSessions.dragodinde!.targets['amande__M'].target).toBe(initialTarget);
    expect(draft.captureSessions.dragodinde!.targets['amande__M'].done).toBe(2);

    // Purge / extraction resets capture session
    draft.stocks.dragodinde.rousse = { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 1, F: 0 } };
    applyExtractionItemToDraft(draft, 'dragodinde', {
      nodeId: 'rousse',
      sex: 'M',
      count: 1,
      generation: 1,
      status: 'sterile',
    });
    expect(draft.captureSessions.dragodinde).toBeNull();

    // Cloning resets capture session
    draft.captureSessions.dragodinde = JSON.parse(JSON.stringify(session));
    draft.stocks.dragodinde.rousse = { fecond: { M: 0, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 2, F: 0 } };
    applyCloneEstimatedSameColor(draft, 'dragodinde', 'rousse', 'M');
    expect(draft.captureSessions.dragodinde).toBeNull();

    // Import resets capture session
    draft.captureSessions.dragodinde = JSON.parse(JSON.stringify(session));
    const emptySummary = { fecond: 0, fertile: 0, sterile: 0, exactMaleMounts: 0, estimatedMaleMounts: 0 };
    applyUnifiedImportToDraft(
      draft,
      {
        mode: 'unified_batches',
        entries: [],
        warnings: [],
        touchedSpecies: ['dragodinde'],
        touchedStatusesBySpecies: { dragodinde: ['fecond'], muldo: [], volkorne: [] },
        malesOnlyDetected: false,
        summaryBySpecies: { dragodinde: emptySummary, muldo: emptySummary, volkorne: emptySummary },
      },
      false
    );
    expect(draft.captureSessions.dragodinde).toBeNull();

    // Mating resets capture session
    draft.captureSessions.dragodinde = JSON.parse(JSON.stringify(session));
    draft.stocks.dragodinde.amande = { fecond: { M: 1, F: 0 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } };
    draft.stocks.dragodinde.doree = { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } };
    const matePlan = buildMatingPlan(
      'dragodinde',
      draft.stocks.dragodinde,
      draft.achievements.dragodinde,
      draft.settings.dragodinde,
      DEFAULT_POLICY
    );
    const line = matePlan.lines[0];
    applyMatingAttemptToDraft(draft, 'dragodinde', line.id, 'fail', undefined, matePlan.lines);
    expect(draft.captureSessions.dragodinde).toBeNull();
  });

  it('drops recommendedCount and proportionPercent to 0 when captures reach or exceed the long-term target', () => {
    const initialPlan = buildMatingPlan(
      'dragodinde',
      {
        doree: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
      },
      { captures: {}, births: {} },
      { ...DEFAULT_SETTINGS, targetNodeId: 'ebene' },
      DEFAULT_POLICY
    );

    const amandeSuggestion = initialPlan.captureSuggestions.find(
      (c) => c.nodeId === 'amande' && c.sex === 'M'
    );
    expect(amandeSuggestion).toBeDefined();
    const initialRecommended = amandeSuggestion!.recommendedCount;
    expect(initialRecommended).toBeGreaterThan(0);

    const session = {
      targets: {
        amande__M: {
          nodeId: 'amande',
          sex: 'M' as const,
          target: amandeSuggestion!.immediateCount,
          done: initialRecommended + 5,
          urgency: amandeSuggestion!.urgency,
          reason: amandeSuggestion!.reason,
          impactLabel: amandeSuggestion!.impactLabel,
          recommendedCount: initialRecommended,
          proportionPercent: amandeSuggestion!.proportionPercent,
        },
      },
      order: ['amande__M'],
    };

    const planAfterExceeding = buildMatingPlan(
      'dragodinde',
      {
        doree: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
        amande: {
          fecond: { M: 0, F: 0 },
          fertile: { M: initialRecommended + 5, F: 0 },
          sterile: { M: 0, F: 0 },
        },
      },
      { captures: {}, births: {} },
      { ...DEFAULT_SETTINGS, targetNodeId: 'ebene' },
      DEFAULT_POLICY
    );

    expect(
      planAfterExceeding.captureSuggestions.find(
        (c) => c.nodeId === 'amande' && c.sex === 'M'
      )
    ).toBeUndefined();

    const merged = mergeCaptureSessionSuggestions(
      planAfterExceeding.captureSuggestions,
      session
    );
    const mergedAmande = merged.find((c) => c.nodeId === 'amande' && c.sex === 'M');
    expect(mergedAmande).toBeDefined();
    expect(mergedAmande!.recommendedCount).toBe(0);
    expect(mergedAmande!.proportionPercent).toBe(0);
  });

  it('keeps captureSuggestions strictly invariant when promoting all Non fécondes (fertile) to Fécondes (fecond)', () => {
    const promoteAllFertile = (stock: SpeciesStock): SpeciesStock => {
      const promoted: SpeciesStock = {};
      for (const [id, sc] of Object.entries(stock)) {
        promoted[id] = {
          fecond: {
            M: sc.fecond.M + sc.fertile.M,
            F: sc.fecond.F + sc.fertile.F,
          },
          fertile: { M: 0, F: 0 },
          sterile: { M: sc.sterile.M, F: sc.sterile.F },
        };
      }
      return promoted;
    };

    const scenarios: {
      species: 'dragodinde' | 'muldo' | 'volkorne';
      stock: SpeciesStock;
      births?: Record<string, boolean>;
      settings?: Partial<SpeciesSettings>;
    }[] = [
      {
        species: 'volkorne',
        stock: {
          orchidee: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 2 }, sterile: { M: 0, F: 0 } },
          ebene: { fecond: { M: 1, F: 0 }, fertile: { M: 0, F: 1 }, sterile: { M: 0, F: 0 } },
          orchidee_ebene: { fecond: { M: 0, F: 1 }, fertile: { M: 1, F: 1 }, sterile: { M: 0, F: 0 } },
          pourpre_ebene: { fecond: { M: 0, F: 0 }, fertile: { M: 2, F: 1 }, sterile: { M: 0, F: 0 } },
        },
        births: { pourpre_indigo: true },
      },
      {
        species: 'dragodinde',
        stock: {
          amande: { fecond: { M: 2, F: 0 }, fertile: { M: 5, F: 2 }, sterile: { M: 1, F: 0 } },
          rousse: { fecond: { M: 1, F: 0 }, fertile: { M: 2, F: 1 }, sterile: { M: 0, F: 0 } },
          ebene: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 2 }, sterile: { M: 0, F: 0 } },
        },
      },
      {
        species: 'muldo',
        stock: {
          dore: { fecond: { M: 1, F: 0 }, fertile: { M: 2, F: 1 }, sterile: { M: 0, F: 0 } },
          pourpre: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 3 }, sterile: { M: 0, F: 0 } },
          dore_pourpre: { fecond: { M: 1, F: 0 }, fertile: { M: 1, F: 2 }, sterile: { M: 0, F: 0 } },
        },
      },
    ];

    for (const sc of scenarios) {
      const before = buildMatingPlan(
        sc.species,
        sc.stock,
        { captures: {}, births: sc.births ?? {} },
        { ...DEFAULT_SETTINGS, ...(sc.settings ?? {}) },
        DEFAULT_POLICY
      );
      const after = buildMatingPlan(
        sc.species,
        promoteAllFertile(sc.stock),
        { captures: {}, births: sc.births ?? {} },
        { ...DEFAULT_SETTINGS, ...(sc.settings ?? {}) },
        DEFAULT_POLICY
      );

      expect(after.captureSuggestions).toEqual(before.captureSuggestions);
    }
  });

  it('guarantees strict monotonicity (zero ping-pong, uncapped immediateCount > 6, transparent imm+pipe breakdown)', () => {
    // 1) Transparent breakdown & no artificial cap at 6:
    //    8 G1 Orchidée F in stock waiting -> 8 G1 Ébène M needed (exceeds 6!)
    const bigStock: SpeciesStock = {
      orchidee: { fecond: { M: 0, F: 2 }, fertile: { M: 0, F: 6 }, sterile: { M: 0, F: 0 } },
    };
    const bigPlan = buildMatingPlan(
      'volkorne',
      bigStock,
      { captures: {}, births: { pourpre_ebene: true, indigo_ebene: true, pourpre_orchidee: true, orchidee_indigo: true, pourpre_indigo: true } },
      { ...DEFAULT_SETTINGS, targetNodeId: 'amande' },
      DEFAULT_POLICY
    );
    const ebeneMNeed = bigPlan.captureSuggestions.find(
      (c) => c.nodeId === 'ebene' && c.sex === 'M'
    );
    expect(ebeneMNeed).toBeDefined();
    expect(ebeneMNeed!.urgency).toBe('immediate');
    expect(ebeneMNeed!.immediateCount).toBeGreaterThan(6);

    // 2) Volkorne Orchidée / Ébène + G2: simulate capturing EVERY recommended mount one by one
    //    in BOTH urgent-first AND relay-first order -> strict -1 total per capture, zero unplanned immediate!
    const volkInitialStock: SpeciesStock = {
      orchidee: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 2 }, sterile: { M: 0, F: 0 } },
      ebene_orchidee: { fecond: { M: 0, F: 1 }, fertile: { M: 0, F: 0 }, sterile: { M: 0, F: 0 } },
    };
    const volkAch = {
      captures: {},
      births: {
        pourpre_ebene: true,
        indigo_ebene: true,
        pourpre_orchidee: true,
        orchidee_indigo: true,
        pourpre_indigo: true,
      },
    };
    const volkSettings: SpeciesSettings = {
      ...DEFAULT_SETTINGS,
      targetGeneration: 3,
      targetNodeId: null,
    };

    const plan0 = buildMatingPlan('volkorne', volkInitialStock, volkAch, volkSettings, DEFAULT_POLICY);
    const actionable0 = plan0.captureSuggestions.filter((c) => c.immediateCount > 0);
    expect(actionable0.length).toBeGreaterThanOrEqual(2);

    // Verify transparent imm + pipe breakdown when both > 0
    const urgentWithRelay = actionable0.find(
      (c) => (c.urgentCount ?? 0) > 0 && (c.relayCount ?? 0) > 0
    );
    expect(urgentWithRelay).toBeDefined();
    expect(urgentWithRelay!.reason).toContain('relais G2');

    // Build flat capture queue: first from top (urgent first), then reversed (relay first)
    const queueForward: { nodeId: string; sex: 'M' | 'F' }[] = [];
    for (const cap of actionable0) {
      for (let i = 0; i < cap.immediateCount; i++) {
        queueForward.push({ nodeId: cap.nodeId, sex: cap.sex });
      }
    }
    const plannedKeySet = new Set(actionable0.map((c) => `${c.nodeId}_${c.sex}`));

    for (const queue of [queueForward, [...queueForward].reverse()]) {
      const simStock: SpeciesStock = JSON.parse(JSON.stringify(volkInitialStock));
      let prevTotal = queue.length;
      let prevByKey = new Map(
        actionable0.map((c) => [`${c.nodeId}_${c.sex}`, c.immediateCount])
      );

      for (const item of queue) {
        const curRemainingForItem = prevByKey.get(`${item.nodeId}_${item.sex}`) ?? 0;
        if (curRemainingForItem === 0) {
          // Already satisfied early via 2-into-1 cloning recovery of mated mounts
          continue;
        }

        if (!simStock[item.nodeId]) {
          simStock[item.nodeId] = {
            fecond: { M: 0, F: 0 },
            fertile: { M: 0, F: 0 },
            sterile: { M: 0, F: 0 },
          };
        }
        simStock[item.nodeId].fertile[item.sex] += 1;

        const nextPlan = buildMatingPlan('volkorne', simStock, volkAch, volkSettings, DEFAULT_POLICY);
        const nextActionable = nextPlan.captureSuggestions.filter((c) => c.immediateCount > 0);
        const nextTotal = nextActionable.reduce((s, c) => s + c.immediateCount, 0);

        // No unplanned immediate or pipeline capture may appear outside initial planned cards
        for (const cap of nextActionable) {
          const k = `${cap.nodeId}_${cap.sex}`;
          expect(plannedKeySet.has(k)).toBe(true);
          expect(cap.immediateCount).toBeLessThanOrEqual(prevByKey.get(k) ?? 0);
        }
        // Strict decrease at every single capture
        expect(nextTotal).toBeLessThan(prevTotal);
        prevTotal = nextTotal;
        prevByKey = new Map(
          nextActionable.map((c) => [`${c.nodeId}_${c.sex}`, c.immediateCount])
        );
      }

      expect(prevTotal).toBe(0);
    }
  });
});
