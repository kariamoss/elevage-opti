import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { SPECIES_REGISTRY } from '../data';
import { buildCloningPlan } from '../engine/cloningOptimizer';
import {
  MatingPlanResult,
  MatingReoptDiffSummary,
  ReoptimizeRemainingOptions,
  ReoptimizeRemainingResult,
  buildMatingPlan,
  computeReoptimizedRemainingLines,
} from '../engine/matingPlanner';
import { UnifiedImportResult } from '../engine/importExport';
import {
  createDemoBreedingState,
  createEmptyBreedingState,
  markTutorialDone,
  markTutorialPending,
  readTutorialStatus,
} from './demoTutorialState';
import {
  ActionLogEntry,
  ActionLogKind,
  appendActionLogEntry,
  clearStoredActionLog,
  computeStockDeltas,
  createActionLogEntry,
  readActionLog,
  writeActionLog,
} from '../utils/actionLog';

export { computeReoptimizedRemainingLines };
export type {
  MatingReoptDiffSummary,
  ReoptimizeRemainingOptions,
  ReoptimizeRemainingResult,
};
import {
  CaptureSession,
  CaptureSessionTarget,
  CaptureSuggestion,
  CloningPairPlan,
  ExtractionItem,
  FertilityStatus,
  GenerationCloningPlan,
  MakinaPolicy,
  MatingLine,
  Sex,
  SpeciesAchievements,
  SpeciesId,
  SpeciesMakinaPolicy,
  SpeciesSettings,
  SpeciesStock,
  StockCounts,
} from '../types/breeding';

export type ActiveTab =
  | 'stable'
  | 'mating'
  | 'cloning'
  | 'enclosure'
  | 'achievements'
  | 'tree'
  | 'guide';

export type StableSubTab = FertilityStatus | 'captures';

export type OnboardingStatus = 'pending' | 'in_progress' | 'completed' | 'dismissed';
export type OnboardingMode = 'none' | 'tool_tour' | 'beginner_guide';

export interface OnboardingState {
  status: OnboardingStatus;
  mode: OnboardingMode;
  beginnerStep: number;
  beginnerCollapsed?: boolean;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
  canUndo: boolean;
}

export interface PersistedState {
  version: number;
  activeSpecies: SpeciesId;
  activeTab: ActiveTab;
  isDemo?: boolean;
  onboarding: OnboardingState;
  stocks: Record<SpeciesId, SpeciesStock>;
  achievements: Record<SpeciesId, SpeciesAchievements>;
  settings: Record<SpeciesId, SpeciesSettings>;
  makinaPolicyBySpecies: Record<SpeciesId, SpeciesMakinaPolicy>;
  almanaxBonusActive: boolean;
  autoReoptimizeMating: boolean;
  sessionLines: Record<SpeciesId, MatingLine[] | null>;
  captureSessions: Record<SpeciesId, CaptureSession | null>;
  stats: Record<
    SpeciesId,
    {
      totalMatings: number;
      totalClones: number;
      totalExtractedMounts: number;
      totalExtractedResources: number;
      totalEstimatedGenetons: number;
    }
  >;
}

export interface ReoptimizeEvent {
  species: SpeciesId;
  lineIds: string[];
  nonce: number;
}

export type CelebrationKind = 'mount' | 'achievement' | 'species';

export interface CelebrationAnchor {
  x: number;
  y: number;
}

export interface CelebrationEvent {
  id: number;
  kind: CelebrationKind;
  species: SpeciesId;
  unlockedNodeIds: string[];
  completedGenerations: number[];
  completedSpecies: boolean;
  title: string;
  subtitle?: string;
  accentColors: string[];
  anchor?: CelebrationAnchor;
}

export function detectAchievementCelebration(
  species: SpeciesId,
  prevAch: SpeciesAchievements,
  nextAch: SpeciesAchievements
): Omit<CelebrationEvent, 'id'> | null {
  const meta = SPECIES_REGISTRY[species];
  const unlockedNodeIds: string[] = [];
  const accentColors: string[] = [];
  const seenColors = new Set<string>();

  const genCounts = new Map<number, { total: number; prevDone: number; nextDone: number }>();
  let totalNodes = 0;
  let prevTotalDone = 0;
  let nextTotalDone = 0;

  for (const node of meta.nodes) {
    const wasDone =
      node.generation === 1 ? !!prevAch.captures[node.id] : !!prevAch.births[node.id];
    const isNowDone =
      node.generation === 1 ? !!nextAch.captures[node.id] : !!nextAch.births[node.id];

    totalNodes++;
    if (wasDone) prevTotalDone++;
    if (isNowDone) nextTotalDone++;

    const entry = genCounts.get(node.generation) ?? {
      total: 0,
      prevDone: 0,
      nextDone: 0,
    };
    entry.total++;
    if (wasDone) entry.prevDone++;
    if (isNowDone) entry.nextDone++;
    genCounts.set(node.generation, entry);

    if (!wasDone && isNowDone) {
      unlockedNodeIds.push(node.id);
      for (const hex of node.colors) {
        if (!seenColors.has(hex) && accentColors.length < 4) {
          seenColors.add(hex);
          accentColors.push(hex);
        }
      }
    }
  }

  const completedGenerations: number[] = [];
  for (const [gen, counts] of Array.from(genCounts.entries()).sort((a, b) => a[0] - b[0])) {
    if (counts.total > 0 && counts.prevDone < counts.total && counts.nextDone === counts.total) {
      completedGenerations.push(gen);
    }
  }

  const completedSpecies =
    totalNodes > 0 && prevTotalDone < totalNodes && nextTotalDone === totalNodes;

  if (unlockedNodeIds.length === 0 && completedGenerations.length === 0 && !completedSpecies) {
    return null;
  }

  const kind: CelebrationKind = completedSpecies
    ? 'species'
    : completedGenerations.length > 0
    ? 'achievement'
    : 'mount';

  let title: string;
  let subtitle: string | undefined;

  if (completedSpecies) {
    title = `Tous les succès ${meta.labelPlural} validés !`;
    subtitle = `${nextTotalDone}/${totalNodes} montures · 10/10 générations`;
  } else if (completedGenerations.length === 1) {
    const gen = completedGenerations[0];
    const genTotal = genCounts.get(gen)?.total ?? 0;
    title = `Succès G${gen} validé !`;
    subtitle =
      gen === 1
        ? `${genTotal}/${genTotal} captures sauvages`
        : `${genTotal}/${genTotal} naissances G${gen}`;
  } else if (completedGenerations.length > 1) {
    title = `${completedGenerations.length} succès validés !`;
    subtitle = completedGenerations.map((g) => `G${g}`).join(' · ');
  } else {
    const firstNode = meta.byId[unlockedNodeIds[0]];
    if (unlockedNodeIds.length === 1 && firstNode) {
      title = `Nouvelle monture : ${firstNode.name}`;
      subtitle = `G${firstNode.generation} · ${
        firstNode.generation === 1 ? 'Première capture' : 'Première naissance'
      }`;
    } else {
      title = `${unlockedNodeIds.length} nouvelles montures obtenues`;
    }
  }

  return {
    kind,
    species,
    unlockedNodeIds,
    completedGenerations,
    completedSpecies,
    title,
    subtitle,
    accentColors,
  };
}

interface LegacyPersistedFields {
  makinaPolicy?: Partial<MakinaPolicy>;
}

interface UndoEntry {
  label: string;
  snapshot: Omit<PersistedState, 'activeTab'>;
}

const STORAGE_KEY = 'dofus_elevage_optimizer_v1';

export const SPECIES_IDS: SpeciesId[] = ['dragodinde', 'muldo', 'volkorne'];

export const DEFAULT_SPECIES_MAKINA_POLICY: SpeciesMakinaPolicy = {
  optimakinaMinGen: 7,
  enableOddG5Optimakina: true,
  optimakinaMaxBaseRate: 85,
  enableAnimakinaOnBlock: true,
};

export function areSharedSpeciesConfigEqual(
  settingsA: SpeciesSettings,
  policyA: SpeciesMakinaPolicy,
  settingsB: SpeciesSettings,
  policyB: SpeciesMakinaPolicy
): boolean {
  return (
    settingsA.parentLevel === settingsB.parentLevel &&
    (settingsA.targetGeneration ?? 10) === (settingsB.targetGeneration ?? 10) &&
    settingsA.salvageOddSterile5050 === settingsB.salvageOddSterile5050 &&
    policyA.optimakinaMinGen === policyB.optimakinaMinGen &&
    policyA.optimakinaMaxBaseRate === policyB.optimakinaMaxBaseRate &&
    policyA.enableOddG5Optimakina === policyB.enableOddG5Optimakina &&
    policyA.enableAnimakinaOnBlock === policyB.enableAnimakinaOnBlock
  );
}

export function computeSettingsScopeState(
  settingsBySpecies: Record<SpeciesId, SpeciesSettings>,
  policyBySpecies: Record<SpeciesId, SpeciesMakinaPolicy>
) {
  const allSettings = SPECIES_IDS.map((id) => settingsBySpecies[id]);
  const allPolicies = SPECIES_IDS.map((id) => policyBySpecies[id]);

  const parentLevelMixed = new Set(allSettings.map((s) => s.parentLevel)).size > 1;
  const targetGenMixed = new Set(allSettings.map((s) => s.targetGeneration ?? 10)).size > 1;
  const salvageMixed = new Set(allSettings.map((s) => s.salvageOddSterile5050)).size > 1;
  const optimakinaMinGenMixed =
    new Set(allPolicies.map((p) => p.optimakinaMinGen)).size > 1;
  const optimakinaMaxBaseRateMixed =
    new Set(allPolicies.map((p) => p.optimakinaMaxBaseRate)).size > 1;
  const oddG5OptimakinaMixed =
    new Set(allPolicies.map((p) => p.enableOddG5Optimakina)).size > 1;
  const animakinaOnBlockMixed =
    new Set(allPolicies.map((p) => p.enableAnimakinaOnBlock)).size > 1;

  const isAllUnified =
    !parentLevelMixed &&
    !targetGenMixed &&
    !salvageMixed &&
    !optimakinaMinGenMixed &&
    !optimakinaMaxBaseRateMixed &&
    !oddG5OptimakinaMixed &&
    !animakinaOnBlockMixed;

  const overrides: Record<SpeciesId, boolean> = {
    dragodinde: false,
    muldo: false,
    volkorne: false,
  };
  if (!isAllUnified) {
    for (const id of SPECIES_IDS) {
      overrides[id] = !SPECIES_IDS.some(
        (other) =>
          other !== id &&
          areSharedSpeciesConfigEqual(
            settingsBySpecies[id],
            policyBySpecies[id],
            settingsBySpecies[other],
            policyBySpecies[other]
          )
      );
    }
  }

  return {
    parentLevelMixed,
    targetGenMixed,
    salvageMixed,
    optimakinaMinGenMixed,
    optimakinaMaxBaseRateMixed,
    oddG5OptimakinaMixed,
    animakinaOnBlockMixed,
    isAllUnified,
    overrides,
  };
}

