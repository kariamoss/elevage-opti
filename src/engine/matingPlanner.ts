import { SPECIES_REGISTRY } from '../data';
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
}

export interface ReoptimizeRemainingResult {
  lines: MatingLine[];
  diffSummary: MatingReoptDiffSummary;
  closedActedLine: boolean;
}

interface InternalBuildPlanOptions {
  skipAllocationKeys?: Set<string>;
  alreadyPlannedAttemptsByTarget?: Record<string, number>;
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
  const demand = analyzeSpeciesDemand(species, stock, achievements, settings, policy);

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

  const approxRate = Math.max(
    0.3,
    computeTargetGenRate(
      settings.parentLevel,
      settings.parentLevel,
      false,
      policy.almanaxBonusActive
    ) / 100
  );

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
    const useOptiForTarget = targetNode.generation >= policy.optimakinaMinGen;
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

    // If neither pA nor pB is contested by another higher-priority unallocated pair, we can use up to desiredAttempts + small buffer
    const capAttempts = Math.min(totalAvailable, Math.max(desiredAttempts, 2));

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

      const makina = evaluateMakinaRecommendation({
        targetGen: targetNode.generation,
        isOddMonocolorJump: targetNode.generation % 2 === 1 && targetNode.generation >= 3,
        isMissingAchievement: dInfo?.isGoalBirth ?? false,
        plannedAttemptsForTarget: attemptsByTarget[alloc.targetId] ?? alloc.count,
        parentLevel: settings.parentLevel,
        policy,
        criticalMissingSexOnTarget: criticalSex,
      });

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

  const captureSuggestions = buildCaptureSuggestions({
    species,
    stock,
    demand,
    remM,
    remF,
    approxRate,
  });

