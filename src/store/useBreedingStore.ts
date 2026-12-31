import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { SPECIES_REGISTRY } from '../data';
import { useI18n } from '../i18n';
import { buildCloningPlan } from '../engine/cloningOptimizer';
import {
  DEFAULT_GENETON_DUPLICATION_LEVEL,
  DEFAULT_GENETON_SEED_FLOOR,
  GENETON_G9_G1_GAIN,
  GenetonPlan,
  MAX_GENETON_SEED_FLOOR,
  buildGenetonPlan,
  findCrossG10Id,
} from '../engine/genetonOptimizer';
import {
  CaptureSession,
  CaptureSessionTarget,
  CaptureSuggestion,
  CloningPairPlan,
  ExtractionItem,
  FertilityStatus,
  GenerationCloningPlan,
  GenetonCarriersStock,
  MakinaPolicy,
  MatingLine,
  PlannerMode,
  Sex,
  SpeciesAchievements,
  SpeciesId,
  SpeciesMakinaPolicy,
  SpeciesSettings,
  SpeciesStock,
  StockCounts,
  computeGenetonGain,
} from '../types/breeding';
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
  computeGenetonCarrierDeltas,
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

export type GuideChapterNumber = 1 | 2 | 3;

export interface GuideProgress {
  active: boolean;
  lastChapter: GuideChapterNumber;
  visitedChapters: number[];
}

export const GUIDE_CHAPTER_META: Record<
  GuideChapterNumber,
  { tab: 'debuter' | 'enclos' | 'reproduction'; step: string; name: string }
> = {
  1: { tab: 'debuter', step: '01', name: 'Débuter & Capture' },
  2: { tab: 'enclos', step: '02', name: 'Enclos & Sérénité' },
  3: { tab: 'reproduction', step: '03', name: 'Reproduction & Clonage' },
};

export interface GuideReturnTarget {
  workspace: 'elevage' | 'enclos';
  tab: ActiveTab;
  stableSubTab?: StableSubTab;
  stepNumber: number;
}