export function buildSharedSettingsPatch(
  source: SpeciesSettings
): Pick<SpeciesSettings, 'parentLevel' | 'targetGeneration' | 'salvageOddSterile5050'> {
  return {
    parentLevel: source.parentLevel,
    targetGeneration: source.targetGeneration,
    salvageOddSterile5050: source.salvageOddSterile5050,
  };
}

export function applySpeciesSettingsPatch(
  draft: Pick<PersistedState, 'settings' | 'sessionLines' | 'activeSpecies'> & {
    captureSessions?: PersistedState['captureSessions'];
  },
  patch: Partial<SpeciesSettings>,
  targetSpecies?: SpeciesId | 'all'
): void {
  const scope = targetSpecies ?? draft.activeSpecies;
  const targets: SpeciesId[] = scope === 'all' ? SPECIES_IDS : [scope];
  for (const id of targets) {
    draft.settings[id] = { ...draft.settings[id], ...patch };
    draft.sessionLines[id] = null;
    if (draft.captureSessions) draft.captureSessions[id] = null;
  }
}

export function applySpeciesMakinaPolicyPatch(
  draft: Pick<PersistedState, 'makinaPolicyBySpecies' | 'sessionLines' | 'activeSpecies'> & {
    captureSessions?: PersistedState['captureSessions'];
  },
  patch: Partial<SpeciesMakinaPolicy>,
  targetSpecies?: SpeciesId | 'all'
): void {
  const scope = targetSpecies ?? draft.activeSpecies;
  const targets: SpeciesId[] = scope === 'all' ? SPECIES_IDS : [scope];
  for (const id of targets) {
    draft.makinaPolicyBySpecies[id] = { ...draft.makinaPolicyBySpecies[id], ...patch };
    draft.sessionLines[id] = null;
    if (draft.captureSessions) draft.captureSessions[id] = null;
  }
}

export function getEffectiveMakinaPolicy(
  state: Pick<PersistedState, 'makinaPolicyBySpecies' | 'almanaxBonusActive'>,
  species: SpeciesId
): MakinaPolicy {
  return {
    ...state.makinaPolicyBySpecies[species],
    almanaxBonusActive: state.almanaxBonusActive,
  };
}

export function migrateMakinaPolicyFields(
  parsed: Partial<PersistedState> & LegacyPersistedFields
): {
  makinaPolicyBySpecies: Record<SpeciesId, SpeciesMakinaPolicy>;
  almanaxBonusActive: boolean;
} {
  const legacy = parsed.makinaPolicy;
  const legacySpeciesBase: SpeciesMakinaPolicy = {
    optimakinaMinGen:
      typeof legacy?.optimakinaMinGen === 'number'
        ? legacy.optimakinaMinGen
        : DEFAULT_SPECIES_MAKINA_POLICY.optimakinaMinGen,
    enableOddG5Optimakina:
      typeof legacy?.enableOddG5Optimakina === 'boolean'
        ? legacy.enableOddG5Optimakina
        : DEFAULT_SPECIES_MAKINA_POLICY.enableOddG5Optimakina,
    optimakinaMaxBaseRate:
      typeof legacy?.optimakinaMaxBaseRate === 'number'
        ? legacy.optimakinaMaxBaseRate
        : DEFAULT_SPECIES_MAKINA_POLICY.optimakinaMaxBaseRate,
    enableAnimakinaOnBlock:
      typeof legacy?.enableAnimakinaOnBlock === 'boolean'
        ? legacy.enableAnimakinaOnBlock
        : DEFAULT_SPECIES_MAKINA_POLICY.enableAnimakinaOnBlock,
  };

  const incomingBySpecies = parsed.makinaPolicyBySpecies;
  const makinaPolicyBySpecies: Record<SpeciesId, SpeciesMakinaPolicy> = {
    dragodinde: { ...legacySpeciesBase, ...(incomingBySpecies?.dragodinde ?? {}) },
    muldo: { ...legacySpeciesBase, ...(incomingBySpecies?.muldo ?? {}) },
    volkorne: { ...legacySpeciesBase, ...(incomingBySpecies?.volkorne ?? {}) },
  };

  const almanaxBonusActive =
    typeof parsed.almanaxBonusActive === 'boolean'
      ? parsed.almanaxBonusActive
      : typeof legacy?.almanaxBonusActive === 'boolean'
      ? legacy.almanaxBonusActive
      : false;

  return { makinaPolicyBySpecies, almanaxBonusActive };
}

function createEmptyStockCounts(): StockCounts {
  return {
    fecond: { M: 0, F: 0 },
    fertile: { M: 0, F: 0 },
    sterile: { M: 0, F: 0 },
  };
}

function ensureNodeInStock(stock: SpeciesStock, nodeId: string): StockCounts {
  if (!stock[nodeId]) {
    stock[nodeId] = createEmptyStockCounts();
  }
  return stock[nodeId];
}

function setSexEstimatedFlag(
  sc: StockCounts,
  status: FertilityStatus,
  estimated: boolean
): void {
  sc.sexEstimated = {
    ...(sc.sexEstimated ?? {}),
    [status]: estimated,
  };
}

export function applyManualStockEdit(
  draft: Pick<PersistedState, 'stocks' | 'sessionLines'> & {
    captureSessions?: PersistedState['captureSessions'];
  },
  species: SpeciesId,
  nodeId: string,
  status: FertilityStatus,
  sex: Sex,
  valueOrDelta: { mode: 'set'; value: number } | { mode: 'delta'; delta: number }
): void {
  const sc = ensureNodeInStock(draft.stocks[species], nodeId);
  if (valueOrDelta.mode === 'set') {
    sc[status][sex] = Math.max(0, Math.round(valueOrDelta.value));
  } else {
    sc[status][sex] = Math.max(0, sc[status][sex] + valueOrDelta.delta);
  }
  setSexEstimatedFlag(sc, status, false);
  if (status === 'fecond') {
    draft.sessionLines[species] = null;
  }
  if (draft.captureSessions) {
    draft.captureSessions[species] = null;
  }
}

export function applyUnifiedImportToDraft(
  draft: Pick<PersistedState, 'stocks' | 'sessionLines'> & {
    captureSessions?: PersistedState['captureSessions'];
  },
  result: UnifiedImportResult,
  replaceTouchedPools: boolean
): void {
  if (replaceTouchedPools) {
    for (const targetSp of result.touchedSpecies) {
      const statusesTouched = result.touchedStatusesBySpecies[targetSp] ?? [];
      for (const nodeCounts of Object.values(draft.stocks[targetSp])) {
        for (const st of statusesTouched) {
          nodeCounts[st] = { M: 0, F: 0 };
          setSexEstimatedFlag(nodeCounts, st, false);
        }
      }
    }
  }

  for (const entry of result.entries) {
    const sc = ensureNodeInStock(draft.stocks[entry.species], entry.nodeId);
    sc[entry.status] = { M: entry.males, F: entry.females };
    const total = entry.males + entry.females;
    setSexEstimatedFlag(sc, entry.status, total === 0 ? false : entry.malesEstimated);
  }

  for (const targetSp of result.touchedSpecies) {
    draft.sessionLines[targetSp] = null;
    if (draft.captureSessions) {
      draft.captureSessions[targetSp] = null;
    }
  }
}

export function applyConfirmSterileSexSplit(
  draft: Pick<PersistedState, 'stocks'>,
  species: SpeciesId,
  nodeId: string,
  males: number
): void {
  const sc = ensureNodeInStock(draft.stocks[species], nodeId);
  const total = sc.sterile.M + sc.sterile.F;
  const clampedM = Math.max(0, Math.min(total, Math.round(males)));
  sc.sterile = { M: clampedM, F: total - clampedM };
  setSexEstimatedFlag(sc, 'sterile', false);
}

export function applyCloneEstimatedSameColor(
  draft: Pick<PersistedState, 'stocks' | 'stats'> & {
    captureSessions?: PersistedState['captureSessions'];
  },
  species: SpeciesId,
  nodeId: string,
  outcomeSex: Sex
): boolean {
  const sc = ensureNodeInStock(draft.stocks[species], nodeId);
  const total = sc.sterile.M + sc.sterile.F;
  if (total < 2) return false;

  for (let i = 0; i < 2; i++) {
    if (sc.sterile.M >= sc.sterile.F && sc.sterile.M > 0) {
      sc.sterile.M -= 1;
    } else if (sc.sterile.F > 0) {
      sc.sterile.F -= 1;
    } else if (sc.sterile.M > 0) {
      sc.sterile.M -= 1;
    }
  }

  sc.fertile[outcomeSex] += 1;
  draft.stats[species].totalClones += 1;

  if (sc.sterile.M + sc.sterile.F === 0) {
    setSexEstimatedFlag(sc, 'sterile', false);
  }
  if (draft.captureSessions) {
    draft.captureSessions[species] = null;
  }
  return true;
}

export function applyExtractionItemToDraft(
  draft: Pick<PersistedState, 'stocks' | 'stats'> & {
    captureSessions?: PersistedState['captureSessions'];
  },
  species: SpeciesId,
  item: Pick<ExtractionItem, 'nodeId' | 'sex' | 'count' | 'generation' | 'status'>
): number {
  const sc = ensureNodeInStock(draft.stocks[species], item.nodeId);
  const bucket = item.status === 'fertile' ? 'fertile' : 'sterile';
  const removed = Math.min(sc[bucket][item.sex], item.count);
  if (removed <= 0) return 0;
  sc[bucket][item.sex] -= removed;
  if (sc[bucket].M + sc[bucket].F === 0) {
    setSexEstimatedFlag(sc, bucket, false);
  }
  draft.stats[species].totalExtractedMounts += removed;
  if (item.generation >= 2) {
    draft.stats[species].totalExtractedResources += removed * item.generation;
  }
  if (draft.captureSessions) {
    draft.captureSessions[species] = null;
  }
  return removed;
}

export function captureKey(nodeId: string, sex: Sex): string {
  return `${nodeId}__${sex}`;
}

export function buildCaptureSessionSnapshot(
  suggestions: CaptureSuggestion[]
): CaptureSession | null {
  const targets: Record<string, CaptureSessionTarget> = {};
  const order: string[] = [];

  for (const cap of suggestions) {
    if (cap.urgency !== 'immediate' && cap.urgency !== 'pipeline') continue;
    if (cap.immediateCount <= 0) continue;
    const key = captureKey(cap.nodeId, cap.sex);
    targets[key] = {
      nodeId: cap.nodeId,
      sex: cap.sex,
      target: cap.immediateCount,
      done: 0,
      urgency: cap.urgency,
      reason: cap.reason,
      impactLabel: cap.impactLabel,
      recommendedCount: cap.recommendedCount,
      proportionPercent: cap.proportionPercent,
    };
    order.push(key);
  }

  return order.length > 0 ? { targets, order } : null;
}

export function applyCapturedG1ToDraft(
  draft: Pick<PersistedState, 'stocks' | 'achievements' | 'sessionLines' | 'captureSessions'>,
  species: SpeciesId,
  nodeId: string,
  sex: Sex,
  count: number,
  asFecond: boolean,
  currentSuggestions: CaptureSuggestion[]
): void {
  const added = Math.max(1, count);

  if (!draft.captureSessions[species]) {
    draft.captureSessions[species] = buildCaptureSessionSnapshot(currentSuggestions);
  }

  const sc = ensureNodeInStock(draft.stocks[species], nodeId);
  const bucket = asFecond ? 'fecond' : 'fertile';
  sc[bucket][sex] += added;
  draft.achievements[species].captures[nodeId] = true;
  if (asFecond) {
    draft.sessionLines[species] = null;
  }

  const activeSession = draft.captureSessions[species];
  if (activeSession) {
    const key = captureKey(nodeId, sex);
    const entry = activeSession.targets[key];
    if (entry) {
      entry.done += added;
    }
  }
}

