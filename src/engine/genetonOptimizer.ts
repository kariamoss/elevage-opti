import { SPECIES_REGISTRY } from '../data';
import { formatDecimal } from '../i18n/format';
import type { Locale } from '../i18n/types';
import {
  CaptureSuggestion,
  computeGenetonGain,
  ExtractionItem,
  GenetonCarriersStock,
  MakinaRecommendation,
  MountNode,
  Sex,
  SexCounts,
  SpeciesId,
  SpeciesSettings,
  SpeciesStock,
  StockCounts,
} from '../types/breeding';
import { computeLevelFor100Percent, computeTargetGenRate } from './probabilities';

export const DEFAULT_GENETON_SEED_FLOOR = 4;
export const DEFAULT_GENETON_DUPLICATION_LEVEL = 1;
export const MAX_GENETON_SEED_FLOOR = 20;
export const POWERFUL_SCROLL_GENETON_COST = 170;
export const SMALL_SCROLL_GENETON_COST = 10;
export const HIGH_LEVEL_WARNING_THRESHOLD = 100;

export const GENETON_G9_G9_GAIN = computeGenetonGain(9, 9); // 1000
export const GENETON_G9_G1_GAIN = computeGenetonGain(9, 1); // 502
export const GENETON_G8_G8_GAIN = computeGenetonGain(8, 8); // 480

export type GenetonLoopStatus = 'producing' | 'bootstrapping' | 'single_g9' | 'no_g9';

export function formatGenetonScrollCount(value: number, locale: Locale = 'fr'): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  return formatDecimal(value, 1, locale);
}

export interface GenetonRecipeOption {
  g10Id: string;
  g9A: string;
  g9B: string;
  combinedG9Effective: number;
  minG9Effective: number;
  ownedSidesG9: number;
  combinedG8Effective: number;
  g8CrossPairs: number;
}

export interface GenetonProductionLine {
  id: string;
  maleId: string;
  femaleId: string;
  targetG10Id: string;
  plannedCount: number;
  targetRatePercent: number;
  genetonsPerSuccess: number;
  expectedGenetonsPerMating: number;
  expectedGenetonsTotal: number;
  makina: MakinaRecommendation;
}

export interface GenetonDuplicationG9Line {
  id: string;
  g9NodeId: string;
  g9Sex: Sex;
  g1NodeId: string;
  g1Sex: Sex;
  maleId: string;
  femaleId: string;
  plannedCount: number;
  duplicationLevel: number;
  targetRatePercent: number;
  crossG10Id: string | null;
  expectedGenetonsPerMating: number; // 502 * p if crossG10Id exists, else 0
  expectedGenetonsTotal: number;
  expectedG9PerMating: number; // p
  expectedCarrierPerMating: number; // 1 - p
  expectedG10PerMating: number; // p if crossG10Id exists, else 0
  makina: MakinaRecommendation;
}

export interface GenetonDuplicationCarrierLine {
  id: string;
  g9NodeId: string;
  carrierSex: Sex;
  g1NodeId: string;
  g1Sex: Sex;
  maleId: string;
  femaleId: string;
  plannedCount: number;
  isGeneticHeredityRoll: true;
  probabilityModel: 'genetic_heredity';
  targetRatePercent: null;
  expectedGenetonsPerMating: number; // 0 (same-color G1 has no G10 recipe)
  expectedGenetonsTotal: number;
  makina: MakinaRecommendation;
}

export interface GenetonG8FallbackLine {
  id: string;
  maleId: string;
  femaleId: string;
  targetG9Id: string;
  plannedCount: number;
  targetRatePercent: number;
  genetonsPerSuccess: number;
  expectedGenetonsPerMating: number; // 480 * p
  expectedGenetonsTotal: number;
  makina: MakinaRecommendation;
}

export interface GenetonG10BonusLine {
  id: string;
  g10Id: string;
  maleId: string;
  femaleId: string;
  plannedCount: number;
  expectedGenetonsPerMating: number; // 0
  expectedGenetonsTotal: number; // 0
  bonusResourcesPercent: number; // +50
}

export type GenetonEnclosureCategory = 'g9' | 'carrier' | 'g8' | 'neutral_g1';

export interface GenetonEnclosureItem {
  nodeId: string; // For category === 'carrier', this is the g9NodeId carried
  sex: Sex;
  count: number;
  category: GenetonEnclosureCategory;
  priority: number; // 1=g9, 2=carrier, 3=g8, 4=neutral_g1
  isCarrier: boolean;
  label: string;
  reason: string;
}

export interface GenetonCloningPair {
  id: string;
  nodeId: string;
  generation: number;
  sex: Sex;
  repeatCount: number;
  priority: number; // 1=g9, 2=g8, 3=neutral_g1
  explanation: string;
}

export interface GenetonCarrierCloningPair {
  id: string;
  g9NodeId: string;
  sex: Sex;
  repeatCount: number;
  explanation: string;
}

export interface GenetonMixedCloningPair {
  id: string;
  nodeId: string; // For isCarrier=true, this is g9NodeId
  generation: number; // 9, 8, or 1
  isCarrier: boolean;
  priority: number; // 1=g9, 2=carrier, 3=g8, 4=neutral_g1
  explanation: string;
}

export interface GenetonHeldItem {
  nodeId: string;
  sex: Sex;
  count: number;
  generation: number;
  status: 'fecond' | 'fertile' | 'sterile';
  isCarrier: boolean;
  isProtectedOutOfLoop: boolean;
  reason: string;
}

export interface GenetonRestingMount {
  nodeId: string;
  sex: Sex;
  count: number;
  isCarrier: boolean;
  reason: string;
}

export interface GenetonPlanSummary {
  totalPlannedMatings: number;
  productionMatings: number;
  duplicationG9Matings: number;
  duplicationCarrierMatings: number;
  g8FallbackMatings: number;
  g10BonusMatings: number;
  expectedGenetonsProduction: number;
  expectedGenetonsDuplicationG9: number;
  expectedGenetonsG8Fallback: number;
  expectedGenetonsTotal: number;
  equivalentPowerfulScrolls: number;
  equivalentSmallScrolls: number;
  targetRatePercent: number;
  duplicationLevel: number;
  duplicationRatePercent: number;
  seedFloor: number;
  duplicationEnabled: boolean;
  highLevelWarning: boolean;
}

export interface GenetonPlan {
  species: SpeciesId;
  selectedG10Id: string | null;
  parentG9Pair: [string, string] | null;
  neutralG1Id: string | null;
  hasCrossG10Recipe: boolean;
  crossG10IdByG9: Record<string, string | null>;
  loopStatus: GenetonLoopStatus;
  loopStatusMessage: string;
  g9ActiveCounts: Record<string, number>;
  missingG9Ids: string[];
  availableG10Targets: string[];
  availableG1Ids: string[];
  availableG8Recipes: { targetG9Id: string; parentA: string; parentB: string; effectivePairs: number }[];
  productionLines: GenetonProductionLine[];
  duplicationG9Lines: GenetonDuplicationG9Line[];
  duplicationCarrierLines: GenetonDuplicationCarrierLine[];
  g8FallbackLines: GenetonG8FallbackLine[];
  g10BonusLines: GenetonG10BonusLine[];
  restingMounts: GenetonRestingMount[];
  summary: GenetonPlanSummary;
  enclosureItems: GenetonEnclosureItem[];
  cloningPairs: GenetonCloningPair[];
  carrierCloningPairs: GenetonCarrierCloningPair[];
  mixedCloningPairs: GenetonMixedCloningPair[];
  extractions: ExtractionItem[]; // Strictly expectedResources > 0 (G10)
  releaseItems: ExtractionItem[]; // Strictly expectedResources === 0 (surplus G1 to release)
  heldForNextCycle: GenetonHeldItem[];
  protectedOutOfLoop: GenetonHeldItem[];
  captureSuggestions: CaptureSuggestion[];
}

export interface BuildGenetonPlanOptions {
  almanaxBonusActive?: boolean;
  locale?: Locale;
}

const EMPTY_STOCK: StockCounts = {
  fecond: { M: 0, F: 0 },
  fertile: { M: 0, F: 0 },
  sterile: { M: 0, F: 0 },
};

function getCounts(
  map: Record<string, StockCounts> | undefined,
  nodeId: string
): StockCounts {
  return map?.[nodeId] ?? EMPTY_STOCK;
}

function getActiveTotal(sc: StockCounts): number {
  return sc.fecond.M + sc.fecond.F + sc.fertile.M + sc.fertile.F;
}

function getSterileTotal(sc: StockCounts): number {
  return sc.sterile.M + sc.sterile.F;
}

function getTotalOwned(sc: StockCounts): number {
  return getActiveTotal(sc) + getSterileTotal(sc);
}

function getEffectiveOwned(sc: StockCounts): number {
  return getActiveTotal(sc) + Math.floor(getSterileTotal(sc) / 2);
}