export interface OnboardingState {
  status: OnboardingStatus;
  mode: OnboardingMode;
  beginnerStep: number;
  beginnerCollapsed?: boolean;
  guideProgress?: GuideProgress;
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
  genetonCarriers: Record<SpeciesId, GenetonCarriersStock>;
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
  hideBanner?: boolean;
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

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function toNonNegInt(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function toClampedInt(
  val: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function sanitizeSpeciesMakinaPolicy(
  raw: unknown,
  fallback: SpeciesMakinaPolicy
): SpeciesMakinaPolicy {
  if (!isPlainObject(raw)) return { ...fallback };
  return {
    optimakinaMinGen: toClampedInt(
      raw.optimakinaMinGen,
      2,
      11,
      fallback.optimakinaMinGen
    ),
    enableOddG5Optimakina:
      typeof raw.enableOddG5Optimakina === 'boolean'
        ? raw.enableOddG5Optimakina
        : fallback.enableOddG5Optimakina,
    optimakinaMaxBaseRate: toClampedInt(
      raw.optimakinaMaxBaseRate,
      0,
      100,
      fallback.optimakinaMaxBaseRate
    ),
    enableAnimakinaOnBlock:
      typeof raw.enableAnimakinaOnBlock === 'boolean'
        ? raw.enableAnimakinaOnBlock
        : fallback.enableAnimakinaOnBlock,
  };
}

export function migrateMakinaPolicyFields(
  parsed: Partial<PersistedState> & LegacyPersistedFields
): {
  makinaPolicyBySpecies: Record<SpeciesId, SpeciesMakinaPolicy>;
  almanaxBonusActive: boolean;
} {
  const legacy = isPlainObject(parsed.makinaPolicy)
    ? (parsed.makinaPolicy as Partial<MakinaPolicy>)
    : undefined;
  const legacySpeciesBase = sanitizeSpeciesMakinaPolicy(
    legacy,
    DEFAULT_SPECIES_MAKINA_POLICY
  );

  const incomingBySpecies = isPlainObject(parsed.makinaPolicyBySpecies)
    ? parsed.makinaPolicyBySpecies
    : undefined;
  const makinaPolicyBySpecies: Record<SpeciesId, SpeciesMakinaPolicy> = {
    dragodinde: sanitizeSpeciesMakinaPolicy(
      incomingBySpecies?.dragodinde,
      legacySpeciesBase
    ),
    muldo: sanitizeSpeciesMakinaPolicy(
      incomingBySpecies?.muldo,
      legacySpeciesBase
    ),
    volkorne: sanitizeSpeciesMakinaPolicy(
      incomingBySpecies?.volkorne,
      legacySpeciesBase
    ),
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
): boolean {
  const sc = ensureNodeInStock(draft.stocks[species], nodeId);
  const prevVal = sc[status][sex];
  const nextVal =
    valueOrDelta.mode === 'set'
      ? Math.max(0, Math.round(Number.isFinite(valueOrDelta.value) ? valueOrDelta.value : prevVal))
      : Math.max(0, prevVal + (Number.isFinite(valueOrDelta.delta) ? Math.round(valueOrDelta.delta) : 0));

  if (nextVal === prevVal) {
    return false;
  }

  sc[status][sex] = nextVal;
  setSexEstimatedFlag(sc, status, false);
  if (status === 'fecond') {
    draft.sessionLines[species] = null;
  }
  if (draft.captureSessions) {
    draft.captureSessions[species] = null;
  }
  return true;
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
  if (line.completedCount > line.plannedCount) {
    line.plannedCount = line.completedCount;
  }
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

  // 3. Anchored auto-reoptimization when enabled and line finished, unlocked achievement,
  //    or a target birth resolved a parent need / stale Animakina recommendation.
  if (draft.autoReoptimizeMating) {
    const justFinishedByCount = line.completedCount >= line.plannedCount;
    const ranOutOfParents = mCounts.fecond.M < 1 || fCounts.fecond.F < 1;
    const nowAchieved = !!draft.achievements[species].births[line.targetId];
    const canCheckEarlyClose =
      (line.isMissingAchievement || wasMissingBeforeAction) && nowAchieved;
    const hadAnimakina =
      line.makina.type === 'animakina_M' || line.makina.type === 'animakina_F';
    const checkParentTargetResolved =
      outcome !== 'fail' && (hadAnimakina || !line.isMissingAchievement);

    if (
      justFinishedByCount ||
      ranOutOfParents ||
      canCheckEarlyClose ||
      newlyUnlockedFallback ||
      checkParentTargetResolved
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

      const actedMakinaChanged =
        hadAnimakina &&
        reopt.lines.find((l) => l.id === lineId)?.makina.type !== line.makina.type;

      if (
        justFinishedByCount ||
        ranOutOfParents ||
        reopt.closedActedLine ||
        newlyUnlockedFallback ||
        actedMakinaChanged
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

export function applyG10BonusMatingToDraft(
  draft: Pick<PersistedState, 'stocks' | 'achievements' | 'stats'> & {
    captureSessions?: PersistedState['captureSessions'];
  },
  species: SpeciesId,
  maleId: string,
  femaleId: string,
  babyNodeId: string,
  babySex?: Sex
): boolean {
  const mCounts = ensureNodeInStock(draft.stocks[species], maleId);
  const fCounts = ensureNodeInStock(draft.stocks[species], femaleId);
  if (mCounts.fecond.M < 1 || fCounts.fecond.F < 1) {
    return false;
  }

  // 1. Both G10 parents move from FECOND to STERILE
  mCounts.fecond.M -= 1;
  mCounts.sterile.M += 1;
  fCounts.fecond.F -= 1;
  fCounts.sterile.F += 1;

  if (mCounts.fecond.M + mCounts.fecond.F === 0) {
    setSexEstimatedFlag(mCounts, 'fecond', false);
  }
  if (fCounts.fecond.M + fCounts.fecond.F === 0) {
    setSexEstimatedFlag(fCounts, 'fecond', false);
  }

  // 2. Baby G10 goes directly to FERTILE (excluded from Enclos, routed to Extraction)
  const bCounts = ensureNodeInStock(draft.stocks[species], babyNodeId);
  bCounts.fertile[babySex ?? 'M'] += 1;
  if (!babySex) {
    setSexEstimatedFlag(bCounts, 'fertile', true);
  }

  // 3. Auto-unlock missing birth achievement if applicable
  const meta = SPECIES_REGISTRY[species];
  const babyNode = meta.byId[babyNodeId];
  if (babyNode && babyNode.generation >= 2 && !draft.achievements[species].births[babyNodeId]) {
    draft.achievements[species].births[babyNodeId] = true;
  }

  draft.stats[species].totalMatings += 1;
  if (draft.captureSessions) {
    draft.captureSessions[species] = null;
  }
  return true;
}

export function applyGenetonCarrierEdit(
  draft: Pick<PersistedState, 'genetonCarriers'> & {
    captureSessions?: PersistedState['captureSessions'];
  },
  species: SpeciesId,
  g9NodeId: string,
  status: FertilityStatus,
  sex: Sex,
  valueOrDelta: { mode: 'set'; value: number } | { mode: 'delta'; delta: number }
): boolean {
  const node = SPECIES_REGISTRY[species].byId[g9NodeId];
  if (!node || node.generation !== 9) return false;

  const sc = ensureNodeInStock(draft.genetonCarriers[species], g9NodeId);
  const prevVal = sc[status][sex];
  const nextVal =
    valueOrDelta.mode === 'set'
      ? Math.max(0, Math.round(Number.isFinite(valueOrDelta.value) ? valueOrDelta.value : prevVal))
      : Math.max(0, prevVal + (Number.isFinite(valueOrDelta.delta) ? Math.round(valueOrDelta.delta) : 0));

  if (nextVal === prevVal) return false;

  sc[status][sex] = nextVal;
  setSexEstimatedFlag(sc, status, false);
  if (draft.captureSessions) {
    draft.captureSessions[species] = null;
  }
  return true;
}

export function applyGenetonDuplicationG9ToDraft(
  draft: Pick<PersistedState, 'stocks' | 'genetonCarriers' | 'achievements' | 'stats'> & {
    captureSessions?: PersistedState['captureSessions'];
  },
  species: SpeciesId,
  g9NodeId: string,
  g9Sex: Sex,
  g1NodeId: string,
  outcome: 'g9' | 'carrier' | 'g10',
  babySex: Sex
): boolean {
  const meta = SPECIES_REGISTRY[species];
  const g9Node = meta.byId[g9NodeId];
  const g1Node = meta.byId[g1NodeId];
  if (!g9Node || g9Node.generation !== 9 || !g1Node || g1Node.generation !== 1) {
    return false;
  }

  const g1Sex: Sex = g9Sex === 'M' ? 'F' : 'M';
  const g9Counts = ensureNodeInStock(draft.stocks[species], g9NodeId);
  const g1Counts = ensureNodeInStock(draft.stocks[species], g1NodeId);
  if (g9Counts.fecond[g9Sex] < 1 || g1Counts.fecond[g1Sex] < 1) {
    return false;
  }

  let crossG10Id: string | null = null;
  if (outcome === 'g10') {
    crossG10Id = findCrossG10Id(species, g9NodeId, g1NodeId);
    if (!crossG10Id) return false;
  }

  g9Counts.fecond[g9Sex] -= 1;
  g9Counts.sterile[g9Sex] += 1;
  g1Counts.fecond[g1Sex] -= 1;
  g1Counts.sterile[g1Sex] += 1;

  if (g9Counts.fecond.M + g9Counts.fecond.F === 0) {
    setSexEstimatedFlag(g9Counts, 'fecond', false);
  }
  if (g1Counts.fecond.M + g1Counts.fecond.F === 0) {
    setSexEstimatedFlag(g1Counts, 'fecond', false);
  }

  if (outcome === 'g9') {
    g9Counts.fertile[babySex] += 1;
  } else if (outcome === 'carrier') {
    const cCounts = ensureNodeInStock(draft.genetonCarriers[species], g9NodeId);
    cCounts.fertile[babySex] += 1;
  } else if (crossG10Id) {
    const g10Counts = ensureNodeInStock(draft.stocks[species], crossG10Id);
    g10Counts.fertile[babySex] += 1;
    draft.achievements[species].births[crossG10Id] = true;
    draft.stats[species].totalEstimatedGenetons += GENETON_G9_G1_GAIN;
  }

  draft.stats[species].totalMatings += 1;
  if (draft.captureSessions) {
    draft.captureSessions[species] = null;
  }
  return true;
}

export function applyGenetonDuplicationCarrierToDraft(
  draft: Pick<PersistedState, 'stocks' | 'genetonCarriers' | 'stats'> & {
    captureSessions?: PersistedState['captureSessions'];
  },
  species: SpeciesId,
  g9NodeId: string,
  carrierSex: Sex,
  g1NodeId: string,
  outcome: 'g9' | 'diluted',
  babySex: Sex
): boolean {
  const meta = SPECIES_REGISTRY[species];
  const g9Node = meta.byId[g9NodeId];
  const g1Node = meta.byId[g1NodeId];
  if (!g9Node || g9Node.generation !== 9 || !g1Node || g1Node.generation !== 1) {
    return false;
  }

  const g1Sex: Sex = carrierSex === 'M' ? 'F' : 'M';
  const cCounts = ensureNodeInStock(draft.genetonCarriers[species], g9NodeId);
  const g1Counts = ensureNodeInStock(draft.stocks[species], g1NodeId);
  if (cCounts.fecond[carrierSex] < 1 || g1Counts.fecond[g1Sex] < 1) {
    return false;
  }

  cCounts.fecond[carrierSex] -= 1;
  cCounts.sterile[carrierSex] += 1;
  g1Counts.fecond[g1Sex] -= 1;
  g1Counts.sterile[g1Sex] += 1;

  if (cCounts.fecond.M + cCounts.fecond.F === 0) {
    setSexEstimatedFlag(cCounts, 'fecond', false);
  }
  if (g1Counts.fecond.M + g1Counts.fecond.F === 0) {
    setSexEstimatedFlag(g1Counts, 'fecond', false);
  }

  if (outcome === 'g9') {
    const g9Counts = ensureNodeInStock(draft.stocks[species], g9NodeId);
    g9Counts.fertile[babySex] += 1;
  } else {
    // Diluted G1 goes strictly into stocks[sp][g1NodeId], NEVER into genetonCarriers
    g1Counts.fertile[babySex] += 1;
  }

  draft.stats[species].totalMatings += 1;
  if (draft.captureSessions) {
    draft.captureSessions[species] = null;
  }
  return true;
}

export function applyGenetonCarrierCloneToDraft(
  draft: Pick<PersistedState, 'genetonCarriers' | 'stats'> & {
    captureSessions?: PersistedState['captureSessions'];
  },
  species: SpeciesId,
  g9NodeId: string,
  sex: Sex
): boolean {
  const node = SPECIES_REGISTRY[species].byId[g9NodeId];
  if (!node || node.generation !== 9) return false;

  const cCounts = ensureNodeInStock(draft.genetonCarriers[species], g9NodeId);
  if (cCounts.sterile[sex] < 2) return false;

  cCounts.sterile[sex] -= 2;
  cCounts.fertile[sex] += 1;
  if (cCounts.sterile.M + cCounts.sterile.F === 0) {
    setSexEstimatedFlag(cCounts, 'sterile', false);
  }

  draft.stats[species].totalClones += 1;
  if (draft.captureSessions) {
    draft.captureSessions[species] = null;
  }
  return true;
}

export function applyGenetonCarrierCloneMixedToDraft(
  draft: Pick<PersistedState, 'genetonCarriers' | 'stats'> & {
    captureSessions?: PersistedState['captureSessions'];
  },
  species: SpeciesId,
  g9NodeId: string,
  resultSex: Sex
): boolean {
  const node = SPECIES_REGISTRY[species].byId[g9NodeId];
  if (!node || node.generation !== 9) return false;

  const cCounts = ensureNodeInStock(draft.genetonCarriers[species], g9NodeId);
  if (cCounts.sterile.M < 1 || cCounts.sterile.F < 1) return false;

  cCounts.sterile.M -= 1;
  cCounts.sterile.F -= 1;
  cCounts.fertile[resultSex] += 1;
  if (cCounts.sterile.M + cCounts.sterile.F === 0) {
    setSexEstimatedFlag(cCounts, 'sterile', false);
  }

  draft.stats[species].totalClones += 1;
  if (draft.captureSessions) {
    draft.captureSessions[species] = null;
  }
  return true;
}

export function applyExecuteAllGuaranteedGenetonClonesToDraft(
  draft: Pick<PersistedState, 'stocks' | 'genetonCarriers' | 'stats'> & {
    captureSessions?: PersistedState['captureSessions'];
  },
  species: SpeciesId,
  plan: Pick<GenetonPlan, 'cloningPairs' | 'carrierCloningPairs'>
): number {
  let totalCloned = 0;

  for (const pair of plan.cloningPairs) {
    const sc = ensureNodeInStock(draft.stocks[species], pair.nodeId);
    const maxPairs = Math.min(pair.repeatCount, Math.floor(sc.sterile[pair.sex] / 2));
    if (maxPairs <= 0) continue;
    sc.sterile[pair.sex] -= maxPairs * 2;
    sc.fertile[pair.sex] += maxPairs;
    if (sc.sterile.M + sc.sterile.F === 0) {
      setSexEstimatedFlag(sc, 'sterile', false);
    }
    totalCloned += maxPairs;
  }

  for (const pair of plan.carrierCloningPairs) {
    const cSc = ensureNodeInStock(draft.genetonCarriers[species], pair.g9NodeId);
    const maxPairs = Math.min(pair.repeatCount, Math.floor(cSc.sterile[pair.sex] / 2));
    if (maxPairs <= 0) continue;
    cSc.sterile[pair.sex] -= maxPairs * 2;
    cSc.fertile[pair.sex] += maxPairs;
    if (cSc.sterile.M + cSc.sterile.F === 0) {
      setSexEstimatedFlag(cSc, 'sterile', false);
    }
    totalCloned += maxPairs;
  }

  if (totalCloned > 0) {
    draft.stats[species].totalClones += totalCloned;
    if (draft.captureSessions) {
      draft.captureSessions[species] = null;
    }
  }
  return totalCloned;
}

export function applyPromoteGenetonCarrierToDraft(
  draft: Pick<PersistedState, 'genetonCarriers'> & {
    captureSessions?: PersistedState['captureSessions'];
  },
  species: SpeciesId,
  g9NodeId: string,
  sex: Sex,
  count = 1
): boolean {
  const node = SPECIES_REGISTRY[species].byId[g9NodeId];
  if (!node || node.generation !== 9) return false;
  const cCounts = draft.genetonCarriers[species][g9NodeId];
  if (!cCounts) return false;

  const requested = Math.max(1, Math.round(Number.isFinite(count) ? count : 1));
  const moved = Math.min(cCounts.fertile[sex], requested);
  if (moved <= 0) return false;

  const wasEstimated = cCounts.sexEstimated?.fertile === true;
  cCounts.fertile[sex] -= moved;
  cCounts.fecond[sex] += moved;

  if (wasEstimated) {
    setSexEstimatedFlag(cCounts, 'fecond', true);
  }
  if (cCounts.fertile.M + cCounts.fertile.F === 0) {
    setSexEstimatedFlag(cCounts, 'fertile', false);
  }
  if (draft.captureSessions) {
    draft.captureSessions[species] = null;
  }
  return true;
}

export function applyPromoteAllGenetonCarriersToDraft(
  draft: Pick<PersistedState, 'genetonCarriers'> & {
    captureSessions?: PersistedState['captureSessions'];
  },
  species: SpeciesId,
  allowedG9Ids?: string[]
): number {
  const byId = SPECIES_REGISTRY[species].byId;
  const keys = allowedG9Ids
    ? allowedG9Ids
    : Object.keys(draft.genetonCarriers[species]);

  let totalMoved = 0;
  for (const g9Id of keys) {
    const node = byId[g9Id];
    if (!node || node.generation !== 9) continue;
    const cCounts = draft.genetonCarriers[species][g9Id];
    if (!cCounts) continue;

    const wasEstimated = cCounts.sexEstimated?.fertile === true;
    const moveM = cCounts.fertile.M;
    const moveF = cCounts.fertile.F;
    const movedHere = moveM + moveF;
    if (movedHere <= 0) continue;

    cCounts.fertile.M -= moveM;
    cCounts.fecond.M += moveM;
    cCounts.fertile.F -= moveF;
    cCounts.fecond.F += moveF;
    if (wasEstimated) {
      setSexEstimatedFlag(cCounts, 'fecond', true);
    }
    setSexEstimatedFlag(cCounts, 'fertile', false);
    totalMoved += movedHere;
  }

  if (totalMoved > 0 && draft.captureSessions) {
    draft.captureSessions[species] = null;
  }
  return totalMoved;
}

export function applyGenetonMatingToDraft(
  draft: Pick<PersistedState, 'stocks' | 'achievements' | 'stats'> & {
    captureSessions?: PersistedState['captureSessions'];
  },
  species: SpeciesId,
  maleId: string,
  femaleId: string,
  babyNodeId: string,
  babySex?: Sex
): boolean {
  const meta = SPECIES_REGISTRY[species];
  const mNode = meta.byId[maleId];
  const fNode = meta.byId[femaleId];
  const babyNode = meta.byId[babyNodeId];
  if (!mNode || !fNode || !babyNode) return false;

  const mCounts = ensureNodeInStock(draft.stocks[species], maleId);
  const fCounts = ensureNodeInStock(draft.stocks[species], femaleId);
  if (mCounts.fecond.M < 1 || fCounts.fecond.F < 1) {
    return false;
  }

  // Move both parents fecond -> sterile
  mCounts.fecond.M -= 1;
  mCounts.sterile.M += 1;
  fCounts.fecond.F -= 1;
  fCounts.sterile.F += 1;

  if (mCounts.fecond.M + mCounts.fecond.F === 0) {
    setSexEstimatedFlag(mCounts, 'fecond', false);
  }
  if (fCounts.fecond.M + fCounts.fecond.F === 0) {
    setSexEstimatedFlag(fCounts, 'fecond', false);
  }

  // Offspring goes to fertile (excluded from enclosure if G10)
  const bCounts = ensureNodeInStock(draft.stocks[species], babyNodeId);
  bCounts.fertile[babySex ?? 'M'] += 1;
  if (!babySex) {
    setSexEstimatedFlag(bCounts, 'fertile', true);
  }

  if (babyNode.generation >= 2 && !draft.achievements[species].births[babyNodeId]) {
    draft.achievements[species].births[babyNodeId] = true;
  }

  if (babyNode.generation > mNode.generation && babyNode.generation > fNode.generation) {
    draft.stats[species].totalEstimatedGenetons += computeGenetonGain(
      mNode.generation,
      fNode.generation
    );
  }

  draft.stats[species].totalMatings += 1;
  if (draft.captureSessions) {
    draft.captureSessions[species] = null;
  }
  return true;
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

export function normalizeGuideProgress(
  raw: Partial<GuideProgress> | undefined
): GuideProgress | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const lastChapter: GuideChapterNumber =
    raw.lastChapter === 2 || raw.lastChapter === 3 ? raw.lastChapter : 1;
  const visitedSet = new Set<number>();
  if (Array.isArray(raw.visitedChapters)) {
    for (const ch of raw.visitedChapters) {
      if (ch === 1 || ch === 2 || ch === 3) {
        visitedSet.add(ch);
      }
    }
  }
  const visitedChapters = Array.from(visitedSet).sort((a, b) => a - b);
  return {
    active: raw.active === true,
    lastChapter,
    visitedChapters,
  };
}

export function withGuideProgressDeactivated(
  onboarding: OnboardingState
): OnboardingState {
  if (!onboarding.guideProgress?.active) return onboarding;
  return {
    ...onboarding,
    guideProgress: {
      ...onboarding.guideProgress,
      active: false,
    },
  };
}

export function withGuideChapterVisited(
  onboarding: OnboardingState,
  chapter: GuideChapterNumber
): OnboardingState {
  const prev = onboarding.guideProgress;
  const visitedSet = new Set<number>(prev?.visitedChapters ?? []);
  visitedSet.add(chapter);
  const visitedChapters = Array.from(visitedSet).sort((a, b) => a - b);
  if (
    prev &&
    prev.lastChapter === chapter &&
    prev.visitedChapters.length === visitedChapters.length &&
    prev.visitedChapters.every((v, i) => v === visitedChapters[i])
  ) {
    return onboarding;
  }
  return {
    ...onboarding,
    guideProgress: {
      active: prev?.active === true,
      lastChapter: chapter,
      visitedChapters,
    },
  };
}

export function hasAnyRealStock(
  state: Pick<PersistedState, 'stocks'>
): boolean {
  return SPECIES_IDS.some((id) =>
    Object.values(state.stocks?.[id] ?? {}).some(
      (sc) =>
        (sc.fecond?.M ?? 0) +
          (sc.fecond?.F ?? 0) +
          (sc.fertile?.M ?? 0) +
          (sc.fertile?.F ?? 0) +
          (sc.sterile?.M ?? 0) +
          (sc.sterile?.F ?? 0) >
        0
    )
  );
}

export function createDefaultOnboarding(
  status: OnboardingStatus = 'pending',
  mode: OnboardingMode = 'none',
  beginnerStep = 0,
  beginnerCollapsed = false,
  guideProgress?: GuideProgress
): OnboardingState {
  const base: OnboardingState = beginnerCollapsed
    ? { status, mode, beginnerStep, beginnerCollapsed: true }
    : { status, mode, beginnerStep };
  if (guideProgress) {
    base.guideProgress = guideProgress;
  }
  return base;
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
  const guideProgress = normalizeGuideProgress(raw?.guideProgress);
  return createDefaultOnboarding(
    status,
    mode,
    beginnerStep,
    beginnerCollapsed,
    guideProgress
  );
}

function createInitialState(): PersistedState {
  const defaultSettings = (): SpeciesSettings => ({
    parentLevel: 40,
    enclosureCount: 6,
    targetNodeId: null,
    targetGeneration: null,
    salvageOddSterile5050: false,
    plannerMode: 'achievements',
    genetonTargetG10Id: null,
    genetonSeedFloor: DEFAULT_GENETON_SEED_FLOOR,
    genetonEnableDuplication: true,
    genetonDuplicationG1Id: null,
    genetonDuplicationLevel: DEFAULT_GENETON_DUPLICATION_LEVEL,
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

function sanitizeStockCounts(raw: unknown): StockCounts | null {
  if (!isPlainObject(raw)) return null;
  const sanitizeSexPair = (bucket: unknown) => {
    if (!isPlainObject(bucket)) return { M: 0, F: 0 };
    return { M: toNonNegInt(bucket.M), F: toNonNegInt(bucket.F) };
  };
  const result: StockCounts = {
    fecond: sanitizeSexPair(raw.fecond),
    fertile: sanitizeSexPair(raw.fertile),
    sterile: sanitizeSexPair(raw.sterile),
  };
  if (isPlainObject(raw.sexEstimated)) {
    const est: Partial<Record<FertilityStatus, boolean>> = {};
    for (const st of ['fecond', 'fertile', 'sterile'] as FertilityStatus[]) {
      if (typeof raw.sexEstimated[st] === 'boolean') {
        est[st] = raw.sexEstimated[st] as boolean;
      }
    }
    if (Object.keys(est).length > 0) {
      result.sexEstimated = est;
    }
  }
  return result;
}

function sanitizeSpeciesStock(species: SpeciesId, raw: unknown): SpeciesStock {
  if (!isPlainObject(raw)) return {};
  const byId = SPECIES_REGISTRY[species].byId;
  const clean: SpeciesStock = {};
  for (const [nodeId, rawCounts] of Object.entries(raw)) {
    if (!byId[nodeId]) continue;
    const sanitized = sanitizeStockCounts(rawCounts);
    if (sanitized) {
      clean[nodeId] = sanitized;
    }
  }
  return clean;
}

export function sanitizeGenetonCarriers(
  species: SpeciesId,
  raw: unknown
): GenetonCarriersStock {
  if (!isPlainObject(raw)) return {};
  const byId = SPECIES_REGISTRY[species].byId;
  const clean: GenetonCarriersStock = {};
  for (const [g9NodeId, rawCounts] of Object.entries(raw)) {
    const node = byId[g9NodeId];
    if (!node || node.generation !== 9) continue;
    const sanitized = sanitizeStockCounts(rawCounts);
    if (sanitized) {
      clean[g9NodeId] = sanitized;
    }
  }
  return clean;
}

function sanitizeBooleanMap(raw: unknown): Record<string, boolean> {
  if (!isPlainObject(raw)) return {};
  const clean: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'boolean') {
      clean[key] = value;
    }
  }
  return clean;
}

function sanitizeSpeciesAchievements(raw: unknown): SpeciesAchievements {
  if (!isPlainObject(raw)) return { captures: {}, births: {} };
  return {
    captures: sanitizeBooleanMap(raw.captures),
    births: sanitizeBooleanMap(raw.births),
  };
}

function sanitizeSpeciesSettings(
  raw: unknown,
  fallback: SpeciesSettings,
  species?: SpeciesId
): SpeciesSettings {
  if (!isPlainObject(raw)) return { ...fallback };
  const targetGeneration =
    raw.targetGeneration === null
      ? null
      : typeof raw.targetGeneration === 'number' && Number.isFinite(raw.targetGeneration)
      ? Math.max(2, Math.min(10, Math.round(raw.targetGeneration)))
      : fallback.targetGeneration;
  const plannerMode: PlannerMode =
    raw.plannerMode === 'geneton' || raw.plannerMode === 'achievements'
      ? raw.plannerMode
      : fallback.plannerMode ?? 'achievements';
  let genetonTargetG10Id: string | null = fallback.genetonTargetG10Id ?? null;
  if (raw.genetonTargetG10Id === null) {
    genetonTargetG10Id = null;
  } else if (typeof raw.genetonTargetG10Id === 'string' && raw.genetonTargetG10Id.trim()) {
    const candidate = raw.genetonTargetG10Id;
    if (!species || SPECIES_REGISTRY[species].byId[candidate]?.generation === 10) {
      genetonTargetG10Id = candidate;
    } else {
      genetonTargetG10Id = null;
    }
  }
  const genetonSeedFloor = toClampedInt(
    raw.genetonSeedFloor,
    0,
    MAX_GENETON_SEED_FLOOR,
    fallback.genetonSeedFloor ?? DEFAULT_GENETON_SEED_FLOOR
  );
  const genetonEnableDuplication =
    typeof raw.genetonEnableDuplication === 'boolean'
      ? raw.genetonEnableDuplication
      : fallback.genetonEnableDuplication ?? true;
  let genetonDuplicationG1Id: string | null = fallback.genetonDuplicationG1Id ?? null;
  if (raw.genetonDuplicationG1Id === null) {
    genetonDuplicationG1Id = null;
  } else if (
    typeof raw.genetonDuplicationG1Id === 'string' &&
    raw.genetonDuplicationG1Id.trim()
  ) {
    const candidate = raw.genetonDuplicationG1Id;
    if (!species || SPECIES_REGISTRY[species].byId[candidate]?.generation === 1) {
      genetonDuplicationG1Id = candidate;
    } else {
      genetonDuplicationG1Id = null;
    }
  }
  const genetonDuplicationLevel = toClampedInt(
    raw.genetonDuplicationLevel,
    1,
    200,
    fallback.genetonDuplicationLevel ?? DEFAULT_GENETON_DUPLICATION_LEVEL
  );
  return {
    parentLevel: toClampedInt(raw.parentLevel, 1, 200, fallback.parentLevel),
    enclosureCount: toClampedInt(raw.enclosureCount, 1, 6, fallback.enclosureCount),
    targetNodeId:
      typeof raw.targetNodeId === 'string' && raw.targetNodeId.trim()
        ? raw.targetNodeId
        : null,
    targetGeneration,
    salvageOddSterile5050:
      typeof raw.salvageOddSterile5050 === 'boolean'
        ? raw.salvageOddSterile5050
        : fallback.salvageOddSterile5050,
    plannerMode,
    genetonTargetG10Id,
    genetonSeedFloor,
    genetonEnableDuplication,
    genetonDuplicationG1Id,
    genetonDuplicationLevel,
  };
}

function sanitizeSpeciesStats(
  raw: unknown,
  fallback: PersistedState['stats'][SpeciesId]
): PersistedState['stats'][SpeciesId] {
  if (!isPlainObject(raw)) return { ...fallback };
  return {
    totalMatings: toNonNegInt(raw.totalMatings),
    totalClones: toNonNegInt(raw.totalClones),
    totalExtractedMounts: toNonNegInt(raw.totalExtractedMounts),
    totalExtractedResources: toNonNegInt(raw.totalExtractedResources),
    totalEstimatedGenetons: toNonNegInt(raw.totalEstimatedGenetons),
  };
}

const VALID_MAKINA_TYPES = [
  'none',
  'optimakina',
  'animakina_M',
  'animakina_F',
] as const;

const VALID_CAPTURE_URGENCIES = ['immediate', 'pipeline', 'longterm'] as const;

function sanitizeSessionLines(
  species: SpeciesId,
  raw: unknown
): MatingLine[] | null {
  if (!Array.isArray(raw)) return null;
  const byId = SPECIES_REGISTRY[species].byId;
  const clean: MatingLine[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) return null;
    const maleId = typeof item.maleId === 'string' ? item.maleId : '';
    const femaleId = typeof item.femaleId === 'string' ? item.femaleId : '';
    const targetId = typeof item.targetId === 'string' ? item.targetId : '';
    if (!byId[maleId] || !byId[femaleId] || !byId[targetId]) {
      return null;
    }
    if (
      typeof item.id !== 'string' ||
      !isPlainObject(item.makina) ||
      typeof item.makina.type !== 'string' ||
      !(VALID_MAKINA_TYPES as readonly string[]).includes(item.makina.type) ||
      typeof item.makina.effectiveRate !== 'number' ||
      !Number.isFinite(item.makina.effectiveRate) ||
      !Number.isFinite(Number(item.plannedCount)) ||
      !Number.isFinite(Number(item.completedCount))
    ) {
      return null;
    }
    clean.push({
      ...(item as unknown as MatingLine),
      plannedCount: Math.min(999, toNonNegInt(item.plannedCount)),
      completedCount: Math.min(999, toNonNegInt(item.completedCount)),
      targetSuccessesM: Math.min(999, toNonNegInt(item.targetSuccessesM)),
      targetSuccessesF: Math.min(999, toNonNegInt(item.targetSuccessesF)),
      failuresCount: Math.min(999, toNonNegInt(item.failuresCount)),
      targetGeneration: byId[targetId].generation,
      unlockedTargets: Array.isArray(item.unlockedTargets)
        ? item.unlockedTargets.filter((t): t is string => typeof t === 'string')
        : [],
    });
  }
  return clean;
}

export function sanitizeCaptureSession(
  species: SpeciesId,
  raw: unknown
): CaptureSession | null {
  if (!isPlainObject(raw) || !Array.isArray(raw.order) || !isPlainObject(raw.targets)) {
    return null;
  }
  const byId = SPECIES_REGISTRY[species].byId;
  const cleanTargets: CaptureSession['targets'] = {};
  for (const [key, rawTarget] of Object.entries(raw.targets)) {
    if (!isPlainObject(rawTarget)) continue;
    const nodeId = typeof rawTarget.nodeId === 'string' ? rawTarget.nodeId : '';
    const sex = rawTarget.sex === 'M' || rawTarget.sex === 'F' ? rawTarget.sex : null;
    if (!byId[nodeId] || !sex) continue;
    const urgency =
      typeof rawTarget.urgency === 'string' &&
      (VALID_CAPTURE_URGENCIES as readonly string[]).includes(rawTarget.urgency)
        ? (rawTarget.urgency as CaptureSession['targets'][string]['urgency'])
        : 'immediate';
    cleanTargets[key] = {
      nodeId,
      sex,
      target: Math.min(9999, toNonNegInt(rawTarget.target)),
      done: Math.min(9999, toNonNegInt(rawTarget.done)),
      urgency,
      reason: typeof rawTarget.reason === 'string' ? rawTarget.reason : '',
      impactLabel:
        typeof rawTarget.impactLabel === 'string' ? rawTarget.impactLabel : '',
      recommendedCount: Math.min(9999, toNonNegInt(rawTarget.recommendedCount)),
      proportionPercent:
        typeof rawTarget.proportionPercent === 'number' &&
        Number.isFinite(rawTarget.proportionPercent)
          ? Math.max(0, Math.min(100, rawTarget.proportionPercent))
          : 0,
    };
  }

  const seen = new Set<string>();
  const cleanOrder: string[] = [];
  for (const entry of raw.order) {
    if (typeof entry !== 'string' || seen.has(entry) || !cleanTargets[entry]) {
      continue;
    }
    seen.add(entry);
    cleanOrder.push(entry);
  }

  if (cleanOrder.length === 0) {
    return null;
  }
  return { targets: cleanTargets, order: cleanOrder };
}

export function hydratePersistedState(
  parsed: Partial<PersistedState> & LegacyPersistedFields
): PersistedState {
  const base = createInitialState();
  const safeParsed = isPlainObject(parsed)
    ? (parsed as Partial<PersistedState> & LegacyPersistedFields)
    : {};
  const { makinaPolicyBySpecies, almanaxBonusActive } =
    migrateMakinaPolicyFields(safeParsed);
  const activeSpecies: SpeciesId =
    typeof safeParsed.activeSpecies === 'string' &&
    SPECIES_IDS.includes(safeParsed.activeSpecies as SpeciesId)
      ? (safeParsed.activeSpecies as SpeciesId)
      : base.activeSpecies;
  const activeTab =
    safeParsed.activeTab && VALID_ACTIVE_TABS.includes(safeParsed.activeTab)
      ? safeParsed.activeTab
      : base.activeTab;

  const rawStocks: Record<string, unknown> = isPlainObject(safeParsed.stocks)
    ? safeParsed.stocks
    : {};
  const rawGenetonCarriers: Record<string, unknown> = isPlainObject(
    safeParsed.genetonCarriers
  )
    ? safeParsed.genetonCarriers
    : {};
  const rawAchievements: Record<string, unknown> = isPlainObject(safeParsed.achievements)
    ? safeParsed.achievements
    : {};
  const rawSettings: Record<string, unknown> = isPlainObject(safeParsed.settings)
    ? safeParsed.settings
    : {};
  const rawSessionLines: Record<string, unknown> = isPlainObject(safeParsed.sessionLines)
    ? safeParsed.sessionLines
    : {};
  const rawCaptureSessions: Record<string, unknown> = isPlainObject(
    safeParsed.captureSessions
  )
    ? safeParsed.captureSessions
    : {};
  const rawStats: Record<string, unknown> = isPlainObject(safeParsed.stats)
    ? safeParsed.stats
    : {};

  return {
    version: 2,
    activeSpecies,
    activeTab,
    isDemo: Boolean(safeParsed.isDemo),
    onboarding: normalizeOnboarding(
      isPlainObject(safeParsed.onboarding) ? safeParsed.onboarding : undefined,
      'pending'
    ),
    stocks: {
      dragodinde: sanitizeSpeciesStock('dragodinde', rawStocks.dragodinde),
      muldo: sanitizeSpeciesStock('muldo', rawStocks.muldo),
      volkorne: sanitizeSpeciesStock('volkorne', rawStocks.volkorne),
    },
    genetonCarriers: {
      dragodinde: sanitizeGenetonCarriers('dragodinde', rawGenetonCarriers.dragodinde),
      muldo: sanitizeGenetonCarriers('muldo', rawGenetonCarriers.muldo),
      volkorne: sanitizeGenetonCarriers('volkorne', rawGenetonCarriers.volkorne),
    },
    achievements: {
      dragodinde: sanitizeSpeciesAchievements(rawAchievements.dragodinde),
      muldo: sanitizeSpeciesAchievements(rawAchievements.muldo),
      volkorne: sanitizeSpeciesAchievements(rawAchievements.volkorne),
    },
    settings: {
      dragodinde: sanitizeSpeciesSettings(
        rawSettings.dragodinde,
        base.settings.dragodinde,
        'dragodinde'
      ),
      muldo: sanitizeSpeciesSettings(
        rawSettings.muldo,
        base.settings.muldo,
        'muldo'
      ),
      volkorne: sanitizeSpeciesSettings(
        rawSettings.volkorne,
        base.settings.volkorne,
        'volkorne'
      ),
    },
    makinaPolicyBySpecies,
    almanaxBonusActive,
    autoReoptimizeMating:
      typeof safeParsed.autoReoptimizeMating === 'boolean'
        ? safeParsed.autoReoptimizeMating
        : true,
    sessionLines: {
      dragodinde: sanitizeSessionLines('dragodinde', rawSessionLines.dragodinde),
      muldo: sanitizeSessionLines('muldo', rawSessionLines.muldo),
      volkorne: sanitizeSessionLines('volkorne', rawSessionLines.volkorne),
    },
    captureSessions: {
      dragodinde: sanitizeCaptureSession('dragodinde', rawCaptureSessions.dragodinde),
      muldo: sanitizeCaptureSession('muldo', rawCaptureSessions.muldo),
      volkorne: sanitizeCaptureSession('volkorne', rawCaptureSessions.volkorne),
    },
    stats: {
      dragodinde: sanitizeSpeciesStats(rawStats.dragodinde, base.stats.dragodinde),
      muldo: sanitizeSpeciesStats(rawStats.muldo, base.stats.muldo),
      volkorne: sanitizeSpeciesStats(rawStats.volkorne, base.stats.volkorne),
    },
  };
}

export function applyFullBackupImportToAtom(
  prev: StoreAtom,
  jsonText: string
): { ok: true; next: StoreAtom; clearedDemoUndo: boolean } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonText) as unknown;
    if (!isPlainObject(parsed) || !isPlainObject(parsed.stocks)) {
      return { ok: false, error: 'Ce fichier ne correspond pas à une sauvegarde complète.' };
    }
    const hydrated = hydratePersistedState(
      parsed as Partial<PersistedState> & LegacyPersistedFields
    );
    hydrated.isDemo = false;
    hydrated.onboarding = createDefaultOnboarding('completed', 'none', 0);
    hydrated.sessionLines = { dragodinde: null, muldo: null, volkorne: null };
    hydrated.captureSessions = { dragodinde: null, muldo: null, volkorne: null };

    if (prev.present.isDemo) {
      const nextEffectNonce = prev.effectNonce + 1;
      return {
        ok: true,
        clearedDemoUndo: true,
        next: {
          ...prev,
          present: hydrated,
          undoStack: [],
          lastReoptimizeEvent: null,
          celebrationEvent: null,
          effectNonce: nextEffectNonce,
          lastEffect: {
            nonce: nextEffectNonce,
            toast: {
              text: 'Sauvegarde complète restaurée.',
              tone: 'success',
              canUndo: false,
            },
          },
        },
      };
    }

    const next = applyMutationWithUndo(
      prev,
      'Restauration sauvegarde complète',
      (draft) => {
        draft.activeSpecies = hydrated.activeSpecies;
        draft.stocks = hydrated.stocks;
        draft.genetonCarriers = hydrated.genetonCarriers;
        draft.achievements = hydrated.achievements;
        draft.settings = hydrated.settings;
        draft.makinaPolicyBySpecies = hydrated.makinaPolicyBySpecies;
        draft.almanaxBonusActive = hydrated.almanaxBonusActive;
        draft.autoReoptimizeMating = hydrated.autoReoptimizeMating;
        draft.stats = hydrated.stats;
        draft.isDemo = false;
        draft.onboarding = hydrated.onboarding;
        draft.sessionLines = hydrated.sessionLines;
        draft.captureSessions = hydrated.captureSessions;
      },
      { logKind: 'import' }
    );
    return { ok: true, clearedDemoUndo: false, next };
  } catch {
    return { ok: false, error: 'JSON invalide.' };
  }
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
        onboarding: createDefaultOnboarding('in_progress', 'beginner_guide', 0, false, {
          active: true,
          lastChapter: 1,
          visitedChapters: [1],
        }),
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

  const deactivatedGuide = baseState.onboarding.guideProgress
    ? { ...baseState.onboarding.guideProgress, active: false }
    : undefined;

  return {
    nextState: {
      ...baseState,
      isDemo: false,
      activeTab: stepToTab(resolvedStep, baseState.activeTab),
      onboarding: createDefaultOnboarding(
        'in_progress',
        'beginner_guide',
        resolvedStep,
        false,
        deactivatedGuide
      ),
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
      isDemo: Boolean(state.isDemo),
      activeSpecies: state.activeSpecies,
      stocks: state.stocks,
      genetonCarriers: state.genetonCarriers,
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
      const deltas = [
        ...computeStockDeltas(
          sid,
          prev.present.stocks[sid],
          next.stocks[sid]
        ),
        ...computeGenetonCarrierDeltas(
          sid,
          prev.present.genetonCarriers?.[sid],
          next.genetonCarriers?.[sid]
        ),
      ];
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
    isDemo: Boolean(last.snapshot.isDemo ?? prev.present.isDemo),
  };
  const nextEffectNonce = prev.effectNonce + 1;

  let actionLog = prev.actionLog;
  let persistActionLog = false;
  if (!prev.present.isDemo && !restored.isDemo) {
    const baseTimestamp = Date.now();
    let loggedAny = false;
    for (const sid of SPECIES_IDS) {
      const deltas = [
        ...computeStockDeltas(
          sid,
          prev.present.stocks[sid],
          restored.stocks[sid]
        ),
        ...computeGenetonCarrierDeltas(
          sid,
          prev.present.genetonCarriers?.[sid],
          restored.genetonCarriers?.[sid]
        ),
      ];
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
  genetonPlan: GenetonPlan;
  activeMatingLines: MatingLine[];
  matingDiffSummary: MatingReoptDiffSummary;
  lastReoptimizeEvent: ReoptimizeEvent | null;
  celebrationEvent: CelebrationEvent | null;
  triggerCelebration: (event: Omit<CelebrationEvent, 'id'>) => void;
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
  recordG10BonusMating: (
    maleId: string,
    femaleId: string,
    babyNodeId: string,
    babySex?: Sex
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
  setPlannerMode: (mode: PlannerMode) => void;
  setGenetonSettings: (
    patch: Partial<
      Pick<
        SpeciesSettings,
        | 'genetonTargetG10Id'
        | 'genetonSeedFloor'
        | 'genetonEnableDuplication'
        | 'genetonDuplicationG1Id'
        | 'genetonDuplicationLevel'
      >
    >
  ) => void;
  updateGenetonCarrierCount: (
    g9NodeId: string,
    status: FertilityStatus,
    sex: Sex,
    value: number
  ) => void;
  adjustGenetonCarrierDelta: (
    g9NodeId: string,
    status: FertilityStatus,
    sex: Sex,
    delta: number
  ) => void;
  recordGenetonDuplicationG9: (
    g9NodeId: string,
    g9Sex: Sex,
    g1NodeId: string,
    outcome: 'g9' | 'carrier' | 'g10',
    babySex: Sex
  ) => void;
  recordGenetonDuplicationCarrier: (
    g9NodeId: string,
    carrierSex: Sex,
    g1NodeId: string,
    outcome: 'g9' | 'diluted',
    babySex: Sex
  ) => void;
  recordGenetonCarrierClone: (g9NodeId: string, sex: Sex) => void;
  recordGenetonCarrierCloneMixed: (g9NodeId: string, resultSex: Sex) => void;
  executeAllGuaranteedGenetonClones: () => void;
  promoteGenetonCarrier: (g9NodeId: string, sex: Sex, count?: number) => void;
  promoteAllGenetonCarriers: () => void;
  recordGenetonMating: (
    maleId: string,
    femaleId: string,
    babyNodeId: string,
    babySex?: Sex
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
  guideJumpNonce: number;
  guideJumpChapter: GuideChapterNumber | null;
  demoFreeLaunchNonce: number;
  guideReturnTarget: GuideReturnTarget | null;
  openOnboardingSelector: () => void;
  startToolTour: () => void;
  startBeginnerGuide: () => void;
  launchBeginnerChecklist: () => void;
  recordGuideChapter: (chapter: GuideChapterNumber) => void;
  dismissGuideProgress: () => void;
  resumeGuide: () => void;
  openGuideFromChecklist: (
    chapter: GuideChapterNumber,
    returnTarget: GuideReturnTarget
  ) => void;
  clearGuideReturnTarget: () => void;
  setBeginnerStep: (step: number) => void;
  setBeginnerCollapsed: (collapsed: boolean) => void;
  completeBeginnerGuide: () => void;
  dismissBeginnerGuide: () => void;
  exploreDemoFree: () => void;
  dismissOnboarding: () => void;
  completeToolTour: (
    action: 'start_checklist' | 'reset' | 'keep_demo' | 'restore_backup',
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
  const { locale } = useI18n();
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
  const [guideJumpNonce, setGuideJumpNonce] = useState(0);
  const [guideJumpChapter, setGuideJumpChapter] = useState<GuideChapterNumber | null>(null);
  const [demoFreeLaunchNonce, setDemoFreeLaunchNonce] = useState(0);
  const [guideReturnTarget, setGuideReturnTarget] = useState<GuideReturnTarget | null>(null);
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
  const triggerCelebration = (event: Omit<CelebrationEvent, 'id'>) =>
    setStoreAtom((prev) => {
      if (
        prev.celebrationEvent !== null &&
        prev.celebrationEvent.kind !== 'mount' &&
        event.kind === 'mount'
      ) {
        return prev;
      }
      return {
        ...prev,
        celebrationEvent: {
          ...event,
          id: prev.nextCelebrationId,
        },
        nextCelebrationId: prev.nextCelebrationId + 1,
      };
    });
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
    if (state.isDemo) {
      notifyToast('Le journal des opérations est protégé en mode démo.', 'info', false);
      return;
    }
    clearStoredActionLog();
    setStoreAtom((prev) => (prev.present.isDemo ? prev : { ...prev, actionLog: [] }));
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
  const currentCarriers = state.genetonCarriers[sp];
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
        currentPolicy,
        { locale }
      ),
    [sp, currentStock, currentAch, currentSettings, currentPolicy, locale]
  );

  const genetonPlan = useMemo(
    () =>
      buildGenetonPlan(sp, currentStock, currentCarriers, currentSettings, {
        almanaxBonusActive: state.almanaxBonusActive,
        locale,
      }),
    [sp, currentStock, currentCarriers, currentSettings, state.almanaxBonusActive, locale]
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
      currentPolicy,
      { locale }
    );
  }, [
    state.sessionLines,
    sp,
    computedPlan.lines,
    currentStock,
    currentAch,
    currentSettings,
    currentPolicy,
    locale,
  ]);

  const cloningPlans = useMemo(
    () =>
      buildCloningPlan(sp, currentStock, computedPlan.demand, currentSettings, locale),
    [sp, currentStock, computedPlan.demand, currentSettings, locale]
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
    genetonPlan,
    activeMatingLines,
    matingDiffSummary: matingReoptPreview.diffSummary,
    lastReoptimizeEvent,
    celebrationEvent,
    triggerCelebration,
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
    setActiveTab: (tab) => {
      if (tab !== 'guide') {
        setGuideReturnTarget(null);
      }
      setState((prev) => ({ ...prev, activeTab: tab }));
    },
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
          const changed = applyManualStockEdit(draft, sp, nodeId, status, sex, {
            mode: 'set',
            value: clamped,
          });
          if (!changed) return false;
          if (!draft.isDemo && hasAnyRealStock(draft)) {
            draft.onboarding = withGuideProgressDeactivated(draft.onboarding);
          }
          return true;
        },
        { logKind: 'manual' }
      );
    },

    adjustStockDelta: (nodeId, status, sex, delta) => {
      const meta = SPECIES_REGISTRY[sp];
      mutateWithUndo(
        `Stock ${meta.byId[nodeId]?.name ?? nodeId}`,
        (draft) => {
          const changed = applyManualStockEdit(draft, sp, nodeId, status, sex, {
            mode: 'delta',
            delta,
          });
          if (!changed) return false;
          if (!draft.isDemo && hasAnyRealStock(draft)) {
            draft.onboarding = withGuideProgressDeactivated(draft.onboarding);
          }
          return true;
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
          if (!draft.isDemo && hasAnyRealStock(draft)) {
            draft.onboarding = withGuideProgressDeactivated(draft.onboarding);
          }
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

    recordG10BonusMating: (maleId, femaleId, babyNodeId, babySex) => {
      const meta = SPECIES_REGISTRY[sp];
      const maleSc = currentStock[maleId]?.fecond.M ?? 0;
      const femaleSc = currentStock[femaleId]?.fecond.F ?? 0;
      if (maleSc < 1 || femaleSc < 1) return;

      const babyName = meta.byId[babyNodeId]?.name ?? babyNodeId;
      const sexLabel = babySex ? ` ${babySex === 'M' ? '♂' : '♀'}` : '';

      mutateWithUndo(
        `Bonus G10 → ${babyName}${sexLabel}`,
        (draft) =>
          applyG10BonusMatingToDraft(draft, sp, maleId, femaleId, babyNodeId, babySex),
        { celebrateOnUnlock: {}, logKind: 'mating' }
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
          if (!draft.isDemo && hasAnyRealStock(draft)) {
            draft.onboarding = withGuideProgressDeactivated(draft.onboarding);
          }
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

    setPlannerMode: (mode) => {
      const label =
        mode === 'geneton' ? 'Mode Génétons activé' : 'Mode Succès activé';
      mutateWithUndo(label, (draft) => {
        const current = draft.settings[sp];
        const prevMode = current.plannerMode ?? 'achievements';
        const clearsTargetNode = mode === 'geneton' && current.targetNodeId !== null;
        if (prevMode === mode && !clearsTargetNode) {
          return false;
        }
        draft.settings[sp] = {
          ...current,
          plannerMode: mode,
          ...(mode === 'geneton' ? { targetNodeId: null } : {}),
        };
      });
    },

    setGenetonSettings: (patch) => {
      mutateWithUndo('Réglages Mode Génétons', (draft) => {
        const current = draft.settings[sp];
        const next: SpeciesSettings = { ...current };
        if ('genetonTargetG10Id' in patch) {
          const id = patch.genetonTargetG10Id;
          next.genetonTargetG10Id =
            id && SPECIES_REGISTRY[sp].byId[id]?.generation === 10 ? id : null;
        }
        if ('genetonSeedFloor' in patch && patch.genetonSeedFloor !== undefined) {
          next.genetonSeedFloor = toClampedInt(
            patch.genetonSeedFloor,
            0,
            MAX_GENETON_SEED_FLOOR,
            current.genetonSeedFloor ?? DEFAULT_GENETON_SEED_FLOOR
          );
        }
        if (
          'genetonEnableDuplication' in patch &&
          typeof patch.genetonEnableDuplication === 'boolean'
        ) {
          next.genetonEnableDuplication = patch.genetonEnableDuplication;
        }
        if ('genetonDuplicationG1Id' in patch) {
          const id = patch.genetonDuplicationG1Id;
          next.genetonDuplicationG1Id =
            id && SPECIES_REGISTRY[sp].byId[id]?.generation === 1 ? id : null;
        }
        if (
          'genetonDuplicationLevel' in patch &&
          patch.genetonDuplicationLevel !== undefined
        ) {
          next.genetonDuplicationLevel = toClampedInt(
            patch.genetonDuplicationLevel,
            1,
            200,
            current.genetonDuplicationLevel ?? DEFAULT_GENETON_DUPLICATION_LEVEL
          );
        }
        draft.settings[sp] = next;
      });
    },

    updateGenetonCarrierCount: (g9NodeId, status, sex, value) => {
      const meta = SPECIES_REGISTRY[sp];
      const name = meta.byId[g9NodeId]?.name ?? g9NodeId;
      mutateWithUndo(
        `Porteuse de ${name} (${sex})`,
        (draft) =>
          applyGenetonCarrierEdit(draft, sp, g9NodeId, status, sex, {
            mode: 'set',
            value,
          }),
        { logKind: 'manual' }
      );
    },

    adjustGenetonCarrierDelta: (g9NodeId, status, sex, delta) => {
      const meta = SPECIES_REGISTRY[sp];
      const name = meta.byId[g9NodeId]?.name ?? g9NodeId;
      mutateWithUndo(
        `Porteuse de ${name} (${sex})`,
        (draft) =>
          applyGenetonCarrierEdit(draft, sp, g9NodeId, status, sex, {
            mode: 'delta',
            delta,
          }),
        { logKind: 'manual' }
      );
    },

    recordGenetonDuplicationG9: (g9NodeId, g9Sex, g1NodeId, outcome, babySex) => {
      const meta = SPECIES_REGISTRY[sp];
      const g9Name = meta.byId[g9NodeId]?.name ?? g9NodeId;
      const g1Name = meta.byId[g1NodeId]?.name ?? g1NodeId;
      const outcomeLabel =
        outcome === 'g9'
          ? `${g9Name} ${babySex === 'M' ? '♂' : '♀'}`
          : outcome === 'carrier'
          ? `Porteuse de ${g9Name} ${babySex === 'M' ? '♂' : '♀'}`
          : `${meta.byId[findCrossG10Id(sp, g9NodeId, g1NodeId) ?? '']?.name ?? 'G10'} ${babySex === 'M' ? '♂' : '♀'}`;
      mutateWithUndo(
        `Duplication ${g9Name} × ${g1Name} → ${outcomeLabel}`,
        (draft) =>
          applyGenetonDuplicationG9ToDraft(
            draft,
            sp,
            g9NodeId,
            g9Sex,
            g1NodeId,
            outcome,
            babySex
          ),
        { celebrateOnUnlock: outcome === 'g10' ? {} : undefined, logKind: 'mating' }
      );
    },

    recordGenetonDuplicationCarrier: (
      g9NodeId,
      carrierSex,
      g1NodeId,
      outcome,
      babySex
    ) => {
      const meta = SPECIES_REGISTRY[sp];
      const g9Name = meta.byId[g9NodeId]?.name ?? g9NodeId;
      const g1Name = meta.byId[g1NodeId]?.name ?? g1NodeId;
      const outcomeLabel =
        outcome === 'g9'
          ? `${g9Name} ${babySex === 'M' ? '♂' : '♀'}`
          : `${g1Name} diluée ${babySex === 'M' ? '♂' : '♀'}`;
      mutateWithUndo(
        `Porteuse ${g9Name} × ${g1Name} → ${outcomeLabel}`,
        (draft) =>
          applyGenetonDuplicationCarrierToDraft(
            draft,
            sp,
            g9NodeId,
            carrierSex,
            g1NodeId,
            outcome,
            babySex
          ),
        { logKind: 'mating' }
      );
    },

    recordGenetonCarrierClone: (g9NodeId, sex) => {
      const meta = SPECIES_REGISTRY[sp];
      const g9Name = meta.byId[g9NodeId]?.name ?? g9NodeId;
      mutateWithUndo(
        `Clonage porteuse de ${g9Name} (${sex === 'M' ? '♂' : '♀'})`,
        (draft) => applyGenetonCarrierCloneToDraft(draft, sp, g9NodeId, sex),
        { logKind: 'cloning' }
      );
    },

    recordGenetonCarrierCloneMixed: (g9NodeId, resultSex) => {
      const meta = SPECIES_REGISTRY[sp];
      const g9Name = meta.byId[g9NodeId]?.name ?? g9NodeId;
      mutateWithUndo(
        `Clonage mixte porteuse de ${g9Name} → ${resultSex === 'M' ? '♂' : '♀'}`,
        (draft) => applyGenetonCarrierCloneMixedToDraft(draft, sp, g9NodeId, resultSex),
        { logKind: 'cloning' }
      );
    },

    executeAllGuaranteedGenetonClones: () => {
      const guaranteedCount =
        genetonPlan.cloningPairs.reduce((s, p) => s + p.repeatCount, 0) +
        genetonPlan.carrierCloningPairs.reduce((s, p) => s + p.repeatCount, 0);
      if (guaranteedCount <= 0) return;
      mutateWithUndo(
        `Clonage groupé (${guaranteedCount} paire${guaranteedCount > 1 ? 's' : ''} 100 %)`,
        (draft) => applyExecuteAllGuaranteedGenetonClonesToDraft(draft, sp, genetonPlan) > 0,
        { logKind: 'cloning' }
      );
    },

    promoteGenetonCarrier: (g9NodeId, sex, count = 1) => {
      const meta = SPECIES_REGISTRY[sp];
      const g9Name = meta.byId[g9NodeId]?.name ?? g9NodeId;
      mutateWithUndo(
        `Porteuse de ${g9Name} (${sex === 'M' ? '♂' : '♀'}) → Féconde`,
        (draft) => applyPromoteGenetonCarrierToDraft(draft, sp, g9NodeId, sex, count),
        { logKind: 'promote' }
      );
    },

    promoteAllGenetonCarriers: () => {
      const allowed = genetonPlan.parentG9Pair ?? undefined;
      mutateWithUndo(
        'Promotion des G1 porteuses → Fécondes',
        (draft) => applyPromoteAllGenetonCarriersToDraft(draft, sp, allowed) > 0,
        { logKind: 'promote' }
      );
    },

    recordGenetonMating: (maleId, femaleId, babyNodeId, babySex) => {
      const meta = SPECIES_REGISTRY[sp];
      const babyName = meta.byId[babyNodeId]?.name ?? babyNodeId;
      const sexLabel = babySex ? ` ${babySex === 'M' ? '♂' : '♀'}` : '';
      mutateWithUndo(
        `Génétons → ${babyName}${sexLabel}`,
        (draft) =>
          applyGenetonMatingToDraft(draft, sp, maleId, femaleId, babyNodeId, babySex),
        { celebrateOnUnlock: {}, logKind: 'mating' }
      );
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
      const outcome = applyFullBackupImportToAtom(storeAtom, jsonText);
      if (!outcome.ok) {
        return { ok: false, error: outcome.error };
      }
      markTutorialDone();
      setStoreAtom((prev) => {
        const res = applyFullBackupImportToAtom(prev, jsonText);
        return res.ok ? res.next : prev;
      });
      demoBackupRef.current = null;
      setHasDemoBackup(false);
      return { ok: true };
    },

    resetCurrentSpecies: () => {
      const meta = SPECIES_REGISTRY[sp];
      mutateWithUndo(
        `Réinitialiser ${meta.labelPlural}`,
        (draft) => {
          draft.stocks[sp] = {};
          draft.genetonCarriers[sp] = {};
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
    guideJumpNonce,
    guideJumpChapter,
    demoFreeLaunchNonce,
    guideReturnTarget,

    openOnboardingSelector: () => {
      setState((prev) => ({
        ...prev,
        onboarding: createDefaultOnboarding(
          'pending',
          'none',
          prev.onboarding.beginnerStep,
          false,
          prev.onboarding.guideProgress
        ),
      }));
    },

    startToolTour: () => {
      const hasProgress = hasAnyProgressInState(state);
      if (!state.isDemo && hasProgress && !demoBackupRef.current) {
        demoBackupRef.current = JSON.parse(JSON.stringify(state)) as PersistedState;
        setHasDemoBackup(true);
      }
      setGuideReturnTarget(null);
      markTutorialPending();
      setStableSubTab('fecond');
      const demo = createDemoBreedingState();
      const prevGuide = state.onboarding.guideProgress
        ? { ...state.onboarding.guideProgress, active: false }
        : undefined;
      demo.onboarding = createDefaultOnboarding(
        'in_progress',
        'tool_tour',
        state.onboarding.beginnerStep,
        false,
        prevGuide
      );
      resetStorePresent(demo);
      setTourLaunchNonce((n) => n + 1);
    },

    startBeginnerGuide: () => {
      markTutorialDone();
      setGuideReturnTarget(null);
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
      setGuideReturnTarget(null);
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

    recordGuideChapter: (chapter: GuideChapterNumber) => {
      try {
        window.localStorage.setItem(
          'dofus_elevage_guide_subtab_v1',
          GUIDE_CHAPTER_META[chapter].tab
        );
      } catch {
        // ignore
      }
      setState((prev) => {
        const nextOnboarding = withGuideChapterVisited(prev.onboarding, chapter);
        if (nextOnboarding === prev.onboarding) return prev;
        return { ...prev, onboarding: nextOnboarding };
      });
    },

    dismissGuideProgress: () => {
      setState((prev) => {
        const nextOnboarding = withGuideProgressDeactivated(prev.onboarding);
        if (nextOnboarding === prev.onboarding) return prev;
        return { ...prev, onboarding: nextOnboarding };
      });
    },

    resumeGuide: () => {
      const targetChapter: GuideChapterNumber =
        state.onboarding.guideProgress?.lastChapter ?? 1;
      try {
        window.localStorage.setItem(
          'dofus_elevage_guide_subtab_v1',
          GUIDE_CHAPTER_META[targetChapter].tab
        );
      } catch {
        // ignore
      }
      setGuideReturnTarget(null);
      setGuideJumpChapter(targetChapter);
      setGuideJumpNonce((n) => n + 1);
      setState((prev) => ({ ...prev, activeTab: 'guide' }));
    },

    openGuideFromChecklist: (chapter, returnTarget) => {
      try {
        window.localStorage.setItem(
          'dofus_elevage_guide_subtab_v1',
          GUIDE_CHAPTER_META[chapter].tab
        );
      } catch {
        // ignore
      }
      setGuideReturnTarget(returnTarget);
      setGuideJumpChapter(chapter);
      setGuideJumpNonce((n) => n + 1);
      setState((prev) => ({ ...prev, activeTab: 'guide' }));
    },

    clearGuideReturnTarget: () => {
      setGuideReturnTarget(null);
    },

    setBeginnerStep: (step: number) => {
      const clamped = Math.min(4, Math.max(0, Math.floor(step)));
      setState((prev) => ({
        ...prev,
        onboarding: createDefaultOnboarding(
          'in_progress',
          'beginner_guide',
          clamped,
          Boolean(prev.onboarding.beginnerCollapsed),
          prev.onboarding.guideProgress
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
          collapsed,
          prev.onboarding.guideProgress
        ),
      }));
    },

    completeBeginnerGuide: () => {
      markTutorialDone();
      setGuideReturnTarget(null);
      setStoreAtom((prev) => ({
        ...prev,
        celebrationEvent: null,
        present: {
          ...prev.present,
          onboarding: createDefaultOnboarding(
            'completed',
            'none',
            0,
            false,
            prev.present.onboarding.guideProgress
              ? { ...prev.present.onboarding.guideProgress, active: false }
              : undefined
          ),
        },
      }));
      notifyToast('Checklist débutant terminée — bonne chasse aux succès !', 'success', false);
    },

    dismissBeginnerGuide: () => {
      markTutorialDone();
      setGuideReturnTarget(null);
      setStoreAtom((prev) => ({
        ...prev,
        celebrationEvent: null,
        present: {
          ...prev.present,
          onboarding: createDefaultOnboarding(
            'dismissed',
            'none',
            0,
            false,
            prev.present.onboarding.guideProgress
              ? { ...prev.present.onboarding.guideProgress, active: false }
              : undefined
          ),
        },
      }));
    },

    exploreDemoFree: () => {
      const hasProgress = hasAnyProgressInState(state);
      if (!state.isDemo && hasProgress && !demoBackupRef.current) {
        demoBackupRef.current = JSON.parse(JSON.stringify(state)) as PersistedState;
        setHasDemoBackup(true);
      }
      markTutorialDone();
      setGuideReturnTarget(null);
      const demo = createDemoBreedingState();
      demo.onboarding = createDefaultOnboarding('completed', 'none', 0);
      resetStorePresent(demo);
      setDemoFreeLaunchNonce((n) => n + 1);
    },

    dismissOnboarding: () => {
      markTutorialDone();
      setGuideReturnTarget(null);
      if (state.isDemo) {
        if (demoBackupRef.current) {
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
      setGuideReturnTarget(null);
      const deactivatedGuide = state.onboarding.guideProgress
        ? { ...state.onboarding.guideProgress, active: false }
        : undefined;

      if (action === 'restore_backup' && demoBackupRef.current) {
        const restored = JSON.parse(
          JSON.stringify(demoBackupRef.current)
        ) as PersistedState;
        restored.isDemo = false;
        restored.onboarding = createDefaultOnboarding(
          'completed',
          'none',
          state.onboarding.beginnerStep,
          false,
          deactivatedGuide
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
              prev.onboarding.beginnerStep,
              false,
              prev.onboarding.guideProgress
                ? { ...prev.onboarding.guideProgress, active: false }
                : undefined
            ),
          }),
          {
            text: 'Données fictives conservées — explore librement !',
            tone: 'info',
          }
        );
        return;
      }

      if (action === 'start_checklist') {
        const empty = createEmptyBreedingState(initialSpecies);
        empty.activeTab = 'stable';
        empty.onboarding = createDefaultOnboarding(
          'in_progress',
          'beginner_guide',
          0,
          false,
          deactivatedGuide
        );
        setStableSubTab('captures');
        resetStorePresent(empty, {
          text: 'Étable vierge prête — suis la checklist étape 1/5 !',
          tone: 'success',
        });
        return;
      }

      const empty = createEmptyBreedingState(initialSpecies);
      empty.onboarding = createDefaultOnboarding(
        'completed',
        'none',
        0,
        false,
        deactivatedGuide
      );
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