export interface MatingAttemptOptions {
  reproducteurBonusSex?: Sex | null;
  fallbackBaby?: { nodeId: string; sex: Sex } | null;
  fallbackBabies?: { nodeId: string; sex: Sex }[];
  anchor?: CelebrationAnchor;
}

export interface MatingAttemptResult {
  applied: boolean;
  reoptimized: boolean;
  closedActedLine: boolean;
  changedLineIds: string[];
}

export type MatingAttemptDraft = Pick<
  PersistedState,
  | 'stocks'
  | 'achievements'
  | 'settings'
  | 'makinaPolicyBySpecies'
  | 'almanaxBonusActive'
  | 'autoReoptimizeMating'
  | 'sessionLines'
  | 'stats'
> & {
  captureSessions?: PersistedState['captureSessions'];
};

export function applyMatingAttemptToDraft(
  draft: MatingAttemptDraft,
  species: SpeciesId,
  lineId: string,
  outcome: 'target_M' | 'target_F' | 'fail',
  options?: MatingAttemptOptions,
  fallbackPlanLines?: MatingLine[]
): MatingAttemptResult {
  const meta = SPECIES_REGISTRY[species];
  if (!draft.sessionLines[species] || draft.sessionLines[species]!.length === 0) {
    const initialLines =
      fallbackPlanLines ??
      buildMatingPlan(
        species,
        draft.stocks[species],
        draft.achievements[species],
        draft.settings[species],
        getEffectiveMakinaPolicy(draft, species)
      ).lines;
    draft.sessionLines[species] = JSON.parse(JSON.stringify(initialLines));
  }

  const lines = draft.sessionLines[species]!;
  const line = lines.find((l) => l.id === lineId);
  if (!line) {
    return { applied: false, reoptimized: false, closedActedLine: false, changedLineIds: [] };
  }

  const mCounts = ensureNodeInStock(draft.stocks[species], line.maleId);
  const fCounts = ensureNodeInStock(draft.stocks[species], line.femaleId);
  if (mCounts.fecond.M < 1 || fCounts.fecond.F < 1) {
    return { applied: false, reoptimized: false, closedActedLine: false, changedLineIds: [] };
  }

  const wasMissingBeforeAction = !draft.achievements[species].births[line.targetId];

  // 1. Parents move from FECOND to STERILE
  mCounts.fecond.M -= 1;
  fCounts.fecond.F -= 1;
  mCounts.sterile.M += 1;
  fCounts.sterile.F += 1;
  if (draft.captureSessions) {
    draft.captureSessions[species] = null;
  }
  if (mCounts.fecond.M + mCounts.fecond.F === 0) {
    setSexEstimatedFlag(mCounts, 'fecond', false);
  }
  if (fCounts.fecond.M + fCounts.fecond.F === 0) {
    setSexEstimatedFlag(fCounts, 'fecond', false);
  }

  // 2. Update line counters & offspring
  line.completedCount += 1;
  draft.stats[species].totalMatings += 1;
  let newlyUnlockedFallback = false;

  if (outcome === 'target_M' || outcome === 'target_F') {
    const babySex: Sex = outcome === 'target_M' ? 'M' : 'F';
    const tCounts = ensureNodeInStock(draft.stocks[species], line.targetId);
    tCounts.fertile[babySex] += 1;

    if (options?.reproducteurBonusSex) {
      tCounts.fertile[options.reproducteurBonusSex] += 1;
    }

    const extraNonTargets = [
      ...(options?.fallbackBabies ?? []),
      ...(options?.fallbackBaby ? [options.fallbackBaby] : []),
    ];
    for (const baby of extraNonTargets) {
      const fbCounts = ensureNodeInStock(draft.stocks[species], baby.nodeId);
      fbCounts.fertile[baby.sex] += 1;
      const babyNode = meta.byId[baby.nodeId];
      if (babyNode && babyNode.generation >= 2) {
        if (!draft.achievements[species].births[baby.nodeId]) {
          newlyUnlockedFallback = true;
        }
        draft.achievements[species].births[baby.nodeId] = true;
      }
    }

    if (babySex === 'M') line.targetSuccessesM += 1;
    else line.targetSuccessesF += 1;

    // Auto-mark birth achievement!
    const targetNode = meta.byId[line.targetId];
    if (targetNode && targetNode.generation >= 2) {
      draft.achievements[species].births[line.targetId] = true;
    }
    draft.stats[species].totalEstimatedGenetons += line.expectedGenetonsPerSuccess;
  } else {
    line.failuresCount += 1;
    const failBabies = [
      ...(options?.fallbackBabies ?? []),
      ...(options?.fallbackBaby ? [options.fallbackBaby] : []),
    ];
    for (const baby of failBabies) {
      const fbCounts = ensureNodeInStock(draft.stocks[species], baby.nodeId);
      fbCounts.fertile[baby.sex] += 1;
      const babyNode = meta.byId[baby.nodeId];
      if (babyNode && babyNode.generation >= 2) {
        if (!draft.achievements[species].births[baby.nodeId]) {
          newlyUnlockedFallback = true;
        }
        draft.achievements[species].births[baby.nodeId] = true;
      }
    }
  }

  // 3. Anchored auto-reoptimization when enabled and line finished or unlocked achievement & closed
  if (draft.autoReoptimizeMating) {
    const justFinishedByCount = line.completedCount >= line.plannedCount;
    const ranOutOfParents = mCounts.fecond.M < 1 || fCounts.fecond.F < 1;
    const nowAchieved = !!draft.achievements[species].births[line.targetId];
    const canCheckEarlyClose =
      (line.isMissingAchievement || wasMissingBeforeAction) && nowAchieved;

    if (
      justFinishedByCount ||
      ranOutOfParents ||
      canCheckEarlyClose ||
      newlyUnlockedFallback
    ) {
      const reopt = computeReoptimizedRemainingLines(
        species,
        lines,
        draft.stocks[species],
        draft.achievements[species],
        draft.settings[species],
        getEffectiveMakinaPolicy(draft, species),
        {
          actedLineId: lineId,
          wasMissingAchievement: wasMissingBeforeAction,
        }
      );

      if (
        justFinishedByCount ||
        ranOutOfParents ||
        reopt.closedActedLine ||
        newlyUnlockedFallback
      ) {
        draft.sessionLines[species] = reopt.lines;
        return {
          applied: true,
          reoptimized: reopt.diffSummary.hasBetterPlan || reopt.closedActedLine,
          closedActedLine: reopt.closedActedLine,
          changedLineIds: reopt.diffSummary.changedLineIds,
        };
      }
    }
  }

  return { applied: true, reoptimized: false, closedActedLine: false, changedLineIds: [] };
}

const VALID_ACTIVE_TABS: ActiveTab[] = [
  'stable',
  'mating',
  'cloning',
  'enclosure',
  'achievements',
  'tree',
  'guide',
];

const VALID_ONBOARDING_STATUSES: OnboardingStatus[] = [
  'pending',
  'in_progress',
  'completed',
  'dismissed',
];

const VALID_ONBOARDING_MODES: OnboardingMode[] = [
  'none',
  'tool_tour',
  'beginner_guide',
];

export function createDefaultOnboarding(
  status: OnboardingStatus = 'pending',
  mode: OnboardingMode = 'none',
  beginnerStep = 0,
  beginnerCollapsed = false
): OnboardingState {
  return beginnerCollapsed
    ? { status, mode, beginnerStep, beginnerCollapsed: true }
    : { status, mode, beginnerStep };
}

export function hasAnyProgressInState(
  state: Pick<PersistedState, 'stocks' | 'achievements'>
): boolean {
  return SPECIES_IDS.some((id) => {
    const hasStock = Object.values(state.stocks?.[id] ?? {}).some(
      (sc) =>
        (sc.fecond?.M ?? 0) +
          (sc.fecond?.F ?? 0) +
          (sc.fertile?.M ?? 0) +
          (sc.fertile?.F ?? 0) +
          (sc.sterile?.M ?? 0) +
          (sc.sterile?.F ?? 0) >
        0
    );
    if (hasStock) return true;
    const ach = state.achievements?.[id];
    return (
      Object.values(ach?.captures ?? {}).some(Boolean) ||
      Object.values(ach?.births ?? {}).some(Boolean)
    );
  });
}

function normalizeOnboarding(
  raw: Partial<OnboardingState> | undefined,
  fallbackStatus: OnboardingStatus = 'pending'
): OnboardingState {
  const status =
    raw?.status && VALID_ONBOARDING_STATUSES.includes(raw.status)
      ? raw.status
      : fallbackStatus;
  const mode =
    raw?.mode && VALID_ONBOARDING_MODES.includes(raw.mode) ? raw.mode : 'none';
  const beginnerStep =
    typeof raw?.beginnerStep === 'number' &&
    Number.isFinite(raw.beginnerStep) &&
    raw.beginnerStep >= 0
      ? Math.min(4, Math.floor(raw.beginnerStep))
      : 0;
  const beginnerCollapsed = raw?.beginnerCollapsed === true;
  return createDefaultOnboarding(status, mode, beginnerStep, beginnerCollapsed);
}

function createInitialState(): PersistedState {
  const defaultSettings = (): SpeciesSettings => ({
    parentLevel: 40,
    enclosureCount: 6,
    targetNodeId: null,
    targetGeneration: null,
    salvageOddSterile5050: false,
  });

  const defaultStats = () => ({
    totalMatings: 0,
    totalClones: 0,
    totalExtractedMounts: 0,
    totalExtractedResources: 0,
    totalEstimatedGenetons: 0,
  });

  return {
    version: 1,
    activeSpecies: 'dragodinde',
    activeTab: 'stable',
    isDemo: false,
    onboarding: createDefaultOnboarding('pending', 'none', 0),
    stocks: {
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
      dragodinde: defaultSettings(),
      muldo: defaultSettings(),
      volkorne: defaultSettings(),
    },
    makinaPolicyBySpecies: {
      dragodinde: { ...DEFAULT_SPECIES_MAKINA_POLICY },
      muldo: { ...DEFAULT_SPECIES_MAKINA_POLICY },
      volkorne: { ...DEFAULT_SPECIES_MAKINA_POLICY },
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
      dragodinde: defaultStats(),
      muldo: defaultStats(),
      volkorne: defaultStats(),
    },
  };
}

