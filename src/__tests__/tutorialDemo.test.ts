import { describe, expect, it } from 'vitest';
import { buildMatingPlan } from '../engine/matingPlanner';
import { buildCloningPlan } from '../engine/cloningOptimizer';
import {
  createDemoBreedingState,
  createEmptyBreedingState,
} from '../store/demoTutorialState';
import {
  getEffectiveMakinaPolicy,
  resolveInitialSession,
} from '../store/useBreedingStore';

describe('demoTutorialState & first-visit session resolution', () => {
  it('produces rich actionable mating, cloning, and enclosure data for Muldo demo', () => {
    const demo = createDemoBreedingState();
    expect(demo.activeSpecies).toBe('muldo');
    expect(demo.activeTab).toBe('stable');

    const matingPlan = buildMatingPlan(
      'muldo',
      demo.stocks.muldo,
      demo.achievements.muldo,
      demo.settings.muldo,
      getEffectiveMakinaPolicy(demo, 'muldo')
    );
    expect(matingPlan.lines.length).toBeGreaterThanOrEqual(2);
    expect(
      matingPlan.captureSuggestions.some((cap) => cap.urgency === 'immediate')
    ).toBe(true);
    expect(matingPlan.captureSuggestions[0]?.urgency).toBe('immediate');

    const cloningPlans = buildCloningPlan(
      'muldo',
      demo.stocks.muldo,
      matingPlan.demand,
      demo.settings.muldo
    );
    expect(cloningPlans.length).toBeGreaterThanOrEqual(1);
    const firstGen = cloningPlans[0];
    expect(firstGen.generation).toBe(2);
    expect(firstGen.extractions.length).toBeGreaterThanOrEqual(1);
    expect(firstGen.pairs.length).toBeGreaterThanOrEqual(1);

    const usefulFertileCount = Object.entries(demo.stocks.muldo).reduce(
      (sum, [nodeId, counts]) => {
        const need = matingPlan.demand.byNode[nodeId]?.downstreamGrossNeed ?? 0;
        if (need <= 0) return sum;
        return sum + counts.fertile.M + counts.fertile.F;
      },
      0
    );
    expect(usefulFertileCount).toBeGreaterThanOrEqual(2);
  });

  it('starts first-visit tutorial with demo data when storage is empty and tutorial not done', () => {
    const res = resolveInitialSession(null, { isDone: false, isPending: false });
    expect(res.startTutorial).toBe(true);
    expect(res.shouldMarkDoneOnMount).toBe(false);
    expect(Object.keys(res.initialState.stocks.muldo).length).toBeGreaterThan(0);
  });

  it('resumes pending tutorial on page refresh without resetting edits', () => {
    const edited = createDemoBreedingState();
    edited.activeTab = 'mating';
    const res = resolveInitialSession(JSON.stringify(edited), {
      isDone: false,
      isPending: true,
    });
    expect(res.startTutorial).toBe(true);
    expect(res.initialState.activeTab).toBe('mating');
  });

  it('never overwrites existing pre-tutorial user data and marks tutorial done silently', () => {
    const existing = createEmptyBreedingState();
    existing.activeSpecies = 'dragodinde';
    existing.stocks.dragodinde = {
      amande: {
        fecond: { M: 3, F: 2 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
    };
    const res = resolveInitialSession(JSON.stringify(existing), {
      isDone: false,
      isPending: false,
    });
    expect(res.startTutorial).toBe(false);
    expect(res.shouldMarkDoneOnMount).toBe(true);
    expect(res.initialState.activeSpecies).toBe('dragodinde');
    expect(res.initialState.stocks.dragodinde.amande.fecond.M).toBe(3);
  });

  it('respects completed tutorial flag even when storage is empty', () => {
    const res = resolveInitialSession(null, { isDone: true, isPending: false });
    expect(res.startTutorial).toBe(false);
    expect(res.shouldMarkDoneOnMount).toBe(false);
    expect(res.initialState.activeSpecies).toBe('dragodinde');
    expect(Object.keys(res.initialState.stocks.muldo)).toHaveLength(0);
  });
});
