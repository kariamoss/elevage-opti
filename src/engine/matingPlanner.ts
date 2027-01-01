import { SPECIES_REGISTRY } from '../data';
import type { Locale } from '../i18n/types';
import {
  CaptureSuggestion,
  CaptureUrgency,
  MakinaPolicy,
  MatingLine,
  MountNode,
  RestingMountInfo,
  RestingPartnerDiagnostic,
  RestingUnblockAction,
  Sex,
  SpeciesAchievements,
  SpeciesId,
  SpeciesSettings,
  SpeciesStock,
} from '../types/breeding';
import { analyzeSpeciesDemand, DemandAnalysis, getStockForNode } from './demandSolver';
import {
  computeExpectedGenetons,
  computeTargetGenRate,
  evaluateMakinaRecommendation,
} from './probabilities';

export interface MatingPlanResult {
  demand: DemandAnalysis;
  lines: MatingLine[];
  g10BonusLines: MatingLine[];
  restingMounts: RestingMountInfo[];
  captureSuggestions: CaptureSuggestion[];
}

export interface MatingReoptDiffSummary {
  hasBetterPlan: boolean;
  freedAttempts: number;
  newGoalLines: number;
  changedLineIds: string[];
}

export interface ReoptimizeRemainingOptions {
  actedLineId?: string;
  wasMissingAchievement?: boolean;
  locale?: Locale;
}

export interface ReoptimizeRemainingResult {
  lines: MatingLine[];
  diffSummary: MatingReoptDiffSummary;
  closedActedLine: boolean;
}

interface InternalBuildPlanOptions {
  skipAllocationKeys?: Set<string>;
  alreadyPlannedAttemptsByTarget?: Record<string, number>;
  demandOverride?: DemandAnalysis;
  locale?: Locale;
}

function pickPrimaryTargetId(
  targetIds: string[],
  demand: DemandAnalysis
): string | undefined {
  if (targetIds.length === 0) return undefined;
  const sorted = [...targetIds].sort((t1, t2) => {
    const d1 = demand.byNode[t1];
    const d2 = demand.byNode[t2];
    if ((d1?.isGoalBirth ?? false) !== (d2?.isGoalBirth ?? false)) {
      return d1?.isGoalBirth ? -1 : 1;
    }
    return (d2?.netBirthsToProduce ?? 0) - (d1?.netBirthsToProduce ?? 0);
  });
  return sorted[0];
}

function sexSymbol(sex: Sex): '♂' | '♀' {
  return sex === 'M' ? '♂' : '♀';
}

function detectCriticalMissingSexForTarget(
  species: SpeciesId,
  targetId: string,
  stock: SpeciesStock,
  demand: DemandAnalysis
): Sex | null {
  const meta = SPECIES_REGISTRY[species];
  const targetNode = meta.byId[targetId];
  if (!targetNode || targetNode.generation >= 10) return null;

  const targetDemand = demand.byNode[targetId];
  if (!targetDemand || targetDemand.downstreamGrossNeed <= 0) return null;

  const sc = getStockForNode(stock, targetId);
  const myM = sc.fecond.M + sc.fertile.M;
  const myF = sc.fecond.F + sc.fertile.F;

  // Case 1: Strong internal pile imbalance on a required intermediate breeder G4+ (e.g. >= 3 of one sex, 0 of the other)
  if (targetNode.generation >= 4) {
    if (myM >= 3 && myF === 0 && targetDemand.idealUsefulSex.F > 0) return 'F';
    if (myF >= 3 && myM === 0 && targetDemand.idealUsefulSex.M > 0) return 'M';
  }

  // Case 2: On G4-G9, we own 0 of targetId, and its partner already sits ready in only ONE sex!
  if (targetNode.generation >= 4 && myM === 0 && myF === 0) {
    let partnerM = 0;
    let partnerF = 0;
    for (const [pairKey] of Object.entries(demand.activePairPriorities)) {
      const [p1, p2] = pairKey.split('|');
      const partnerId = p1 === targetId ? p2 : p2 === targetId ? p1 : null;
      if (partnerId) {
        const pSc = getStockForNode(stock, partnerId);
        partnerM += pSc.fecond.M + pSc.fertile.M;
        partnerF += pSc.fecond.F + pSc.fertile.F;
      }
    }
    if (partnerM >= 1 && partnerF === 0) return 'F';
    if (partnerF >= 1 && partnerM === 0) return 'M';
  }

  return null;
}

export function buildMatingPlan(
  species: SpeciesId,
  stock: SpeciesStock,
  achievements: SpeciesAchievements,
  settings: SpeciesSettings,
  policy: MakinaPolicy,
  internalOptions?: InternalBuildPlanOptions
): MatingPlanResult {
  const meta = SPECIES_REGISTRY[species];
  const locale: Locale = internalOptions?.locale ?? 'fr';
  const demand =
    internalOptions?.demandOverride ??
    analyzeSpeciesDemand(species, stock, achievements, settings, policy);

  // Clone mutable fecond pools
  const remM: Record<string, number> = {};
  const remF: Record<string, number> = {};
  for (const node of meta.nodes) {
    const sc = getStockForNode(stock, node.id);
    remM[node.id] = sc.fecond.M;
    remF[node.id] = sc.fecond.F;
  }

  // Gather all candidate pairs sorted by priorityScore desc
  const candidatePairs = Object.entries(demand.activePairPriorities)
    .map(([pairKey, info]) => {
      const [pA, pB] = pairKey.split('|');
      return {
        pairKey,
        pA,
        pB,
        targetIds: info.targetIds,
        priorityScore: info.priorityScore,
      };
    })
    .sort((a, b) => b.priorityScore - a.priorityScore);

  interface RawAllocation {
    maleId: string;
    femaleId: string;
    targetId: string;
    count: number;
  }

  const allocations: RawAllocation[] = [];

  const baseRatePct = computeTargetGenRate(
    settings.parentLevel,
    settings.parentLevel,
    false,
    policy.almanaxBonusActive
  );
  const optiRatePct = computeTargetGenRate(
    settings.parentLevel,
    settings.parentLevel,
    true,
    policy.almanaxBonusActive
  );
  const approxRate = Math.max(0.3, baseRatePct / 100);
  const canUseOptiForPolicy =
    policy.optimakinaMinGen <= 10 && baseRatePct < policy.optimakinaMaxBaseRate;

  for (const cand of candidatePairs) {
    const { pA, pB, targetIds } = cand;
    const primaryTargetId = pickPrimaryTargetId(targetIds, demand);
    const targetNode = primaryTargetId ? meta.byId[primaryTargetId] : undefined;
    if (!primaryTargetId || !targetNode) continue;

    // Max possible matings between pA and pB in both orientations:
    // dir1: pA (M) x pB (F)
    // dir2: pB (M) x pA (F)
    const dir1Key = `${pA}__M__${pB}__F__${primaryTargetId}`;
    const dir2Key = `${pB}__M__${pA}__F__${primaryTargetId}`;
    const skipDir1 = internalOptions?.skipAllocationKeys?.has(dir1Key) ?? false;
    const skipDir2 = internalOptions?.skipAllocationKeys?.has(dir2Key) ?? false;
    const maxDir1 = skipDir1 ? 0 : Math.min(remM[pA] ?? 0, remF[pB] ?? 0);
    const maxDir2 =
      pA === pB || skipDir2 ? 0 : Math.min(remM[pB] ?? 0, remF[pA] ?? 0);
    const totalAvailable = maxDir1 + maxDir2;
    if (totalAvailable <= 0) continue;

    // How many matings should we allocate to this pair right now?
    // Enough to cover netBirthsToProduce considering target rate (incl. Optimakina when eligible)
    const targetDemand = demand.byNode[primaryTargetId];
    const useOptiForTarget =
      canUseOptiForPolicy && targetNode.generation >= policy.optimakinaMinGen;
    const targetRate = useOptiForTarget
      ? Math.max(0.3, optiRatePct / 100)
      : approxRate;
    const rawDesiredAttempts = Math.max(
      1,
      Math.ceil((targetDemand?.netBirthsToProduce ?? 1) / targetRate)
    );
    const alreadyPlanned =
      internalOptions?.alreadyPlannedAttemptsByTarget?.[primaryTargetId] ?? 0;
    const desiredAttempts =
      alreadyPlanned > 0
        ? rawDesiredAttempts - alreadyPlanned
        : Math.max(rawDesiredAttempts, 2);
    if (desiredAttempts <= 0) continue;

    // If neither pA nor pB is contested by another higher-priority unallocated pair, we can use up to desiredAttempts
    const capAttempts = Math.min(totalAvailable, desiredAttempts);

    // Split intelligently between dir1 (pA M x pB F) and dir2 (pB M x pA F) proportional to availability
    let useDir1 = 0;
    let useDir2 = 0;
    let toAssign = capAttempts;

    while (toAssign > 0 && (useDir1 < maxDir1 || useDir2 < maxDir2)) {
      const slack1 = maxDir1 - useDir1;
      const slack2 = maxDir2 - useDir2;
      if (slack1 >= slack2 && slack1 > 0) {
        useDir1++;
      } else if (slack2 > 0) {
        useDir2++;
      }
      toAssign--;
    }

    if (useDir1 > 0) {
      remM[pA] -= useDir1;
      remF[pB] -= useDir1;
      allocations.push({
        maleId: pA,
        femaleId: pB,
        targetId: primaryTargetId,
        count: useDir1,
      });
    }
    if (useDir2 > 0) {
      remM[pB] -= useDir2;
      remF[pA] -= useDir2;
      allocations.push({
        maleId: pB,
        femaleId: pA,
        targetId: primaryTargetId,
        count: useDir2,
      });
    }
  }

  // Count total planned attempts per targetId for accurate Makina scarcity check
  const attemptsByTarget: Record<string, number> = {
    ...(internalOptions?.alreadyPlannedAttemptsByTarget ?? {}),
  };
  for (const alloc of allocations) {
    attemptsByTarget[alloc.targetId] = (attemptsByTarget[alloc.targetId] ?? 0) + alloc.count;
  }

  const lines: MatingLine[] = allocations
    .map((alloc) => {
      const targetNode = meta.byId[alloc.targetId];
      const maleNode = meta.byId[alloc.maleId];
      const femaleNode = meta.byId[alloc.femaleId];
      const dInfo = demand.byNode[alloc.targetId];

      const criticalSex = detectCriticalMissingSexForTarget(
        species,
        alloc.targetId,
        stock,
        demand
      );

      const makina = evaluateMakinaRecommendation(
        {
          targetGen: targetNode.generation,
          isOddMonocolorJump: targetNode.generation % 2 === 1 && targetNode.generation >= 3,
          isMissingAchievement: dInfo?.isGoalBirth ?? false,
          plannedAttemptsForTarget: attemptsByTarget[alloc.targetId] ?? alloc.count,
          parentLevel: settings.parentLevel,
          policy,
          criticalMissingSexOnTarget: criticalSex,
        },
        locale
      );

      return {
        id: `${alloc.maleId}__M__${alloc.femaleId}__F__${alloc.targetId}`,
        maleId: alloc.maleId,
        femaleId: alloc.femaleId,
        targetId: alloc.targetId,
        targetGeneration: targetNode.generation,
        plannedCount: alloc.count,
        completedCount: 0,
        targetSuccessesM: 0,
        targetSuccessesF: 0,
        failuresCount: 0,
        isMissingAchievement: dInfo?.isGoalBirth ?? false,
        unlockedTargets: dInfo?.unlockedTargets ?? [],
        makina,
        expectedGenetonsPerSuccess: computeExpectedGenetons(
          maleNode.generation,
          femaleNode.generation
        ),
      };
    })
    .sort((a, b) => {
      // Sort by target generation DESC (highest impact crossings first, prevents accidents!), then missing achievement
      if (b.targetGeneration !== a.targetGeneration) {
        return b.targetGeneration - a.targetGeneration;
      }
      if (a.isMissingAchievement !== b.isMissingAchievement) {
        return a.isMissingAchievement ? -1 : 1;
      }
      return b.plannedCount - a.plannedCount;
    });

  // Pair remaining fecond G10 mounts for the final extraction bonus (never touches progression lines)
  const g10BonusLines = consumeG10BonusLines(species, achievements, remM, remF, locale);

  const captureSuggestions = buildCaptureSuggestions({
    species,
    stock,
    demand,
    settings,
    policy,
    approxRate,
    locale,
  });

  // Compute Resting Mounts (leftover fecond mounts that did not mate this wave)
  const restingMounts = computeRestingMountsForLines({
    species,
    stock,
    demand,
    lines,
    g10BonusLines,
    captureSuggestions,
    locale,
  });

  return {
    demand,
    lines,
    g10BonusLines,
    restingMounts,
    captureSuggestions,
  };
}

