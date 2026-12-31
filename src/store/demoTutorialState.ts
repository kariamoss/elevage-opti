import { PersistedState } from './useBreedingStore';
import { SpeciesId, SpeciesMakinaPolicy, SpeciesSettings } from '../types/breeding';

export const TUTORIAL_DONE_KEY = 'dofus_elevage_tutorial_v1_done';
export const TUTORIAL_PENDING_KEY = 'dofus_elevage_tutorial_v1_pending';

const DEMO_DEFAULT_MAKINA_POLICY: SpeciesMakinaPolicy = {
  optimakinaMinGen: 7,
  enableOddG5Optimakina: true,
  optimakinaMaxBaseRate: 85,
  enableAnimakinaOnBlock: true,
};

function createBaseSettings(): SpeciesSettings {
  return {
    parentLevel: 40,
    enclosureCount: 6,
    targetNodeId: null,
    targetGeneration: null,
    salvageOddSterile5050: false,
    plannerMode: 'achievements',
    genetonTargetG10Id: null,
    genetonSeedFloor: 4,
    genetonEnableDuplication: true,
    genetonDuplicationG1Id: null,
    genetonDuplicationLevel: 1,
  };
}

function createEmptyStats() {
  return {
    totalMatings: 0,
    totalClones: 0,
    totalExtractedMounts: 0,
    totalExtractedResources: 0,
    totalEstimatedGenetons: 0,
  };
}

export function createEmptyBreedingState(
  initialSpecies: SpeciesId = 'dragodinde'
): PersistedState {
  return {
    version: 2,
    activeSpecies: initialSpecies,
    activeTab: 'stable',
    isDemo: false,
    onboarding: {
      status: 'pending',
      mode: 'none',
      beginnerStep: 0,
    },
    stocks: {
      dragodinde: {},
      muldo: {},
      volkorne: {},
    },
    genetonCarriers: {
      dragodinde: {},
      muldo: {},
      volkorne: {},
    },
    achievements: {
      dragodinde: { captures: {}, births: {} },
      muldo: { captures: {}, births: {} },
      volkorne: { captures: {}, births: {} },
    },
    settings: {
      dragodinde: createBaseSettings(),
      muldo: createBaseSettings(),
      volkorne: createBaseSettings(),
    },
    makinaPolicyBySpecies: {
      dragodinde: { ...DEMO_DEFAULT_MAKINA_POLICY },
      muldo: { ...DEMO_DEFAULT_MAKINA_POLICY },
      volkorne: { ...DEMO_DEFAULT_MAKINA_POLICY },
    },
    almanaxBonusActive: false,
    autoReoptimizeMating: true,
    sessionLines: {
      dragodinde: null,
      muldo: null,
      volkorne: null,
    },
    captureSessions: {
      dragodinde: null,
      muldo: null,
      volkorne: null,
    },
    stats: {
      dragodinde: createEmptyStats(),
      muldo: createEmptyStats(),
      volkorne: createEmptyStats(),
    },
  };
}

/**
 * Builds a realistic fictional Muldo breeding snapshot for first-time visitors
 * so every phase (Étable, Accoupler, Cloner, Enclos, Succès, Arbre) displays
 * actionable plans, pairs, extractions, and achievements immediately.
 */
export function createDemoBreedingState(): PersistedState {
  const state = createEmptyBreedingState('muldo');
  state.isDemo = true;

  state.achievements.muldo = {
    captures: {
      ebene: true,
      indigo: true,
      pourpre: true,
      orchidee: true,
      dore: true,
    },
    births: {
      dore_ebene: true,
      dore_indigo: true,
      dore_pourpre: true,
      ebene_indigo: true,
      indigo_pourpre: true,
      ebene_orchidee: true,
      ebene_pourpre: true,
      indigo_pourpre_unused: false,
    },
  };
  delete state.achievements.muldo.births.indigo_pourpre_unused;

  state.stocks.muldo = {
    // G1 ready to pair for missing G2 Doré-Orchidée (+2 Doré ♂ waiting → Urgent Orchidée ♀)
    dore: {
      fecond: { M: 3, F: 1 },
      fertile: { M: 0, F: 0 },
      sterile: { M: 0, F: 0 },
    },
    orchidee: {
      fecond: { M: 1, F: 1 },
      fertile: { M: 0, F: 0 },
      sterile: { M: 0, F: 0 },
    },
    // G2 pairs ready for missing G3 Roux & Amande + cloning examples
    dore_pourpre: {
      fecond: { M: 2, F: 1 },
      fertile: { M: 1, F: 0 },
      sterile: { M: 0, F: 0 },
    },
    dore_indigo: {
      fecond: { M: 1, F: 2 },
      fertile: { M: 0, F: 1 },
      sterile: { M: 2, F: 0 },
    },
    indigo_pourpre: {
      fecond: { M: 2, F: 1 },
      fertile: { M: 0, F: 0 },
      sterile: { M: 1, F: 1 },
    },
    ebene_orchidee: {
      fecond: { M: 1, F: 2 },
      fertile: { M: 1, F: 0 },
      sterile: { M: 0, F: 0 },
    },
    // Surplus G2 sterile mount for "À détruire / extraire" (sex_surplus) alongside G2 cloning pairs
    ebene_pourpre: {
      fecond: { M: 0, F: 0 },
      fertile: { M: 0, F: 0 },
      sterile: { M: 3, F: 1 },
    },
  };

  state.stats.muldo = {
    totalMatings: 14,
    totalClones: 4,
    totalExtractedMounts: 3,
    totalExtractedResources: 6,
    totalEstimatedGenetons: 48,
  };

  return state;
}

export function readTutorialStatus(): {
  isDone: boolean;
  isPending: boolean;
} {
  try {
    return {
      isDone: window.localStorage.getItem(TUTORIAL_DONE_KEY) === '1',
      isPending: window.localStorage.getItem(TUTORIAL_PENDING_KEY) === '1',
    };
  } catch {
    return { isDone: false, isPending: false };
  }
}

export function markTutorialPending(): void {
  try {
    window.localStorage.removeItem(TUTORIAL_DONE_KEY);
    window.localStorage.setItem(TUTORIAL_PENDING_KEY, '1');
  } catch {
    // ignore
  }
}

export function markTutorialDone(): void {
  try {
    window.localStorage.setItem(TUTORIAL_DONE_KEY, '1');
    window.localStorage.removeItem(TUTORIAL_PENDING_KEY);
  } catch {
    // ignore
  }
}