export function hydratePersistedState(
  parsed: Partial<PersistedState> & LegacyPersistedFields
): PersistedState {
  const base = createInitialState();
  const { makinaPolicyBySpecies, almanaxBonusActive } =
    migrateMakinaPolicyFields(parsed);
  const activeTab =
    parsed.activeTab && VALID_ACTIVE_TABS.includes(parsed.activeTab)
      ? parsed.activeTab
      : base.activeTab;

  return {
    ...base,
    ...parsed,
    version: 2,
    activeTab,
    isDemo: Boolean(parsed.isDemo),
    onboarding: normalizeOnboarding(parsed.onboarding, 'pending'),
    stocks: { ...base.stocks, ...(parsed.stocks ?? {}) },
    achievements: {
      dragodinde: {
        captures: { ...(parsed.achievements?.dragodinde?.captures ?? {}) },
        births: { ...(parsed.achievements?.dragodinde?.births ?? {}) },
      },
      muldo: {
        captures: { ...(parsed.achievements?.muldo?.captures ?? {}) },
        births: { ...(parsed.achievements?.muldo?.births ?? {}) },
      },
      volkorne: {
        captures: { ...(parsed.achievements?.volkorne?.captures ?? {}) },
        births: { ...(parsed.achievements?.volkorne?.births ?? {}) },
      },
    },
    settings: {
      dragodinde: { ...base.settings.dragodinde, ...(parsed.settings?.dragodinde ?? {}) },
      muldo: { ...base.settings.muldo, ...(parsed.settings?.muldo ?? {}) },
      volkorne: { ...base.settings.volkorne, ...(parsed.settings?.volkorne ?? {}) },
    },
    makinaPolicyBySpecies,
    almanaxBonusActive,
    autoReoptimizeMating:
      typeof parsed.autoReoptimizeMating === 'boolean'
        ? parsed.autoReoptimizeMating
        : true,
    sessionLines: { ...base.sessionLines, ...(parsed.sessionLines ?? {}) },
    captureSessions: { ...base.captureSessions, ...(parsed.captureSessions ?? {}) },
    stats: {
      dragodinde: { ...base.stats.dragodinde, ...(parsed.stats?.dragodinde ?? {}) },
      muldo: { ...base.stats.muldo, ...(parsed.stats?.muldo ?? {}) },
      volkorne: { ...base.stats.volkorne, ...(parsed.stats?.volkorne ?? {}) },
    },
  };
}

export function shouldPersistBreedingState(
  state: Pick<PersistedState, 'isDemo'>
): boolean {
  return !state.isDemo;
}

export function buildBeginnerTransitionState(
  prev: PersistedState,
  backup: PersistedState | null,
  target: 'guide' | 'checklist'
): { nextState: PersistedState; resolvedStep: number; consumedBackup: boolean } {
  let baseState = prev;
  let consumedBackup = false;

  if (prev.isDemo) {
    if (backup) {
      baseState = JSON.parse(JSON.stringify(backup)) as PersistedState;
      consumedBackup = true;
    } else {
      baseState = createEmptyBreedingState('dragodinde');
    }
    baseState.isDemo = false;
  }

  if (target === 'guide') {
    return {
      nextState: {
        ...baseState,
        isDemo: false,
        activeTab: 'guide',
        onboarding: createDefaultOnboarding('in_progress', 'beginner_guide', 0, false),
      },
      resolvedStep: 0,
      consumedBackup,
    };
  }

  const resolvedStep =
    baseState.onboarding.mode === 'beginner_guide'
      ? Math.min(4, Math.max(0, baseState.onboarding.beginnerStep))
      : 0;

  const stepToTab = (step: number, fallbackTab: ActiveTab): ActiveTab => {
    if (step === 0) return 'stable';
    if (step === 1) return 'enclosure';
    if (step === 2) return 'mating';
    if (step === 3) return 'cloning';
    return fallbackTab === 'guide' ? 'stable' : fallbackTab;
  };

  return {
    nextState: {
      ...baseState,
      isDemo: false,
      activeTab: stepToTab(resolvedStep, baseState.activeTab),
      onboarding: createDefaultOnboarding('in_progress', 'beginner_guide', resolvedStep, false),
    },
    resolvedStep,
    consumedBackup,
  };
}

export interface InitialSessionResult {
  initialState: PersistedState;
  startTutorial: boolean;
  shouldMarkDoneOnMount: boolean;
}

export function resolveInitialSession(
  rawSavedJson: string | null,
  tutorialStatus: { isDone: boolean; isPending: boolean }
): InitialSessionResult {
  if (rawSavedJson) {
    try {
      const parsed = JSON.parse(rawSavedJson) as Partial<PersistedState> &
        LegacyPersistedFields;
      const hydrated = hydratePersistedState(parsed);
      delete (hydrated as PersistedState & LegacyPersistedFields).makinaPolicy;

      const hasExplicitOnboarding =
        Boolean(parsed.onboarding) &&
        typeof parsed.onboarding === 'object' &&
        typeof parsed.onboarding.status === 'string' &&
        VALID_ONBOARDING_STATUSES.includes(parsed.onboarding.status);
      const hasProgress = hasAnyProgressInState(hydrated);

      if (hasExplicitOnboarding) {
        // Gentle safety migration: if an older snapshot serialized pending without demo mode
        // while the user already has mounts/achievements or finished the legacy tutorial, mark completed.
        if (
          hydrated.onboarding.status === 'pending' &&
          (tutorialStatus.isDone || (!hydrated.isDemo && hasProgress))
        ) {
          hydrated.onboarding = createDefaultOnboarding('completed', 'none', 0);
          return {
            initialState: hydrated,
            startTutorial: false,
            shouldMarkDoneOnMount: !tutorialStatus.isDone,
          };
        }

        if (
          hydrated.onboarding.status === 'completed' ||
          hydrated.onboarding.status === 'dismissed'
        ) {
          return {
            initialState: hydrated,
            startTutorial: false,
            shouldMarkDoneOnMount: !tutorialStatus.isDone,
          };
        }

        if (
          hydrated.onboarding.status === 'in_progress' &&
          hydrated.onboarding.mode === 'beginner_guide' &&
          !hydrated.isDemo
        ) {
          return {
            initialState: hydrated,
            startTutorial: false,
            shouldMarkDoneOnMount: !tutorialStatus.isDone,
          };
        }

        if (
          hydrated.onboarding.status === 'in_progress' &&
          hydrated.onboarding.mode === 'tool_tour'
        ) {
          return {
            initialState: hydrated,
            startTutorial: true,
            shouldMarkDoneOnMount: false,
          };
        }

        if (
          hydrated.onboarding.status === 'pending' &&
          !hasProgress &&
          !tutorialStatus.isDone &&
          tutorialStatus.isPending
        ) {
          const demo = hydrated.isDemo ? hydrated : createDemoBreedingState();
          demo.onboarding = createDefaultOnboarding(
            'in_progress',
            'tool_tour',
            hydrated.onboarding.beginnerStep
          );
          return {
            initialState: demo,
            startTutorial: true,
            shouldMarkDoneOnMount: false,
          };
        }

        return {
          initialState: hydrated,
          startTutorial: false,
          shouldMarkDoneOnMount: false,
        };
      }

      // Legacy migration (no onboarding field persisted yet)
      if (tutorialStatus.isDone || hasProgress) {
        hydrated.onboarding = createDefaultOnboarding('completed', 'none', 0);
        return {
          initialState: hydrated,
          startTutorial: false,
          shouldMarkDoneOnMount: !tutorialStatus.isDone,
        };
      }

      if (!tutorialStatus.isDone && tutorialStatus.isPending) {
        const demo = createDemoBreedingState();
        demo.onboarding = createDefaultOnboarding('in_progress', 'tool_tour', 0);
        return {
          initialState: demo,
          startTutorial: true,
          shouldMarkDoneOnMount: false,
        };
      }

      hydrated.onboarding = createDefaultOnboarding('pending', 'none', 0);
      return {
        initialState: hydrated,
        startTutorial: false,
        shouldMarkDoneOnMount: false,
      };
    } catch {
      // Fall back to clean initial/demo state below
    }
  }

  if (tutorialStatus.isDone) {
    const empty = createInitialState();
    empty.onboarding = createDefaultOnboarding('completed', 'none', 0);
    return {
      initialState: empty,
      startTutorial: false,
      shouldMarkDoneOnMount: false,
    };
  }

  if (tutorialStatus.isPending) {
    const demo = createDemoBreedingState();
    demo.onboarding = createDefaultOnboarding('in_progress', 'tool_tour', 0);
    return {
      initialState: demo,
      startTutorial: true,
      shouldMarkDoneOnMount: false,
    };
  }

  // Virgin session: open onboarding choice selector on clean empty state
  const virgin = createInitialState();
  virgin.onboarding = createDefaultOnboarding('pending', 'none', 0);
  return {
    initialState: virgin,
    startTutorial: false,
    shouldMarkDoneOnMount: false,
  };
}

function loadInitialSession(): InitialSessionResult {
  if (typeof window === 'undefined') {
    return {
      initialState: createInitialState(),
      startTutorial: false,
      shouldMarkDoneOnMount: false,
    };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const tutorialStatus = readTutorialStatus();
    return resolveInitialSession(raw, tutorialStatus);
  } catch {
    return {
      initialState: createInitialState(),
      startTutorial: false,
      shouldMarkDoneOnMount: false,
    };
  }
}

function cloneSnapshot(state: PersistedState): Omit<PersistedState, 'activeTab'> {
  return JSON.parse(
    JSON.stringify({
      version: state.version,
      activeSpecies: state.activeSpecies,
      stocks: state.stocks,
      achievements: state.achievements,
      settings: state.settings,
      makinaPolicyBySpecies: state.makinaPolicyBySpecies,
      almanaxBonusActive: state.almanaxBonusActive,
      autoReoptimizeMating: state.autoReoptimizeMating,
      sessionLines: state.sessionLines,
      captureSessions: state.captureSessions,
      stats: state.stats,
    })
  );
}

export interface MutationReturn {
  applied: boolean;
  changedLineIds?: string[];
  reoptSpecies?: SpeciesId;
}

export interface MutationOptions {
  celebrateOnUnlock?: { anchor?: CelebrationAnchor };
  logKind?: ActionLogKind;
  logSpecies?: SpeciesId;
}

export interface StorePendingEffect {
  nonce: number;
  toast?: { text: string; tone: 'info' | 'success' | 'error'; canUndo: boolean };
  persistActionLog?: boolean;
}

export interface StoreAtom {
  present: PersistedState;
  undoStack: UndoEntry[];
  actionLog: ActionLogEntry[];
  lastReoptimizeEvent: ReoptimizeEvent | null;
  celebrationEvent: CelebrationEvent | null;
  nextCelebrationId: number;
  undoEventNonce: number;
  effectNonce: number;
  lastEffect: StorePendingEffect | null;
}

export function createInitialStoreAtom(
  initialState: PersistedState,
  initialActionLog: ActionLogEntry[] = []
): StoreAtom {
  return {
    present: initialState,
    undoStack: [],
    actionLog: initialActionLog,
    lastReoptimizeEvent: null,
    celebrationEvent: null,
    nextCelebrationId: 1,
    undoEventNonce: 0,
    effectNonce: 0,
    lastEffect: null,
  };
}

/**
 * Pure atomic mutation + undo snapshot + real stock diff action log.
 * Safe under React StrictMode double-invocation (zero external side effects).
 */