function createG10BonusLine(
  maleId: string,
  femaleId: string,
  count: number,
  achievements: SpeciesAchievements,
  locale: Locale = 'fr'
): MatingLine {
  const isCrossColor = maleId !== femaleId;
  return {
    id: `g10bonus__${maleId}__M__${femaleId}__F__${maleId}`,
    maleId,
    femaleId,
    targetId: maleId,
    ...(isCrossColor ? { fallbackTargetId: femaleId } : {}),
    targetGeneration: 10,
    plannedCount: count,
    completedCount: 0,
    targetSuccessesM: 0,
    targetSuccessesF: 0,
    failuresCount: 0,
    isMissingAchievement: isCrossColor
      ? !achievements.births[maleId] || !achievements.births[femaleId]
      : !achievements.births[maleId],
    unlockedTargets: [],
    makina: {
      type: 'none',
      minMakinaGen: 0,
      effectiveRate: 100,
      baseRate: 100,
      reason:
        locale === 'en'
          ? 'Bonus G10 mating (100% G10 baby)'
          : 'Accouplement bonus G10 (100 % bébé G10)',
      optimalLevelFor100: 1,
    },
    expectedGenetonsPerSuccess: 0,
  };
}

function consumeG10BonusLines(
  species: SpeciesId,
  achievements: SpeciesAchievements,
  remM: Record<string, number>,
  remF: Record<string, number>,
  locale: Locale = 'fr'
): MatingLine[] {
  const meta = SPECIES_REGISTRY[species];
  const g10Nodes = meta.nodes.filter((n) => n.generation === 10);
  const bonusLines: MatingLine[] = [];

  // Pass 1: same color (G10 A M x G10 A F)
  for (const node of g10Nodes) {
    const count = Math.min(remM[node.id] ?? 0, remF[node.id] ?? 0);
    if (count > 0) {
      remM[node.id] -= count;
      remF[node.id] -= count;
      bonusLines.push(createG10BonusLine(node.id, node.id, count, achievements, locale));
    }
  }

  // Pass 2: cross color (remaining G10 A M x remaining G10 B F)
  const remainingMales = g10Nodes.filter((n) => (remM[n.id] ?? 0) > 0);
  const remainingFemales = g10Nodes.filter((n) => (remF[n.id] ?? 0) > 0);
  let mi = 0;
  let fi = 0;
  while (mi < remainingMales.length && fi < remainingFemales.length) {
    const mNode = remainingMales[mi];
    const fNode = remainingFemales[fi];
    const count = Math.min(remM[mNode.id] ?? 0, remF[fNode.id] ?? 0);
    if (count > 0) {
      remM[mNode.id] -= count;
      remF[fNode.id] -= count;
      bonusLines.push(createG10BonusLine(mNode.id, fNode.id, count, achievements, locale));
    }
    if ((remM[mNode.id] ?? 0) === 0) mi++;
    if ((remF[fNode.id] ?? 0) === 0) fi++;
  }

  return bonusLines;
}

/**
 * Computes G10 extraction bonus lines from remaining `fecond` mounts not consumed
 * by the active/incomplete progression mating lines (keeps frozen `sessionLines` consistent).
 */
export function computeG10BonusLinesForLines(params: {
  species: SpeciesId;
  stock: SpeciesStock;
  achievements: SpeciesAchievements;
  lines: MatingLine[];
  locale?: Locale;
}): MatingLine[] {
  const { species, stock, achievements, lines, locale = 'fr' } = params;
  const meta = SPECIES_REGISTRY[species];
  const remM: Record<string, number> = {};
  const remF: Record<string, number> = {};
  for (const node of meta.nodes) {
    const sc = getStockForNode(stock, node.id);
    remM[node.id] = sc.fecond.M;
    remF[node.id] = sc.fecond.F;
  }

  for (const line of lines) {
    const wanted = Math.max(0, line.plannedCount - line.completedCount);
    if (wanted <= 0) continue;
    const usable = Math.min(
      wanted,
      remM[line.maleId] ?? 0,
      remF[line.femaleId] ?? 0
    );
    if (usable > 0) {
      remM[line.maleId] -= usable;
      remF[line.femaleId] -= usable;
    }
  }

  return consumeG10BonusLines(species, achievements, remM, remF, locale);
}

/**
 * Computes leftover `fecond` mounts not consumed by the active/incomplete
 * mating lines (keeps `MatingPhase` consistent when `sessionLines` is frozen).
 */
export function computeRestingMountsForLines(params: {
  species: SpeciesId;
  stock: SpeciesStock;
  demand: DemandAnalysis;
  lines: MatingLine[];
  g10BonusLines?: MatingLine[];
  captureSuggestions: CaptureSuggestion[];
  locale?: Locale;
}): RestingMountInfo[] {
  const { species, stock, demand, lines, g10BonusLines, captureSuggestions, locale = 'fr' } = params;
  const meta = SPECIES_REGISTRY[species];
  const remM: Record<string, number> = {};
  const remF: Record<string, number> = {};
  for (const node of meta.nodes) {
    const sc = getStockForNode(stock, node.id);
    remM[node.id] = sc.fecond.M;
    remF[node.id] = sc.fecond.F;
  }

  for (const line of lines) {
    const wanted = Math.max(0, line.plannedCount - line.completedCount);
    if (wanted <= 0) continue;
    const usable = Math.min(
      wanted,
      remM[line.maleId] ?? 0,
      remF[line.femaleId] ?? 0
    );
    if (usable > 0) {
      remM[line.maleId] -= usable;
      remF[line.femaleId] -= usable;
    }
  }

  for (const line of g10BonusLines ?? []) {
    const wanted = Math.max(0, line.plannedCount - line.completedCount);
    if (wanted <= 0) continue;
    const usable = Math.min(
      wanted,
      remM[line.maleId] ?? 0,
      remF[line.femaleId] ?? 0
    );
    if (usable > 0) {
      remM[line.maleId] -= usable;
      remF[line.femaleId] -= usable;
    }
  }

  const restingMounts: RestingMountInfo[] = [];
  for (const node of meta.nodes) {
    const leftM = remM[node.id] ?? 0;
    const leftF = remF[node.id] ?? 0;

    if (leftM > 0) {
      restingMounts.push(
        buildRestingMountInfo({
          species,
          node,
          sex: 'M',
          count: leftM,
          stock,
          demand,
          remM,
          remF,
          captureSuggestions,
          locale,
        })
      );
    }
    if (leftF > 0) {
      restingMounts.push(
        buildRestingMountInfo({
          species,
          node,
          sex: 'F',
          count: leftF,
          stock,
          demand,
          remM,
          remF,
          captureSuggestions,
          locale,
        })
      );
    }
  }

  return restingMounts;
}

/**
 * Re-optimizes only the unstarted (`completedCount === 0`) mating lines on the
 * remaining `fecond` stock while preserving completed and useful in-progress lines.
 * Automatically closes an in-progress line when it just unlocked its missing
 * achievement and no further births are needed (`netBirthsToProduce === 0`),
 * freeing its remaining parents immediately for other crossings.
 */
export function computeReoptimizedRemainingLines(
  species: SpeciesId,
  currentLines: MatingLine[],
  stock: SpeciesStock,
  achievements: SpeciesAchievements,
  settings: SpeciesSettings,
  policy: MakinaPolicy,
  options?: ReoptimizeRemainingOptions
): ReoptimizeRemainingResult {
  const demand = analyzeSpeciesDemand(species, stock, achievements, settings, policy);

  const remainingStock: SpeciesStock = {};
  for (const [nodeId, sc] of Object.entries(stock)) {
    remainingStock[nodeId] = {
      fecond: { M: sc.fecond.M, F: sc.fecond.F },
      fertile: { M: sc.fertile.M, F: sc.fertile.F },
      sterile: { M: sc.sterile.M, F: sc.sterile.F },
      ...(sc.sexEstimated ? { sexEstimated: { ...sc.sexEstimated } } : {}),
    };
  }

  const keptLines: MatingLine[] = [];
  const oldUnstartedLines: MatingLine[] = [];
  const skipAllocationKeys = new Set<string>();
  const alreadyPlannedAttemptsByTarget: Record<string, number> = {};
  let closedLineFreedAttempts = 0;
  let closedActedLine = false;

  for (const line of currentLines) {
    if (line.completedCount >= line.plannedCount) {
      keptLines.push({ ...line });
      continue;
    }

    if (line.completedCount > 0) {
      const isActed = options?.actedLineId === line.id;
      const wasMissingAchievement =
        line.isMissingAchievement || (isActed && !!options?.wasMissingAchievement);
      const nowAchieved = !!achievements.births[line.targetId];
      const nodeDemand = demand.byNode[line.targetId];
      const netNeed = nodeDemand?.netBirthsToProduce ?? 0;
      const isGoalNow = nodeDemand?.isGoalBirth ?? false;

      const shouldCloseAchieved =
        wasMissingAchievement && nowAchieved && netNeed === 0;
      const shouldCloseObsolete = !isGoalNow && netNeed === 0;

      if (shouldCloseAchieved || shouldCloseObsolete) {
        if (isActed) closedActedLine = true;
        closedLineFreedAttempts += line.plannedCount - line.completedCount;
        keptLines.push({
          ...line,
          plannedCount: line.completedCount,
        });
        continue;
      }

      const mPool = remainingStock[line.maleId]?.fecond;
      const fPool = remainingStock[line.femaleId]?.fecond;
      const availM = mPool?.M ?? 0;
      const availF = fPool?.F ?? 0;
      const wantedRemaining = line.plannedCount - line.completedCount;
      const reserved = Math.min(wantedRemaining, availM, availF);

      if (reserved > 0 && mPool && fPool) {
        mPool.M -= reserved;
        fPool.F -= reserved;
        skipAllocationKeys.add(
          `${line.maleId}__M__${line.femaleId}__F__${line.targetId}`
        );
        alreadyPlannedAttemptsByTarget[line.targetId] =
          (alreadyPlannedAttemptsByTarget[line.targetId] ?? 0) + reserved;
      }

      if (reserved < wantedRemaining) {
        closedLineFreedAttempts += wantedRemaining - reserved;
        if (isActed && reserved === 0) closedActedLine = true;
      }

      keptLines.push({
        ...line,
        plannedCount: line.completedCount + reserved,
      });
      continue;
    }

    oldUnstartedLines.push(line);
  }

  const freshPlan = buildMatingPlan(
    species,
    remainingStock,
    achievements,
    settings,
    policy,
    {
      skipAllocationKeys,
      alreadyPlannedAttemptsByTarget,
      demandOverride: demand,
    }
  );

  const meta = SPECIES_REGISTRY[species];
  const usedIds = new Set(keptLines.map((l) => l.id));
  const newUnstartedLines: MatingLine[] = freshPlan.lines.map((line) => {
    let nextId = line.id;
    if (usedIds.has(nextId)) {
      let suffix = 2;
      while (usedIds.has(`${line.id}__${suffix}`)) {
        suffix++;
      }
      nextId = `${line.id}__${suffix}`;
    }
    usedIds.add(nextId);
    return nextId === line.id ? line : { ...line, id: nextId };
  });

  // Recalculate Makina recommendation on kept in-progress lines using current stock & total remaining attempts
  const totalRemainingByTarget: Record<string, number> = {};
  for (const l of keptLines) {
    const rem = Math.max(0, l.plannedCount - l.completedCount);
    if (rem > 0) {
      totalRemainingByTarget[l.targetId] =
        (totalRemainingByTarget[l.targetId] ?? 0) + rem;
    }
  }
  for (const l of newUnstartedLines) {
    const rem = Math.max(0, l.plannedCount - l.completedCount);
    if (rem > 0) {
      totalRemainingByTarget[l.targetId] =
        (totalRemainingByTarget[l.targetId] ?? 0) + rem;
    }
  }
  for (let i = 0; i < keptLines.length; i++) {
    const line = keptLines[i];
    if (line.completedCount >= line.plannedCount) continue;
    const targetNode = meta.byId[line.targetId];
    if (!targetNode) continue;
    const dInfo = demand.byNode[line.targetId];
    const criticalSex = detectCriticalMissingSexForTarget(
      species,
      line.targetId,
      stock,
      demand
    );
    const freshMakina = evaluateMakinaRecommendation(
      {
        targetGen: targetNode.generation,
        isOddMonocolorJump:
          targetNode.generation % 2 === 1 && targetNode.generation >= 3,
        isMissingAchievement: dInfo?.isGoalBirth ?? false,
        plannedAttemptsForTarget:
          totalRemainingByTarget[line.targetId] ??
          Math.max(1, line.plannedCount - line.completedCount),
        parentLevel: settings.parentLevel,
        policy,
        criticalMissingSexOnTarget: criticalSex,
      },
      options?.locale ?? 'fr'
    );
    keptLines[i] = { ...line, makina: freshMakina };
  }

  const oldUnstartedById = new Map(oldUnstartedLines.map((l) => [l.id, l]));
  const newUnstartedById = new Map(newUnstartedLines.map((l) => [l.id, l]));

  let droppedOrShrunkUnstartedAttempts = 0;
  for (const oldLine of oldUnstartedLines) {
    const nextMatch = newUnstartedById.get(oldLine.id);
    if (!nextMatch) {
      droppedOrShrunkUnstartedAttempts += oldLine.plannedCount;
    } else if (nextMatch.plannedCount < oldLine.plannedCount) {
      droppedOrShrunkUnstartedAttempts +=
        oldLine.plannedCount - nextMatch.plannedCount;
    }
  }

  let addedOrGrownUnstartedAttempts = 0;
  let newGoalLines = 0;
  const changedLineIds: string[] = [];

  for (const newLine of newUnstartedLines) {
    const prevMatch = oldUnstartedById.get(newLine.id);
    if (!prevMatch) {
      addedOrGrownUnstartedAttempts += newLine.plannedCount;
      if (newLine.isMissingAchievement) {
        newGoalLines += 1;
      }
      changedLineIds.push(newLine.id);
    } else if (newLine.plannedCount !== prevMatch.plannedCount) {
      if (newLine.plannedCount > prevMatch.plannedCount) {
        addedOrGrownUnstartedAttempts +=
          newLine.plannedCount - prevMatch.plannedCount;
      }
      changedLineIds.push(newLine.id);
    }
  }

  const freedAttempts = Math.max(
    closedLineFreedAttempts + droppedOrShrunkUnstartedAttempts,
    addedOrGrownUnstartedAttempts
  );

  const hasBetterPlan =
    changedLineIds.length > 0 ||
    closedLineFreedAttempts > 0 ||
    droppedOrShrunkUnstartedAttempts > 0;

  return {
    lines: [...keptLines, ...newUnstartedLines],
    diffSummary: {
      hasBetterPlan,
      freedAttempts,
      newGoalLines,
      changedLineIds,
    },
    closedActedLine,
  };
}

