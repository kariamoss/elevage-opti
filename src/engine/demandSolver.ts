import { SPECIES_REGISTRY } from '../data';
import {
  MakinaPolicy,
  SexCounts,
  SpeciesAchievements,
  SpeciesId,
  SpeciesSettings,
  SpeciesStock,
  StockCounts,
} from '../types/breeding';
import { computeTargetGenRate } from './probabilities';

export interface NodeDemandInfo {
  nodeId: string;
  isGoalBirth: boolean;
  downstreamGrossNeed: number; // How many of this mount are needed as parents for higher gens
  hasActiveChildInAnyRecipe: boolean; // True if G<10 and any direct child (any recipe, any higher gen) still has netBirthsToProduce > 0
  isUsefulDownstream: boolean; // downstreamGrossNeed > 0 || hasActiveChildInAnyRecipe
  isUsefulForAnyMissingAchievement: boolean; // True if useful when ignoring temporary focus filters (targetGeneration / targetNodeId)
  netBirthsToProduce: number;  // How many new births of this mount we still need
  chosenRecipe: [string, string] | null;
  rankedRecipes: [string, string][];
  unlockedTargets: string[];   // Missing achievement IDs downstream of this node
  idealUsefulSex: SexCounts;   // Target active+cloned count per sex to keep (0 if terminal/unused!)
}

export interface DemandAnalysis {
  byNode: Record<string, NodeDemandInfo>;
  activeGoalIds: string[];
  activePairPriorities: Record<string, { targetIds: string[]; priorityScore: number }>; // key: sorted "pA|pB"
}

const EMPTY_COUNTS: StockCounts = {
  fecond: { M: 0, F: 0 },
  fertile: { M: 0, F: 0 },
  sterile: { M: 0, F: 0 },
};

export function getStockForNode(stock: SpeciesStock, nodeId: string): StockCounts {
  return stock[nodeId] ?? EMPTY_COUNTS;
}

export function getActiveTotal(sc: StockCounts): number {
  return sc.fecond.M + sc.fecond.F + sc.fertile.M + sc.fertile.F;
}

export function getEffectiveOwned(sc: StockCounts): number {
  // Active mounts count 1, sterile mounts count 0.5 (via 2-into-1 cloning)
  return getActiveTotal(sc) + Math.floor((sc.sterile.M + sc.sterile.F) / 2);
}

export function computeStockScarcityAdjustment(owned: number): number {
  if (owned <= 0) return 180;
  if (owned === 1) return 100;
  if (owned === 2) return 40;
  if (owned === 3) return 0;
  return -Math.min(360, (owned - 3) * 45);
}

/**
 * Returns direct children of `parentId` (across all recipes and generation jumps)
 * that currently need to be bred (`netBirthsToProduce > 0`), preferring children
 * whose chosen recipe uses `parentId` and prioritizing missing birth achievements,
 * then highest `netBirthsToProduce`.
 */
export function getDirectDependentChildren(
  species: SpeciesId,
  parentId: string,
  demand: DemandAnalysis,
  births?: Record<string, boolean>
) {
  const meta = SPECIES_REGISTRY[species];
  const parentNode = meta.byId[parentId];
  if (!parentNode) return [];

  const direct = (meta.childrenByParentId[parentId] ?? []).filter(
    (c) => (demand.byNode[c.id]?.netBirthsToProduce ?? 0) > 0
  );
  if (direct.length === 0) return [];

  const matchingChosen = direct.filter((c) => {
    const chosen = demand.byNode[c.id]?.chosenRecipe;
    return !chosen || chosen.includes(parentId);
  });
  const pool = matchingChosen.length > 0 ? matchingChosen : direct;

  return [...pool].sort((a, b) => {
    const aMissing = births ? !births[a.id] : demand.byNode[a.id]?.isGoalBirth ?? false;
    const bMissing = births ? !births[b.id] : demand.byNode[b.id]?.isGoalBirth ?? false;
    if (aMissing !== bMissing) return aMissing ? -1 : 1;

    const aNeed = demand.byNode[a.id]?.netBirthsToProduce ?? 0;
    const bNeed = demand.byNode[b.id]?.netBirthsToProduce ?? 0;
    if (bNeed !== aNeed) return bNeed - aNeed;

    return a.name.localeCompare(b.name, 'fr');
  });
}