export function applyMutationWithUndo(
  prev: StoreAtom,
  label: string,
  mutator: (draft: PersistedState) => void | boolean | MutationReturn,
  options?: MutationOptions
): StoreAtom {
  const snap = cloneSnapshot(prev.present);
  const next: PersistedState = JSON.parse(JSON.stringify(prev.present));
  const rawResult = mutator(next);

  const applied =
    rawResult === false
      ? false
      : typeof rawResult === 'object' && rawResult !== null && rawResult.applied === false
      ? false
      : true;

  if (!applied) {
    return prev;
  }

  let celebrationEvent = prev.celebrationEvent;
  let nextCelebrationId = prev.nextCelebrationId;
  if (options?.celebrateOnUnlock) {
    const sid = prev.present.activeSpecies;
    const detected = detectAchievementCelebration(
      sid,
      prev.present.achievements[sid],
      next.achievements[sid]
    );
    if (detected) {
      celebrationEvent = {
        ...detected,
        anchor: options.celebrateOnUnlock.anchor,
        id: nextCelebrationId,
      };
      nextCelebrationId += 1;
    }
  }

  const nextEffectNonce = prev.effectNonce + 1;
  let lastReoptimizeEvent = prev.lastReoptimizeEvent;
  if (
    typeof rawResult === 'object' &&
    rawResult !== null &&
    rawResult.changedLineIds &&
    rawResult.changedLineIds.length > 0
  ) {
    lastReoptimizeEvent = {
      species: rawResult.reoptSpecies ?? prev.present.activeSpecies,
      lineIds: rawResult.changedLineIds,
      nonce: nextEffectNonce,
    };
  }

  let actionLog = prev.actionLog;
  let persistActionLog = false;
  if (!prev.present.isDemo && !next.isDemo) {
    const kind: ActionLogKind = options?.logKind ?? 'manual';
    const baseTimestamp = Date.now();
    let changed = false;

    for (const sid of SPECIES_IDS) {
      const deltas = computeStockDeltas(
        sid,
        prev.present.stocks[sid],
        next.stocks[sid]
      );
      if (deltas.length === 0) continue;
      changed = true;
      actionLog = appendActionLogEntry(
        actionLog,
        createActionLogEntry({
          id: `${baseTimestamp}-${nextEffectNonce}-${sid}`,
          timestamp: baseTimestamp,
          species: sid,
          kind,
          summary: label,
          deltas,
        })
      );
    }

    if (changed) {
      persistActionLog = true;
    }
  }

  return {
    ...prev,
    present: next,
    undoStack: [...prev.undoStack.slice(-34), { label, snapshot: snap }],
    actionLog,
    lastReoptimizeEvent,
    celebrationEvent,
    nextCelebrationId,
    effectNonce: nextEffectNonce,
    lastEffect: {
      nonce: nextEffectNonce,
      toast: { text: label, tone: 'success', canUndo: true },
      persistActionLog,
    },
  };
}

/**
 * Pure atomic undo transition. Always records an `undo` entry in the action log
 * (outside demo mode), even when no stock delta occurred.
 */
export function applyUndoTransition(prev: StoreAtom): StoreAtom {
  if (prev.undoStack.length === 0) return prev;
  const last = prev.undoStack[prev.undoStack.length - 1];
  const restored: PersistedState = {
    ...prev.present,
    ...last.snapshot,
  };
  const nextEffectNonce = prev.effectNonce + 1;

  let actionLog = prev.actionLog;
  let persistActionLog = false;
  if (!prev.present.isDemo && !restored.isDemo) {
    const baseTimestamp = Date.now();
    let loggedAny = false;
    for (const sid of SPECIES_IDS) {
      const deltas = computeStockDeltas(
        sid,
        prev.present.stocks[sid],
        restored.stocks[sid]
      );
      if (deltas.length === 0) continue;
      loggedAny = true;
      actionLog = appendActionLogEntry(
        actionLog,
        createActionLogEntry({
          id: `${baseTimestamp}-${nextEffectNonce}-undo-${sid}`,
          timestamp: baseTimestamp,
          species: sid,
          kind: 'undo',
          summary: `Annulé : ${last.label}`,
          deltas,
        })
      );
    }
    if (!loggedAny) {
      actionLog = appendActionLogEntry(
        actionLog,
        createActionLogEntry({
          id: `${baseTimestamp}-${nextEffectNonce}-undo`,
          timestamp: baseTimestamp,
          species: restored.activeSpecies,
          kind: 'undo',
          summary: `Annulé : ${last.label}`,
          deltas: [],
        })
      );
    }
    persistActionLog = true;
  }

  return {
    ...prev,
    present: restored,
    undoStack: prev.undoStack.slice(0, -1),
    actionLog,
    lastReoptimizeEvent: null,
    celebrationEvent: null,
    undoEventNonce: prev.undoEventNonce + 1,
    effectNonce: nextEffectNonce,
    lastEffect: {
      nonce: nextEffectNonce,
      toast: { text: `Annulé : ${last.label}`, tone: 'info', canUndo: false },
      persistActionLog,
    },
  };
}

export interface BreedingStoreValue {
  state: PersistedState;
  computedPlan: MatingPlanResult;
  activeMatingLines: MatingLine[];
  matingDiffSummary: MatingReoptDiffSummary;
  lastReoptimizeEvent: ReoptimizeEvent | null;
  celebrationEvent: CelebrationEvent | null;
  dismissCelebration: () => void;
  cloningPlans: GenerationCloningPlan[];
  actionLog: ActionLogEntry[];
  clearActionLogEntries: () => void;
  undoEventNonce: number;
  lastUndoLabel: string | null;
  canUndo: boolean;
  toast: ToastMessage | null;
  dismissToast: () => void;
  notifyToast: (text: string, tone?: 'info' | 'success' | 'error', canUndo?: boolean) => void;
  undo: () => void;
  setActiveSpecies: (species: SpeciesId) => void;
  setActiveTab: (tab: ActiveTab) => void;
  stableSubTab: StableSubTab;
  setStableSubTab: (subTab: StableSubTab) => void;
  openStableCaptures: () => void;
  setAutoReoptimizeMating: (enabled: boolean) => void;
  updateStockCount: (
    nodeId: string,
    status: FertilityStatus,
    sex: Sex,
    newValue: number
  ) => void;
  adjustStockDelta: (
    nodeId: string,
    status: FertilityStatus,
    sex: Sex,
    delta: number
  ) => void;
  clearNodeStock: (nodeId: string, status?: FertilityStatus) => void;
  applyUnifiedImport: (
    result: UnifiedImportResult,
    replaceTouchedPools: boolean
  ) => void;
  recalculateMatingWave: () => void;
  recordMatingAttempt: (
    lineId: string,
    outcome: 'target_M' | 'target_F' | 'fail',
    options?: MatingAttemptOptions
  ) => void;
  confirmExtractionItem: (item: ExtractionItem) => void;
  confirmAllExtractionsForGen: (generation: number) => void;
  confirmAllSterileExtractions: () => void;
  confirmAllFertileExtractions: () => void;
  confirmAllExtractions: () => void;
  resolveCloningPair: (
    pair: CloningPairPlan,
    chosen: 'left' | 'right' | 'all_identical'
  ) => void;
  confirmSterileSexSplit: (species: SpeciesId, nodeId: string, males: number) => void;
  cloneEstimatedSameColor: (species: SpeciesId, nodeId: string, outcomeSex: Sex) => void;
  promoteFertileToFecond: (
    nodeId?: string,
    sex?: Sex,
    maxCount?: number,
    allowedNodeIds?: string[]
  ) => void;
  addCapturedG1: (nodeId: string, sex: Sex, count: number, asFecond?: boolean) => void;
  resetCaptureSession: () => void;
  toggleAchievement: (type: 'captures' | 'births', nodeId: string, forceValue?: boolean) => void;
  setGenerationAchievements: (generation: number, obtained: boolean) => void;
  updateSpeciesSettings: (
    patch: Partial<SpeciesSettings>,
    targetSpecies?: SpeciesId | 'all'
  ) => void;
  updateMakinaPolicy: (
    patch: Partial<SpeciesMakinaPolicy>,
    targetSpecies?: SpeciesId | 'all'
  ) => void;
  setAlmanaxBonusActive: (active: boolean) => void;
  applyScopeSettingsToAll: (sourceSpecies: SpeciesId) => void;
  exportFullBackupJson: () => string;
  importFullBackupJson: (jsonText: string) => { ok: boolean; error?: string };
  resetCurrentSpecies: () => void;
  initialFirstVisitTutorial: boolean;
  hasAnyUserProgress: boolean;
  hasDemoBackup: boolean;
  tourLaunchNonce: number;
  guideLaunchNonce: number;
  demoFreeLaunchNonce: number;
  openOnboardingSelector: () => void;
  startToolTour: () => void;
  startBeginnerGuide: () => void;
  launchBeginnerChecklist: () => void;
  setBeginnerStep: (step: number) => void;
  setBeginnerCollapsed: (collapsed: boolean) => void;
  completeBeginnerGuide: () => void;
  dismissBeginnerGuide: () => void;
  exploreDemoFree: () => void;
  dismissOnboarding: () => void;
  completeToolTour: (
    action: 'reset' | 'keep_demo' | 'restore_backup',
    initialSpecies?: SpeciesId
  ) => void;
  exitDemoMode: (initialSpecies?: SpeciesId) => void;
  restoreDemoBackup: () => void;
  resetAllData: (toastText?: string, initialSpecies?: SpeciesId) => void;
  loadDemoData: () => void;
  restoreStateSnapshot: (snapshot: PersistedState, toastText?: string) => void;
}

const BreedingContext = createContext<BreedingStoreValue | null>(null);

const EMPTY_DIFF_SUMMARY: MatingReoptDiffSummary = {
  hasBetterPlan: false,
  freedAttempts: 0,
  newGoalLines: 0,
  changedLineIds: [],
};