interface CapturePlanInput {
  species: SpeciesId;
  stock: SpeciesStock;
  demand: DemandAnalysis;
  settings: SpeciesSettings;
  policy: MakinaPolicy;
  approxRate: number;
  locale?: Locale;
}

interface WaitingSource {
  partnerNode: MountNode;
  partnerSex: Sex;
  count: number;
  uncoveredCount: number;
  targetNode: MountNode | undefined;
  pairPriority: number;
  weight: number;
}

interface Pipeline2aWaitingBlock {
  partnerNode: MountNode;
  partnerSex: Sex;
  waitingCount: number;
  missingG2Sex: Sex;
}

interface Pipeline2aSource {
  g2Node: MountNode;
  g3ChildNode: MountNode | undefined;
  shortfall: number;
  score: number;
  waitingBlock?: Pipeline2aWaitingBlock;
}

function formatFecondCount(count: number): string {
  return `${count} ${count > 1 ? 'féconds' : 'fécond'}`;
}

function formatSterileCount(count: number): string {
  return `${count} ${count > 1 ? 'stériles' : 'stérile'}`;
}

function resolveRestingUnblockAction(
  species: SpeciesId,
  partnerNode: MountNode,
  fertileCount: number,
  sterileCount: number,
  oppSterileCount: number,
  stock: SpeciesStock,
  demand: DemandAnalysis,
  captureSuggestions: CaptureSuggestion[]
): RestingUnblockAction {
  if (fertileCount > 0) return 'enclosure';
  if (sterileCount >= 2 || (sterileCount === 1 && oppSterileCount >= 1)) {
    return 'cloning';
  }
  if (partnerNode.generation === 1) return 'captures';

  const meta = SPECIES_REGISTRY[species];
  const recipe =
    demand.byNode[partnerNode.id]?.chosenRecipe ?? partnerNode.recipes[0];

  if (partnerNode.generation === 2) {
    if (recipe) {
      const hasCaptureForRecipe = recipe.some((pId) =>
        captureSuggestions.some(
          (cap) =>
            cap.nodeId === pId &&
            (cap.urgency === 'immediate' || cap.urgency === 'pipeline')
        )
      );
      if (hasCaptureForRecipe) return 'captures';

      const hasParentFertile = recipe.some((pId) => {
        const sc = getStockForNode(stock, pId);
        return sc.fertile.M + sc.fertile.F > 0;
      });
      if (hasParentFertile) return 'enclosure';

      const hasParentSterilePair = recipe.some((pId) => {
        const sc = getStockForNode(stock, pId);
        return sc.sterile.M + sc.sterile.F >= 2;
      });
      if (hasParentSterilePair) return 'cloning';
    }
    return 'captures';
  }

  if (recipe) {
    const hasParentFertile = recipe.some((pId) => {
      const sc = getStockForNode(stock, pId);
      return sc.fertile.M + sc.fertile.F > 0;
    });
    if (hasParentFertile) return 'enclosure';

    const hasParentSterilePair = recipe.some((pId) => {
      const sc = getStockForNode(stock, pId);
      return sc.sterile.M + sc.sterile.F >= 2;
    });
    if (hasParentSterilePair) return 'cloning';
  }

  // Fallback: check any direct recipe parent in stock if chosenRecipe was empty
  for (const r of partnerNode.recipes) {
    for (const pId of r) {
      if (!meta.byId[pId]) continue;
      const sc = getStockForNode(stock, pId);
      if (sc.fertile.M + sc.fertile.F > 0) return 'enclosure';
      if (sc.sterile.M + sc.sterile.F >= 2) return 'cloning';
    }
  }
  return 'none';
}

function buildRestingMountInfo(params: {
  species: SpeciesId;
  node: MountNode;
  sex: Sex;
  count: number;
  stock: SpeciesStock;
  demand: DemandAnalysis;
  remM: Record<string, number>;
  remF: Record<string, number>;
  captureSuggestions: CaptureSuggestion[];
  locale?: Locale;
}): RestingMountInfo {
  const {
    species,
    node,
    sex,
    count,
    stock,
    demand,
    remM,
    remF,
    captureSuggestions,
    locale = 'fr',
  } = params;
  const isEn = locale === 'en';
  const nameOf = (n: MountNode) => (isEn ? n.nameEn : n.name);
  const meta = SPECIES_REGISTRY[species];
  const dInfo = demand.byNode[node.id];

  const isUsefulDownstream =
    dInfo?.isUsefulDownstream ?? (dInfo?.downstreamGrossNeed ?? 0) > 0;
  const isUsefulForAnyMissingAchievement =
    dInfo?.isUsefulForAnyMissingAchievement ?? isUsefulDownstream;
  if (node.generation === 10) {
    return {
      nodeId: node.id,
      sex,
      count,
      reason: isEn
        ? 'G10 without opposite-sex partner · awaiting a final G10 mating or direct extraction'
        : "G10 sans partenaire du sexe opposé · en attente d'un dernier accouplement G10 ou extraction directe",
    };
  }
  if (!isUsefulForAnyMissingAchievement) {
    return {
      nodeId: node.id,
      sex,
      count,
      reason: isEn
        ? 'Branch complete (no higher crosses left to unlock).'
        : 'Branche terminée (aucun croisement supérieur restant à débloquer).',
    };
  }
  if (!isUsefulDownstream) {
    return {
      nodeId: node.id,
      sex,
      count,
      reason: isEn
        ? 'Out of current focus (kept for later generations).'
        : 'Hors objectif courant (conservée pour les générations suivantes).',
    };
  }

  const neededSex: Sex = sex === 'M' ? 'F' : 'M';

  interface PartnerCandidate {
    partnerNode: MountNode;
    primaryTargetId?: string;
    priorityScore: number;
    freeFecond: number;
    engagedFecond: number;
    fertileCount: number;
    sterileCount: number;
    oppSterileCount: number;
    isReachableTier1: boolean;
  }

  const candidates: PartnerCandidate[] = [];
  for (const [pairKey, info] of Object.entries(demand.activePairPriorities)) {
    const [p1, p2] = pairKey.split('|');
    const partnerId = p1 === node.id ? p2 : p2 === node.id ? p1 : null;
    if (!partnerId) continue;
    const partnerNode = meta.byId[partnerId];
    if (!partnerNode) continue;

    const partnerSc = getStockForNode(stock, partnerId);
    const freeFecond =
      neededSex === 'M' ? remM[partnerId] ?? 0 : remF[partnerId] ?? 0;
    const engagedFecond = Math.max(0, partnerSc.fecond[neededSex] - freeFecond);
    const fertileCount = partnerSc.fertile[neededSex];
    const sterileCount = partnerSc.sterile[neededSex];
    const oppSterileCount = partnerSc.sterile[sex];
    const partnerTotalStock =
      partnerSc.fecond.M +
      partnerSc.fecond.F +
      partnerSc.fertile.M +
      partnerSc.fertile.F +
      partnerSc.sterile.M +
      partnerSc.sterile.F;
    const isReachableTier1 =
      partnerNode.generation <= node.generation ||
      partnerTotalStock > 0 ||
      partnerNode.generation === 1;

    candidates.push({
      partnerNode,
      primaryTargetId: pickPrimaryTargetId(info.targetIds, demand),
      priorityScore: info.priorityScore,
      freeFecond,
      engagedFecond,
      fertileCount,
      sterileCount,
      oppSterileCount,
      isReachableTier1,
    });
  }

  const tier1 = candidates.filter((c) => c.isReachableTier1);
  const useTier1 = tier1.length > 0;
  const pool = useTier1 ? tier1 : candidates;

  if (pool.length === 0) {
    return {
      nodeId: node.id,
      sex,
      count,
      reason: isEn
        ? sex === 'M'
          ? 'No compatible breedable female available this cycle.'
          : 'No compatible breedable male available this cycle.'
        : sex === 'M'
        ? 'Aucune femelle féconde compatible disponible ce tour.'
        : 'Aucun mâle fécond compatible disponible ce tour.',
    };
  }

  const missingPool = pool.filter((c) => c.freeFecond === 0);
  if (missingPool.length === 0) {
    return {
      nodeId: node.id,
      sex,
      count,
      reason: isEn
        ? 'Attempt quota already reached this cycle for its priority crosses.'
        : 'Quota d’essais déjà atteint ce tour pour ses croisements prioritaires.',
    };
  }

  missingPool.sort((a, b) => {
    if (!useTier1 && a.partnerNode.generation !== b.partnerNode.generation) {
      return a.partnerNode.generation - b.partnerNode.generation;
    }
    const hasPipelineA =
      a.fertileCount > 0 ||
      a.sterileCount >= 2 ||
      (a.sterileCount === 1 && a.oppSterileCount >= 1);
    const hasPipelineB =
      b.fertileCount > 0 ||
      b.sterileCount >= 2 ||
      (b.sterileCount === 1 && b.oppSterileCount >= 1);
    const scoreA = a.priorityScore + (useTier1 && hasPipelineA ? 120 : 0);
    const scoreB = b.priorityScore + (useTier1 && hasPipelineB ? 120 : 0);
    if (scoreB !== scoreA) {
      return scoreB - scoreA;
    }
    const pipeA = a.fertileCount + a.sterileCount;
    const pipeB = b.fertileCount + b.sterileCount;
    if (pipeB !== pipeA) return pipeB - pipeA;
    if (a.partnerNode.generation !== b.partnerNode.generation) {
      return a.partnerNode.generation - b.partnerNode.generation;
    }
    return a.partnerNode.name.localeCompare(b.partnerNode.name, 'fr');
  });

  const top = missingPool[0];
  const unblockAction = resolveRestingUnblockAction(
    species,
    top.partnerNode,
    top.fertileCount,
    top.sterileCount,
    top.oppSterileCount,
    stock,
    demand,
    captureSuggestions
  );

  const partnerTitle = `G${top.partnerNode.generation} ${nameOf(top.partnerNode)} ${sexSymbol(neededSex)}`;
  let reason: string;
  if (
    top.partnerNode.generation === 1 &&
    top.freeFecond === 0 &&
    top.engagedFecond === 0 &&
    top.fertileCount === 0 &&
    top.sterileCount === 0
  ) {
    reason = isEn
      ? `Waiting for ${partnerTitle} → capture`
      : `Attend ${partnerTitle} → à capturer`;
  } else if (
    top.partnerNode.generation === 1 &&
    top.freeFecond === 0 &&
    top.engagedFecond === 0 &&
    top.fertileCount === 0 &&
    top.sterileCount === 1 &&
    top.oppSterileCount === 0
  ) {
    reason = isEn
      ? `Waiting for ${partnerTitle} — 0 breedable · 0 in paddock · 1 sterile → capture`
      : `Attend ${partnerTitle} — 0 fécond · 0 en enclos · 1 stérile → à capturer`;
  } else if (top.engagedFecond > 0 && top.freeFecond === 0) {
    reason = isEn
      ? `Waiting for ${partnerTitle} — 0 free breedable (${top.engagedFecond} engaged) · ${top.fertileCount} in paddock · ${top.sterileCount} sterile`
      : `Attend ${partnerTitle} — 0 fécond libre (${top.engagedFecond} engagé${top.engagedFecond > 1 ? 's' : ''}) · ${top.fertileCount} en enclos · ${formatSterileCount(top.sterileCount)}`;
  } else {
    reason = isEn
      ? `Waiting for ${partnerTitle} — ${top.freeFecond} breedable · ${top.fertileCount} in paddock · ${top.sterileCount} sterile`
      : `Attend ${partnerTitle} — ${formatFecondCount(top.freeFecond)} · ${top.fertileCount} en enclos · ${formatSterileCount(top.sterileCount)}`;
  }

  const diagnostic: RestingPartnerDiagnostic = {
    partnerNodeId: top.partnerNode.id,
    partnerSex: neededSex,
    targetNodeId: top.primaryTargetId,
    fecondCount: top.freeFecond,
    engagedFecondCount: top.engagedFecond,
    fertileCount: top.fertileCount,
    sterileCount: top.sterileCount,
    unblockAction,
  };

  return {
    nodeId: node.id,
    sex,
    count,
    reason,
    diagnostic,
  };
}