function analyzeSpeciesDemandInternal(
  species: SpeciesId,
  stock: SpeciesStock,
  achievements: SpeciesAchievements,
  settings: SpeciesSettings,
  policy: MakinaPolicy,
  skipUnfilteredPass: boolean
): DemandAnalysis {
  const meta = SPECIES_REGISTRY[species];
  const maxGen = settings.targetGeneration ?? 10;
  const hasFocusFilter = maxGen < 10 || settings.targetNodeId !== null;
  const baseRate = computeTargetGenRate(
    settings.parentLevel,
    settings.parentLevel,
    false,
    policy.almanaxBonusActive
  );

  // 1. Determine active missing achievement goals
  const goalSet = new Set<string>();
  if (settings.targetNodeId && meta.byId[settings.targetNodeId]) {
    const targetNode = meta.byId[settings.targetNodeId];
    if (targetNode.generation >= 2) {
      goalSet.add(targetNode.id);
    }
  } else {
    for (const node of meta.nodes) {
      if (node.generation >= 2 && node.generation <= maxGen) {
        if (!achievements.births[node.id]) {
          goalSet.add(node.id);
        }
      }
    }
  }

  // Count how many recipes across the tree use each node (pivot centrality bonus)
  const pivotCentrality: Record<string, number> = {};
  for (const node of meta.nodes) {
    pivotCentrality[node.id] = (meta.childrenByParentId[node.id] ?? []).length;
  }

  const downstreamGrossNeed: Record<string, number> = {};
  const monoSexDeadlockMinProduce: Record<string, number> = {};
  const unlockedTargetsMap: Record<string, Set<string>> = {};
  const netBirthsToProduce: Record<string, number> = {};
  const chosenRecipeMap: Record<string, [string, string] | null> = {};
  const rankedRecipesMap: Record<string, [string, string][]> = {};
  const activePairPriorities: Record<string, { targetIds: string[]; priorityScore: number }> = {};

  for (const node of meta.nodes) {
    downstreamGrossNeed[node.id] = 0;
    monoSexDeadlockMinProduce[node.id] = 0;
    unlockedTargetsMap[node.id] = new Set<string>();
    netBirthsToProduce[node.id] = 0;
    chosenRecipeMap[node.id] = null;
    rankedRecipesMap[node.id] = [];
  }

  // Process from Generation 10 down to Generation 2
  for (let gen = 10; gen >= 2; gen--) {
    const genNodes = meta.nodes.filter((n) => n.generation === gen);

    for (const node of genNodes) {
      const isGoal = goalSet.has(node.id);
      const sc = getStockForNode(stock, node.id);
      const owned = getEffectiveOwned(sc);
      const grossDown = downstreamGrossNeed[node.id];
      const deadlockFloor = monoSexDeadlockMinProduce[node.id] ?? 0;

      // If birth achievement is missing, we MUST birth at least 1 regardless of bought stock;
      // once born, that newborn also helps satisfy downstreamGrossNeed!
      let toProduce = 0;
      if (isGoal) {
        toProduce = Math.max(1, grossDown - owned, deadlockFloor);
      } else {
        toProduce = Math.max(0, grossDown - owned, deadlockFloor);
      }
      netBirthsToProduce[node.id] = toProduce;

      if (node.recipes.length > 0) {
        // Rank all valid recipes for this node
        const scored = node.recipes.map((recipe) => {
          const [pA, pB] = recipe;
          const scA = getStockForNode(stock, pA);
          const scB = getStockForNode(stock, pB);
          const ownA = getEffectiveOwned(scA);
          const ownB = getEffectiveOwned(scB);

          // Unified active (fecond + fertile) + clonable sterile opposite-sex metrics
          // so promoting fertile -> fecond or rotating fecond -> sterile never flips a recipe
          const actAM = scA.fecond.M + scA.fertile.M;
          const actAF = scA.fecond.F + scA.fertile.F;
          const actBM = scB.fecond.M + scB.fertile.M;
          const actBF = scB.fecond.F + scB.fertile.F;
          const activePairs =
            Math.min(actAM, actBF) + Math.min(actBM, actAF);
          const effAM = actAM + Math.floor(scA.sterile.M / 2);
          const effAF = actAF + Math.floor(scA.sterile.F / 2);
          const effBM = actBM + Math.floor(scB.sterile.M / 2);
          const effBF = actBF + Math.floor(scB.sterile.F / 2);
          const effectiveCrossPairs =
            Math.min(effAM, effBF) + Math.min(effBM, effAF);
          const getOwnedSideBonus = (effectiveOwned: number): number =>
            effectiveOwned > 0 ? 24 : 0;
          const ownedSideBonus =
            getOwnedSideBonus(ownA) + getOwnedSideBonus(ownB);
          const missingParentBirthBonus =
            ownA === 0 && ownB === 0
              ? (goalSet.has(pA) ? 8 : 0) + (goalSet.has(pB) ? 8 : 0)
              : 0;
          const pivotBonus = (pivotCentrality[pA] ?? 0) + (pivotCentrality[pB] ?? 0);

          const score =
            activePairs * 12 +
            effectiveCrossPairs * 6 +
            Math.min(ownA, ownB) * 24 +
            ownedSideBonus +
            (ownA + ownB) * 3 +
            missingParentBirthBonus +
            pivotBonus;

          return { recipe, score };
        });

        scored.sort((a, b) => b.score - a.score);
        rankedRecipesMap[node.id] = scored.map((s) => s.recipe);
        chosenRecipeMap[node.id] = scored[0].recipe;

        if (toProduce > 0) {
          const useOpti =
            policy.optimakinaMinGen <= 10 &&
            gen >= policy.optimakinaMinGen &&
            baseRate < policy.optimakinaMaxBaseRate;
          const rate =
            computeTargetGenRate(
              settings.parentLevel,
              settings.parentLevel,
              useOpti,
              policy.almanaxBonusActive
            ) / 100;

          // Account for 2-into-1 cloning recovery (~0.5 net parent factor, capped to prevent exponential blowup)
          const rawAttempts = Math.ceil(toProduce / Math.max(0.25, rate));
          const parentDemandPerSide = Math.min(
            12,
            Math.max(1, Math.ceil(rawAttempts * 0.5))
          );

          const [bestA, bestB] = scored[0].recipe;
          downstreamGrossNeed[bestA] += parentDemandPerSide;
          downstreamGrossNeed[bestB] += parentDemandPerSide;

          // Detect strict mono-sex deadlock between two G2+ parents that both have stock
          const nodeA = meta.byId[bestA];
          const nodeB = meta.byId[bestB];
          if (nodeA && nodeB && nodeA.generation >= 2 && nodeB.generation >= 2) {
            const scA = getStockForNode(stock, bestA);
            const scB = getStockForNode(stock, bestB);
            const ownA = getEffectiveOwned(scA);
            const ownB = getEffectiveOwned(scB);
            if (ownA > 0 && ownB > 0) {
              const effMA = scA.fecond.M + scA.fertile.M + Math.floor(scA.sterile.M / 2);
              const effFA = scA.fecond.F + scA.fertile.F + Math.floor(scA.sterile.F / 2);
              const effMB = scB.fecond.M + scB.fertile.M + Math.floor(scB.sterile.M / 2);
              const effFB = scB.fecond.F + scB.fertile.F + Math.floor(scB.sterile.F / 2);
              const possibleCrossPairs =
                Math.min(effMA, effFB) + Math.min(effFA, effMB);
              const floor = Math.max(
                0,
                Math.min(parentDemandPerSide, 2) - possibleCrossPairs
              );
              if (floor > 0) {
                monoSexDeadlockMinProduce[bestA] = Math.max(
                  monoSexDeadlockMinProduce[bestA] ?? 0,
                  floor
                );
                monoSexDeadlockMinProduce[bestB] = Math.max(
                  monoSexDeadlockMinProduce[bestB] ?? 0,
                  floor
                );
              }
            }
          }

          // Propagate unlocked targets for clear UI explanations
          const myTargets = new Set<string>(unlockedTargetsMap[node.id]);
          if (isGoal) myTargets.add(node.id);
          for (const t of myTargets) {
            unlockedTargetsMap[bestA].add(t);
            unlockedTargetsMap[bestB].add(t);
          }

          // Register all recipes of a needed node as valid mating pair candidates
          // (with highest priority on the chosen recipe, and slightly lower on alternate recipes if player happens to hold them!)
          const scarcityBonus = computeStockScarcityAdjustment(owned);
          scored.forEach((entry, idx) => {
            const [rA, rB] = entry.recipe;
            const pairKey = [rA, rB].sort().join('|');
            const basePrio = Math.max(
              10,
              (isGoal ? 1000 : 400) +
                gen * 40 +
                myTargets.size * 15 +
                scarcityBonus -
                idx * 35
            );

            const existing = activePairPriorities[pairKey];
            if (!existing) {
              activePairPriorities[pairKey] = {
                targetIds: [node.id],
                priorityScore: basePrio,
              };
            } else {
              if (!existing.targetIds.includes(node.id)) {
                existing.targetIds.push(node.id);
              }
              existing.priorityScore = Math.max(existing.priorityScore, basePrio + 25);
            }
          });
        }
      }
    }
  }

  const unfilteredDemand =
    !skipUnfilteredPass && hasFocusFilter
      ? analyzeSpeciesDemandInternal(
          species,
          stock,
          achievements,
          { ...settings, targetGeneration: 10, targetNodeId: null },
          policy,
          true
        )
      : null;

  // Compute sex-specific utility for every node (G1..G10)
  const byNode: Record<string, NodeDemandInfo> = {};

  for (const node of meta.nodes) {
    const grossDown = downstreamGrossNeed[node.id];
    const hasActiveChildInAnyRecipe =
      node.generation < 10 &&
      (meta.childrenByParentId[node.id] ?? []).some(
        (c) => (netBirthsToProduce[c.id] ?? 0) > 0
      );
    const isUsefulDownstream = grossDown > 0 || hasActiveChildInAnyRecipe;
    const isUsefulForAnyMissingAchievement = unfilteredDemand
      ? unfilteredDemand.byNode[node.id]?.isUsefulDownstream ?? isUsefulDownstream
      : isUsefulDownstream;
    let idealM = 0;
    let idealF = 0;

    if (grossDown > 0) {
      // Check own active stock and partner sex balance across active recipes using this node
      const sc = getStockForNode(stock, node.id);
      const ownActiveM = sc.fecond.M + sc.fertile.M;
      const ownActiveF = sc.fecond.F + sc.fertile.F;

      let partnerActiveM = 0;
      let partnerActiveF = 0;

      for (const [pairKey] of Object.entries(activePairPriorities)) {
        const [p1, p2] = pairKey.split('|');
        const partnerId = p1 === node.id ? p2 : p2 === node.id ? p1 : null;
        if (partnerId) {
          const pSc = getStockForNode(stock, partnerId);
          partnerActiveM += pSc.fecond.M + pSc.fertile.M;
          partnerActiveF += pSc.fecond.F + pSc.fertile.F;
        }
      }

      if (grossDown === 1) {
        if (partnerActiveM > partnerActiveF) {
          idealF = 1;
          idealM = 0;
        } else if (partnerActiveF > partnerActiveM) {
          idealM = 1;
          idealF = 0;
        } else if (ownActiveM < ownActiveF) {
          idealM = 1;
          idealF = 0;
        } else if (ownActiveF < ownActiveM) {
          idealF = 1;
          idealM = 0;
        } else {
          idealM = 1;
          idealF = 1;
        }
      } else if (partnerActiveM + partnerActiveF > 0) {
        const wantF = Math.min(grossDown, partnerActiveM);
        const wantM = Math.min(grossDown, partnerActiveF);

        if (wantF + wantM <= grossDown) {
          const rem = grossDown - wantF - wantM;
          const halfFloor = Math.floor(rem / 2);
          idealF = wantF + halfFloor;
          idealM = wantM + halfFloor;

          if (rem % 2 === 1) {
            if (ownActiveM < ownActiveF) {
              idealM += 1;
            } else if (ownActiveF < ownActiveM) {
              idealF += 1;
            } else if (wantF < wantM) {
              idealF += 1;
            } else {
              idealM += 1;
            }
          }
        } else {
          const totalPartner = partnerActiveM + partnerActiveF;
          const rawF = Math.round((grossDown * partnerActiveM) / totalPartner);
          const minF = partnerActiveM > 0 ? 1 : 0;
          const maxF = grossDown - (partnerActiveF > 0 ? 1 : 0);
          idealF = Math.max(minF, Math.min(maxF, rawF));
          idealM = grossDown - idealF;
        }
      } else {
        const baseHalf = Math.ceil(grossDown / 2);
        idealM = baseHalf;
        idealF = baseHalf;
      }
    } else if (hasActiveChildInAnyRecipe) {
      // Local retention only (no downstreamGrossNeed propagation): protect alternate recipe stock from being purged as completed
      const sc = getStockForNode(stock, node.id);
      const totalOwned =
        sc.fecond.M +
        sc.fecond.F +
        sc.fertile.M +
        sc.fertile.F +
        sc.sterile.M +
        sc.sterile.F;

      if (totalOwned > 0) {
        let partnerActiveM = 0;
        let partnerActiveF = 0;
        for (const [pairKey] of Object.entries(activePairPriorities)) {
          const [p1, p2] = pairKey.split('|');
          const partnerId = p1 === node.id ? p2 : p2 === node.id ? p1 : null;
          if (partnerId) {
            const pSc = getStockForNode(stock, partnerId);
            partnerActiveM += pSc.fecond.M + pSc.fertile.M;
            partnerActiveF += pSc.fecond.F + pSc.fertile.F;
          }
        }

        if (partnerActiveM > 0 && partnerActiveF === 0) {
          idealF = 1;
          idealM = 0;
        } else if (partnerActiveF > 0 && partnerActiveM === 0) {
          idealM = 1;
          idealF = 0;
        } else {
          idealM = 1;
          idealF = 1;
        }
      }
    }

    byNode[node.id] = {
      nodeId: node.id,
      isGoalBirth: goalSet.has(node.id),
      downstreamGrossNeed: grossDown,
      hasActiveChildInAnyRecipe,
      isUsefulDownstream,
      isUsefulForAnyMissingAchievement,
      netBirthsToProduce: netBirthsToProduce[node.id] ?? 0,
      chosenRecipe: chosenRecipeMap[node.id] ?? null,
      rankedRecipes: rankedRecipesMap[node.id] ?? [],
      unlockedTargets: Array.from(unlockedTargetsMap[node.id] ?? []),
      idealUsefulSex: { M: idealM, F: idealF },
    };
  }

  return {
    byNode,
    activeGoalIds: Array.from(goalSet),
    activePairPriorities,
  };
}

export function analyzeSpeciesDemand(
  species: SpeciesId,
  stock: SpeciesStock,
  achievements: SpeciesAchievements,
  settings: SpeciesSettings,
  policy: MakinaPolicy
): DemandAnalysis {
  return analyzeSpeciesDemandInternal(
    species,
    stock,
    achievements,
    settings,
    policy,
    false
  );
}