function clampSeedFloor(raw: number | undefined): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_GENETON_SEED_FLOOR;
  }
  return Math.max(0, Math.min(MAX_GENETON_SEED_FLOOR, Math.round(raw)));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function sexSymbol(sex: Sex): '♂' | '♀' {
  return sex === 'M' ? '♂' : '♀';
}

function oppositeSex(sex: Sex): Sex {
  return sex === 'M' ? 'F' : 'M';
}

function makeNoMakinaRecommendation(
  targetGen: number,
  ratePercent: number,
  optimalLevelFor100: number,
  reason: string
): MakinaRecommendation {
  return {
    type: 'none',
    minMakinaGen: targetGen,
    effectiveRate: ratePercent,
    baseRate: ratePercent,
    reason,
    optimalLevelFor100,
  };
}

/**
 * Returns the G10 child node ID formed by crossing `g9Id` with `g1Id`, or null if none exists.
 */
export function findCrossG10Id(
  species: SpeciesId,
  g9Id: string,
  g1Id: string
): string | null {
  const meta = SPECIES_REGISTRY[species];
  const pairKey = [g9Id, g1Id].sort().join('|');
  const children = meta.pairToChildren[pairKey] ?? [];
  const g10Child = children.find((c) => c.generation === 10);
  return g10Child?.id ?? null;
}

function getG8RecipesForG9(
  species: SpeciesId,
  g9Id: string
): [string, string][] {
  const meta = SPECIES_REGISTRY[species];
  const node = meta.byId[g9Id];
  if (!node || node.generation !== 9) return [];
  return node.recipes.filter(([pA, pB]) => {
    const nA = meta.byId[pA];
    const nB = meta.byId[pB];
    return nA?.generation === 8 && nB?.generation === 8;
  });
}

function collectG9G9Recipes(
  species: SpeciesId,
  stock: SpeciesStock
): GenetonRecipeOption[] {
  const meta = SPECIES_REGISTRY[species];
  const options: GenetonRecipeOption[] = [];

  for (const node of meta.nodes) {
    if (node.generation !== 10) continue;
    for (const [pA, pB] of node.recipes) {
      const nodeA = meta.byId[pA];
      const nodeB = meta.byId[pB];
      if (!nodeA || !nodeB) continue;
      if (nodeA.generation !== 9 || nodeB.generation !== 9) continue;

      const [g9A, g9B] = [pA, pB].sort() as [string, string];
      const scA = getCounts(stock, g9A);
      const scB = getCounts(stock, g9B);
      const effA = getEffectiveOwned(scA);
      const effB = getEffectiveOwned(scB);

      const g8Ids = new Set<string>();
      let g8CrossPairs = 0;
      for (const g9Id of [g9A, g9B]) {
        for (const [rA, rB] of getG8RecipesForG9(species, g9Id)) {
          g8Ids.add(rA);
          g8Ids.add(rB);
          const scRA = getCounts(stock, rA);
          const scRB = getCounts(stock, rB);
          const effRAM = scRA.fecond.M + scRA.fertile.M + Math.floor(scRA.sterile.M / 2);
          const effRAF = scRA.fecond.F + scRA.fertile.F + Math.floor(scRA.sterile.F / 2);
          const effRBM = scRB.fecond.M + scRB.fertile.M + Math.floor(scRB.sterile.M / 2);
          const effRBF = scRB.fecond.F + scRB.fertile.F + Math.floor(scRB.sterile.F / 2);
          g8CrossPairs += Math.min(effRAM, effRBF) + Math.min(effRBM, effRAF);
        }
      }

      let combinedG8Effective = 0;
      for (const g8Id of g8Ids) {
        combinedG8Effective += getEffectiveOwned(getCounts(stock, g8Id));
      }

      options.push({
        g10Id: node.id,
        g9A,
        g9B,
        combinedG9Effective: effA + effB,
        minG9Effective: Math.min(effA, effB),
        ownedSidesG9: (effA > 0 ? 1 : 0) + (effB > 0 ? 1 : 0),
        combinedG8Effective,
        g8CrossPairs,
      });
    }
  }

  options.sort((a, b) => {
    if (b.combinedG9Effective !== a.combinedG9Effective) {
      return b.combinedG9Effective - a.combinedG9Effective;
    }
    if (b.ownedSidesG9 !== a.ownedSidesG9) {
      return b.ownedSidesG9 - a.ownedSidesG9;
    }
    if (b.minG9Effective !== a.minG9Effective) {
      return b.minG9Effective - a.minG9Effective;
    }
    if (b.combinedG8Effective !== a.combinedG8Effective) {
      return b.combinedG8Effective - a.combinedG8Effective;
    }
    if (b.g8CrossPairs !== a.g8CrossPairs) {
      return b.g8CrossPairs - a.g8CrossPairs;
    }
    if (a.g10Id !== b.g10Id) return a.g10Id.localeCompare(b.g10Id);
    if (a.g9A !== b.g9A) return a.g9A.localeCompare(b.g9A);
    return a.g9B.localeCompare(b.g9B);
  });

  return options;
}

function selectNeutralG1(
  species: SpeciesId,
  stock: SpeciesStock,
  g9A: string,
  g9B: string,
  forcedG1Id?: string | null
): {
  neutralG1Id: string | null;
  hasCrossG10Recipe: boolean;
  crossG10IdByG9: Record<string, string | null>;
} {
  const meta = SPECIES_REGISTRY[species];
  const g1Nodes = meta.nodes.filter((n) => n.generation === 1);
  if (g1Nodes.length === 0) {
    return {
      neutralG1Id: null,
      hasCrossG10Recipe: false,
      crossG10IdByG9: { [g9A]: null, [g9B]: null },
    };
  }

  // Respect explicit user-locked G1 color if valid for this species
  if (forcedG1Id && meta.byId[forcedG1Id]?.generation === 1) {
    const crossA = findCrossG10Id(species, g9A, forcedG1Id);
    const crossB = findCrossG10Id(species, g9B, forcedG1Id);
    return {
      neutralG1Id: forcedG1Id,
      hasCrossG10Recipe: crossA !== null || crossB !== null,
      crossG10IdByG9: {
        [g9A]: crossA,
        [g9B]: crossB,
      },
    };
  }

  // Strictly prefer G1 colors that form NO G10 recipe with g9A or g9B.
  const cleanG1s = g1Nodes.filter(
    (g1) =>
      findCrossG10Id(species, g9A, g1.id) === null &&
      findCrossG10Id(species, g9B, g1.id) === null
  );

  const hasCrossG10Recipe = cleanG1s.length === 0;
  const candidates = cleanG1s.length > 0 ? cleanG1s : g1Nodes;

  const ranked = [...candidates].sort((a: MountNode, b: MountNode) => {
    const scA = getCounts(stock, a.id);
    const scB = getCounts(stock, b.id);
    const actA = getActiveTotal(scA);
    const actB = getActiveTotal(scB);
    if (actB !== actA) return actB - actA;
    const fecA = scA.fecond.M + scA.fecond.F;
    const fecB = scB.fecond.M + scB.fecond.F;
    if (fecB !== fecA) return fecB - fecA;
    const totA = getTotalOwned(scA);
    const totB = getTotalOwned(scB);
    if (totB !== totA) return totB - totA;
    return a.id.localeCompare(b.id);
  });

  const chosenId = ranked[0].id;
  return {
    neutralG1Id: chosenId,
    hasCrossG10Recipe,
    crossG10IdByG9: {
      [g9A]: findCrossG10Id(species, g9A, chosenId),
      [g9B]: findCrossG10Id(species, g9B, chosenId),
    },
  };
}

/**
 * Symmetric mono-sex deadlock detection between the two target G9 parents.
 * Returns the missing sex ONLY when both G9s have stock > 0 yet possible cross-sex pairs === 0.
 */
function detectPairMonoSexDeadlock(scA: StockCounts, scB: StockCounts): Sex | null {
  const totalAM = scA.fecond.M + scA.fertile.M + scA.sterile.M;
  const totalAF = scA.fecond.F + scA.fertile.F + scA.sterile.F;
  const totalBM = scB.fecond.M + scB.fertile.M + scB.sterile.M;
  const totalBF = scB.fecond.F + scB.fertile.F + scB.sterile.F;
  if (totalAM + totalAF === 0 || totalBM + totalBF === 0) return null;

  const rawCrossPairs = Math.min(totalAM, totalBF) + Math.min(totalAF, totalBM);
  if (rawCrossPairs > 0) return null;

  if (totalAM > 0 && totalBM > 0 && totalAF === 0 && totalBF === 0) return 'F';
  if (totalAF > 0 && totalBF > 0 && totalAM === 0 && totalBM === 0) return 'M';
  return null;
}