interface Pipeline2bSource {
  partnerNode: MountNode;
  targetNode: MountNode | undefined;
  maxPartnerProjected: number;
  score: number;
}

const URGENCY_RANK: Record<CaptureUrgency, number> = {
  immediate: 3,
  pipeline: 2,
  longterm: 1,
};

function buildCaptureSuggestions({
  species,
  stock,
  demand,
  settings,
  policy,
  approxRate,
  locale = 'fr',
}: CapturePlanInput): CaptureSuggestion[] {
  const isEn = locale === 'en';
  const nameOf = (n: MountNode) => (isEn ? n.nameEn : n.name);
  const meta = SPECIES_REGISTRY[species];
  const g1Nodes = meta.nodes.filter((n) => n.generation === 1);

  // Unified active pool (fecond + fertile) guarantees strict invariance under fertile -> fecond promotion
  const virtRemM: Record<string, number> = {};
  const virtRemF: Record<string, number> = {};
  const virtAllocM: Record<string, number> = {};
  const virtAllocF: Record<string, number> = {};
  for (const node of meta.nodes) {
    const sc = getStockForNode(stock, node.id);
    virtRemM[node.id] = sc.fecond.M + sc.fertile.M;
    virtRemF[node.id] = sc.fecond.F + sc.fertile.F;
    virtAllocM[node.id] = 0;
    virtAllocF[node.id] = 0;
  }

  const getVirtRem = (id: string, sex: Sex): number =>
    sex === 'M' ? virtRemM[id] ?? 0 : virtRemF[id] ?? 0;

  interface VirtualCandidatePair {
    pairKey: string;
    canonA: string;
    canonB: string;
    pA: string;
    pB: string;
    primaryTargetId: string;
    targetNode: MountNode;
    priorityScore: number;
    desiredAttempts: number;
  }

  const allCandidatePairs: VirtualCandidatePair[] = [];
  for (const [pairKey, info] of Object.entries(demand.activePairPriorities)) {
    const [pA, pB] = pairKey.split('|');
    const primaryTargetId = pickPrimaryTargetId(info.targetIds, demand);
    const targetNode = primaryTargetId ? meta.byId[primaryTargetId] : undefined;
    if (!primaryTargetId || !targetNode) continue;

    const targetDemand = demand.byNode[primaryTargetId];
    const baseRatePct = computeTargetGenRate(
      settings.parentLevel,
      settings.parentLevel,
      false,
      policy.almanaxBonusActive
    );
    const useOptiForTarget =
      policy.optimakinaMinGen <= 10 &&
      targetNode.generation >= policy.optimakinaMinGen &&
      baseRatePct < policy.optimakinaMaxBaseRate;
    const targetRate = useOptiForTarget
      ? Math.max(
          0.3,
          computeTargetGenRate(
            settings.parentLevel,
            settings.parentLevel,
            true,
            policy.almanaxBonusActive
          ) / 100
        )
      : approxRate;
    const desiredAttempts = Math.max(
      1,
      Math.ceil((targetDemand?.netBirthsToProduce ?? 1) / targetRate)
    );
    const [canonA, canonB] = pA <= pB ? [pA, pB] : [pB, pA];

    allCandidatePairs.push({
      pairKey,
      canonA,
      canonB,
      pA,
      pB,
      primaryTargetId,
      targetNode,
      priorityScore: info.priorityScore,
      desiredAttempts,
    });
  }

  allCandidatePairs.sort(
    (a, b) => b.priorityScore - a.priorityScore || a.pairKey.localeCompare(b.pairKey)
  );

  // Track virtual matched pairs per canonical direction: dir1 = canonA(M) x canonB(F), dir2 = canonA(F) x canonB(M)
  const virtMatchedDir1: Record<string, number> = {};
  const virtMatchedDir2: Record<string, number> = {};

  const runVirtualMatchForPair = (
    cand: VirtualCandidatePair,
    quotaCap: number,
    dirCaps?: { dir1Cap: number; dir2Cap: number },
    remPools?: { remM: Record<string, number>; remF: Record<string, number> }
  ): { useDir1: number; useDir2: number } => {
    const { pairKey, canonA, canonB } = cand;
    const rM = remPools ? remPools.remM : virtRemM;
    const rF = remPools ? remPools.remF : virtRemF;
    const already1 = virtMatchedDir1[pairKey] ?? 0;
    const already2 = virtMatchedDir2[pairKey] ?? 0;
    const remainingQuota = Math.max(0, quotaCap - (already1 + already2));
    if (remainingQuota <= 0) return { useDir1: 0, useDir2: 0 };

    const rawMax1 = Math.min(rM[canonA] ?? 0, rF[canonB] ?? 0);
    const rawMax2 =
      canonA === canonB ? 0 : Math.min(rF[canonA] ?? 0, rM[canonB] ?? 0);
    const maxDir1 = dirCaps
      ? Math.min(rawMax1, Math.max(0, dirCaps.dir1Cap - already1))
      : rawMax1;
    const maxDir2 = dirCaps
      ? Math.min(rawMax2, Math.max(0, dirCaps.dir2Cap - already2))
      : rawMax2;
    const totalAvail = maxDir1 + maxDir2;
    if (totalAvail <= 0) return { useDir1: 0, useDir2: 0 };

    let toAssign = Math.min(totalAvail, remainingQuota);
    let useDir1 = 0;
    let useDir2 = 0;
    while (toAssign > 0 && (useDir1 < maxDir1 || useDir2 < maxDir2)) {
      const slack1 = maxDir1 - useDir1;
      const slack2 = maxDir2 - useDir2;
      if (slack1 >= slack2 && slack1 > 0) {
        useDir1++;
      } else if (slack2 > 0) {
        useDir2++;
      }
      toAssign--;
    }

    if (useDir1 > 0) {
      rM[canonA] -= useDir1;
      rF[canonB] -= useDir1;
      virtAllocM[canonA] += useDir1;
      virtAllocF[canonB] += useDir1;
      virtMatchedDir1[pairKey] = (virtMatchedDir1[pairKey] ?? 0) + useDir1;
    }
    if (useDir2 > 0) {
      rF[canonA] -= useDir2;
      rM[canonB] -= useDir2;
      virtAllocF[canonA] += useDir2;
      virtAllocM[canonB] += useDir2;
      virtMatchedDir2[pairKey] = (virtMatchedDir2[pairKey] ?? 0) + useDir2;
    }
    return { useDir1, useDir2 };
  };

  // Phase 1: Virtual match all G2+ x G2+ pairs first so G2 projected stock & G2+ waiting counts are finalized
  for (const cand of allCandidatePairs) {
    const genA = meta.byId[cand.pA]?.generation ?? 1;
    const genB = meta.byId[cand.pB]?.generation ?? 1;
    if (genA >= 2 && genB >= 2) {
      runVirtualMatchForPair(cand, Math.max(cand.desiredAttempts, 2));
    }
  }

  const computeProjectedForNode = (id: string, sex: Sex): number => {
    const sc = getStockForNode(stock, id);
    const rem = getVirtRem(id, sex);
    const alloc = sex === 'M' ? virtAllocM[id] ?? 0 : virtAllocF[id] ?? 0;
    const sterile = sc.sterile[sex];
    return rem + Math.floor((sterile + alloc) / 2);
  };

  // ---------------------------------------------------------------------------
  // Pre-compute G2 Niveau 2a shortage entries (depends only on G2+ matching, invariant to G1!)
  // ---------------------------------------------------------------------------
  interface G2PipelineEntry {
    g2: MountNode;
    g2Demand: NonNullable<DemandAnalysis['byNode'][string]>;
    bestG3Child: MountNode | undefined;
    bestG3ChildIsGoal: boolean;
    recipe: [string, string];
    pairScore: number;
    quantitativeDeficit: number;
    effectiveNeededAttempts: number;
    cycleTarget: number;
    targetDir1: number;
    targetDir2: number;
    waitingBlock?: Pipeline2aWaitingBlock;
  }

  interface WaitingBlockCandidate {
    partnerNode: MountNode;
    partnerSex: Sex;
    waitingCount: number;
    missingG2Sex: Sex;
    g3TargetNode: MountNode | undefined;
    pairPriority: number;
  }

  const g2Entries: G2PipelineEntry[] = [];
  const g2ShortageById: Record<string, G2PipelineEntry> = {};

  // Track how many active G2 nodes share each G2+ partner and keep a mutable waiting pool
  // so a shared partner (e.g. Volkorne Pourpre-Orchidée) is never double-counted across G2 relays.
  const partnerG2Consumers: Record<string, Set<string>> = {};
  for (const [pairKey, info] of Object.entries(demand.activePairPriorities)) {
    const [p1, p2] = pairKey.split('|');
    const hasG3 = info.targetIds.some((tId) => meta.byId[tId]?.generation === 3);
    if (!hasG3) continue;
    if (meta.byId[p1]?.generation === 2) {
      if (!partnerG2Consumers[p2]) partnerG2Consumers[p2] = new Set();
      partnerG2Consumers[p2].add(p1);
    }
    if (meta.byId[p2]?.generation === 2) {
      if (!partnerG2Consumers[p1]) partnerG2Consumers[p1] = new Set();
      partnerG2Consumers[p1].add(p2);
    }
  }
  const remPartnerWaitM: Record<string, number> = {};
  const remPartnerWaitF: Record<string, number> = {};
  for (const pId of Object.keys(partnerG2Consumers)) {
    remPartnerWaitM[pId] = getVirtRem(pId, 'M');
    remPartnerWaitF[pId] = getVirtRem(pId, 'F');
  }

  // Sort active G2 candidates by base pairScore DESC before consuming shared remPartnerWaitM/F
  // so higher-priority G2 relays always claim shared waiting partners first (never meta.nodes order).
  const activeG2Candidates: {
    g2: MountNode;
    g2Demand: NonNullable<DemandAnalysis['byNode'][string]>;
    basePairScore: number;
    maxG3Priority: number;
    g3Pairs: {
      partnerId: string;
      g3TargetIds: string[];
      priorityScore: number;
    }[];
  }[] = [];

  for (const g2 of meta.nodes) {
    if (g2.generation !== 2) continue;
    const g2Demand = demand.byNode[g2.id];
    if (
      !g2Demand ||
      (g2Demand.netBirthsToProduce <= 0 && g2Demand.downstreamGrossNeed <= 0)
    ) {
      continue;
    }

    const g3Pairs: {
      partnerId: string;
      g3TargetIds: string[];
      priorityScore: number;
    }[] = [];
    let hasPartnerWithStock = false;
    let maxG3Priority = 0;

    for (const [pairKey, info] of Object.entries(demand.activePairPriorities)) {
      const [p1, p2] = pairKey.split('|');
      const partnerId = p1 === g2.id ? p2 : p2 === g2.id ? p1 : null;
      if (!partnerId) continue;
      const g3TargetIds = info.targetIds.filter(
        (tId) => meta.byId[tId]?.generation === 3
      );
      if (g3TargetIds.length === 0) continue;

      g3Pairs.push({ partnerId, g3TargetIds, priorityScore: info.priorityScore });
      if (info.priorityScore > maxG3Priority) {
        maxG3Priority = info.priorityScore;
      }
      if (
        computeProjectedForNode(partnerId, 'M') +
          computeProjectedForNode(partnerId, 'F') >
        0
      ) {
        hasPartnerWithStock = true;
      }
    }

    g3Pairs.sort(
      (a, b) =>
        b.priorityScore - a.priorityScore ||
        a.partnerId.localeCompare(b.partnerId)
    );

    const hasFallbackG3Child =
      hasPartnerWithStock ||
      (meta.childrenByParentId[g2.id] ?? []).some(
        (c) =>
          c.generation === 3 &&
          ((demand.byNode[c.id]?.netBirthsToProduce ?? 0) > 0 ||
            demand.byNode[c.id]?.isGoalBirth)
      );

    const basePairScore =
      (hasFallbackG3Child ? 950 : 700) +
      (g2Demand.isGoalBirth ? 150 : 0) +
      g2Demand.unlockedTargets.length * 20;

    activeG2Candidates.push({
      g2,
      g2Demand,
      basePairScore,
      maxG3Priority,
      g3Pairs,
    });
  }

  activeG2Candidates.sort(
    (a, b) =>
      b.basePairScore - a.basePairScore ||
      b.maxG3Priority - a.maxG3Priority ||
      b.g2Demand.netBirthsToProduce - a.g2Demand.netBirthsToProduce ||
      a.g2.id.localeCompare(b.g2.id)
  );

  for (const cand of activeG2Candidates) {
    const { g2, g2Demand, g3Pairs } = cand;

    const g2ProjM = computeProjectedForNode(g2.id, 'M');
    const g2ProjF = computeProjectedForNode(g2.id, 'F');
    const isTotalShortage = g2ProjM + g2ProjF === 0;

    let bestG3Child: MountNode | undefined;
    let isSexImbalancedForG3 = false;
    let waitingPartnersNeedM = 0;
    let waitingPartnersNeedF = 0;
    const waitingCandidates: WaitingBlockCandidate[] = [];

    for (const { partnerId, g3TargetIds, priorityScore } of g3Pairs) {
      const g3TargetId = g3TargetIds[0];

      const partnerProjM = computeProjectedForNode(partnerId, 'M');
      const partnerProjF = computeProjectedForNode(partnerId, 'F');
      if (partnerProjM + partnerProjF > 0 && !bestG3Child) {
        bestG3Child = meta.byId[g3TargetId];
      }
      if (
        (g2ProjM === 0 && partnerProjF > 0) ||
        (g2ProjF === 0 && partnerProjM > 0)
      ) {
        isSexImbalancedForG3 = true;
        bestG3Child = meta.byId[g3TargetId];
      }

      const partnerNode = meta.byId[partnerId];
      if (!partnerNode) continue;
      const isSharedPartner = (partnerG2Consumers[partnerId]?.size ?? 0) > 1;
      const g3NeedCap = isSharedPartner
        ? g3TargetIds.reduce((sum, tId) => {
            const tNet = demand.byNode[tId]?.netBirthsToProduce ?? 0;
            if (tNet <= 0) return sum;
            return sum + Math.max(1, Math.ceil(tNet / approxRate));
          }, 0)
        : Infinity;
      const rawWaitM = remPartnerWaitM[partnerId] ?? 0;
      const rawWaitF = remPartnerWaitF[partnerId] ?? 0;
      const partnerWaitM = Math.min(rawWaitM, g3NeedCap);
      const partnerWaitF = Math.min(rawWaitF, g3NeedCap);
      if (isSharedPartner) {
        remPartnerWaitM[partnerId] = Math.max(0, rawWaitM - partnerWaitM);
        remPartnerWaitF[partnerId] = Math.max(0, rawWaitF - partnerWaitF);
      }
      waitingPartnersNeedM += partnerWaitF;
      waitingPartnersNeedF += partnerWaitM;

      if (partnerWaitF > 0) {
        waitingCandidates.push({
          partnerNode,
          partnerSex: 'F',
          waitingCount: partnerWaitF,
          missingG2Sex: 'M',
          g3TargetNode: meta.byId[g3TargetId],
          pairPriority: priorityScore,
        });
      }
      if (partnerWaitM > 0) {
        waitingCandidates.push({
          partnerNode,
          partnerSex: 'M',
          waitingCount: partnerWaitM,
          missingG2Sex: 'F',
          g3TargetNode: meta.byId[g3TargetId],
          pairPriority: priorityScore,
        });
      }
    }

    const deficitM = Math.max(0, waitingPartnersNeedM - g2ProjM);
    const deficitF = Math.max(0, waitingPartnersNeedF - g2ProjF);
    const quantitativeDeficit = deficitM + deficitF;

    const matchingWait = waitingCandidates
      .filter(
        (c) =>
          (c.missingG2Sex === 'M' && deficitM > 0) ||
          (c.missingG2Sex === 'F' && deficitF > 0)
      )
      .sort(
        (a, b) =>
          b.waitingCount - a.waitingCount ||
          b.pairPriority - a.pairPriority ||
          a.partnerNode.name.localeCompare(b.partnerNode.name, 'fr')
      );

    const topWait = matchingWait[0];
    const waitingBlock: Pipeline2aWaitingBlock | undefined = topWait
      ? {
          partnerNode: topWait.partnerNode,
          partnerSex: topWait.partnerSex,
          waitingCount: topWait.waitingCount,
          missingG2Sex: topWait.missingG2Sex,
        }
      : undefined;
    if (topWait?.g3TargetNode) {
      bestG3Child = topWait.g3TargetNode;
    }

    if (!bestG3Child) {
      const g3ChildIds = (meta.childrenByParentId[g2.id] ?? [])
        .filter(
          (c) =>
            c.generation === 3 &&
            ((demand.byNode[c.id]?.netBirthsToProduce ?? 0) > 0 ||
              demand.byNode[c.id]?.isGoalBirth)
        )
        .map((c) => c.id);
      if (g3ChildIds.length > 0) {
        const picked = pickPrimaryTargetId(g3ChildIds, demand);
        if (picked) bestG3Child = meta.byId[picked];
      }
    }

    if (!isTotalShortage && !isSexImbalancedForG3 && quantitativeDeficit <= 0) {
      continue;
    }
    if (g2Demand.netBirthsToProduce <= 0 && quantitativeDeficit <= 0) {
      continue;
    }

    const recipe = g2Demand.chosenRecipe ?? g2.recipes[0];
    if (!recipe) continue;
    const [g1A, g1B] = recipe;
    if (
      meta.byId[g1A]?.generation !== 1 ||
      meta.byId[g1B]?.generation !== 1
    ) {
      continue;
    }

    const bestG3ChildIsGoal = bestG3Child
      ? (demand.byNode[bestG3Child.id]?.isGoalBirth ?? false)
      : false;
    const pairScore =
      (bestG3Child ? 950 : 700) +
      (g2Demand.isGoalBirth ? 150 : 0) +
      g2Demand.unlockedTargets.length * 20 +
      Math.min(300, quantitativeDeficit * 35);

    const neededAttempts = Math.ceil(g2Demand.netBirthsToProduce / approxRate);
    const deficitAttempts =
      quantitativeDeficit > 0 ? Math.ceil(quantitativeDeficit / approxRate) : 0;
    const effectiveNeededAttempts = Math.max(neededAttempts, deficitAttempts);
    const baseCap = g2Demand.isGoalBirth || bestG3ChildIsGoal ? 4 : 3;
    const cycleTargetCap =
      quantitativeDeficit > 0
        ? Math.min(6, Math.max(baseCap, deficitAttempts))
        : baseCap;
    const cycleTarget = Math.min(cycleTargetCap, effectiveNeededAttempts);
    const targetDir1 = Math.ceil(cycleTarget / 2);
    const targetDir2 = Math.floor(cycleTarget / 2);

    const entry: G2PipelineEntry = {
      g2,
      g2Demand,
      bestG3Child,
      bestG3ChildIsGoal,
      recipe,
      pairScore,
      quantitativeDeficit,
      effectiveNeededAttempts,
      cycleTarget,
      targetDir1,
      targetDir2,
      waitingBlock,
    };
    g2Entries.push(entry);
    g2ShortageById[g2.id] = entry;
  }

  g2Entries.sort(
    (a, b) => b.pairScore - a.pairScore || a.g2.id.localeCompare(b.g2.id)
  );

  // Phase 2: Sort pairs involving at least one G1, prioritizing pairs in active need (G1xG3 or G2 in Niveau 2a shortage)
  const g1InvolvingPairs = allCandidatePairs
    .filter((cand) => {
      const genA = meta.byId[cand.pA]?.generation ?? 1;
      const genB = meta.byId[cand.pB]?.generation ?? 1;
      return genA === 1 || genB === 1;
    })
    .sort((a, b) => {
      const aGenA = meta.byId[a.pA]?.generation ?? 1;
      const aGenB = meta.byId[a.pB]?.generation ?? 1;
      const bGenA = meta.byId[b.pA]?.generation ?? 1;
      const bGenB = meta.byId[b.pB]?.generation ?? 1;
      const aInNeed =
        aGenA >= 2 || aGenB >= 2 || Boolean(g2ShortageById[a.primaryTargetId]);
      const bInNeed =
        bGenA >= 2 || bGenB >= 2 || Boolean(g2ShortageById[b.primaryTargetId]);
      if (aInNeed !== bInNeed) return aInNeed ? -1 : 1;
      if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
      return a.pairKey.localeCompare(b.pairKey);
    });

  const getPairQuota = (cand: VirtualCandidatePair): number => {
    const g2Entry = g2ShortageById[cand.primaryTargetId];
    return g2Entry
      ? Math.max(cand.desiredAttempts, g2Entry.effectiveNeededAttempts, 2)
      : Math.max(cand.desiredAttempts, 2);
  };

  // Initialize projected pools from Phase 1 (G2+ x G2+ virtual matching)
  const allocatedByNode: Record<string, Record<Sex, number>> = {};
  const projectedByNode: Record<string, Record<Sex, number>> = {};
  const availableProjected: Record<string, Record<Sex, number>> = {};

  for (const node of meta.nodes) {
    const sc = getStockForNode(stock, node.id);
    const allocM = virtAllocM[node.id] ?? 0;
    const allocF = virtAllocF[node.id] ?? 0;
    const projM = (virtRemM[node.id] ?? 0) + Math.floor((sc.sterile.M + allocM) / 2);
    const projF = (virtRemF[node.id] ?? 0) + Math.floor((sc.sterile.F + allocF) / 2);
    allocatedByNode[node.id] = { M: allocM, F: allocF };
    projectedByNode[node.id] = { M: projM, F: projF };
    availableProjected[node.id] = { M: projM, F: projF };
  }

  const getAllocated = (id: string, sex: Sex): number =>
    allocatedByNode[id]?.[sex] ?? 0;
  const getProjected = (id: string, sex: Sex): number =>
    projectedByNode[id]?.[sex] ?? 0;

  // Per-(g1Id, sex) accumulators
  const makeSexRecord = <T,>(init: () => T): Record<string, Record<Sex, T>> => {
    const rec: Record<string, Record<Sex, T>> = {};
    for (const g1 of g1Nodes) {
      rec[g1.id] = { M: init(), F: init() };
    }
    return rec;
  };

  const waitingSources = makeSexRecord<WaitingSource[]>(() => []);
  const immediateNeed = makeSexRecord<number>(() => 0);
  const l1EngagedDir1: Record<string, number> = {};
  const l1EngagedDir2: Record<string, number> = {};

  // ---------------------------------------------------------------------------
  // Niveau 1 — Déblocage immédiat sur le pool unifié (active = fecond + fertile)
  // Pass A: pour chaque paire par priorité, appariement virtuel + réservation d'attente
  //         respectant targetDir1/targetDir2 (empêche le vol par une paire moins prioritaire)
  // Pass B: appariement virtuel + attente jusqu'au pairQuota
  // ---------------------------------------------------------------------------
  const l1RemM = { ...virtRemM };
  const l1RemF = { ...virtRemF };
  const pairClaimedTotal: Record<string, number> = {};
  const pairClaimedDir1: Record<string, number> = {};
  const pairClaimedDir2: Record<string, number> = {};

  for (const cand of g1InvolvingPairs) {
    pairClaimedDir1[cand.pairKey] = 0;
    pairClaimedDir2[cand.pairKey] = 0;
    pairClaimedTotal[cand.pairKey] = 0;
  }

  const applyVirtualMatchOnL1 = (
    cand: VirtualCandidatePair,
    quotaCap: number,
    dirCaps?: { dir1Cap: number; dir2Cap: number }
  ) => {
    const prevAllocAM = virtAllocM[cand.canonA] ?? 0;
    const prevAllocAF = virtAllocF[cand.canonA] ?? 0;
    const prevAllocBM = virtAllocM[cand.canonB] ?? 0;
    const prevAllocBF = virtAllocF[cand.canonB] ?? 0;

    const { useDir1, useDir2 } = runVirtualMatchForPair(
      cand,
      quotaCap,
      dirCaps,
      { remM: l1RemM, remF: l1RemF }
    );

    if (useDir1 > 0 || useDir2 > 0) {
      pairClaimedDir1[cand.pairKey] = (pairClaimedDir1[cand.pairKey] ?? 0) + useDir1;
      pairClaimedDir2[cand.pairKey] = (pairClaimedDir2[cand.pairKey] ?? 0) + useDir2;
      pairClaimedTotal[cand.pairKey] =
        (pairClaimedTotal[cand.pairKey] ?? 0) + useDir1 + useDir2;

      const updateAfterMatch = (
        id: string,
        sex: Sex,
        prevAlloc: number,
        used: number
      ) => {
        if (used <= 0) return;
        const sc = getStockForNode(stock, id);
        const sterile = sc.sterile[sex];
        const newAlloc = prevAlloc + used;
        const cloneDelta =
          Math.floor((sterile + newAlloc) / 2) - Math.floor((sterile + prevAlloc) / 2);
        allocatedByNode[id][sex] = newAlloc;
        projectedByNode[id][sex] += cloneDelta - used;
        availableProjected[id][sex] = Math.max(
          0,
          availableProjected[id][sex] + cloneDelta - used
        );
      };

      updateAfterMatch(cand.canonA, 'M', prevAllocAM, useDir1);
      updateAfterMatch(cand.canonB, 'F', prevAllocBF, useDir1);
      updateAfterMatch(cand.canonA, 'F', prevAllocAF, useDir2);
      updateAfterMatch(cand.canonB, 'M', prevAllocBM, useDir2);
    }
  };

  const recordWaitingDemand = (
    g1Id: string,
    neededSex: Sex,
    partnerNode: MountNode,
    partnerSex: Sex,
    count: number,
    cand: VirtualCandidatePair
  ) => {
    if (count <= 0) return;
    const pairKey = cand.pairKey;
    const [canonA, canonB] = [cand.canonA, cand.canonB];

    if (partnerSex === 'M') l1RemM[partnerNode.id] -= count;
    else l1RemF[partnerNode.id] -= count;

    availableProjected[partnerNode.id][partnerSex] = Math.max(
      0,
      availableProjected[partnerNode.id][partnerSex] - count
    );

    if (
      (partnerNode.id === canonA && partnerSex === 'M') ||
      (partnerNode.id === canonB && partnerSex === 'F')
    ) {
      l1EngagedDir1[pairKey] = (l1EngagedDir1[pairKey] ?? 0) + count;
      pairClaimedDir1[pairKey] = (pairClaimedDir1[pairKey] ?? 0) + count;
    } else {
      l1EngagedDir2[pairKey] = (l1EngagedDir2[pairKey] ?? 0) + count;
      pairClaimedDir2[pairKey] = (pairClaimedDir2[pairKey] ?? 0) + count;
    }
    pairClaimedTotal[pairKey] = (pairClaimedTotal[pairKey] ?? 0) + count;

    immediateNeed[g1Id][neededSex] += count;
    const genBoost = partnerNode.generation >= 3 ? 600 + partnerNode.generation * 100 : 0;
    const weight = cand.priorityScore + genBoost;

    const existing = waitingSources[g1Id][neededSex].find(
      (s) => s.partnerNode.id === partnerNode.id && s.partnerSex === partnerSex
    );
    if (existing) {
      existing.count += count;
      existing.uncoveredCount += count;
      if (weight > existing.weight) {
        existing.weight = weight;
        existing.pairPriority = cand.priorityScore;
        existing.targetNode = cand.targetNode;
      }
    } else {
      waitingSources[g1Id][neededSex].push({
        partnerNode,
        partnerSex,
        count,
        uncoveredCount: count,
        targetNode: cand.targetNode,
        pairPriority: cand.priorityScore,
        weight,
      });
    }
  };

  const allocateWaitingForPair = (
    cand: VirtualCandidatePair,
    mode: 'passA' | 'passB'
  ) => {
    const nodeA = meta.byId[cand.canonA];
    const nodeB = meta.byId[cand.canonB];
    if (!nodeA || !nodeB) return;

    const isG1A = nodeA.generation === 1;
    const isG1B = nodeB.generation === 1;
    const g2Entry = g2ShortageById[cand.primaryTargetId];
    const pairQuota = getPairQuota(cand);

    const sides: {
      partnerNode: MountNode;
      partnerSex: Sex;
      g1Id: string;
      neededSex: Sex;
      isDir1: boolean;
    }[] = [];

    if (isG1B) {
      sides.push({
        partnerNode: nodeA,
        partnerSex: 'M',
        g1Id: nodeB.id,
        neededSex: 'F',
        isDir1: true,
      });
      sides.push({
        partnerNode: nodeA,
        partnerSex: 'F',
        g1Id: nodeB.id,
        neededSex: 'M',
        isDir1: false,
      });
    }
    if (isG1A && cand.canonA !== cand.canonB) {
      sides.push({
        partnerNode: nodeB,
        partnerSex: 'F',
        g1Id: nodeA.id,
        neededSex: 'M',
        isDir1: true,
      });
      sides.push({
        partnerNode: nodeB,
        partnerSex: 'M',
        g1Id: nodeA.id,
        neededSex: 'F',
        isDir1: false,
      });
    }

    // Sort sides so G2+ partners go first, then higher waiting count, then deterministic id/sex
    sides.sort((a, b) => {
      if (b.partnerNode.generation !== a.partnerNode.generation) {
        return b.partnerNode.generation - a.partnerNode.generation;
      }
      const remA = a.partnerSex === 'M' ? l1RemM[a.partnerNode.id] : l1RemF[a.partnerNode.id];
      const remB = b.partnerSex === 'M' ? l1RemM[b.partnerNode.id] : l1RemF[b.partnerNode.id];
      if (remB !== remA) return remB - remA;
      if (a.partnerNode.id !== b.partnerNode.id) {
        return a.partnerNode.id.localeCompare(b.partnerNode.id);
      }
      return a.partnerSex.localeCompare(b.partnerSex);
    });

    for (const side of sides) {
      const avail =
        side.partnerSex === 'M'
          ? l1RemM[side.partnerNode.id] ?? 0
          : l1RemF[side.partnerNode.id] ?? 0;
      if (avail <= 0) continue;

      const pairRoom = Math.max(0, pairQuota - (pairClaimedTotal[cand.pairKey] ?? 0));
      if (pairRoom <= 0) break;

      let cap = pairRoom;
      if (mode === 'passA') {
        if (isG1A && isG1B && g2Entry) {
          const dirTarget = side.isDir1 ? g2Entry.targetDir1 : g2Entry.targetDir2;
          const dirClaimed = side.isDir1
            ? pairClaimedDir1[cand.pairKey] ?? 0
            : pairClaimedDir2[cand.pairKey] ?? 0;
          cap = Math.min(pairRoom, Math.max(0, dirTarget - dirClaimed));
        } else if (isG1A && isG1B) {
          // Non-shortage G1xG1 wait for Pass B
          cap = 0;
        }
      }

      if (cap <= 0) continue;
      const take = Math.min(avail, cap);
      recordWaitingDemand(
        side.g1Id,
        side.neededSex,
        side.partnerNode,
        side.partnerSex,
        take,
        cand
      );
    }
  };

  const reserveClonedPartnersForPair = (
    cand: VirtualCandidatePair,
    mode: 'passA' | 'passB'
  ) => {
    const nodeA = meta.byId[cand.canonA];
    const nodeB = meta.byId[cand.canonB];
    if (!nodeA || !nodeB) return;
    const isG1A = nodeA.generation === 1;
    const isG1B = nodeB.generation === 1;
    const g2Entry = isG1A && isG1B ? g2ShortageById[cand.primaryTargetId] : undefined;
    if (isG1A && isG1B && !g2Entry) return;

    const dirs: {
      activeNode: MountNode;
      activeSex: Sex;
      projNode: MountNode;
      projSex: Sex;
      isDir1: boolean;
    }[] = [];

    dirs.push({ activeNode: nodeA, activeSex: 'M', projNode: nodeB, projSex: 'F', isDir1: true });
    dirs.push({ activeNode: nodeA, activeSex: 'F', projNode: nodeB, projSex: 'M', isDir1: false });
    if (cand.canonA !== cand.canonB) {
      dirs.push({ activeNode: nodeB, activeSex: 'F', projNode: nodeA, projSex: 'M', isDir1: true });
      dirs.push({ activeNode: nodeB, activeSex: 'M', projNode: nodeA, projSex: 'F', isDir1: false });
    }

    for (const d of dirs) {
      const remActive = d.activeSex === 'M' ? l1RemM[d.activeNode.id] ?? 0 : l1RemF[d.activeNode.id] ?? 0;
      const projPartner = availableProjected[d.projNode.id][d.projSex];
      if (remActive <= 0 || projPartner <= 0) continue;

      const pairQuota =
        mode === 'passA' && g2Entry ? g2Entry.cycleTarget : getPairQuota(cand);
      const pairRoom = Math.max(0, pairQuota - (pairClaimedTotal[cand.pairKey] ?? 0));
      const dirRoom =
        mode === 'passA' && g2Entry
          ? Math.max(
              0,
              (d.isDir1 ? g2Entry.targetDir1 : g2Entry.targetDir2) -
                (d.isDir1 ? pairClaimedDir1[cand.pairKey] ?? 0 : pairClaimedDir2[cand.pairKey] ?? 0)
            )
          : pairRoom;
      const reserve = Math.min(remActive, projPartner, pairRoom, dirRoom);
      if (reserve <= 0) continue;

      if (d.activeSex === 'M') l1RemM[d.activeNode.id] -= reserve;
      else l1RemF[d.activeNode.id] -= reserve;
      availableProjected[d.activeNode.id][d.activeSex] = Math.max(
        0,
        availableProjected[d.activeNode.id][d.activeSex] - reserve
      );
      availableProjected[d.projNode.id][d.projSex] -= reserve;

      if (d.isDir1) {
        l1EngagedDir1[cand.pairKey] = (l1EngagedDir1[cand.pairKey] ?? 0) + reserve;
        pairClaimedDir1[cand.pairKey] = (pairClaimedDir1[cand.pairKey] ?? 0) + reserve;
      } else {
        l1EngagedDir2[cand.pairKey] = (l1EngagedDir2[cand.pairKey] ?? 0) + reserve;
        pairClaimedDir2[cand.pairKey] = (pairClaimedDir2[cand.pairKey] ?? 0) + reserve;
      }
      pairClaimedTotal[cand.pairKey] = (pairClaimedTotal[cand.pairKey] ?? 0) + reserve;
    }
  };

  // Pass A: For each pair in priority order, virtual match + reserve cloned partners + claim waiting mounts within targetDir
  for (const cand of g1InvolvingPairs) {
    const genA = meta.byId[cand.pA]?.generation ?? 1;
    const genB = meta.byId[cand.pB]?.generation ?? 1;
    if (genA === 1 && genB === 1) {
      const g2Entry = g2ShortageById[cand.primaryTargetId];
      if (g2Entry) {
        applyVirtualMatchOnL1(cand, g2Entry.cycleTarget, {
          dir1Cap: g2Entry.targetDir1,
          dir2Cap: g2Entry.targetDir2,
        });
      }
    } else {
      applyVirtualMatchOnL1(cand, getPairQuota(cand));
    }
    reserveClonedPartnersForPair(cand, 'passA');
    allocateWaitingForPair(cand, 'passA');
  }

  // Pass B Virtual Match: match remaining unallocated active mounts up to pairQuota
  for (const cand of g1InvolvingPairs) {
    applyVirtualMatchOnL1(cand, getPairQuota(cand));
    reserveClonedPartnersForPair(cand, 'passB');
  }

  // Pass B: Overflow up to pairQuota for any remaining waiting mounts
  for (const cand of g1InvolvingPairs) {
    allocateWaitingForPair(cand, 'passB');
  }

  for (const g1 of g1Nodes) {
    for (const sex of ['M', 'F'] as Sex[]) {
      const sources = waitingSources[g1.id][sex];
      if (sources.length > 0) {
        sources.sort((a, b) => b.weight - a.weight || b.count - a.count);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Niveau 2a — Prévention de pénurie G2+ (relais symétriques invariants par direction)
  // ---------------------------------------------------------------------------
  const pipeline2aNeed = makeSexRecord<number>(() => 0);
  const pipeline2aSources = makeSexRecord<Pipeline2aSource[]>(() => []);

  for (const entry of g2Entries) {
    const {
      g2,
      bestG3Child,
      recipe,
      pairScore,
      cycleTarget,
      targetDir1,
      targetDir2,
      waitingBlock,
    } = entry;
    const [g1A, g1B] = recipe;
    const [canonA, canonB] = g1A <= g1B ? [g1A, g1B] : [g1B, g1A];
    const pairKey = `${canonA}|${canonB}`;

    let covDir1 = (virtMatchedDir1[pairKey] ?? 0) + (l1EngagedDir1[pairKey] ?? 0);
    let covDir2 = (virtMatchedDir2[pairKey] ?? 0) + (l1EngagedDir2[pairKey] ?? 0);
    let remainingToCover = Math.max(0, cycleTarget - (covDir1 + covDir2));
    if (remainingToCover <= 0) continue;

    // Consume matched capacity from availableProjected strictly within targetDir1 / targetDir2
    const availDir1 = Math.min(availableProjected[canonA].M, availableProjected[canonB].F);
    const availDir2 =
      canonA === canonB ? 0 : Math.min(availableProjected[canonA].F, availableProjected[canonB].M);

    const needCap1 = Math.max(0, targetDir1 - covDir1);
    const needCap2 = Math.max(0, targetDir2 - covDir2);

    const usedCap1 = Math.min(availDir1, needCap1, remainingToCover);
    remainingToCover -= usedCap1;
    const usedCap2 = Math.min(availDir2, needCap2, remainingToCover);
    remainingToCover -= usedCap2;

    if (usedCap1 > 0) {
      availableProjected[canonA].M -= usedCap1;
      availableProjected[canonB].F -= usedCap1;
      covDir1 += usedCap1;
    }
    if (usedCap2 > 0) {
      availableProjected[canonA].F -= usedCap2;
      availableProjected[canonB].M -= usedCap2;
      covDir2 += usedCap2;
    }

    if (remainingToCover <= 0) continue;

    const remAM = availableProjected[canonA].M;
    const remAF = availableProjected[canonA].F;
    const remBM = availableProjected[canonB].M;
    const remBF = availableProjected[canonB].F;

    const candidates: {
      id: string;
      sex: Sex;
      oppId: string;
      oppSex: Sex;
      unmatched: number;
      isDir1: boolean;
    }[] = [
      { id: canonA, sex: 'M', oppId: canonB, oppSex: 'F', unmatched: Math.max(0, remBF - remAM), isDir1: true },
      { id: canonB, sex: 'F', oppId: canonA, oppSex: 'M', unmatched: Math.max(0, remAM - remBF), isDir1: true },
      { id: canonA, sex: 'F', oppId: canonB, oppSex: 'M', unmatched: Math.max(0, remBM - remAF), isDir1: false },
      { id: canonB, sex: 'M', oppId: canonA, oppSex: 'F', unmatched: Math.max(0, remAF - remBM), isDir1: false },
    ];

    candidates.sort((a, b) => {
      if (b.unmatched !== a.unmatched) return b.unmatched - a.unmatched;
      const grossA = demand.byNode[a.id]?.downstreamGrossNeed ?? 0;
      const grossB = demand.byNode[b.id]?.downstreamGrossNeed ?? 0;
      if (grossB !== grossA) return grossB - grossA;
      if (a.id !== b.id) return a.id.localeCompare(b.id);
      return a.sex.localeCompare(b.sex);
    });

    // Passe 1 — Appariement des partenaires déjà projetés (respecte targetDir1 / targetDir2)
    for (const cand of candidates) {
      if (remainingToCover <= 0 || cand.unmatched <= 0) break;
      const dirRoom = Math.max(
        0,
        cand.isDir1 ? targetDir1 - covDir1 : targetDir2 - covDir2
      );
      const take = Math.min(remainingToCover, cand.unmatched, dirRoom);
      if (take <= 0) continue;
      availableProjected[cand.oppId][cand.oppSex] = Math.max(
        0,
        availableProjected[cand.oppId][cand.oppSex] - take
      );
      pipeline2aNeed[cand.id][cand.sex] += take;
      pipeline2aSources[cand.id][cand.sex].push({
        g2Node: g2,
        g3ChildNode: bestG3Child,
        shortfall: take,
        score: pairScore,
        waitingBlock,
      });
      if (cand.isDir1) covDir1 += take;
      else covDir2 += take;
      remainingToCover -= take;
    }

    // Passe 2 — Complément invariant par direction (maintient targetDir1 / targetDir2)
    if (remainingToCover > 0) {
      const def1 = Math.max(0, targetDir1 - covDir1);
      const def2 = Math.max(0, targetDir2 - covDir2);
      const addDir1 = Math.min(remainingToCover, def1);
      const addDir2 = Math.min(remainingToCover - addDir1, def2);

      const allocations: { id: string; sex: Sex; count: number }[] = [
        { id: canonA, sex: 'M', count: addDir1 },
        { id: canonB, sex: 'F', count: addDir1 },
        { id: canonA, sex: 'F', count: addDir2 },
        { id: canonB, sex: 'M', count: addDir2 },
      ];
      for (const alloc of allocations) {
        if (alloc.count <= 0) continue;
        pipeline2aNeed[alloc.id][alloc.sex] += alloc.count;
        pipeline2aSources[alloc.id][alloc.sex].push({
          g2Node: g2,
          g3ChildNode: bestG3Child,
          shortfall: alloc.count,
          score: pairScore,
          waitingBlock,
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Niveau 2b — Extinction post-clonage (allocated > 0 et projected < relayTarget)
  // ---------------------------------------------------------------------------
  const pipeline2bNeed = makeSexRecord<number>(() => 0);
  const pipeline2bSources = makeSexRecord<Pipeline2bSource[]>(() => []);

  const g1PairByKey = new Map(g1InvolvingPairs.map((c) => [c.pairKey, c]));

  for (const g1 of g1Nodes) {
    const dInfo = demand.byNode[g1.id];
    if ((dInfo?.downstreamGrossNeed ?? 0) <= 0) continue;
    const g1Sc = getStockForNode(stock, g1.id);

    for (const sex of ['M', 'F'] as Sex[]) {
      const allocCount = getAllocated(g1.id, sex);
      if (allocCount <= 0) {
        continue;
      }
      const clonesAfterMating = Math.floor((g1Sc.sterile[sex] + allocCount) / 2);
      if (clonesAfterMating > 0) {
        continue;
      }

      const opp: Sex = sex === 'M' ? 'F' : 'M';
      let maxPartnerProjected = 0;
      let bestPartner: MountNode | undefined;
      let bestTarget: MountNode | undefined;
      let bestScore = -Infinity;

      for (const [pairKey, info] of Object.entries(demand.activePairPriorities)) {
        const [p1, p2] = pairKey.split('|');
        const partnerId = p1 === g1.id ? p2 : p2 === g1.id ? p1 : null;
        if (!partnerId) continue;
        const partnerProj = getProjected(partnerId, opp);
        if (partnerProj <= 0) continue;

        const cand = g1PairByKey.get(pairKey);
        const targetCap = cand
          ? g2ShortageById[cand.primaryTargetId]?.cycleTarget ?? getPairQuota(cand)
          : partnerProj;
        const remainingRoom = cand
          ? Math.max(0, targetCap - (pairClaimedTotal[pairKey] ?? 0))
          : partnerProj;
        const effectivePartnerProj = Math.min(partnerProj, remainingRoom);
        if (effectivePartnerProj <= 0) continue;

        maxPartnerProjected = Math.max(maxPartnerProjected, effectivePartnerProj);
        if (info.priorityScore > bestScore) {
          bestScore = info.priorityScore;
          bestPartner = meta.byId[partnerId];
          const primaryTargetId = pickPrimaryTargetId(info.targetIds, demand);
          bestTarget = primaryTargetId ? meta.byId[primaryTargetId] : undefined;
        }
      }

      if (maxPartnerProjected > 0 && bestPartner) {
        const relayTarget = Math.min(2, maxPartnerProjected);
        const alreadyCovered =
          getProjected(g1.id, sex) +
          immediateNeed[g1.id][sex] +
          pipeline2aNeed[g1.id][sex];
        const extra = Math.max(0, relayTarget - alreadyCovered);
        if (extra > 0) {
          pipeline2bNeed[g1.id][sex] = extra;
          pipeline2bSources[g1.id][sex].push({
            partnerNode: bestPartner,
            targetNode: bestTarget,
            maxPartnerProjected,
            score: 650 + bestScore * 0.25,
          });
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Niveau 3 — Besoin théorique restant (longterm) & assemblage transparent
  // ---------------------------------------------------------------------------
  interface DraftCapture {
    nodeId: string;
    sex: Sex;
    urgency: CaptureUrgency;
    immediateCount: number;
    urgentCount: number;
    relayCount: number;
    recommendedCount: number;
    priorityScore: number;
    impactLabel: string;
    reason: string;
  }

  const drafts: DraftCapture[] = [];

  for (const g1 of g1Nodes) {
    const dInfo = demand.byNode[g1.id];

    for (const sex of ['M', 'F'] as Sex[]) {
      const imm = immediateNeed[g1.id][sex];
      const p2a = pipeline2aNeed[g1.id][sex];
      const p2b = pipeline2bNeed[g1.id][sex];
      const pipe = p2a + p2b;
      const longterm = Math.max(
        0,
        (dInfo?.idealUsefulSex[sex] ?? 0) - getProjected(g1.id, sex)
      );

      if (imm === 0 && pipe === 0 && longterm === 0) continue;

      const urgency: CaptureUrgency =
        imm > 0 ? 'immediate' : pipe > 0 ? 'pipeline' : 'longterm';
      const immediateCount = urgency === 'longterm' ? 0 : imm + pipe;
      const recommendedCount = Math.max(longterm, immediateCount);

      let priorityScore = 0;
      let impactLabel = isEn ? 'Long-term G2+ branches' : 'Branches G2+ à terme';
      let reason = isEn
        ? 'Feeds long-term G2+ branches'
        : 'Alimente les branches G2+ à terme';

      if (urgency === 'immediate') {
        const sources = waitingSources[g1.id][sex];
        const uncovered = sources.filter((s) => s.uncoveredCount > 0);
        const activeSources = uncovered.length > 0 ? uncovered : sources;
        const top = activeSources[0];
        const totalWaiting = activeSources.reduce(
          (acc, s) => acc + s.uncoveredCount,
          0
        );

        priorityScore = (top?.weight ?? 500) + immediateCount * 25 + pipe * 10;
        if (top?.targetNode) {
          impactLabel = isEn
            ? `Unlocks G${top.targetNode.generation} ${nameOf(top.targetNode)}`
            : `Débloque G${top.targetNode.generation} ${top.targetNode.name}`;
        } else if (top) {
          impactLabel = isEn
            ? `Unlocks G${top.partnerNode.generation} ${nameOf(top.partnerNode)}`
            : `Débloque G${top.partnerNode.generation} ${top.partnerNode.name}`;
        }

        const immBase = isEn
          ? top && activeSources.length === 1
            ? `Unlocks ${top.uncoveredCount} G${top.partnerNode.generation} ${nameOf(top.partnerNode)} ${sexSymbol(top.partnerSex)}`
            : top
            ? `Unlocks ${totalWaiting} mounts (incl. ${top.uncoveredCount} G${top.partnerNode.generation} ${nameOf(top.partnerNode)} ${sexSymbol(top.partnerSex)})`
            : `Unlocks ${imm} mount${imm > 1 ? 's' : ''}`
          : top && activeSources.length === 1
          ? `Débloque ${top.uncoveredCount} G${top.partnerNode.generation} ${top.partnerNode.name} ${sexSymbol(top.partnerSex)}`
          : top
          ? `Débloque ${totalWaiting} montures (dont ${top.uncoveredCount} G${top.partnerNode.generation} ${top.partnerNode.name} ${sexSymbol(top.partnerSex)})`
          : `Débloque ${imm} monture${imm > 1 ? 's' : ''}`;

        if (pipe > 0) {
          const s2a = [...pipeline2aSources[g1.id][sex]].sort(
            (a, b) => b.score - a.score
          );
          const s2b = [...pipeline2bSources[g1.id][sex]].sort(
            (a, b) => b.score - a.score
          );
          let pipeLabel: string;
          if (p2a > 0 && s2a.length > 0) {
            const uniqueG2Names = Array.from(
              new Set(s2a.map((s) => nameOf(s.g2Node)))
            );
            if (uniqueG2Names.length === 1 && p2b === 0) {
              pipeLabel = isEn
                ? `${pipe} G2 ${uniqueG2Names[0]} relay`
                : `${pipe} relais G2 ${uniqueG2Names[0]}`;
            } else {
              pipeLabel = isEn
                ? `${pipe} G2 relay (incl. ${nameOf(s2a[0].g2Node)})`
                : `${pipe} relais G2 (dont ${s2a[0].g2Node.name})`;
            }
          } else if (p2b > 0 && s2b.length > 0) {
            pipeLabel = s2b[0].targetNode
              ? isEn
                ? `${pipe} G${s2b[0].targetNode.generation} ${nameOf(s2b[0].targetNode)} relay`
                : `${pipe} relais G${s2b[0].targetNode.generation} ${s2b[0].targetNode.name}`
              : isEn
              ? `${pipe} post-cloning relay`
              : `${pipe} relais post-clonage`;
          } else {
            pipeLabel = isEn ? `${pipe} G2+ relay` : `${pipe} relais G2+`;
          }
          reason = `${immBase} + ${pipeLabel}`;
        } else {
          reason = isEn ? `${immBase} waiting` : `${immBase} en attente`;
        }
      } else if (urgency === 'pipeline') {
        const s2a = [...pipeline2aSources[g1.id][sex]].sort(
          (a, b) => b.score - a.score
        );
        const s2b = [...pipeline2bSources[g1.id][sex]].sort(
          (a, b) => b.score - a.score
        );

        if (s2a.length > 0 && (s2b.length === 0 || s2a[0].score >= s2b[0].score)) {
          const top2a = s2a[0];
          priorityScore = top2a.score + immediateCount * 30;
          if (top2a.waitingBlock) {
            const wb = top2a.waitingBlock;
            impactLabel = top2a.g3ChildNode
              ? isEn
                ? `G2 ${nameOf(top2a.g2Node)} → G3 relay`
                : `Relais G2 ${top2a.g2Node.name} → G3`
              : isEn
              ? `G2 ${nameOf(top2a.g2Node)} relay`
              : `Relais G2 ${top2a.g2Node.name}`;
            reason = isEn
              ? `Unlocks ${wb.waitingCount} G${wb.partnerNode.generation} ${nameOf(wb.partnerNode)} ${sexSymbol(wb.partnerSex)} — missing G2 ${nameOf(top2a.g2Node)} ${sexSymbol(wb.missingG2Sex)}`
              : `Débloque ${wb.waitingCount} G${wb.partnerNode.generation} ${wb.partnerNode.name} ${sexSymbol(wb.partnerSex)} — manque G2 ${top2a.g2Node.name} ${sexSymbol(wb.missingG2Sex)}`;
          } else if (top2a.g3ChildNode) {
            const g3Node = top2a.g3ChildNode;
            const isG3Goal = demand.byNode[g3Node.id]?.isGoalBirth ?? false;
            impactLabel = isEn
              ? `G2 ${nameOf(top2a.g2Node)} → G3 relay`
              : `Relais G2 ${top2a.g2Node.name} → G3`;
            if (isG3Goal) {
              reason = isEn
                ? `Prevents G2 ${nameOf(top2a.g2Node)} shortage (G3 achievement)`
                : `Évite une pénurie de G2 ${top2a.g2Node.name} (succès G3)`;
            } else {
              const downstreamGens = [
                ...(demand.byNode[g3Node.id]?.unlockedTargets ?? []),
                ...(demand.byNode[top2a.g2Node.id]?.unlockedTargets ?? []),
              ]
                .map((id) => meta.byId[id]?.generation ?? 99)
                .filter((g) => g >= 4);
              const minGen =
                downstreamGens.length > 0 ? Math.min(...downstreamGens) : 4;
              reason = isEn
                ? `Prevents G2 ${nameOf(top2a.g2Node)} shortage (G3 → G${minGen}+ pivot)`
                : `Évite une pénurie de G2 ${top2a.g2Node.name} (pivot G3 → G${minGen}+)`;
            }
          } else {
            impactLabel = isEn
              ? `G2 ${nameOf(top2a.g2Node)} relay`
              : `Relais G2 ${top2a.g2Node.name}`;
            reason = isEn
              ? `Prevents G2 ${nameOf(top2a.g2Node)} shortage`
              : `Évite une pénurie de G2 ${top2a.g2Node.name}`;
          }
        } else if (s2b.length > 0) {
          const top2b = s2b[0];
          priorityScore = top2b.score + immediateCount * 25;
          impactLabel = top2b.targetNode
            ? isEn
              ? `G${top2b.targetNode.generation} ${nameOf(top2b.targetNode)} relay`
              : `Relais G${top2b.targetNode.generation} ${top2b.targetNode.name}`
            : isEn
            ? `Relay with G${top2b.partnerNode.generation} ${nameOf(top2b.partnerNode)}`
            : `Relais avec G${top2b.partnerNode.generation} ${top2b.partnerNode.name}`;
          reason = isEn
            ? 'Stock depleted after cloning'
            : 'Stock épuisé après clonage';
        }
      } else {
        priorityScore =
          (dInfo?.unlockedTargets.length ?? 0) * 20 +
          longterm * 10 +
          (dInfo?.downstreamGrossNeed ?? 0) * 5;
      }

      drafts.push({
        nodeId: g1.id,
        sex,
        urgency,
        immediateCount,
        urgentCount: imm,
        relayCount: pipe,
        recommendedCount,
        priorityScore: Math.round(priorityScore),
        impactLabel,
        reason,
      });
    }
  }

  const totalTheoretical = drafts.reduce(
    (acc, d) => acc + d.recommendedCount,
    0
  );

  return drafts
    .map((d) => ({
      ...d,
      proportionPercent:
        totalTheoretical > 0
          ? Math.round((d.recommendedCount / totalTheoretical) * 100)
          : 0,
    }))
    .sort((a, b) => {
      if (URGENCY_RANK[b.urgency] !== URGENCY_RANK[a.urgency]) {
        return URGENCY_RANK[b.urgency] - URGENCY_RANK[a.urgency];
      }
      if (b.priorityScore !== a.priorityScore) {
        return b.priorityScore - a.priorityScore;
      }
      return b.recommendedCount - a.recommendedCount;
    });
}