  // Compute Resting Mounts (leftover fecond mounts that did not mate this wave)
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
        })
      );
    }
  }

  return {
    demand,
    lines,
    restingMounts,
    captureSuggestions,
  };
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
      const grossDown = nodeDemand?.downstreamGrossNeed ?? 0;
      const isGoalNow = nodeDemand?.isGoalBirth ?? false;

      const shouldCloseAchieved =
        wasMissingAchievement && nowAchieved && netNeed === 0;
      const shouldCloseObsolete = !isGoalNow && grossDown === 0 && netNeed === 0;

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
    }
  );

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
  remM: Record<string, number>;
  remF: Record<string, number>;
  approxRate: number;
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
  } = params;
  const meta = SPECIES_REGISTRY[species];
  const dInfo = demand.byNode[node.id];

  if (node.generation === 10 || (dInfo?.downstreamGrossNeed ?? 0) === 0) {
    return {
      nodeId: node.id,
      sex,
      count,
      reason: 'Branche terminée (aucun croisement supérieur restant à débloquer).',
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
      reason:
        sex === 'M'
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
      reason:
        'Quota d’essais déjà atteint ce tour pour ses croisements prioritaires.',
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

  const partnerTitle = `G${top.partnerNode.generation} ${top.partnerNode.name} ${sexSymbol(neededSex)}`;
  let reason: string;
  if (
    top.partnerNode.generation === 1 &&
    top.freeFecond === 0 &&
    top.engagedFecond === 0 &&
    top.fertileCount === 0 &&
    top.sterileCount === 0
  ) {
    reason = `Attend ${partnerTitle} → à capturer`;
  } else if (
    top.partnerNode.generation === 1 &&
    top.freeFecond === 0 &&
    top.engagedFecond === 0 &&
    top.fertileCount === 0 &&
    top.sterileCount === 1 &&
    top.oppSterileCount === 0
  ) {
    reason = `Attend ${partnerTitle} — 0 fécond · 0 en enclos · 1 stérile → à capturer`;
  } else if (top.engagedFecond > 0 && top.freeFecond === 0) {
    reason = `Attend ${partnerTitle} — 0 fécond libre (${top.engagedFecond} engagé${top.engagedFecond > 1 ? 's' : ''}) · ${top.fertileCount} en enclos · ${formatSterileCount(top.sterileCount)}`;
  } else {
    reason = `Attend ${partnerTitle} — ${formatFecondCount(top.freeFecond)} · ${top.fertileCount} en enclos · ${formatSterileCount(top.sterileCount)}`;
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
  remM,
  remF,
  approxRate,
}: CapturePlanInput): CaptureSuggestion[] {
  const meta = SPECIES_REGISTRY[species];
  const g1Nodes = meta.nodes.filter((n) => n.generation === 1);

  const getRem = (id: string, sex: Sex): number =>
    sex === 'M' ? remM[id] ?? 0 : remF[id] ?? 0;

  const allocatedByNode: Record<string, Record<Sex, number>> = {};
  const projectedByNode: Record<string, Record<Sex, number>> = {};

  for (const node of meta.nodes) {
    const sc = getStockForNode(stock, node.id);
    const allocM = sc.fecond.M - getRem(node.id, 'M');
    const allocF = sc.fecond.F - getRem(node.id, 'F');
    allocatedByNode[node.id] = { M: allocM, F: allocF };
    projectedByNode[node.id] = {
      M: getRem(node.id, 'M') + sc.fertile.M + Math.floor((sc.sterile.M + allocM) / 2),
      F: getRem(node.id, 'F') + sc.fertile.F + Math.floor((sc.sterile.F + allocF) / 2),
    };
  }

  const getAllocated = (id: string, sex: Sex): number =>
    allocatedByNode[id]?.[sex] ?? 0;
  const getProjected = (id: string, sex: Sex): number =>
    projectedByNode[id]?.[sex] ?? 0;

  // Mutable projected pool to prevent double counting between Niveau 1 and Niveau 2a
  const availableProjected: Record<string, Record<Sex, number>> = {};
  for (const node of meta.nodes) {
    availableProjected[node.id] = {
      M: projectedByNode[node.id].M,
      F: projectedByNode[node.id].F,
    };
  }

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
  const l1EngagedPairs: Record<string, number> = {};

  // ---------------------------------------------------------------------------
  // Niveau 1 — Déblocage immédiat (waiting mounts rem[P, s] > 0)
  // ---------------------------------------------------------------------------
  for (const node of meta.nodes) {
    for (const sex of ['M', 'F'] as Sex[]) {
      const waitingCount = getRem(node.id, sex);
      if (waitingCount <= 0) continue;

      let bestG1Id: string | null = null;
      let bestPriority = -Infinity;
      let bestTargetIds: string[] = [];

      for (const [pairKey, info] of Object.entries(demand.activePairPriorities)) {
        const [p1, p2] = pairKey.split('|');
        const partnerId = p1 === node.id ? p2 : p2 === node.id ? p1 : null;
        if (!partnerId) continue;
        const partnerNode = meta.byId[partnerId];
        if (!partnerNode || partnerNode.generation !== 1) continue;

        if (info.priorityScore > bestPriority) {
          bestPriority = info.priorityScore;
          bestG1Id = partnerId;
          bestTargetIds = info.targetIds;
        }
      }

      if (!bestG1Id) continue;
      const neededSex: Sex = sex === 'M' ? 'F' : 'M';
      const primaryTargetId = pickPrimaryTargetId(bestTargetIds, demand);
      const targetNode = primaryTargetId ? meta.byId[primaryTargetId] : undefined;
      const genBoost = node.generation >= 3 ? 600 + node.generation * 100 : 0;

      waitingSources[bestG1Id][neededSex].push({
        partnerNode: node,
        partnerSex: sex,
        count: waitingCount,
        uncoveredCount: waitingCount,
        targetNode,
        pairPriority: bestPriority,
        weight: bestPriority + genBoost,
      });
    }
  }

  for (const g1 of g1Nodes) {
    const sc = getStockForNode(stock, g1.id);
    for (const sex of ['M', 'F'] as Sex[]) {
      const sources = waitingSources[g1.id][sex];
      if (sources.length === 0) continue;

      sources.sort((a, b) => b.weight - a.weight || b.count - a.count);
      const rawTotal = sources.reduce((acc, s) => acc + s.count, 0);
      const inPipeline = sc.fertile[sex];
      immediateNeed[g1.id][sex] = Math.max(0, rawTotal - inPipeline);

      // Consume inPipeline from highest-priority sources first and deduct engaged mounts from availableProjected
      let remainingPipeline = inPipeline;
      for (const src of sources) {
        const covered = Math.min(src.count, remainingPipeline);
        src.uncoveredCount = src.count - covered;
        remainingPipeline -= covered;

        // Waiting partner mounts (paired with inPipeline or urgent capture) + covered inPipeline are engaged in Niveau 1
        availableProjected[src.partnerNode.id][src.partnerSex] = Math.max(
          0,
          availableProjected[src.partnerNode.id][src.partnerSex] - src.count
        );
        availableProjected[g1.id][sex] = Math.max(
          0,
          availableProjected[g1.id][sex] - covered
        );
        const pairKey = [g1.id, src.partnerNode.id].sort().join('|');
        l1EngagedPairs[pairKey] = (l1EngagedPairs[pairKey] ?? 0) + src.count;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Niveau 2a — Prévention de pénurie G2+ (G2 actifs sans stock projeté ou bloqués pour G3)
  // ---------------------------------------------------------------------------
  const pipeline2aNeed = makeSexRecord<number>(() => 0);
  const pipeline2aSources = makeSexRecord<Pipeline2aSource[]>(() => []);

  interface G2PipelineEntry {
    g2: MountNode;
    g2Demand: NonNullable<DemandAnalysis['byNode'][string]>;
    bestG3Child: MountNode | undefined;
    bestG3ChildIsGoal: boolean;
    recipe: [string, string];
    pairScore: number;
    quantitativeDeficit: number;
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

  for (const g2 of meta.nodes) {
    if (g2.generation !== 2) continue;
    const g2Demand = demand.byNode[g2.id];
    if (
      !g2Demand ||
      (g2Demand.netBirthsToProduce <= 0 && g2Demand.downstreamGrossNeed <= 0)
    ) {
      continue;
    }

    const g2ProjM = getProjected(g2.id, 'M');
    const g2ProjF = getProjected(g2.id, 'F');
    const isTotalShortage = g2ProjM + g2ProjF === 0;

    let bestG3Child: MountNode | undefined;
    let isSexImbalancedForG3 = false;
    let waitingPartnersNeedM = 0;
    let waitingPartnersNeedF = 0;
    const waitingCandidates: WaitingBlockCandidate[] = [];

    for (const [pairKey, info] of Object.entries(demand.activePairPriorities)) {
      const [p1, p2] = pairKey.split('|');
      const partnerId = p1 === g2.id ? p2 : p2 === g2.id ? p1 : null;
      if (!partnerId) continue;
      const g3TargetId = info.targetIds.find(
        (tId) => meta.byId[tId]?.generation === 3
      );
      if (!g3TargetId) continue;

      const partnerProjM = getProjected(partnerId, 'M');
      const partnerProjF = getProjected(partnerId, 'F');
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
      const partnerWaitM = getRem(partnerId, 'M');
      const partnerWaitF = getRem(partnerId, 'F');
      waitingPartnersNeedM += partnerWaitF;
      waitingPartnersNeedF += partnerWaitM;

      if (partnerWaitF > 0) {
        waitingCandidates.push({
          partnerNode,
          partnerSex: 'F',
          waitingCount: partnerWaitF,
          missingG2Sex: 'M',
          g3TargetNode: meta.byId[g3TargetId],
          pairPriority: info.priorityScore,
        });
      }
      if (partnerWaitM > 0) {
        waitingCandidates.push({
          partnerNode,
          partnerSex: 'M',
          waitingCount: partnerWaitM,
          missingG2Sex: 'F',
          g3TargetNode: meta.byId[g3TargetId],
          pairPriority: info.priorityScore,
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

    g2Entries.push({
      g2,
      g2Demand,
      bestG3Child,
      bestG3ChildIsGoal,
      recipe,
      pairScore,
      quantitativeDeficit,
      waitingBlock,
    });
  }

  g2Entries.sort(
    (a, b) => b.pairScore - a.pairScore || a.g2.id.localeCompare(b.g2.id)
  );

  for (const entry of g2Entries) {
    const {
      g2,
      g2Demand,
      bestG3Child,
      bestG3ChildIsGoal,
      recipe,
      pairScore,
      quantitativeDeficit,
      waitingBlock,
    } = entry;
    const [g1A, g1B] = recipe;

    const availAM = availableProjected[g1A].M;
    const availAF = availableProjected[g1A].F;
    const availBM = availableProjected[g1B].M;
    const availBF = availableProjected[g1B].F;

    const usedDir1 = Math.min(availAM, availBF);
    const usedDir2 = g1A === g1B ? 0 : Math.min(availAF, availBM);
    const capacity = usedDir1 + usedDir2;

    const pairKey = [g1A, g1B].sort().join('|');
    const neededAttempts = Math.ceil(g2Demand.netBirthsToProduce / approxRate);
    const deficitAttempts =
      quantitativeDeficit > 0 ? Math.ceil(quantitativeDeficit / approxRate) : 0;
    const effectiveNeededAttempts = Math.max(neededAttempts, deficitAttempts);
    const l1Engaged = l1EngagedPairs[pairKey] ?? 0;
    const remainingAttempts = Math.max(0, effectiveNeededAttempts - l1Engaged);

    // Deduct capacity consumed by this G2 from availableProjected
    let toConsume = Math.min(remainingAttempts, capacity);
    const consumeDir1 = Math.min(usedDir1, toConsume);
    toConsume -= consumeDir1;
    const consumeDir2 = Math.min(usedDir2, toConsume);
    availableProjected[g1A].M = Math.max(0, availableProjected[g1A].M - consumeDir1);
    availableProjected[g1B].F = Math.max(0, availableProjected[g1B].F - consumeDir1);
    availableProjected[g1A].F = Math.max(0, availableProjected[g1A].F - consumeDir2);
    availableProjected[g1B].M = Math.max(0, availableProjected[g1B].M - consumeDir2);

    const baseCap = g2Demand.isGoalBirth || bestG3ChildIsGoal ? 4 : 3;
    const cycleTargetCap =
      quantitativeDeficit > 0
        ? Math.min(6, Math.max(baseCap, deficitAttempts))
        : baseCap;
    const cycleTarget = Math.min(cycleTargetCap, effectiveNeededAttempts);
    let remaining = Math.max(0, cycleTarget - l1Engaged - capacity);
    if (remaining <= 0) continue;

    const remAM = availableProjected[g1A].M;
    const remAF = availableProjected[g1A].F;
    const remBM = availableProjected[g1B].M;
    const remBF = availableProjected[g1B].F;

    const candidates: {
      id: string;
      sex: Sex;
      oppId: string;
      oppSex: Sex;
      unmatched: number;
    }[] = [
      { id: g1A, sex: 'M', oppId: g1B, oppSex: 'F', unmatched: Math.max(0, remBF - remAM) },
      { id: g1B, sex: 'F', oppId: g1A, oppSex: 'M', unmatched: Math.max(0, remAM - remBF) },
      { id: g1A, sex: 'F', oppId: g1B, oppSex: 'M', unmatched: Math.max(0, remBM - remAF) },
      { id: g1B, sex: 'M', oppId: g1A, oppSex: 'F', unmatched: Math.max(0, remAF - remBM) },
    ];

    candidates.sort((a, b) => {
      if (b.unmatched !== a.unmatched) return b.unmatched - a.unmatched;
      const grossA = demand.byNode[a.id]?.downstreamGrossNeed ?? 0;
      const grossB = demand.byNode[b.id]?.downstreamGrossNeed ?? 0;
      if (grossB !== grossA) return grossB - grossA;
      if (a.id !== b.id) return a.id.localeCompare(b.id);
      return a.sex.localeCompare(b.sex);
    });

    // Passe 1 — Appariement des partenaires déjà projetés
    for (const cand of candidates) {
      if (remaining <= 0 || cand.unmatched <= 0) break;
      const take = Math.min(remaining, cand.unmatched);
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
      remaining -= take;
    }

    // Passe 2 — Complément équilibré invariant si remaining > 0 après la Passe 1
    if (remaining > 0) {
      const [canonA, canonB] = g1A <= g1B ? [g1A, g1B] : [g1B, g1A];
      const dir1Count = Math.ceil(remaining / 2);
      const dir2Count = Math.floor(remaining / 2);
      const allocations: { id: string; sex: Sex; count: number }[] = [
        { id: canonA, sex: 'M', count: dir1Count },
        { id: canonB, sex: 'F', count: dir1Count },
        { id: canonA, sex: 'F', count: dir2Count },
        { id: canonB, sex: 'M', count: dir2Count },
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
  // Niveau 2b — Extinction post-clonage (allocated > 0 mais projected === 0)
  // ---------------------------------------------------------------------------
  const pipeline2bNeed = makeSexRecord<number>(() => 0);
  const pipeline2bSources = makeSexRecord<Pipeline2bSource[]>(() => []);

  for (const g1 of g1Nodes) {
    const dInfo = demand.byNode[g1.id];
    if ((dInfo?.downstreamGrossNeed ?? 0) <= 0) continue;

    for (const sex of ['M', 'F'] as Sex[]) {
      if (getAllocated(g1.id, sex) <= 0 || getProjected(g1.id, sex) !== 0) {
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

        maxPartnerProjected = Math.max(maxPartnerProjected, partnerProj);
        if (info.priorityScore > bestScore) {
          bestScore = info.priorityScore;
          bestPartner = meta.byId[partnerId];
          const primaryTargetId = pickPrimaryTargetId(info.targetIds, demand);
          bestTarget = primaryTargetId ? meta.byId[primaryTargetId] : undefined;
        }
      }

      if (maxPartnerProjected > 0 && bestPartner) {
        const relayTarget = Math.min(2, maxPartnerProjected);
        const alreadyPlanned =
          immediateNeed[g1.id][sex] + pipeline2aNeed[g1.id][sex];
        const extra = Math.max(0, relayTarget - alreadyPlanned);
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
  // Niveau 3 — Besoin théorique restant (longterm) & assemblage
  // ---------------------------------------------------------------------------
  interface DraftCapture {
    nodeId: string;
    sex: Sex;
    urgency: CaptureUrgency;
    immediateCount: number;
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
      const immediateCount =
        urgency === 'longterm' ? 0 : Math.min(6, imm + pipe);
      const recommendedCount = Math.max(longterm, immediateCount);

      let priorityScore = 0;
      let impactLabel = 'Branches G2+ à terme';
      let reason = 'Alimente les branches G2+ à terme';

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
          impactLabel = `Débloque G${top.targetNode.generation} ${top.targetNode.name}`;
        } else if (top) {
          impactLabel = `Débloque G${top.partnerNode.generation} ${top.partnerNode.name}`;
        }

        if (top && activeSources.length === 1) {
          reason = `Débloque ${top.uncoveredCount} G${top.partnerNode.generation} ${top.partnerNode.name} ${sexSymbol(top.partnerSex)} en attente`;
        } else if (top) {
          reason = `Débloque ${totalWaiting} montures (dont ${top.uncoveredCount} G${top.partnerNode.generation} ${top.partnerNode.name} ${sexSymbol(top.partnerSex)}) en attente`;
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
              ? `Relais G2 ${top2a.g2Node.name} → G3`
              : `Relais G2 ${top2a.g2Node.name}`;
            reason = `Débloque ${wb.waitingCount} G${wb.partnerNode.generation} ${wb.partnerNode.name} ${sexSymbol(wb.partnerSex)} — manque G2 ${top2a.g2Node.name} ${sexSymbol(wb.missingG2Sex)}`;
          } else if (top2a.g3ChildNode) {
            const g3Node = top2a.g3ChildNode;
            const isG3Goal = demand.byNode[g3Node.id]?.isGoalBirth ?? false;
            impactLabel = `Relais G2 ${top2a.g2Node.name} → G3`;
            if (isG3Goal) {
              reason = `Évite une pénurie de G2 ${top2a.g2Node.name} (succès G3)`;
            } else {
              const downstreamGens = [
                ...(demand.byNode[g3Node.id]?.unlockedTargets ?? []),
                ...(demand.byNode[top2a.g2Node.id]?.unlockedTargets ?? []),
              ]
                .map((id) => meta.byId[id]?.generation ?? 99)
                .filter((g) => g >= 4);
              const minGen =
                downstreamGens.length > 0 ? Math.min(...downstreamGens) : 4;
              reason = `Évite une pénurie de G2 ${top2a.g2Node.name} (pivot G3 → G${minGen}+)`;
            }
          } else {
            impactLabel = `Relais G2 ${top2a.g2Node.name}`;
            reason = `Évite une pénurie de G2 ${top2a.g2Node.name}`;
          }
        } else if (s2b.length > 0) {
          const top2b = s2b[0];
          priorityScore = top2b.score + immediateCount * 25;
          impactLabel = top2b.targetNode
            ? `Relais G${top2b.targetNode.generation} ${top2b.targetNode.name}`
            : `Relais avec G${top2b.partnerNode.generation} ${top2b.partnerNode.name}`;
          reason = 'Stock épuisé après clonage';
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