function evaluatePairDeadlockAnimakina(
  g9Id: string,
  pairDeadlockMissingSex: Sex | null,
  ratePercent: number,
  optimalLevelFor100: number,
  reasonPrefix: string,
  isEn: boolean
): MakinaRecommendation {
  if (pairDeadlockMissingSex !== null) {
    const missingLabel = pairDeadlockMissingSex === 'M' ? '♂' : '♀';
    return {
      type: pairDeadlockMissingSex === 'M' ? 'animakina_M' : 'animakina_F',
      minMakinaGen: 9,
      effectiveRate: ratePercent,
      baseRate: ratePercent,
      optimalLevelFor100,
      reason: isEn
        ? `${reasonPrefix}: sex deadlock between the two G9s (no cross pair possible, 0 ${missingLabel}). Animakina ${missingLabel} recommended to unblock the loop.`
        : `${reasonPrefix} : blocage de sexe entre les deux G9 (aucune paire croisée possible, 0 ${missingLabel}). Animakina ${missingLabel} conseillée pour débloquer la boucle.`,
    };
  }

  return makeNoMakinaRecommendation(
    9,
    ratePercent,
    optimalLevelFor100,
    isEn
      ? `Routine Genetons farm (${g9Id}): no Optimakina by default (${ratePercent}% rate).`
      : `Farm Génétons routine (${g9Id}) : sans Optimakina par défaut (taux ${ratePercent}%).`
  );
}

/**
 * Isolated Level 2 Généton Loop planner (G9 -> G10 stationary farm with pure G1 duplication
 * and dedicated G1-carrier tracking). Never touches or imports demandSolver.ts.
 */