export const BreedingProvider: React.FC<{
  isWorkspaceActive?: boolean;
  children: React.ReactNode;
}> = ({ isWorkspaceActive = true, children }) => {
  const [initialSession] = useState<InitialSessionResult>(() => loadInitialSession());
  const [storeAtom, setStoreAtom] = useState<StoreAtom>(() =>
    createInitialStoreAtom(initialSession.initialState, readActionLog())
  );
  const state = storeAtom.present;
  const undoStack = storeAtom.undoStack;
  const lastReoptimizeEvent = storeAtom.lastReoptimizeEvent;
  const celebrationEvent = storeAtom.celebrationEvent;
  const [stableSubTab, setStableSubTab] = useState<StableSubTab>('captures');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [hasDemoBackup, setHasDemoBackup] = useState(false);
  const [tourLaunchNonce, setTourLaunchNonce] = useState(0);
  const [guideLaunchNonce, setGuideLaunchNonce] = useState(0);
  const [demoFreeLaunchNonce, setDemoFreeLaunchNonce] = useState(0);
  const demoBackupRef = useRef<PersistedState | null>(null);
  const lastProcessedEffectNonceRef = useRef(0);
  const storageErrorShownRef = useRef(false);

  const setState = (
    updater: PersistedState | ((prev: PersistedState) => PersistedState)
  ) => {
    setStoreAtom((prev) => {
      const nextPresent =
        typeof updater === 'function' ? updater(prev.present) : updater;
      if (nextPresent === prev.present) return prev;
      return { ...prev, present: nextPresent };
    });
  };

  const resetStorePresent = (
    nextPresent: PersistedState | ((prev: PersistedState) => PersistedState),
    toastInfo?: { text: string; tone?: 'info' | 'success' | 'error' }
  ) => {
    setStoreAtom((prev) => {
      const resolved =
        typeof nextPresent === 'function' ? nextPresent(prev.present) : nextPresent;
      const nextEffectNonce = prev.effectNonce + 1;
      return {
        ...prev,
        present: resolved,
        undoStack: [],
        lastReoptimizeEvent: null,
        celebrationEvent: null,
        effectNonce: nextEffectNonce,
        lastEffect: toastInfo
          ? {
              nonce: nextEffectNonce,
              toast: {
                text: toastInfo.text,
                tone: toastInfo.tone ?? 'info',
                canUndo: false,
              },
            }
          : prev.lastEffect,
      };
    });
  };

  useEffect(() => {
    if (initialSession.startTutorial) {
      markTutorialPending();
    } else if (initialSession.shouldMarkDoneOnMount) {
      markTutorialDone();
    }
  }, [initialSession.startTutorial, initialSession.shouldMarkDoneOnMount]);

  useEffect(() => {
    if (!shouldPersistBreedingState(state)) {
      return;
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      storageErrorShownRef.current = false;
    } catch {
      if (!storageErrorShownRef.current) {
        storageErrorShownRef.current = true;
        setToast({
          id: Date.now(),
          text: 'Sauvegarde locale impossible (espace plein ou navigation privée). Exportez un backup JSON dans Réglages.',
          tone: 'error',
          canUndo: false,
        });
      }
    }
  }, [state]);

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const notifyToast = (
    text: string,
    tone: 'info' | 'success' | 'error' = 'info',
    allowUndo = false
  ) => {
    setToast({ id: Date.now(), text, tone, canUndo: allowUndo });
  };

  const dismissToast = () => setToast(null);
  const dismissCelebration = () =>
    setStoreAtom((prev) =>
      prev.celebrationEvent === null ? prev : { ...prev, celebrationEvent: null }
    );

  const mutateWithUndo = (
    label: string,
    mutator: (draft: PersistedState) => void | boolean | MutationReturn,
    options?: MutationOptions
  ) => {
    setStoreAtom((prev) => applyMutationWithUndo(prev, label, mutator, options));
  };

  const undo = () => {
    setStoreAtom((prev) => applyUndoTransition(prev));
  };

  const clearActionLogEntries = () => {
    clearStoredActionLog();
    setStoreAtom((prev) => ({ ...prev, actionLog: [] }));
  };

  useEffect(() => {
    const eff = storeAtom.lastEffect;
    if (!eff || eff.nonce === lastProcessedEffectNonceRef.current) return;
    lastProcessedEffectNonceRef.current = eff.nonce;
    if (eff.persistActionLog) {
      writeActionLog(storeAtom.actionLog);
    }
    if (eff.toast) {
      setToast({ id: Date.now() + eff.nonce, ...eff.toast });
    }
  }, [storeAtom.lastEffect, storeAtom.actionLog]);

  // Global Ctrl+Z shortcut (when not typing inside an input/textarea)
  useEffect(() => {
    if (!isWorkspaceActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        if (undoStack.length > 0) {
          e.preventDefault();
          undo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isWorkspaceActive, undoStack.length]);

  const sp = state.activeSpecies;
  const currentStock = state.stocks[sp];
  const currentAch = state.achievements[sp];
  const currentSettings = state.settings[sp];
  const currentPolicy = getEffectiveMakinaPolicy(state, sp);

  const computedPlan = useMemo(
    () =>
      buildMatingPlan(
        sp,
        currentStock,
        currentAch,
        currentSettings,
        currentPolicy
      ),
    [sp, currentStock, currentAch, currentSettings, currentPolicy]
  );

  const activeMatingLines = useMemo(() => {
    const saved = state.sessionLines[sp];
    if (saved && saved.length > 0) {
      return saved;
    }
    return computedPlan.lines;
  }, [state.sessionLines, sp, computedPlan.lines]);

  const matingReoptPreview = useMemo(() => {
    const saved = state.sessionLines[sp];
    if (!saved || saved.length === 0) {
      return {
        lines: computedPlan.lines,
        diffSummary: EMPTY_DIFF_SUMMARY,
        closedActedLine: false,
      };
    }
    return computeReoptimizedRemainingLines(
      sp,
      saved,
      currentStock,
      currentAch,
      currentSettings,
      currentPolicy
    );
  }, [
    state.sessionLines,
    sp,
    computedPlan.lines,
    currentStock,
    currentAch,
    currentSettings,
    currentPolicy,
  ]);

  const cloningPlans = useMemo(
    () => buildCloningPlan(sp, currentStock, computedPlan.demand, currentSettings),
    [sp, currentStock, computedPlan.demand, currentSettings]
  );

  const ensureNode = (stock: SpeciesStock, nodeId: string): StockCounts =>
    ensureNodeInStock(stock, nodeId);

  const applyExtractionsBatch = (label: string, items: ExtractionItem[]) => {
    if (items.length === 0) return;
    mutateWithUndo(
      label,
      (draft) => {
        let totalRemoved = 0;
        for (const item of items) {
          totalRemoved += applyExtractionItemToDraft(draft, sp, item);
        }
        return totalRemoved > 0;
      },
      { logKind: 'extraction' }
    );
  };

  const value: BreedingStoreValue = {
    state,
    computedPlan,
    activeMatingLines,
    matingDiffSummary: matingReoptPreview.diffSummary,
    lastReoptimizeEvent,
    celebrationEvent,
    dismissCelebration,
    cloningPlans,
    actionLog: storeAtom.actionLog,
    clearActionLogEntries,
    undoEventNonce: storeAtom.undoEventNonce,
    lastUndoLabel: undoStack.length > 0 ? undoStack[undoStack.length - 1].label : null,
    canUndo: undoStack.length > 0,
    toast,
    dismissToast,
    notifyToast,
    undo,
    setActiveSpecies: (species) =>
      setState((prev) => ({ ...prev, activeSpecies: species })),
    setActiveTab: (tab) => setState((prev) => ({ ...prev, activeTab: tab })),
    stableSubTab,
    setStableSubTab,
    openStableCaptures: () => {
      setStableSubTab('captures');
      setState((prev) => ({ ...prev, activeTab: 'stable' }));
    },
    setAutoReoptimizeMating: (enabled) =>
      setState((prev) => ({ ...prev, autoReoptimizeMating: enabled })),

    updateStockCount: (nodeId, status, sex, newValue) => {
      const clamped = Math.max(0, Math.round(newValue));
      const meta = SPECIES_REGISTRY[sp];
      mutateWithUndo(
        `Stock ${meta.byId[nodeId]?.name ?? nodeId} (${sex})`,
        (draft) => {
          applyManualStockEdit(draft, sp, nodeId, status, sex, {
            mode: 'set',
            value: clamped,
          });
        },
        { logKind: 'manual' }
      );
    },

    adjustStockDelta: (nodeId, status, sex, delta) => {
      const meta = SPECIES_REGISTRY[sp];
      mutateWithUndo(
        `Stock ${meta.byId[nodeId]?.name ?? nodeId}`,
        (draft) => {
          applyManualStockEdit(draft, sp, nodeId, status, sex, {
            mode: 'delta',
            delta,
          });
        },
        { logKind: 'manual' }
      );
    },

    clearNodeStock: (nodeId, status) => {
      const meta = SPECIES_REGISTRY[sp];
      mutateWithUndo(
        `Retirer ${meta.byId[nodeId]?.name ?? nodeId}`,
        (draft) => {
          const sc = draft.stocks[sp][nodeId];
          if (!sc) return false;
          if (!status) {
            delete draft.stocks[sp][nodeId];
            draft.sessionLines[sp] = null;
          } else {
            sc[status] = { M: 0, F: 0 };
            setSexEstimatedFlag(sc, status, false);
            if (status === 'fecond') draft.sessionLines[sp] = null;
          }
          draft.captureSessions[sp] = null;
          return true;
        },
        { logKind: 'manual' }
      );
    },

    applyUnifiedImport: (result, replaceTouchedPools) => {
      const speciesCount = result.touchedSpecies.length;
      const summaryLabel =
        speciesCount > 1
          ? `Import global (${result.entries.length} lignes · ${speciesCount} espèces)`
          : `Import étable (${result.entries.length} lignes)`;

      mutateWithUndo(
        summaryLabel,
        (draft) => {
          applyUnifiedImportToDraft(draft, result, replaceTouchedPools);
        },
        { logKind: 'import' }
      );
    },

    recalculateMatingWave: () => {
      const saved = state.sessionLines[sp];
      if (!saved || saved.length === 0 || !matingReoptPreview.diffSummary.hasBetterPlan) {
        notifyToast('Le plan d’accouplement est déjà optimal.', 'info', false);
        return;
      }
      mutateWithUndo(
        'Réoptimiser le plan d’accouplement',
        (draft) => {
          const baseLines =
            draft.sessionLines[sp] && draft.sessionLines[sp]!.length > 0
              ? draft.sessionLines[sp]!
              : JSON.parse(JSON.stringify(computedPlan.lines));
          const reopt = computeReoptimizedRemainingLines(
            sp,
            baseLines,
            draft.stocks[sp],
            draft.achievements[sp],
            draft.settings[sp],
            getEffectiveMakinaPolicy(draft, sp)
          );
          draft.sessionLines[sp] = reopt.lines;
          return {
            applied: true,
            changedLineIds: reopt.diffSummary.changedLineIds,
            reoptSpecies: sp,
          };
        },
        { logKind: 'mating' }
      );
    },

    recordMatingAttempt: (lineId, outcome, options) => {
      const meta = SPECIES_REGISTRY[sp];
      const currentLines = state.sessionLines[sp] ?? computedPlan.lines;
      const targetLine = currentLines.find((l) => l.id === lineId);
      if (!targetLine) return;

      const maleSc = currentStock[targetLine.maleId]?.fecond.M ?? 0;
      const femaleSc = currentStock[targetLine.femaleId]?.fecond.F ?? 0;
      if (maleSc < 1 || femaleSc < 1) return;

      const targetName = meta.byId[targetLine.targetId]?.name ?? targetLine.targetId;
      const failBabies = [
        ...(options?.fallbackBabies ?? []),
        ...(options?.fallbackBaby ? [options.fallbackBaby] : []),
      ];
      const failLabel =
        failBabies.length > 0
          ? `Échec (${failBabies
              .map(
                (b) =>
                  `${meta.byId[b.nodeId]?.name ?? b.nodeId} ${b.sex === 'M' ? '♂' : '♀'}`
              )
              .join(' + ')})`
          : 'Autre/Échec';
      const primarySex: Sex | null =
        outcome === 'target_M' ? 'M' : outcome === 'target_F' ? 'F' : null;
      const extraLabelParts: string[] = [];
      if (options?.reproducteurBonusSex) {
        extraLabelParts.push(
          `${targetName} ${options.reproducteurBonusSex === 'M' ? '♂' : '♀'}`
        );
      }
      for (const b of failBabies) {
        extraLabelParts.push(
          `${meta.byId[b.nodeId]?.name ?? b.nodeId} ${b.sex === 'M' ? '♂' : '♀'}`
        );
      }
      const outcomeLabel = primarySex
        ? extraLabelParts.length > 0
          ? `${targetName} ${primarySex === 'M' ? '♂' : '♀'} + ${extraLabelParts.join(' + ')}`
          : `${targetName} ${primarySex === 'M' ? '♂' : '♀'}`
        : failLabel;

      mutateWithUndo(
        `Accouplement → ${outcomeLabel}`,
        (draft) => {
          const res = applyMatingAttemptToDraft(
            draft,
            sp,
            lineId,
            outcome,
            options,
            computedPlan.lines
          );
          if (!res.applied) {
            return { applied: false };
          }
          return {
            applied: true,
            changedLineIds: res.reoptimized ? res.changedLineIds : [],
            reoptSpecies: sp,
          };
        },
        { celebrateOnUnlock: { anchor: options?.anchor }, logKind: 'mating' }
      );
    },

    confirmExtractionItem: (item) => {
      const meta = SPECIES_REGISTRY[sp];
      const name = meta.byId[item.nodeId]?.name ?? item.nodeId;
      const actionVerb = item.status === 'fertile' ? 'Retrait / extraction' : 'Destruction';
      mutateWithUndo(
        `${actionVerb} ${item.count}× ${name} (${item.sex})`,
        (draft) => {
          const removed = applyExtractionItemToDraft(draft, sp, item);
          return removed > 0;
        },
        { logKind: 'extraction' }
      );
    },

    confirmAllExtractionsForGen: (generation) => {
      const planForGen = cloningPlans.find((p) => p.generation === generation);
      if (!planForGen) return;
      applyExtractionsBatch(`Purge montures inutiles G${generation}`, [
        ...planForGen.extractions,
        ...planForGen.fertileExtractions,
      ]);
    },

    confirmAllSterileExtractions: () => {
      const sterileItems = cloningPlans.flatMap((p) => p.extractions);
      const total = sterileItems.reduce((s, e) => s + e.count, 0);
      applyExtractionsBatch(
        `Destruction ${total} stérile${total > 1 ? 's' : ''} inutile${total > 1 ? 's' : ''}`,
        sterileItems
      );
    },

    confirmAllFertileExtractions: () => {
      const fertileItems = cloningPlans.flatMap((p) => p.fertileExtractions);
      const total = fertileItems.reduce((s, e) => s + e.count, 0);
      applyExtractionsBatch(
        `Retrait ${total} non féconde${total > 1 ? 's' : ''} terminée${total > 1 ? 's' : ''}`,
        fertileItems
      );
    },

    confirmAllExtractions: () => {
      const allItems = cloningPlans.flatMap((p) => [
        ...p.extractions,
        ...p.fertileExtractions,
      ]);
      const total = allItems.reduce((s, e) => s + e.count, 0);
      applyExtractionsBatch(
        `Purge ${total} monture${total > 1 ? 's' : ''} inutile${total > 1 ? 's' : ''}`,
        allItems
      );
    },

    resolveCloningPair: (pair, chosen) => {
      const meta = SPECIES_REGISTRY[sp];
      const leftName = meta.byId[pair.left.nodeId]?.name ?? pair.left.nodeId;
      const rightName = meta.byId[pair.right.nodeId]?.name ?? pair.right.nodeId;

      const label =
        chosen === 'all_identical'
          ? `Clonage ${pair.repeatCount}× ${leftName} (${pair.left.sex})`
          : `Clonage gardé : ${chosen === 'left' ? leftName : rightName}`;

      mutateWithUndo(
        label,
        (draft) => {
          if (chosen === 'all_identical' && pair.kind === 'identical') {
            const sc = ensureNode(draft.stocks[sp], pair.left.nodeId);
            const maxPairs = Math.min(
              pair.repeatCount,
              Math.floor(sc.sterile[pair.left.sex] / 2)
            );
            if (maxPairs <= 0) return false;
            sc.sterile[pair.left.sex] -= maxPairs * 2;
            sc.fertile[pair.left.sex] += maxPairs;
            draft.stats[sp].totalClones += maxPairs;
            draft.captureSessions[sp] = null;
            return true;
          }

          // Single duo resolution (left + right consumed -> chosen side becomes fertile!)
          const scLeft = ensureNode(draft.stocks[sp], pair.left.nodeId);
          const scRight = ensureNode(draft.stocks[sp], pair.right.nodeId);

          if (
            pair.left.nodeId === pair.right.nodeId &&
            pair.left.sex === pair.right.sex
          ) {
            if (scLeft.sterile[pair.left.sex] < 2) return false;
            scLeft.sterile[pair.left.sex] -= 2;
            scLeft.fertile[pair.left.sex] += 1;
          } else {
            if (
              scLeft.sterile[pair.left.sex] < 1 ||
              scRight.sterile[pair.right.sex] < 1
            ) {
              return false;
            }
            scLeft.sterile[pair.left.sex] -= 1;
            scRight.sterile[pair.right.sex] -= 1;
            const winner = chosen === 'left' ? pair.left : pair.right;
            const scWin = ensureNode(draft.stocks[sp], winner.nodeId);
            scWin.fertile[winner.sex] += 1;
          }
          draft.stats[sp].totalClones += 1;
          draft.captureSessions[sp] = null;
          return true;
        },
        { logKind: 'cloning' }
      );
    },

    confirmSterileSexSplit: (species, nodeId, males) => {
      const meta = SPECIES_REGISTRY[species];
      const name = meta.byId[nodeId]?.name ?? nodeId;
      const currentSc = state.stocks[species]?.[nodeId];
      const total = currentSc ? currentSc.sterile.M + currentSc.sterile.F : 0;
      const clampedM = Math.max(0, Math.min(total, Math.round(males)));
      mutateWithUndo(
        `Sexes confirmés : ${name} (${clampedM}♂ / ${total - clampedM}♀)`,
        (draft) => {
          applyConfirmSterileSexSplit(draft, species, nodeId, males);
        },
        { logKind: 'cloning' }
      );
    },

    cloneEstimatedSameColor: (species, nodeId, outcomeSex) => {
      const currentSc = state.stocks[species]?.[nodeId];
      if (!currentSc || currentSc.sterile.M + currentSc.sterile.F < 2) return;
      const meta = SPECIES_REGISTRY[species];
      const name = meta.byId[nodeId]?.name ?? nodeId;
      const sexLabel = outcomeSex === 'M' ? '♂' : '♀';
      mutateWithUndo(
        `Clonage estimé → ${name} ${sexLabel}`,
        (draft) => applyCloneEstimatedSameColor(draft, species, nodeId, outcomeSex),
        { logKind: 'cloning' }
      );
    },

    promoteFertileToFecond: (nodeId, sex, maxCount, allowedNodeIds) => {
      mutateWithUndo(
        'Passage Non fécondes → Fécondes (fin d’enclos)',
        (draft) => {
          const entries = nodeId
            ? [[nodeId, ensureNode(draft.stocks[sp], nodeId)] as const]
            : allowedNodeIds
            ? allowedNodeIds.map(
                (id) => [id, ensureNode(draft.stocks[sp], id)] as const
              )
            : Object.entries(draft.stocks[sp]);

          let remainingBudget = maxCount ?? Infinity;
          let totalMoved = 0;

          for (const [, counts] of entries) {
            if (remainingBudget <= 0) break;
            const wasFertileEstimated = counts.sexEstimated?.fertile === true;
            let movedHere = 0;

            if (!sex || sex === 'M') {
              const moveM = Math.min(counts.fertile.M, remainingBudget);
              counts.fertile.M -= moveM;
              counts.fecond.M += moveM;
              remainingBudget -= moveM;
              movedHere += moveM;
            }
            if (remainingBudget > 0 && (!sex || sex === 'F')) {
              const moveF = Math.min(counts.fertile.F, remainingBudget);
              counts.fertile.F -= moveF;
              counts.fecond.F += moveF;
              remainingBudget -= moveF;
              movedHere += moveF;
            }
            if (movedHere > 0 && wasFertileEstimated) {
              setSexEstimatedFlag(counts, 'fecond', true);
            }
            if (counts.fertile.M + counts.fertile.F === 0) {
              setSexEstimatedFlag(counts, 'fertile', false);
            }
            totalMoved += movedHere;
          }
          if (totalMoved === 0) return false;
          draft.sessionLines[sp] = null;
          return true;
        },
        { logKind: 'promote' }
      );
    },

    addCapturedG1: (nodeId, sex, count, asFecond = false) => {
      const meta = SPECIES_REGISTRY[sp];
      const name = meta.byId[nodeId]?.name ?? nodeId;
      mutateWithUndo(
        `Capture +${count} ${name} (${sex})`,
        (draft) => {
          applyCapturedG1ToDraft(
            draft,
            sp,
            nodeId,
            sex,
            count,
            asFecond,
            computedPlan.captureSuggestions
          );
        },
        { logKind: 'capture' }
      );
    },

    resetCaptureSession: () => {
      if (!state.captureSessions[sp]) return;
      mutateWithUndo('Recalcul des captures G1', (draft) => {
        draft.captureSessions[sp] = null;
      });
    },

    toggleAchievement: (type, nodeId, forceValue) => {
      mutateWithUndo('Mise à jour succès', (draft) => {
        const cur = !!draft.achievements[sp][type][nodeId];
        draft.achievements[sp][type][nodeId] =
          forceValue !== undefined ? forceValue : !cur;
        draft.sessionLines[sp] = null;
        draft.captureSessions[sp] = null;
      });
    },

    setGenerationAchievements: (generation, obtained) => {
      const meta = SPECIES_REGISTRY[sp];
      mutateWithUndo(
        `${obtained ? 'Valider' : 'Décocher'} tous les succès G${generation}`,
        (draft) => {
          for (const node of meta.nodes) {
            if (node.generation === generation) {
              if (generation === 1) {
                draft.achievements[sp].captures[node.id] = obtained;
              } else {
                draft.achievements[sp].births[node.id] = obtained;
              }
            }
          }
          draft.sessionLines[sp] = null;
          draft.captureSessions[sp] = null;
        }
      );
    },

    updateSpeciesSettings: (patch, targetSpecies) => {
      const scope = targetSpecies ?? sp;
      const label =
        scope === 'all'
          ? 'Réglages appliqués aux 3 espèces'
          : targetSpecies
          ? `Réglages · ${SPECIES_REGISTRY[scope].labelPlural}`
          : 'Modification des réglages';
      mutateWithUndo(label, (draft) => {
        applySpeciesSettingsPatch(draft, patch, targetSpecies);
      });
    },

    updateMakinaPolicy: (patch, targetSpecies) => {
      const scope = targetSpecies ?? sp;
      const label =
        scope === 'all'
          ? 'Politique Makina appliquée aux 3 espèces'
          : targetSpecies
          ? `Politique Makina · ${SPECIES_REGISTRY[scope].labelPlural}`
          : 'Politique Makina modifiée';
      mutateWithUndo(label, (draft) => {
        applySpeciesMakinaPolicyPatch(draft, patch, targetSpecies);
      });
    },

    setAlmanaxBonusActive: (active) => {
      mutateWithUndo(
        active ? 'Bonus Almanax (+20%) activé' : 'Bonus Almanax désactivé',
        (draft) => {
          draft.almanaxBonusActive = active;
          draft.sessionLines = { dragodinde: null, muldo: null, volkorne: null };
          draft.captureSessions = { dragodinde: null, muldo: null, volkorne: null };
        }
      );
    },

    applyScopeSettingsToAll: (sourceSpecies) => {
      mutateWithUndo(
        `Réglages de ${SPECIES_REGISTRY[sourceSpecies].labelPlural} appliqués aux 3 espèces`,
        (draft) => {
          applySpeciesSettingsPatch(
            draft,
            buildSharedSettingsPatch(draft.settings[sourceSpecies]),
            'all'
          );
          applySpeciesMakinaPolicyPatch(
            draft,
            draft.makinaPolicyBySpecies[sourceSpecies],
            'all'
          );
        }
      );
    },

    exportFullBackupJson: () => JSON.stringify(state, null, 2),

    importFullBackupJson: (jsonText) => {
      try {
        const parsed = JSON.parse(jsonText) as Partial<PersistedState> &
          LegacyPersistedFields;
        if (!parsed || typeof parsed !== 'object' || !parsed.stocks) {
          return { ok: false, error: 'Ce fichier ne correspond pas à une sauvegarde complète.' };
        }
        markTutorialDone();
        mutateWithUndo(
          'Restauration sauvegarde complète',
          (draft) => {
            if (parsed.stocks) draft.stocks = { ...draft.stocks, ...parsed.stocks };
            if (parsed.achievements) {
              draft.achievements = { ...draft.achievements, ...parsed.achievements };
            }
            if (parsed.settings) draft.settings = { ...draft.settings, ...parsed.settings };
            if (
              parsed.makinaPolicyBySpecies ||
              parsed.makinaPolicy ||
              typeof parsed.almanaxBonusActive === 'boolean'
            ) {
              const migrated = migrateMakinaPolicyFields(parsed);
              draft.makinaPolicyBySpecies = migrated.makinaPolicyBySpecies;
              draft.almanaxBonusActive = migrated.almanaxBonusActive;
            }
            if (typeof parsed.autoReoptimizeMating === 'boolean') {
              draft.autoReoptimizeMating = parsed.autoReoptimizeMating;
            }
            draft.isDemo = false;
            draft.onboarding = createDefaultOnboarding('completed', 'none', 0);
            draft.sessionLines = { dragodinde: null, muldo: null, volkorne: null };
            draft.captureSessions = { dragodinde: null, muldo: null, volkorne: null };
          },
          { logKind: 'import' }
        );
        demoBackupRef.current = null;
        setHasDemoBackup(false);
        return { ok: true };
      } catch {
        return { ok: false, error: 'JSON invalide.' };
      }
    },

    resetCurrentSpecies: () => {
      const meta = SPECIES_REGISTRY[sp];
      mutateWithUndo(
        `Réinitialiser ${meta.labelPlural}`,
        (draft) => {
          draft.stocks[sp] = {};
          draft.sessionLines[sp] = null;
          draft.captureSessions[sp] = null;
        },
        { logKind: 'reset' }
      );
    },

    initialFirstVisitTutorial: initialSession.startTutorial,

    hasAnyUserProgress: hasAnyProgressInState(state),

    hasDemoBackup,
    tourLaunchNonce,
    guideLaunchNonce,
    demoFreeLaunchNonce,

    openOnboardingSelector: () => {
      setState((prev) => ({
        ...prev,
        onboarding: createDefaultOnboarding('pending', 'none', prev.onboarding.beginnerStep),
      }));
    },

    startToolTour: () => {
      const hasProgress = hasAnyProgressInState(state);
      if (!state.isDemo && hasProgress && !demoBackupRef.current) {
        demoBackupRef.current = JSON.parse(JSON.stringify(state)) as PersistedState;
        setHasDemoBackup(true);
      }
      markTutorialPending();
      setStableSubTab('fecond');
      const demo = createDemoBreedingState();
      demo.onboarding = createDefaultOnboarding(
        'in_progress',
        'tool_tour',
        state.onboarding.beginnerStep
      );
      resetStorePresent(demo);
      setTourLaunchNonce((n) => n + 1);
    },

    startBeginnerGuide: () => {
      markTutorialDone();
      try {
        window.localStorage.setItem('dofus_elevage_guide_subtab_v1', 'debuter');
      } catch {
        // ignore
      }
      const { nextState, consumedBackup } = buildBeginnerTransitionState(
        state,
        demoBackupRef.current,
        'guide'
      );
      if (consumedBackup || state.isDemo) {
        demoBackupRef.current = null;
        setHasDemoBackup(false);
        setStableSubTab('captures');
      }
      if (state.isDemo) {
        resetStorePresent(nextState);
      } else {
        setState(nextState);
      }
      setGuideLaunchNonce((n) => n + 1);
    },

    launchBeginnerChecklist: () => {
      markTutorialDone();
      const { nextState, resolvedStep, consumedBackup } = buildBeginnerTransitionState(
        state,
        demoBackupRef.current,
        'checklist'
      );
      if (consumedBackup || state.isDemo) {
        demoBackupRef.current = null;
        setHasDemoBackup(false);
      }
      if (resolvedStep === 0) {
        setStableSubTab('captures');
      }
      if (state.isDemo) {
        resetStorePresent(nextState);
      } else {
        setState(nextState);
      }
    },

    setBeginnerStep: (step: number) => {
      const clamped = Math.min(4, Math.max(0, Math.floor(step)));
      setState((prev) => ({
        ...prev,
        onboarding: createDefaultOnboarding(
          'in_progress',
          'beginner_guide',
          clamped,
          Boolean(prev.onboarding.beginnerCollapsed)
        ),
      }));
    },

    setBeginnerCollapsed: (collapsed: boolean) => {
      setState((prev) => ({
        ...prev,
        onboarding: createDefaultOnboarding(
          prev.onboarding.status,
          prev.onboarding.mode,
          prev.onboarding.beginnerStep,
          collapsed
        ),
      }));
    },

    completeBeginnerGuide: () => {
      markTutorialDone();
      setState((prev) => ({
        ...prev,
        onboarding: createDefaultOnboarding('completed', 'none', 0, false),
      }));
      notifyToast('Checklist débutant terminée — bonne chasse aux succès !', 'success', false);
    },

    dismissBeginnerGuide: () => {
      markTutorialDone();
      setState((prev) => ({
        ...prev,
        onboarding: createDefaultOnboarding('dismissed', 'none', 0, false),
      }));
    },

    exploreDemoFree: () => {
      const hasProgress = hasAnyProgressInState(state);
      if (!state.isDemo && hasProgress && !demoBackupRef.current) {
        demoBackupRef.current = JSON.parse(JSON.stringify(state)) as PersistedState;
        setHasDemoBackup(true);
      }
      markTutorialDone();
      const demo = createDemoBreedingState();
      demo.onboarding = createDefaultOnboarding('completed', 'none', 0);
      resetStorePresent(demo);
      setDemoFreeLaunchNonce((n) => n + 1);
    },

    dismissOnboarding: () => {
      markTutorialDone();
      if (state.isDemo) {
        demoBackupRef.current = null;
        setHasDemoBackup(false);
        const empty = createEmptyBreedingState('dragodinde');
        empty.onboarding = createDefaultOnboarding('dismissed', 'none', 0);
        resetStorePresent(empty);
        return;
      }
      setState((prev) => ({
        ...prev,
        activeTab: 'stable',
        onboarding: createDefaultOnboarding(
          'dismissed',
          'none',
          prev.onboarding.beginnerStep
        ),
      }));
    },

    completeToolTour: (action, initialSpecies = 'dragodinde') => {
      markTutorialDone();

      if (action === 'restore_backup' && demoBackupRef.current) {
        const restored = JSON.parse(
          JSON.stringify(demoBackupRef.current)
        ) as PersistedState;
        restored.isDemo = false;
        restored.onboarding = createDefaultOnboarding(
          'completed',
          'none',
          state.onboarding.beginnerStep
        );
        demoBackupRef.current = null;
        setHasDemoBackup(false);
        resetStorePresent(restored, {
          text: 'Tes données personnelles ont été restaurées.',
          tone: 'info',
        });
        return;
      }

      demoBackupRef.current = null;
      setHasDemoBackup(false);

      if (action === 'keep_demo') {
        resetStorePresent(
          (prev) => ({
            ...prev,
            isDemo: true,
            onboarding: createDefaultOnboarding(
              'completed',
              'none',
              prev.onboarding.beginnerStep
            ),
          }),
          {
            text: 'Données fictives conservées — explore librement !',
            tone: 'info',
          }
        );
        return;
      }

      const empty = createEmptyBreedingState(initialSpecies);
      empty.onboarding = createDefaultOnboarding('completed', 'none', 0);
      resetStorePresent(empty, {
        text: 'Données démo réinitialisées — étable prête !',
        tone: 'success',
      });
    },

    exitDemoMode: (initialSpecies = 'dragodinde') => {
      markTutorialDone();
      demoBackupRef.current = null;
      setHasDemoBackup(false);
      const empty = createEmptyBreedingState(initialSpecies);
      empty.onboarding = createDefaultOnboarding('completed', 'none', 0);
      resetStorePresent(empty, {
        text: 'Mode démo quitté — étable vierge prête !',
        tone: 'success',
      });
    },

    restoreDemoBackup: () => {
      if (!demoBackupRef.current) return;
      markTutorialDone();
      const restored = JSON.parse(
        JSON.stringify(demoBackupRef.current)
      ) as PersistedState;
      restored.isDemo = false;
      restored.onboarding = createDefaultOnboarding(
        'completed',
        'none',
        state.onboarding.beginnerStep
      );
      demoBackupRef.current = null;
      setHasDemoBackup(false);
      resetStorePresent(restored, {
        text: 'Tes données personnelles ont été restaurées.',
        tone: 'info',
      });
    },

    resetAllData: (toastText, initialSpecies = 'dragodinde') => {
      markTutorialDone();
      demoBackupRef.current = null;
      setHasDemoBackup(false);
      const empty = createEmptyBreedingState(initialSpecies);
      empty.onboarding = createDefaultOnboarding('completed', 'none', 0);
      resetStorePresent(
        empty,
        toastText ? { text: toastText, tone: 'success' } : undefined
      );
    },

    loadDemoData: () => {
      resetStorePresent((prev) => {
        const demo = createDemoBreedingState();
        demo.onboarding = prev.onboarding;
        return demo;
      });
    },

    restoreStateSnapshot: (snapshot, toastText) => {
      markTutorialDone();
      demoBackupRef.current = null;
      setHasDemoBackup(false);
      const restored = JSON.parse(JSON.stringify(snapshot)) as PersistedState;
      restored.isDemo = false;
      resetStorePresent(
        restored,
        toastText ? { text: toastText, tone: 'info' } : undefined
      );
    },
  };

  return React.createElement(BreedingContext.Provider, { value }, children);
};

export function useBreedingStore(): BreedingStoreValue {
  const ctx = useContext(BreedingContext);
  if (!ctx) {
    throw new Error('useBreedingStore must be used inside BreedingProvider');
  }
  return ctx;
}
