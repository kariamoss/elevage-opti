import { describe, expect, it } from 'vitest';
import { buildMatingPlan } from '../engine/matingPlanner';
import { buildCloningPlan } from '../engine/cloningOptimizer';
import {
  createDemoBreedingState,
  createEmptyBreedingState,
} from '../store/demoTutorialState';
import {
  buildBeginnerTransitionState,
  getEffectiveMakinaPolicy,
  hasAnyRealStock,
  hydratePersistedState,
  normalizeGuideProgress,
  resolveInitialSession,
  shouldPersistBreedingState,
  withGuideChapterVisited,
  withGuideProgressDeactivated,
} from '../store/useBreedingStore';
import { TUTORIAL_STEPS } from '../components/common/TutorialOverlay';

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

  it('starts virgin session with onboarding pending on empty storage when tutorial not done', () => {
    const res = resolveInitialSession(null, { isDone: false, isPending: false });
    expect(res.startTutorial).toBe(false);
    expect(res.shouldMarkDoneOnMount).toBe(false);
    expect(res.initialState.onboarding).toEqual({
      status: 'pending',
      mode: 'none',
      beginnerStep: 0,
    });
    expect(res.initialState.isDemo).toBe(false);
    expect(Object.keys(res.initialState.stocks.muldo)).toHaveLength(0);
  });

  it('resumes pending tool tour on page refresh without resetting edits', () => {
    const edited = createDemoBreedingState();
    edited.activeTab = 'mating';
    edited.onboarding = { status: 'in_progress', mode: 'tool_tour', beginnerStep: 0 };
    const res = resolveInitialSession(JSON.stringify(edited), {
      isDone: false,
      isPending: true,
    });
    expect(res.startTutorial).toBe(true);
    expect(res.initialState.activeTab).toBe('mating');
    expect(res.initialState.onboarding.status).toBe('in_progress');
    expect(res.initialState.onboarding.mode).toBe('tool_tour');
  });

  it('never overwrites existing pre-tutorial user data and migrates onboarding to completed silently', () => {
    const existing = createEmptyBreedingState();
    existing.activeSpecies = 'dragodinde';
    existing.stocks.dragodinde = {
      amande: {
        fecond: { M: 3, F: 2 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
    };
    const legacyRaw = JSON.parse(JSON.stringify(existing)) as Record<string, unknown>;
    delete legacyRaw.onboarding;

    const res = resolveInitialSession(JSON.stringify(legacyRaw), {
      isDone: false,
      isPending: false,
    });
    expect(res.startTutorial).toBe(false);
    expect(res.shouldMarkDoneOnMount).toBe(true);
    expect(res.initialState.onboarding.status).toBe('completed');
    expect(res.initialState.activeSpecies).toBe('dragodinde');
    expect(res.initialState.stocks.dragodinde.amande.fecond.M).toBe(3);
  });

  it('migrates legacy user with at least 1 achievement and no mounts to completed onboarding', () => {
    const existing = createEmptyBreedingState();
    existing.achievements.muldo.captures.dore = true;
    const legacyRaw = JSON.parse(JSON.stringify(existing)) as Record<string, unknown>;
    delete legacyRaw.onboarding;

    const res = resolveInitialSession(JSON.stringify(legacyRaw), {
      isDone: false,
      isPending: false,
    });
    expect(res.startTutorial).toBe(false);
    expect(res.shouldMarkDoneOnMount).toBe(true);
    expect(res.initialState.onboarding.status).toBe('completed');
  });

  it('respects completed tutorial flag even when storage is empty', () => {
    const res = resolveInitialSession(null, { isDone: true, isPending: false });
    expect(res.startTutorial).toBe(false);
    expect(res.shouldMarkDoneOnMount).toBe(false);
    expect(res.initialState.onboarding.status).toBe('completed');
    expect(res.initialState.activeSpecies).toBe('dragodinde');
    expect(Object.keys(res.initialState.stocks.muldo)).toHaveLength(0);
  });

  it('preserves persisted beginner_guide onboarding and guide activeTab across refreshes', () => {
    const saved = createEmptyBreedingState('dragodinde');
    saved.activeTab = 'guide';
    saved.onboarding = { status: 'in_progress', mode: 'beginner_guide', beginnerStep: 2 };

    const res = resolveInitialSession(JSON.stringify(saved), {
      isDone: true,
      isPending: false,
    });
    expect(res.startTutorial).toBe(false);
    expect(res.initialState.activeTab).toBe('guide');
    expect(res.initialState.onboarding).toEqual({
      status: 'in_progress',
      mode: 'beginner_guide',
      beginnerStep: 2,
    });

    const hydrated = hydratePersistedState({ version: 1, activeTab: 'guide' });
    expect(hydrated.activeTab).toBe('guide');
  });

  it('persists beginnerCollapsed and clamps beginnerStep to 0..4', () => {
    const saved = createEmptyBreedingState('dragodinde');
    saved.activeTab = 'enclosure';
    saved.onboarding = {
      status: 'in_progress',
      mode: 'beginner_guide',
      beginnerStep: 9,
      beginnerCollapsed: true,
    };

    const res = resolveInitialSession(JSON.stringify(saved), {
      isDone: true,
      isPending: false,
    });
    expect(res.initialState.onboarding).toEqual({
      status: 'in_progress',
      mode: 'beginner_guide',
      beginnerStep: 4,
      beginnerCollapsed: true,
    });
  });

  it('orders the 8 TUTORIAL_STEPS chronologically without forced transitions', () => {
    expect(TUTORIAL_STEPS).toHaveLength(8);
    expect(TUTORIAL_STEPS.every((s) => !s.advanceOnClickTarget)).toBe(true);

    const tabSequence = TUTORIAL_STEPS.map((s) => s.requiredTab).filter(
      (tab, idx, arr) => idx === 0 || arr[idx - 1] !== tab
    );
    expect(tabSequence).toEqual(['stable', 'enclosure', 'mating', 'cloning']);

    const captureStep = TUTORIAL_STEPS.find((s) => s.id === 'stable-captures');
    expect(captureStep?.requiredTab).toBe('stable');
    expect(captureStep?.requiredStableSubTab).toBe('captures');

    const lastStep = TUTORIAL_STEPS[TUTORIAL_STEPS.length - 1];
    expect(lastStep.id).toBe('enclos-timers');
    expect(lastStep.targetSelector).toBe('[data-tutorial="workspace-mode-enclos"]');
  });

  it('tracks beginner guideProgress breadcrumb, visited chapters, and auto-deactivation', () => {
    const start = createEmptyBreedingState('dragodinde');
    const guideStart = buildBeginnerTransitionState(start, null, 'guide');
    expect(guideStart.nextState.activeTab).toBe('guide');
    expect(guideStart.nextState.onboarding.guideProgress).toEqual({
      active: true,
      lastChapter: 1,
      visitedChapters: [1],
    });

    const visitedCh2 = withGuideChapterVisited(guideStart.nextState.onboarding, 2);
    expect(visitedCh2.guideProgress).toEqual({
      active: true,
      lastChapter: 2,
      visitedChapters: [1, 2],
    });

    const visitedCh2Again = withGuideChapterVisited(visitedCh2, 2);
    expect(visitedCh2Again).toBe(visitedCh2);

    const deactivated = withGuideProgressDeactivated(visitedCh2);
    expect(deactivated.guideProgress).toEqual({
      active: false,
      lastChapter: 2,
      visitedChapters: [1, 2],
    });

    // Normalized persistence clamps invalid chapter values and deduplicates
    expect(
      normalizeGuideProgress({
        active: true,
        lastChapter: 3,
        visitedChapters: [3, 1, 99, 1, 2],
      })
    ).toEqual({
      active: true,
      lastChapter: 3,
      visitedChapters: [1, 2, 3],
    });

    // Real stock detection across all species
    expect(hasAnyRealStock(start)).toBe(false);
    start.stocks.dragodinde.amande = {
      fecond: { M: 0, F: 0 },
      fertile: { M: 1, F: 0 },
      sterile: { M: 0, F: 0 },
    };
    expect(hasAnyRealStock(start)).toBe(true);
  });

  it('never persists demo state to STORAGE_KEY and preserves real data if refreshed during demo', () => {
    const demo = createDemoBreedingState();
    const real = createEmptyBreedingState('dragodinde');
    real.onboarding = { status: 'completed', mode: 'none', beginnerStep: 0 };
    real.stocks.dragodinde = {
      amande: {
        fecond: { M: 2, F: 2 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
    };

    expect(shouldPersistBreedingState(demo)).toBe(false);
    expect(shouldPersistBreedingState(real)).toBe(true);

    // Real data in storage + stale tutorial pending flag after F5 during demo replay
    const res = resolveInitialSession(JSON.stringify(real), {
      isDone: false,
      isPending: true,
    });
    expect(res.startTutorial).toBe(false);
    expect(res.shouldMarkDoneOnMount).toBe(true);
    expect(res.initialState.isDemo).toBe(false);
    expect(res.initialState.stocks.dragodinde.amande.fecond.M).toBe(2);
    expect(res.initialState.onboarding.status).toBe('completed');

    // Legacy empty storage + pending tutorial loads full Muldo demo instead of empty demo
    const legacyEmpty = JSON.parse(
      JSON.stringify(createEmptyBreedingState('dragodinde'))
    ) as Record<string, unknown>;
    delete legacyEmpty.onboarding;
    const legacyRes = resolveInitialSession(JSON.stringify(legacyEmpty), {
      isDone: false,
      isPending: true,
    });
    expect(legacyRes.startTutorial).toBe(true);
    expect(legacyRes.initialState.isDemo).toBe(true);
    expect(legacyRes.initialState.activeSpecies).toBe('muldo');
    expect(Object.keys(legacyRes.initialState.stocks.muldo).length).toBeGreaterThan(0);
  });

  it('exits demo mode cleanly when launching beginner checklist (with or without backup)', () => {
    const demo = createDemoBreedingState();

    // Without backup: switches to clean empty stable with beginner checklist active
    const fromEmpty = buildBeginnerTransitionState(demo, null, 'checklist');
    expect(fromEmpty.consumedBackup).toBe(false);
    expect(fromEmpty.nextState.isDemo).toBe(false);
    expect(fromEmpty.nextState.activeTab).toBe('stable');
    expect(fromEmpty.nextState.activeSpecies).toBe('dragodinde');
    expect(Object.keys(fromEmpty.nextState.stocks.muldo)).toHaveLength(0);
    expect(fromEmpty.nextState.onboarding).toEqual({
      status: 'in_progress',
      mode: 'beginner_guide',
      beginnerStep: 0,
    });

    // With backup: restores real user data and activates beginner checklist
    const backup = createEmptyBreedingState('volkorne');
    backup.stocks.volkorne = {
      dore: {
        fecond: { M: 1, F: 1 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
    };
    const fromBackup = buildBeginnerTransitionState(demo, backup, 'checklist');
    expect(fromBackup.consumedBackup).toBe(true);
    expect(fromBackup.nextState.isDemo).toBe(false);
    expect(fromBackup.nextState.activeSpecies).toBe('volkorne');
    expect(fromBackup.nextState.stocks.volkorne.dore.fecond.M).toBe(1);
    expect(fromBackup.nextState.onboarding.mode).toBe('beginner_guide');
    expect(fromBackup.nextState.onboarding.status).toBe('in_progress');
  });
});