export function buildGenetonPlan(
  species: SpeciesId,
  stock: SpeciesStock,
  carriers: GenetonCarriersStock,
  settings: SpeciesSettings,
  options?: BuildGenetonPlanOptions
): GenetonPlan {
  const meta = SPECIES_REGISTRY[species];
  const locale: Locale = options?.locale ?? 'fr';
  const isEn = locale === 'en';
  const nodeName = (id: string) => {
    const n = meta.byId[id];
    if (!n) return id;
    return isEn ? n.nameEn : n.name;
  };
  const almanaxBonusActive = options?.almanaxBonusActive ?? false;
  const parentLevel = Math.max(1, Math.min(200, settings.parentLevel ?? 40));
  const duplicationLevel = Math.max(
    1,
    Math.min(200, Math.round(settings.genetonDuplicationLevel ?? DEFAULT_GENETON_DUPLICATION_LEVEL))
  );
  const seedFloor = clampSeedFloor(settings.genetonSeedFloor);
  const duplicationEnabled = settings.genetonEnableDuplication ?? true;
  const highLevelWarning = parentLevel > HIGH_LEVEL_WARNING_THRESHOLD;

  const targetRatePercent = computeTargetGenRate(
    parentLevel,
    parentLevel,
    false,
    almanaxBonusActive
  );
  const p = targetRatePercent / 100;
  const duplicationRatePercent = computeTargetGenRate(
    duplicationLevel,
    duplicationLevel,
    false,
    almanaxBonusActive
  );
  const pDup = duplicationRatePercent / 100;
  const optimalLevelFor100 = computeLevelFor100Percent(false, almanaxBonusActive);

  // 1. Target G10 selection (G9 x G9 -> G10)
  const allG9G9Options = collectG9G9Recipes(species, stock);
  const availableG10Targets = Array.from(
    new Set(allG9G9Options.map((o) => o.g10Id))
  ).sort();
  const availableG1Ids = meta.nodes
    .filter((n) => n.generation === 1)
    .map((n) => n.id)
    .sort();

  const requestedG10Id = settings.genetonTargetG10Id ?? null;
  const filteredOptions =
    requestedG10Id && availableG10Targets.includes(requestedG10Id)
      ? allG9G9Options.filter((o) => o.g10Id === requestedG10Id)
      : allG9G9Options;

  const chosenOption = filteredOptions[0] ?? null;

  if (!chosenOption) {
    return {
      species,
      selectedG10Id: null,
      parentG9Pair: null,
      neutralG1Id: null,
      hasCrossG10Recipe: false,
      crossG10IdByG9: {},
      loopStatus: 'no_g9',
      loopStatusMessage: isEn
        ? 'No G9 × G9 → G10 recipe available for this species.'
        : 'Aucune recette G9 × G9 → G10 disponible pour cette espèce.',
      g9ActiveCounts: {},
      missingG9Ids: [],
      availableG10Targets,
      availableG1Ids,
      availableG8Recipes: [],
      productionLines: [],
      duplicationG9Lines: [],
      duplicationCarrierLines: [],
      g8FallbackLines: [],
      g10BonusLines: [],
      restingMounts: [],
      summary: {
        totalPlannedMatings: 0,
        productionMatings: 0,
        duplicationG9Matings: 0,
        duplicationCarrierMatings: 0,
        g8FallbackMatings: 0,
        g10BonusMatings: 0,
        expectedGenetonsProduction: 0,
        expectedGenetonsDuplicationG9: 0,
        expectedGenetonsG8Fallback: 0,
        expectedGenetonsTotal: 0,
        equivalentPowerfulScrolls: 0,
        equivalentSmallScrolls: 0,
        targetRatePercent,
        duplicationLevel,
        duplicationRatePercent,
        seedFloor,
        duplicationEnabled,
        highLevelWarning,
      },
      enclosureItems: [],
      cloningPairs: [],
      carrierCloningPairs: [],
      mixedCloningPairs: [],
      extractions: [],
      releaseItems: [],
      heldForNextCycle: [],
      protectedOutOfLoop: [],
      captureSuggestions: [],
    };
  }

  const selectedG10Id = chosenOption.g10Id;
  const g9A = chosenOption.g9A;
  const g9B = chosenOption.g9B;
  const parentG9Pair: [string, string] = [g9A, g9B];
  const g9Set = new Set<string>(parentG9Pair);

  const scA = getCounts(stock, g9A);
  const scB = getCounts(stock, g9B);
  const totalA = getTotalOwned(scA);
  const totalB = getTotalOwned(scB);
  const missingG9Ids: string[] = [];
  if (totalA === 0) missingG9Ids.push(g9A);
  if (totalB === 0) missingG9Ids.push(g9B);

  const g8RecipesA = getG8RecipesForG9(species, g9A);
  const g8RecipesB = getG8RecipesForG9(species, g9B);
  const g8ParentIds = new Set<string>();
  const availableG8Recipes: GenetonPlan['availableG8Recipes'] = [];

  for (const [targetG9Id, recipes] of [
    [g9A, g8RecipesA],
    [g9B, g8RecipesB],
  ] as const) {
    for (const [rA, rB] of recipes) {
      g8ParentIds.add(rA);
      g8ParentIds.add(rB);
      const scRA = getCounts(stock, rA);
      const scRB = getCounts(stock, rB);
      const effRAM = scRA.fecond.M + scRA.fertile.M + Math.floor(scRA.sterile.M / 2);
      const effRAF = scRA.fecond.F + scRA.fertile.F + Math.floor(scRA.sterile.F / 2);
      const effRBM = scRB.fecond.M + scRB.fertile.M + Math.floor(scRB.sterile.M / 2);
      const effRBF = scRB.fecond.F + scRB.fertile.F + Math.floor(scRB.sterile.F / 2);
      availableG8Recipes.push({
        targetG9Id,
        parentA: rA,
        parentB: rB,
        effectivePairs: Math.min(effRAM, effRBF) + Math.min(effRBM, effRAF),
      });
    }
  }

  const nameA = nodeName(g9A);
  const nameB = nodeName(g9B);

  const { neutralG1Id, hasCrossG10Recipe, crossG10IdByG9 } = selectNeutralG1(
    species,
    stock,
    g9A,
    g9B,
    settings.genetonDuplicationG1Id
  );
  const pairDeadlockMissingSex = detectPairMonoSexDeadlock(scA, scB);

  // Clone mutable fecond pools for strict conservation (never mutate caller inputs)
  const remFecond: Record<string, SexCounts> = {};
  for (const [nodeId, sc] of Object.entries(stock)) {
    remFecond[nodeId] = { M: Math.max(0, sc.fecond.M), F: Math.max(0, sc.fecond.F) };
  }
  const getRem = (nodeId: string): SexCounts => {
    if (!remFecond[nodeId]) remFecond[nodeId] = { M: 0, F: 0 };
    return remFecond[nodeId];
  };

  const remCarrierFecond: Record<string, SexCounts> = {};
  for (const [g9Id, sc] of Object.entries(carriers)) {
    remCarrierFecond[g9Id] = { M: Math.max(0, sc.fecond.M), F: Math.max(0, sc.fecond.F) };
  }
  const getRemCarrier = (g9Id: string): SexCounts => {
    if (!remCarrierFecond[g9Id]) remCarrierFecond[g9Id] = { M: 0, F: 0 };
    return remCarrierFecond[g9Id];
  };

  // 2. Phase 2 — Mating plan
  const productionLines: GenetonProductionLine[] = [];
  const duplicationG9Lines: GenetonDuplicationG9Line[] = [];
  const duplicationCarrierLines: GenetonDuplicationCarrierLine[] = [];
  const g8FallbackLines: GenetonG8FallbackLine[] = [];
  const g10BonusLines: GenetonG10BonusLine[] = [];

  // 2a. Production G9A x G9B -> G10 respecting seedFloor when duplication is enabled
  const activeA = getActiveTotal(scA);
  const activeB = getActiveTotal(scB);
  const prodBudgetA = duplicationEnabled ? Math.max(0, activeA - seedFloor) : activeA;
  const prodBudgetB = duplicationEnabled ? Math.max(0, activeB - seedFloor) : activeB;

  const remA = getRem(g9A);
  const remB = getRem(g9B);
  const maxDir1 = Math.min(remA.M, remB.F); // g9A M x g9B F
  const maxDir2 = Math.min(remB.M, remA.F); // g9B M x g9A F
  const prodCap = Math.min(prodBudgetA, prodBudgetB, maxDir1 + maxDir2);
  const prodConsumed: Record<string, SexCounts> = {
    [g9A]: { M: 0, F: 0 },
    [g9B]: { M: 0, F: 0 },
  };

  if (prodCap > 0) {
    // Split evenly between both directions to keep sex balance on remaining stock
    const half = Math.floor(prodCap / 2);
    let count1 = Math.min(maxDir1, half);
    const count2 = Math.min(maxDir2, prodCap - count1);
    if (count1 + count2 < prodCap) {
      count1 = Math.min(maxDir1, prodCap - count2);
    }

    const expectedPerMating = round2(GENETON_G9_G9_GAIN * p);
    const prodMakina = makeNoMakinaRecommendation(
      10,
      targetRatePercent,
      optimalLevelFor100,
      isEn
        ? `Genetons farm (${GENETON_G9_G9_GAIN} × ${targetRatePercent}%): no Optimakina by default.`
        : `Farm Génétons (${GENETON_G9_G9_GAIN} × ${targetRatePercent}%) : sans Optimakina par défaut.`
    );

    if (count1 > 0) {
      remA.M -= count1;
      remB.F -= count1;
      prodConsumed[g9A].M += count1;
      prodConsumed[g9B].F += count1;
      productionLines.push({
        id: `geneton_prod__${g9A}_M__${g9B}_F__${selectedG10Id}`,
        maleId: g9A,
        femaleId: g9B,
        targetG10Id: selectedG10Id,
        plannedCount: count1,
        targetRatePercent,
        genetonsPerSuccess: GENETON_G9_G9_GAIN,
        expectedGenetonsPerMating: expectedPerMating,
        expectedGenetonsTotal: round2(expectedPerMating * count1),
        makina: prodMakina,
      });
    }
    if (count2 > 0) {
      remB.M -= count2;
      remA.F -= count2;
      prodConsumed[g9B].M += count2;
      prodConsumed[g9A].F += count2;
      productionLines.push({
        id: `geneton_prod__${g9B}_M__${g9A}_F__${selectedG10Id}`,
        maleId: g9B,
        femaleId: g9A,
        targetG10Id: selectedG10Id,
        plannedCount: count2,
        targetRatePercent,
        genetonsPerSuccess: GENETON_G9_G9_GAIN,
        expectedGenetonsPerMating: expectedPerMating,
        expectedGenetonsTotal: round2(expectedPerMating * count2),
        makina: prodMakina,
      });
    }
  }

  const loopStatus: GenetonLoopStatus =
    missingG9Ids.length === 2
      ? 'no_g9'
      : missingG9Ids.length === 1
      ? 'single_g9'
      : productionLines.length > 0
      ? 'producing'
      : 'bootstrapping';

  const g9ActiveCounts: Record<string, number> = {
    [g9A]: activeA,
    [g9B]: activeB,
  };

  const prodThreshold = duplicationEnabled ? seedFloor + 1 : 1;
  const reserveReached = activeA >= seedFloor && activeB >= seedFloor;
  const loopStatusMessage = isEn
    ? loopStatus === 'producing'
      ? `G9×G9 production active: ${nameA} × ${nameB} → ${nodeName(selectedG10Id)} (+1,000 genetons / success).`
      : loopStatus === 'bootstrapping'
      ? reserveReached
        ? `Bootstrapping G9 (${nameA} ${activeA}/${prodThreshold} · ${nameB} ${activeB}/${prodThreshold}): reserve reached, production starts at ${prodThreshold}+ (opposite breedable pair).`
        : `Bootstrapping G9 (${nameA} ${activeA}/${prodThreshold} · ${nameB} ${activeB}/${prodThreshold}): prioritize duplication and paddock before G9 × G9 → G10.`
      : loopStatus === 'single_g9'
      ? `Only one G9 owned (${missingG9Ids[0] === g9A ? nameB : nameA}): duplication active on it. Raise or acquire ${nodeName(missingG9Ids[0])} to start G9×G9 → G10.`
      : availableG8Recipes.some((r) => r.effectivePairs > 0)
      ? `No G9 owned: G8 → G9 pairs available in stock to seed the strain (${nameA} / ${nameB}).`
      : `No G9 owned: switch to Goal G9 or acquire a ${nameA} / ${nameB} pair.`
    : loopStatus === 'producing'
    ? `Production G9×G9 active : ${nameA} × ${nameB} → ${meta.byId[selectedG10Id]?.name ?? selectedG10Id} (+1 000 génétons / succès).`
    : loopStatus === 'bootstrapping'
    ? reserveReached
      ? `Amorçage G9 (${nameA} ${activeA}/${prodThreshold} · ${nameB} ${activeB}/${prodThreshold}) : réserve atteinte, prod dès ${prodThreshold}+ (en couple fécond opposé).`
      : `Amorçage G9 (${nameA} ${activeA}/${prodThreshold} · ${nameB} ${activeB}/${prodThreshold}) : duplication et enclos prioritaires avant de lancer G9 × G9 → G10.`
    : loopStatus === 'single_g9'
    ? `Une seule G9 possédée (${missingG9Ids[0] === g9A ? nameB : nameA}) : duplication active sur celle-ci. Monte ou acquiers ${meta.byId[missingG9Ids[0]]?.name ?? missingG9Ids[0]} pour démarrer le G9×G9 → G10.`
    : availableG8Recipes.some((r) => r.effectivePairs > 0)
    ? `Aucune G9 possédée : couples G8 → G9 disponibles en stock pour lancer la souche (${nameA} / ${nameB}).`
    : `Aucune G9 possédée : passe en mode Objectif G9 ou acquiers un couple ${nameA} / ${nameB}.`;

  // 2b. Duplication G9 x G1 pure (when enabled & neutralG1Id available)
  if (duplicationEnabled && neutralG1Id) {
    const remG1 = getRem(neutralG1Id);
    const dupG9Buckets = new Map<string, { g9NodeId: string; g9Sex: Sex; count: number }>();
    const dupG9PlannedByNode: Record<string, number> = { [g9A]: 0, [g9B]: 0 };

    // Fair round-robin favoring the scarcer G9 (lowest active + already planned dup count)
    while (true) {
      const candidates = parentG9Pair
        .map((g9Id) => {
          const r = getRem(g9Id);
          const canM = r.M > 0 && remG1.F > 0;
          const canF = r.F > 0 && remG1.M > 0;
          if (!canM && !canF) return null;
          const weight = getActiveTotal(getCounts(stock, g9Id)) + (dupG9PlannedByNode[g9Id] ?? 0);
          return { g9Id, canM, canF, weight };
        })
        .filter((c): c is NonNullable<typeof c> => c !== null)
        .sort((x, y) => x.weight - y.weight || x.g9Id.localeCompare(y.g9Id));

      if (candidates.length === 0) break;
      const pick = candidates[0];
      const r = getRem(pick.g9Id);

      // Prefer consuming the sex with higher remaining count on the G9
      const chosenSex: Sex =
        pick.canM && pick.canF
          ? r.M >= r.F
            ? 'M'
            : 'F'
          : pick.canM
          ? 'M'
          : 'F';
      const g1Sex = oppositeSex(chosenSex);

      r[chosenSex] -= 1;
      remG1[g1Sex] -= 1;
      dupG9PlannedByNode[pick.g9Id] = (dupG9PlannedByNode[pick.g9Id] ?? 0) + 1;

      const key = `${pick.g9Id}__${chosenSex}`;
      const existing = dupG9Buckets.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        dupG9Buckets.set(key, { g9NodeId: pick.g9Id, g9Sex: chosenSex, count: 1 });
      }
    }

    for (const bucket of dupG9Buckets.values()) {
      const g1Sex = oppositeSex(bucket.g9Sex);
      const maleId = bucket.g9Sex === 'M' ? bucket.g9NodeId : neutralG1Id;
      const femaleId = bucket.g9Sex === 'F' ? bucket.g9NodeId : neutralG1Id;
      const crossG10Id = crossG10IdByG9[bucket.g9NodeId] ?? null;
      const expectedGenPerMating = crossG10Id ? round2(GENETON_G9_G1_GAIN * pDup) : 0;

      // Never recommend Animakina on G9 x G1 when a cross G10 recipe exists (wasted on G10 bicolors & carriers)
      const dupMakina = hasCrossG10Recipe
        ? makeNoMakinaRecommendation(
            9,
            duplicationRatePercent,
            optimalLevelFor100,
            isEn
              ? 'Bicolor G9 × G1 duplication: no Optimakina or Animakina.'
              : 'Duplication G9 × G1 bicolore : sans Optimakina ni Animakina.'
          )
        : evaluatePairDeadlockAnimakina(
            bucket.g9NodeId,
            pairDeadlockMissingSex,
            duplicationRatePercent,
            optimalLevelFor100,
            isEn ? 'G9 × G1 duplication' : 'Duplication G9 × G1',
            isEn
          );

      duplicationG9Lines.push({
        id: `geneton_dup_g9__${bucket.g9NodeId}_${bucket.g9Sex}__${neutralG1Id}_${g1Sex}`,
        g9NodeId: bucket.g9NodeId,
        g9Sex: bucket.g9Sex,
        g1NodeId: neutralG1Id,
        g1Sex,
        maleId,
        femaleId,
        plannedCount: bucket.count,
        duplicationLevel,
        targetRatePercent: duplicationRatePercent,
        crossG10Id,
        expectedGenetonsPerMating: expectedGenPerMating,
        expectedGenetonsTotal: round2(expectedGenPerMating * bucket.count),
        expectedG9PerMating: round2(pDup),
        expectedCarrierPerMating: round2(1 - pDup),
        expectedG10PerMating: crossG10Id ? round2(pDup) : 0,
        makina: dupMakina,
      });
    }

    // 2c. Duplication G1 carrier of [G9] x G1 pure
    const dupCarrierBuckets = new Map<string, { g9NodeId: string; carrierSex: Sex; count: number }>();
    const dupCarrierPlannedByNode: Record<string, number> = { [g9A]: 0, [g9B]: 0 };

    while (true) {
      const candidates = parentG9Pair
        .map((g9Id) => {
          const rc = getRemCarrier(g9Id);
          const canM = rc.M > 0 && remG1.F > 0;
          const canF = rc.F > 0 && remG1.M > 0;
          if (!canM && !canF) return null;
          const weight =
            getActiveTotal(getCounts(stock, g9Id)) + (dupCarrierPlannedByNode[g9Id] ?? 0);
          return { g9Id, canM, canF, weight };
        })
        .filter((c): c is NonNullable<typeof c> => c !== null)
        .sort((x, y) => x.weight - y.weight || x.g9Id.localeCompare(y.g9Id));

      if (candidates.length === 0) break;
      const pick = candidates[0];
      const rc = getRemCarrier(pick.g9Id);

      const chosenSex: Sex =
        pick.canM && pick.canF
          ? rc.M >= rc.F
            ? 'M'
            : 'F'
          : pick.canM
          ? 'M'
          : 'F';
      const g1Sex = oppositeSex(chosenSex);

      rc[chosenSex] -= 1;
      remG1[g1Sex] -= 1;
      dupCarrierPlannedByNode[pick.g9Id] = (dupCarrierPlannedByNode[pick.g9Id] ?? 0) + 1;

      const key = `${pick.g9Id}__${chosenSex}`;
      const existing = dupCarrierBuckets.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        dupCarrierBuckets.set(key, { g9NodeId: pick.g9Id, carrierSex: chosenSex, count: 1 });
      }
    }

    for (const bucket of dupCarrierBuckets.values()) {
      const g1Sex = oppositeSex(bucket.carrierSex);
      const maleId = bucket.carrierSex === 'M' ? `carrier:${bucket.g9NodeId}` : neutralG1Id;
      const femaleId = bucket.carrierSex === 'F' ? `carrier:${bucket.g9NodeId}` : neutralG1Id;
      duplicationCarrierLines.push({
        id: `geneton_dup_carrier__${bucket.g9NodeId}_${bucket.carrierSex}__${neutralG1Id}_${g1Sex}`,
        g9NodeId: bucket.g9NodeId,
        carrierSex: bucket.carrierSex,
        g1NodeId: neutralG1Id,
        g1Sex,
        maleId,
        femaleId,
        plannedCount: bucket.count,
        isGeneticHeredityRoll: true,
        probabilityModel: 'genetic_heredity',
        targetRatePercent: null,
        expectedGenetonsPerMating: 0,
        expectedGenetonsTotal: 0,
        makina: makeNoMakinaRecommendation(
          1,
          0,
          optimalLevelFor100,
          isEn
            ? 'Pure heredity roll (tree): two G1s of the same color have no target recipe.'
            : 'Tirage d’hérédité pure (arbre) : deux G1 de même couleur n’ont pas de recette cible.'
        ),
      });
    }
  }

  // 2d. Double tier G8 x G8 -> g9A / g9B
  const g8FallbackMakinaByG9 = (g9Id: string) =>
    evaluatePairDeadlockAnimakina(
      g9Id,
      pairDeadlockMissingSex,
      targetRatePercent,
      optimalLevelFor100,
      isEn ? 'G8 → G9 reinforcement' : 'Renfort G8 → G9',
      isEn
    );

  const g8ExpectedPerMating = round2(GENETON_G8_G8_GAIN * p);
  for (const [targetG9Id, recipes] of [
    [g9A, g8RecipesA],
    [g9B, g8RecipesB],
  ] as const) {
    for (const [rA, rB] of recipes) {
      const remRA = getRem(rA);
      const remRB = getRem(rB);

      if (rA === rB) {
        const count = Math.min(remRA.M, remRA.F);
        if (count > 0) {
          remRA.M -= count;
          remRA.F -= count;
          g8FallbackLines.push({
            id: `geneton_g8__${rA}_M__${rB}_F__${targetG9Id}`,
            maleId: rA,
            femaleId: rB,
            targetG9Id,
            plannedCount: count,
            targetRatePercent,
            genetonsPerSuccess: GENETON_G8_G8_GAIN,
            expectedGenetonsPerMating: g8ExpectedPerMating,
            expectedGenetonsTotal: round2(g8ExpectedPerMating * count),
            makina: g8FallbackMakinaByG9(targetG9Id),
          });
        }
        continue;
      }

      const c1 = Math.min(remRA.M, remRB.F);
      if (c1 > 0) {
        remRA.M -= c1;
        remRB.F -= c1;
        g8FallbackLines.push({
          id: `geneton_g8__${rA}_M__${rB}_F__${targetG9Id}`,
          maleId: rA,
          femaleId: rB,
          targetG9Id,
          plannedCount: c1,
          targetRatePercent,
          genetonsPerSuccess: GENETON_G8_G8_GAIN,
          expectedGenetonsPerMating: g8ExpectedPerMating,
          expectedGenetonsTotal: round2(g8ExpectedPerMating * c1),
          makina: g8FallbackMakinaByG9(targetG9Id),
        });
      }

      const c2 = Math.min(remRB.M, remRA.F);
      if (c2 > 0) {
        remRB.M -= c2;
        remRA.F -= c2;
        g8FallbackLines.push({
          id: `geneton_g8__${rB}_M__${rA}_F__${targetG9Id}`,
          maleId: rB,
          femaleId: rA,
          targetG9Id,
          plannedCount: c2,
          targetRatePercent,
          genetonsPerSuccess: GENETON_G8_G8_GAIN,
          expectedGenetonsPerMating: g8ExpectedPerMating,
          expectedGenetonsTotal: round2(g8ExpectedPerMating * c2),
          makina: g8FallbackMakinaByG9(targetG9Id),
        });
      }
    }
  }

  // 2e. G10 bonus matings (same color G10 M x G10 F already fecond -> 0 geneton, +50% extraction resources)
  const g10Nodes = meta.nodes
    .filter((n) => n.generation === 10)
    .sort((a, b) => a.id.localeCompare(b.id));

  for (const g10Node of g10Nodes) {
    const r = getRem(g10Node.id);
    const pairs = Math.min(r.M, r.F);
    if (pairs > 0) {
      r.M -= pairs;
      r.F -= pairs;
      g10BonusLines.push({
        id: `geneton_g10bonus__${g10Node.id}`,
        g10Id: g10Node.id,
        maleId: g10Node.id,
        femaleId: g10Node.id,
        plannedCount: pairs,
        expectedGenetonsPerMating: 0,
        expectedGenetonsTotal: 0,
        bonusResourcesPercent: 50,
      });
    }
  }

  // Resting mounts (exact remaining fecond mounts for conservation visibility)
  const restingMounts: GenetonRestingMount[] = [];
  for (const [nodeId, r] of Object.entries(remFecond)) {
    const node = meta.byId[nodeId];
    for (const sex of ['M', 'F'] as Sex[]) {
      if (r[sex] <= 0) continue;
      let reason = isEn ? 'Awaiting partner.' : 'En attente de partenaire.';
      if (g9Set.has(nodeId)) {
        reason = duplicationEnabled
          ? isEn
            ? `Reserved breedable G9 · awaiting pure G1 (${oppositeSex(sex)}) or G9 partner.`
            : `G9 féconde réservée · en attente de G1 pure (${oppositeSex(sex)}) ou partenaire G9.`
          : isEn
          ? 'Breedable G9 awaiting an opposite-sex G9 partner.'
          : 'G9 féconde en attente de partenaire G9 du sexe opposé.';
      } else if (nodeId === neutralG1Id) {
        reason = isEn
          ? 'Pure G1 held in reserve for duplication.'
          : 'G1 pure en réserve pour la duplication.';
      } else if (g8ParentIds.has(nodeId)) {
        reason = isEn
          ? 'Useful G8 awaiting a G8 partner to reinforce the G9 strain.'
          : 'G8 utile en attente de partenaire G8 pour renforcer la souche G9.';
      } else if (node?.generation === 10) {
        reason = isEn
          ? 'G10 without identical partner · direct extraction possible.'
          : 'G10 sans partenaire identique · extraction directe possible.';
      } else {
        reason = isEn
          ? 'Outside Geneton loop (kept by default).'
          : 'Hors boucle Généton (conservée par défaut).';
      }
      restingMounts.push({ nodeId, sex, count: r[sex], isCarrier: false, reason });
    }
  }
  for (const [g9Id, rc] of Object.entries(remCarrierFecond)) {
    for (const sex of ['M', 'F'] as Sex[]) {
      if (rc[sex] <= 0) continue;
      restingMounts.push({
        nodeId: g9Id,
        sex,
        count: rc[sex],
        isCarrier: true,
        reason: g9Set.has(g9Id)
          ? isEn
            ? `Carrier · ${nodeName(g9Id)} awaiting pure G1 (${oppositeSex(sex)}).`
            : `Porteuse · ${meta.byId[g9Id]?.name ?? g9Id} en attente de G1 pure (${oppositeSex(sex)}).`
          : isEn
          ? `Carrier · ${nodeName(g9Id)} outside active loop (kept).`
          : `Porteuse · ${meta.byId[g9Id]?.name ?? g9Id} hors boucle active (conservée).`,
      });
    }
  }

  // Summary metrics
  const productionMatings = productionLines.reduce((s, l) => s + l.plannedCount, 0);
  const duplicationG9Matings = duplicationG9Lines.reduce((s, l) => s + l.plannedCount, 0);
  const duplicationCarrierMatings = duplicationCarrierLines.reduce(
    (s, l) => s + l.plannedCount,
    0
  );
  const g8FallbackMatings = g8FallbackLines.reduce((s, l) => s + l.plannedCount, 0);
  const g10BonusMatings = g10BonusLines.reduce((s, l) => s + l.plannedCount, 0);

  const expectedGenetonsProduction = round2(
    productionLines.reduce((s, l) => s + l.expectedGenetonsTotal, 0)
  );
  const expectedGenetonsDuplicationG9 = round2(
    duplicationG9Lines.reduce((s, l) => s + l.expectedGenetonsTotal, 0)
  );
  const expectedGenetonsG8Fallback = round2(
    g8FallbackLines.reduce((s, l) => s + l.expectedGenetonsTotal, 0)
  );
  const expectedGenetonsTotal = round2(
    expectedGenetonsProduction +
      expectedGenetonsDuplicationG9 +
      expectedGenetonsG8Fallback
  );

  const summary: GenetonPlanSummary = {
    totalPlannedMatings:
      productionMatings +
      duplicationG9Matings +
      duplicationCarrierMatings +
      g8FallbackMatings +
      g10BonusMatings,
    productionMatings,
    duplicationG9Matings,
    duplicationCarrierMatings,
    g8FallbackMatings,
    g10BonusMatings,
    expectedGenetonsProduction,
    expectedGenetonsDuplicationG9,
    expectedGenetonsG8Fallback,
    expectedGenetonsTotal,
    equivalentPowerfulScrolls:
      Math.round((expectedGenetonsTotal / POWERFUL_SCROLL_GENETON_COST) * 10) / 10,
    equivalentSmallScrolls:
      Math.round((expectedGenetonsTotal / SMALL_SCROLL_GENETON_COST) * 10) / 10,
    targetRatePercent,
    duplicationLevel,
    duplicationRatePercent,
    seedFloor,
    duplicationEnabled,
    highLevelWarning,
  };

  // 3. Phase 3 — Enclosure Plan (g9A/g9B -> carriers of g9A/g9B -> G8 parents -> neutralG1 needed; NO G10!)
  const enclosureItems: GenetonEnclosureItem[] = [];
  for (const g9Id of parentG9Pair) {
    const sc = getCounts(stock, g9Id);
    const label = nodeName(g9Id);
    for (const sex of ['M', 'F'] as Sex[]) {
      if (sc.fertile[sex] > 0) {
        enclosureItems.push({
          nodeId: g9Id,
          sex,
          count: sc.fertile[sex],
          category: 'g9',
          priority: 1,
          isCarrier: false,
          label,
          reason: isEn
            ? 'Priority G9 strain for G9×G9 loop and duplication.'
            : 'Souche G9 prioritaire pour la boucle G9×G9 et la duplication.',
        });
      }
    }
  }

  for (const g9Id of parentG9Pair) {
    const cSc = getCounts(carriers, g9Id);
    const label = isEn ? `Carrier · ${nodeName(g9Id)}` : `Porteuse · ${nodeName(g9Id)}`;
    for (const sex of ['M', 'F'] as Sex[]) {
      if (cSc.fertile[sex] > 0) {
        enclosureItems.push({
          nodeId: g9Id,
          sex,
          count: cSc.fertile[sex],
          category: 'carrier',
          priority: 2,
          isCarrier: true,
          label,
          reason: isEn
            ? 'Priority G1 carrier to regenerate the G9 strain via pure G1.'
            : 'G1 porteuse prioritaire pour régénérer la souche G9 via G1 pure.',
        });
      }
    }
  }

  const sortedG8Ids = Array.from(g8ParentIds).sort();
  for (const g8Id of sortedG8Ids) {
    const sc = getCounts(stock, g8Id);
    const label = nodeName(g8Id);
    for (const sex of ['M', 'F'] as Sex[]) {
      if (sc.fertile[sex] > 0) {
        enclosureItems.push({
          nodeId: g8Id,
          sex,
          count: sc.fertile[sex],
          category: 'g8',
          priority: 3,
          isCarrier: false,
          label,
          reason: isEn
            ? 'Useful G8 parent to reinforce the G9 strain.'
            : 'Parent G8 utile pour renforcer la souche G9.',
        });
      }
    }
  }

  if (duplicationEnabled && neutralG1Id) {
    const g1Sc = getCounts(stock, neutralG1Id);
    const g1Name = nodeName(neutralG1Id);
    const remG1 = getRem(neutralG1Id);
    for (const sex of ['M', 'F'] as Sex[]) {
      const opp = oppositeSex(sex);
      const neededForOpp =
        getRem(g9A)[opp] +
        getCounts(stock, g9A).fertile[opp] +
        getRem(g9B)[opp] +
        getCounts(stock, g9B).fertile[opp] +
        getRemCarrier(g9A)[opp] +
        getCounts(carriers, g9A).fertile[opp] +
        getRemCarrier(g9B)[opp] +
        getCounts(carriers, g9B).fertile[opp];
      const missingNow = Math.max(0, neededForOpp - remG1[sex]);
      const toEnclose = Math.min(g1Sc.fertile[sex], missingNow);
      if (toEnclose > 0) {
        enclosureItems.push({
          nodeId: neutralG1Id,
          sex,
          count: toEnclose,
          category: 'neutral_g1',
          priority: 4,
          isCarrier: false,
          label: isEn ? `${g1Name} (wild / pure G1)` : `${g1Name} (G1 sauvage / pure)`,
          reason: isEn
            ? `Wild / pure G1 partner required to mate ${missingNow} remaining unpaired G9 / carrier ${sexSymbol(opp)}.`
            : `Partenaire G1 sauvage / pure requis pour accoupler ${missingNow} G9 / porteuse(s) ${sexSymbol(opp)} restant(s) sans partenaire.`,
        });
      }
    }
  }

  enclosureItems.sort(
    (a, b) =>
      a.priority - b.priority ||
      b.count - a.count ||
      a.nodeId.localeCompare(b.nodeId) ||
      a.sex.localeCompare(b.sex)
  );

  // 4. Phase 4 — Cloning (Pass 1: 100% same-sex, Pass 2: 50/50 mixed M+F), Extraction (>0 res), Release (0 res)
  const cloningPairs: GenetonCloningPair[] = [];
  const carrierCloningPairs: GenetonCarrierCloningPair[] = [];
  const mixedCloningPairs: GenetonMixedCloningPair[] = [];
  const extractions: ExtractionItem[] = [];
  const releaseItems: ExtractionItem[] = [];
  const heldForNextCycle: GenetonHeldItem[] = [];
  const protectedOutOfLoop: GenetonHeldItem[] = [];

  // 4a. Identical 100% cloning (Pass 1) + mixed 50/50 M+F (Pass 2) on g9A / g9B steriles
  for (const g9Id of parentG9Pair) {
    const sc = getCounts(stock, g9Id);
    const g9Name = nodeName(g9Id);
    for (const sex of ['M', 'F'] as Sex[]) {
      const pairs = Math.floor(sc.sterile[sex] / 2);
      if (pairs > 0) {
        cloningPairs.push({
          id: `geneton_clone_g9__${g9Id}_${sex}`,
          nodeId: g9Id,
          generation: 9,
          sex,
          repeatCount: pairs,
          priority: 1,
          explanation: isEn
            ? `100% identical cloning: ${pairs} pair${pairs > 1 ? 's' : ''} of sterile ${g9Name} ${sexSymbol(sex)}.`
            : `Clonage 100 % identique : ${pairs} paire(s) de ${g9Name} ${sexSymbol(sex)} stériles.`,
        });
      }
    }
    const remM = sc.sterile.M % 2;
    const remF = sc.sterile.F % 2;
    if (remM === 1 && remF === 1) {
      mixedCloningPairs.push({
        id: `geneton_clone_mixed_g9__${g9Id}`,
        nodeId: g9Id,
        generation: 9,
        isCarrier: false,
        priority: 1,
        explanation: isEn
          ? `50/50 mixed cloning: ${g9Name} ♂ + ♀ (100% color, 50/50 sex).`
          : `Clonage mixte 50/50 : ${g9Name} ♂ + ♀ (100 % couleur, 50/50 sexe).`,
      });
    } else if (remM === 1 || remF === 1) {
      heldForNextCycle.push({
        nodeId: g9Id,
        sex: remM === 1 ? 'M' : 'F',
        count: 1,
        generation: 9,
        status: 'sterile',
        isCarrier: false,
        isProtectedOutOfLoop: false,
        reason: isEn
          ? 'Odd sterile G9 kept for the next cloning wave.'
          : `Stérile G9 impaire conservée pour le prochain clonage.`,
      });
    }
  }

  // 4b. Identical 100% cloning (Pass 1) + mixed 50/50 M+F (Pass 2) on genetonCarriers[g9Id].sterile (same g9Id ONLY)
  const carrierG9Order = [
    ...parentG9Pair,
    ...Object.keys(carriers)
      .filter((id) => !g9Set.has(id) && meta.byId[id]?.generation === 9)
      .sort(),
  ];
  for (const g9Id of carrierG9Order) {
    const cSc = getCounts(carriers, g9Id);
    const g9Name = nodeName(g9Id);
    for (const sex of ['M', 'F'] as Sex[]) {
      const pairs = Math.floor(cSc.sterile[sex] / 2);
      if (pairs > 0) {
        carrierCloningPairs.push({
          id: `geneton_clone_carrier__${g9Id}_${sex}`,
          g9NodeId: g9Id,
          sex,
          repeatCount: pairs,
          explanation: isEn
            ? `100% cloning between carriers · ${g9Name} ${sexSymbol(sex)} only (never mix with a pure G1).`
            : `Clonage 100 % entre porteuses · ${g9Name} ${sexSymbol(sex)} uniquement (ne jamais mélanger avec une G1 pure).`,
        });
      }
    }
    const remM = cSc.sterile.M % 2;
    const remF = cSc.sterile.F % 2;
    if (remM === 1 && remF === 1) {
      mixedCloningPairs.push({
        id: `geneton_clone_mixed_carrier__${g9Id}`,
        nodeId: g9Id,
        generation: 1,
        isCarrier: true,
        priority: 2,
        explanation: isEn
          ? `50/50 mixed cloning between carriers · ${g9Name} ♂ + ♀ (never mix with a pure G1).`
          : `Clonage mixte 50/50 entre porteuses · ${g9Name} ♂ + ♀ (ne jamais mélanger avec une G1 pure).`,
      });
    } else if (remM === 1 || remF === 1) {
      heldForNextCycle.push({
        nodeId: g9Id,
        sex: remM === 1 ? 'M' : 'F',
        count: 1,
        generation: 1,
        status: 'sterile',
        isCarrier: true,
        isProtectedOutOfLoop: !g9Set.has(g9Id),
        reason: isEn
          ? `Odd sterile carrier · ${g9Name} kept (never mix with a pure G1).`
          : `Porteuse · ${g9Name} stérile impaire conservée (ne jamais mélanger avec une G1 pure).`,
      });
    }
  }

  // 4c. Identical 100% cloning (Pass 1) + mixed 50/50 M+F (Pass 2) on useful G8 parents of g9A / g9B
  for (const g8Id of sortedG8Ids) {
    const sc = getCounts(stock, g8Id);
    const g8Name = nodeName(g8Id);
    for (const sex of ['M', 'F'] as Sex[]) {
      const pairs = Math.floor(sc.sterile[sex] / 2);
      if (pairs > 0) {
        cloningPairs.push({
          id: `geneton_clone_g8__${g8Id}_${sex}`,
          nodeId: g8Id,
          generation: 8,
          sex,
          repeatCount: pairs,
          priority: 2,
          explanation: isEn
            ? `100% identical cloning: ${pairs} pair${pairs > 1 ? 's' : ''} of ${g8Name} ${sexSymbol(sex)} (useful G8 parent).`
            : `Clonage 100 % identique : ${pairs} paire(s) de ${g8Name} ${sexSymbol(sex)} (parent G8 utile).`,
        });
      }
    }
    const remM = sc.sterile.M % 2;
    const remF = sc.sterile.F % 2;
    if (remM === 1 && remF === 1) {
      mixedCloningPairs.push({
        id: `geneton_clone_mixed_g8__${g8Id}`,
        nodeId: g8Id,
        generation: 8,
        isCarrier: false,
        priority: 3,
        explanation: isEn
          ? `50/50 mixed cloning: ${g8Name} ♂ + ♀ (useful G8 parent).`
          : `Clonage mixte 50/50 : ${g8Name} ♂ + ♀ (parent G8 utile).`,
      });
    } else if (remM === 1 || remF === 1) {
      heldForNextCycle.push({
        nodeId: g8Id,
        sex: remM === 1 ? 'M' : 'F',
        count: 1,
        generation: 8,
        status: 'sterile',
        isCarrier: false,
        isProtectedOutOfLoop: false,
        reason: isEn
          ? 'Odd useful sterile G8 kept for the next cycle.'
          : 'Stérile G8 utile impaire conservée pour le prochain cycle.',
      });
    }
  }

  // 4d. Extractions: ONLY G10 (sterile + fertile) and surplus sterile neutralG1Id
  for (const g10Node of g10Nodes) {
    const sc = getCounts(stock, g10Node.id);
    for (const status of ['sterile', 'fertile'] as const) {
      for (const sex of ['M', 'F'] as Sex[]) {
        const count = sc[status][sex];
        if (count > 0) {
          extractions.push({
            nodeId: g10Node.id,
            sex,
            count,
            generation: 10,
            status,
            reason: 'g10_terminal',
            reasonLabel:
              status === 'sterile'
                ? isEn
                  ? 'Sterile G10 (final extraction)'
                  : 'G10 stérile (extraction finale)'
                : isEn
                ? 'Fertile G10 (final extraction, skip paddock)'
                : 'G10 non féconde (extraction finale sans enclos)',
            expectedResources: count * 10,
          });
        }
      }
    }
  }

  if (duplicationEnabled && neutralG1Id) {
    const g1Sc = getCounts(stock, neutralG1Id);
    const g1Name = meta.byId[neutralG1Id]?.name ?? neutralG1Id;
    const remG1 = getRem(neutralG1Id);
    const g1RemBelowBuffer: Record<Sex, { remSterile: number; stillBelow: boolean }> = {
      M: { remSterile: 0, stillBelow: false },
      F: { remSterile: 0, stillBelow: false },
    };

    for (const sex of ['M', 'F'] as Sex[]) {
      if (g1Sc.sterile[sex] <= 0) continue;
      const opp = oppositeSex(sex);

      // Total duplication demand for next/current cycle (all non-production G9 + carriers of opposite sex)
      const totalDuplicationNeed =
        Math.max(
          0,
          getCounts(stock, g9A).fecond[opp] +
            getCounts(stock, g9A).fertile[opp] -
            prodConsumed[g9A][opp]
        ) +
        Math.max(
          0,
          getCounts(stock, g9B).fecond[opp] +
            getCounts(stock, g9B).fertile[opp] -
            prodConsumed[g9B][opp]
        ) +
        getCounts(carriers, g9A).fecond[opp] +
        getCounts(carriers, g9A).fertile[opp] +
        getCounts(carriers, g9B).fecond[opp] +
        getCounts(carriers, g9B).fertile[opp];

      // Buffer target: keep active + planned clones up to max(2 * totalDuplicationNeed, 4) per sex
      const bufferTarget = Math.max(2 * totalDuplicationNeed, 4);
      const remainingActiveG1 = remG1[sex] + g1Sc.fertile[sex];
      const clonesNeeded = Math.max(0, bufferTarget - remainingActiveG1);
      const availablePairs = Math.floor(g1Sc.sterile[sex] / 2);
      const g1Pairs = Math.min(availablePairs, clonesNeeded);

      if (g1Pairs > 0) {
        cloningPairs.push({
          id: `geneton_clone_g1__${neutralG1Id}_${sex}`,
          nodeId: neutralG1Id,
          generation: 1,
          sex,
          repeatCount: g1Pairs,
          priority: 3,
          explanation: isEn
            ? `100% identical cloning: ${g1Pairs} pair${g1Pairs > 1 ? 's' : ''} of ${g1Name} ${sexSymbol(sex)} to maintain the duplication buffer (target ${bufferTarget}).`
            : `Clonage 100 % identique : ${g1Pairs} paire(s) de ${g1Name} ${sexSymbol(sex)} pour maintenir le tampon de duplication (objectif ${bufferTarget}).`,
        });
      }

      const remSterile = g1Sc.sterile[sex] - g1Pairs * 2;
      const stillBelowBuffer = remainingActiveG1 + g1Pairs < bufferTarget;
      g1RemBelowBuffer[sex] = { remSterile, stillBelow: stillBelowBuffer };
    }

    // Second pass on neutral G1 buffer: if both sexes have 1 leftover sterile below buffer, form 1 mixed 50/50 pair
    if (
      g1RemBelowBuffer.M.stillBelow &&
      g1RemBelowBuffer.F.stillBelow &&
      g1RemBelowBuffer.M.remSterile === 1 &&
      g1RemBelowBuffer.F.remSterile === 1
    ) {
      mixedCloningPairs.push({
        id: `geneton_clone_mixed_g1__${neutralG1Id}`,
        nodeId: neutralG1Id,
        generation: 1,
        isCarrier: false,
        priority: 4,
        explanation: isEn
          ? `50/50 mixed cloning: ${g1Name} ♂ + ♀ to maintain the duplication buffer.`
          : `Clonage mixte 50/50 : ${g1Name} ♂ + ♀ pour maintenir le tampon de duplication.`,
      });
      g1RemBelowBuffer.M.remSterile = 0;
      g1RemBelowBuffer.F.remSterile = 0;
    }

    for (const sex of ['M', 'F'] as Sex[]) {
      const { remSterile, stillBelow } = g1RemBelowBuffer[sex];
      if (remSterile <= 0) continue;
      if (stillBelow) {
        heldForNextCycle.push({
          nodeId: neutralG1Id,
          sex,
          count: remSterile,
          generation: 1,
          status: 'sterile',
          isCarrier: false,
          isProtectedOutOfLoop: false,
          reason: isEn
            ? 'Odd sterile wild/pure G1 kept for the duplication buffer.'
            : `Stérile G1 sauvage / pure impaire conservée pour le tampon de duplication.`,
        });
      } else {
        // Strictly separated from `extractions` (0 resource -> release only)
        releaseItems.push({
          nodeId: neutralG1Id,
          sex,
          count: remSterile,
          generation: 1,
          status: 'sterile',
          reason: 'sex_surplus',
          reasonLabel: isEn
            ? 'Sterile wild/pure G1 above the duplication buffer'
            : 'G1 sauvage / pure stérile au-delà du tampon de duplication',
          expectedResources: 0,
        });
      }
    }
  }

  // 4e. Strict protection of ALL non-G10 mounts outside the Geneton loop
  const loopNodeIds = new Set<string>([...g9Set, ...g8ParentIds]);
  if (duplicationEnabled && neutralG1Id) {
    loopNodeIds.add(neutralG1Id);
  }

  for (const [nodeId, sc] of Object.entries(stock)) {
    const node = meta.byId[nodeId];
    if (!node || node.generation === 10) continue;
    if (loopNodeIds.has(nodeId)) continue;

    for (const status of ['fecond', 'fertile', 'sterile'] as const) {
      for (const sex of ['M', 'F'] as Sex[]) {
        const count = sc[status][sex];
        if (count > 0) {
          const item: GenetonHeldItem = {
            nodeId,
            sex,
            count,
            generation: node.generation,
            status,
            isCarrier: false,
            isProtectedOutOfLoop: true,
            reason: isEn
              ? 'Outside Geneton loop (kept by default)'
              : 'Hors boucle Généton (conservée par défaut)',
          };
          protectedOutOfLoop.push(item);
          heldForNextCycle.push(item);
        }
      }
    }
  }

  // 5. Phase 5 — Exact pure G1 capture suggestions by sex
  // A wild G1 arrives in `fertile`, so deduct fecond + fertile + floor(sterile / 2).
  const captureSuggestions: CaptureSuggestion[] = [];
  if (duplicationEnabled && neutralG1Id) {
    const remG1 = getRem(neutralG1Id);
    const g1Fertile = getCounts(stock, neutralG1Id).fertile;
    const g1Sterile = getCounts(stock, neutralG1Id).sterile;
    const rawNeeds: {
      sex: Sex;
      immediateMissing: number;
      pipelineMissing: number;
      recommendedCount: number;
    }[] = [];

    for (const sex of ['M', 'F'] as Sex[]) {
      const opp = oppositeSex(sex);
      const immediateDemand =
        getRem(g9A)[opp] +
        getRem(g9B)[opp] +
        getRemCarrier(g9A)[opp] +
        getRemCarrier(g9B)[opp];
      const pipelineDemand =
        getCounts(stock, g9A).fertile[opp] +
        getCounts(stock, g9B).fertile[opp] +
        getCounts(carriers, g9A).fertile[opp] +
        getCounts(carriers, g9B).fertile[opp];

      const ownedEffectiveG1 =
        remG1[sex] + g1Fertile[sex] + Math.floor(g1Sterile[sex] / 2);

      const immediateMissing = Math.max(0, immediateDemand - ownedEffectiveG1);
      const leftoverG1 = Math.max(0, ownedEffectiveG1 - immediateDemand);
      const pipelineMissing = Math.max(0, pipelineDemand - leftoverG1);
      const recommendedCount = immediateMissing + pipelineMissing;
      if (recommendedCount > 0) {
        rawNeeds.push({ sex, immediateMissing, pipelineMissing, recommendedCount });
      }
    }

    const totalRec = rawNeeds.reduce((s, n) => s + n.recommendedCount, 0);
    const g1Name = nodeName(neutralG1Id);
    for (const need of rawNeeds) {
      const isImmediate = need.immediateMissing > 0;
      const opp = oppositeSex(need.sex);
      captureSuggestions.push({
        nodeId: neutralG1Id,
        sex: need.sex,
        urgency: isImmediate ? 'immediate' : 'pipeline',
        immediateCount: need.immediateMissing,
        urgentCount: need.immediateMissing,
        relayCount: need.pipelineMissing,
        recommendedCount: need.recommendedCount,
        priorityScore: isImmediate
          ? 1000 + need.immediateMissing * 10
          : 500 + need.pipelineMissing * 10,
        impactLabel: isImmediate
          ? isEn
            ? 'Immediate duplication'
            : 'Duplication immédiate'
          : isEn
          ? 'Paddock relay'
          : 'Relais enclos',
        proportionPercent:
          totalRec > 0 ? Math.round((need.recommendedCount / totalRec) * 100) : 100,
        reason: isEn
          ? isImmediate
            ? `${need.immediateMissing} ${g1Name} ${sexSymbol(need.sex)} missing for breedable G9 / carriers ${sexSymbol(opp)} (after deducting breedable + paddock + clones)${need.pipelineMissing > 0 ? ` · +${need.pipelineMissing} for paddock` : ''}.`
            : `${need.pipelineMissing} ${g1Name} ${sexSymbol(need.sex)} needed for G9 / carriers ${sexSymbol(opp)} in paddock (after deducting breedable + paddock + clones).`
          : isImmediate
          ? `${need.immediateMissing} ${g1Name} ${sexSymbol(need.sex)} manquante(s) pour les G9 / porteuses ${sexSymbol(opp)} fécondes (après déduction fécondes + enclos + clones)${need.pipelineMissing > 0 ? ` · +${need.pipelineMissing} pour l’enclos` : ''}.`
          : `${need.pipelineMissing} ${g1Name} ${sexSymbol(need.sex)} à prévoir pour les G9 / porteuses ${sexSymbol(opp)} en enclos (après déduction fécondes + enclos + clones).`,
      });
    }

    captureSuggestions.sort((a, b) => b.priorityScore - a.priorityScore);
  }

  return {
    species,
    selectedG10Id,
    parentG9Pair,
    neutralG1Id,
    hasCrossG10Recipe,
    crossG10IdByG9,
    loopStatus,
    loopStatusMessage,
    g9ActiveCounts,
    missingG9Ids,
    availableG10Targets,
    availableG1Ids,
    availableG8Recipes,
    productionLines,
    duplicationG9Lines,
    duplicationCarrierLines,
    g8FallbackLines,
    g10BonusLines,
    restingMounts,
    summary,
    enclosureItems,
    cloningPairs,
    carrierCloningPairs,
    mixedCloningPairs,
    extractions,
    releaseItems,
    heldForNextCycle,
    protectedOutOfLoop,
    captureSuggestions,
  };
}
