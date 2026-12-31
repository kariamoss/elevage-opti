import { SPECIES_REGISTRY } from '../data';
import type { Locale } from '../i18n/types';
import {
  CloningPairPlan,
  CloningSide,
  EstimatedSterileItem,
  ExtractionItem,
  ExtractionReason,
  GenerationCloningPlan,
  HeldCloningMount,
  Sex,
  SpeciesId,
  SpeciesSettings,
  SpeciesStock,
} from '../types/breeding';
import {
  DemandAnalysis,
  getDirectDependentChildren,
  getStockForNode,
} from './demandSolver';

interface SterileUnit {
  nodeId: string;
  sex: Sex;
  priority: number;
}

/**
 * Expected extraction resources yielded when extracting mounts of a given generation.
 * G1 yields 0 resource; G2..G10 yield `generation` resources per mount.
 */
export function getExtractionYield(generation: number, count = 1): number {
  if (generation < 2 || count <= 0) return 0;
  return generation * count;
}

/**
 * Display bucket for cloning pairs within a generation:
 * 0: identical F, 1: identical M, 2: same_color (M+F),
 * 3: mixed_useful / salvage_50_50 same sex, 4: mixed_useful / salvage_50_50 different sex.
 */
export function getCloningPairDisplayBucket(pair: CloningPairPlan): number {
  if (pair.kind === 'identical') {
    return pair.left.sex === 'F' ? 0 : 1;
  }
  if (pair.kind === 'same_color') {
    return 2;
  }
  return pair.left.sex === pair.right.sex ? 3 : 4;
}

/**
 * Optimizes all sterile mounts of a species by generation (G1..G10):
 * 1. Separates sterile mounts into USEFUL (needed for future missing achievements/branches)
 *    vs TRASH (G10 terminal, completed branches with 0 downstream demand, or sex surplus).
 * 2. Outputs the Red List ("À détruire / Extraire d'abord") so unwanted mounts never pollute cloning.
 * 3. Pairs USEFUL sterile mounts optimally:
 *    - Priority 1: Identical pairs (same color + same sex) => 100% deterministic outcome!
 *    - Priority 2: Same color, opposite sex (M + F) => 100% guaranteed color, 50/50 sex.
 *    - Priority 3: Cross-color useful pairs of same generation => same-sex first (F×F, then M×M), then at most one F×M pair.
 *    - Leftover odd useful sterile: either kept safe for next wave (default) or paired 50/50 with a smart donor from extractions.
 * 4. Orders pairs deterministically by display bucket (0..4), F-before-M in bucket 3,
 *    mixed_useful before salvage_50_50, repeatCount DESC, priorityScore DESC, then French names & id.
 */
export function buildCloningPlan(
  species: SpeciesId,
  stock: SpeciesStock,
  demand: DemandAnalysis,
  settings: SpeciesSettings,
  locale: Locale = 'fr'
): GenerationCloningPlan[] {
  const isEn = locale === 'en';
  const meta = SPECIES_REGISTRY[species];
  const nodeName = (id: string) => {
    const n = meta.byId[id];
    if (!n) return id;
    return isEn ? n.nameEn : n.name;
  };
  const plans: GenerationCloningPlan[] = [];

  const getPartnerActiveCount = (nodeId: string, partnerSex: Sex): number => {
    let total = 0;
    const seen = new Set<string>();
    for (const pairKey of Object.keys(demand.activePairPriorities)) {
      const [p1, p2] = pairKey.split('|');
      const partnerId = p1 === nodeId ? p2 : p2 === nodeId ? p1 : null;
      if (!partnerId || seen.has(partnerId)) continue;
      seen.add(partnerId);
      const pSc = getStockForNode(stock, partnerId);
      total += pSc.fecond[partnerSex] + pSc.fertile[partnerSex];
    }
    return total;
  };

  const computeEffectiveCloningIdeal = (
    nodeId: string,
    sex: Sex
  ): {
    ideal: number;
    effectiveIdeal: number;
    partnerActiveOpp: number;
    totalActive: number;
  } => {
    const node = meta.byId[nodeId];
    const gen = node?.generation ?? 1;
    const sc = getStockForNode(stock, nodeId);
    const activeM = sc.fecond.M + sc.fertile.M;
    const activeF = sc.fecond.F + sc.fertile.F;
    const totalActive = activeM + activeF;
    const oppSex: Sex = sex === 'M' ? 'F' : 'M';
    const partnerActiveOpp = getPartnerActiveCount(nodeId, oppSex);
    const ideal = demand.byNode[nodeId]?.idealUsefulSex[sex] ?? 1;

    if (gen >= 2) {
      const pauseCap = Math.max(4, partnerActiveOpp + 2);
      const effectiveIdeal = Math.min(ideal, pauseCap);
      return { ideal, effectiveIdeal, partnerActiveOpp, totalActive };
    }

    return { ideal, effectiveIdeal: ideal, partnerActiveOpp, totalActive };
  };

  const getSideMetrics = (side: CloningSide) => {
    const sc = getStockForNode(stock, side.nodeId);
    const active = sc.fecond[side.sex] + sc.fertile[side.sex];
    const oppSex: Sex = side.sex === 'M' ? 'F' : 'M';
    const oppActive = sc.fecond[oppSex] + sc.fertile[oppSex];
    const dInfo = demand.byNode[side.nodeId];
    const { ideal, effectiveIdeal, partnerActiveOpp } = computeEffectiveCloningIdeal(
      side.nodeId,
      side.sex
    );
    const deficit = Math.max(0, effectiveIdeal - active);
    const unlockedTargets = dInfo?.unlockedTargets ?? [];
    const unlockedCount = unlockedTargets.length;

    const hasZeroActive = active === 0 && effectiveIdeal > 0;
    const hasSevereImbalance = oppActive - active >= 3 && effectiveIdeal > 0;
    const partnerShortfall =
      effectiveIdeal > 0 ? Math.max(0, partnerActiveOpp - active) : 0;
    const urgency =
      (hasZeroActive ? 3000 : 0) +
      (active === 0 && oppActive >= 2 && effectiveIdeal > 0 ? 200 : 0) +
      (hasSevereImbalance ? 1000 : 0) +
      Math.min(800, partnerShortfall * 80) +
      deficit * 20 +
      Math.min(50, unlockedCount);

    return {
      active,
      oppActive,
      ideal: effectiveIdeal,
      rawIdeal: ideal,
      partnerActiveOpp,
      deficit,
      unlockedTargets,
      hasZeroActive,
      hasSevereImbalance,
      urgency,
    };
  };

  const getSideZeroHint = (sex: Sex): string =>
    isEn
      ? sex === 'M'
        ? '0 ♂ active'
        : '0 ♀ active'
      : sex === 'M'
      ? '0 ♂ actif'
      : '0 ♀ actif';

  const getSideBalanceHint = (sex: Sex): string =>
    isEn
      ? sex === 'M'
        ? 'Balance ♂'
        : 'Balance ♀'
      : sex === 'M'
      ? 'Équilibre ♂'
      : 'Équilibre ♀';

  const getPairPriorityHint = (
    kind: CloningPairPlan['kind'],
    left: CloningSide,
    right: CloningSide
  ): string | undefined => {
    const leftM = getSideMetrics(left);

    if (kind === 'identical' || kind === 'salvage_50_50') {
      if (leftM.hasZeroActive) return getSideZeroHint(left.sex);
      if (leftM.hasSevereImbalance) return getSideBalanceHint(left.sex);
      return undefined;
    }

    const rightM = getSideMetrics(right);

    // 1) Total shortage takes precedence over imbalance
    if (leftM.hasZeroActive || rightM.hasZeroActive) {
      if (leftM.hasZeroActive && !rightM.hasZeroActive) return getSideZeroHint(left.sex);
      if (!leftM.hasZeroActive && rightM.hasZeroActive) return getSideZeroHint(right.sex);
      if (left.sex === right.sex) return getSideZeroHint(left.sex);
      if (leftM.urgency > rightM.urgency) return getSideZeroHint(left.sex);
      if (rightM.urgency > leftM.urgency) return getSideZeroHint(right.sex);
      return isEn ? '0 ♂/♀ active' : '0 ♂/♀ actif';
    }

    // 2) Severe active sex imbalance (oppActive - active >= 3)
    if (leftM.hasSevereImbalance || rightM.hasSevereImbalance) {
      if (leftM.hasSevereImbalance && !rightM.hasSevereImbalance) {
        return getSideBalanceHint(left.sex);
      }
      if (!leftM.hasSevereImbalance && rightM.hasSevereImbalance) {
        return getSideBalanceHint(right.sex);
      }
      if (left.sex === right.sex) return getSideBalanceHint(left.sex);
      if (leftM.urgency > rightM.urgency) return getSideBalanceHint(left.sex);
      if (rightM.urgency > leftM.urgency) return getSideBalanceHint(right.sex);
      return isEn ? 'Balance ♂/♀' : 'Équilibre ♂/♀';
    }

    return undefined;
  };

  const getPairDecisionHint = (
    gen: number,
    kind: CloningPairPlan['kind'],
    left: CloningSide,
    right: CloningSide,
    priorityHint?: string
  ): string | undefined => {
    // Show direct G+1 child hint only on G2-G9 when no shortage/imbalance badge is shown
    if (gen < 2 || gen > 9 || priorityHint) return undefined;

    const children =
      kind === 'mixed_useful'
        ? (() => {
            const leftChildren = getDirectDependentChildren(species, left.nodeId, demand);
            if (leftChildren.length > 0) return leftChildren;
            return getDirectDependentChildren(species, right.nodeId, demand);
          })()
        : getDirectDependentChildren(species, left.nodeId, demand);

    if (children.length === 0) return undefined;
    const first = children[0];
    const firstLabel = isEn ? first.nameEn : first.name;
    return children.length > 1
      ? isEn
        ? `For G${first.generation} ${firstLabel} +${children.length - 1}`
        : `Pour G${first.generation} ${firstLabel} +${children.length - 1}`
      : isEn
      ? `For G${first.generation} ${firstLabel}`
      : `Pour G${first.generation} ${firstLabel}`;
  };

  const maxTargetGen = settings.targetNodeId
    ? meta.byId[settings.targetNodeId]?.generation ?? 10
    : settings.targetGeneration ?? 10;

  const formatSideTooltipDetails = (side: CloningSide): string => {
    const m = getSideMetrics(side);
    const sexIcon = side.sex === 'M' ? '♂' : '♀';
    const parts: string[] = [];
    if (m.deficit > 0) {
      parts.push(
        isEn
          ? `Missing ${m.deficit} ${sexIcon} [${m.active}/${m.ideal} non-sterile]`
          : `Manque ${m.deficit} ${sexIcon} [${m.active}/${m.ideal} non stérile${m.ideal > 1 ? 's' : ''}]`
      );
    }
    if (m.unlockedTargets.length > 0) {
      parts.push(
        isEn
          ? `Unlocks ${m.unlockedTargets.length} achievement${m.unlockedTargets.length > 1 ? 's' : ''} up to G${maxTargetGen}`
          : `Débloque ${m.unlockedTargets.length} succès jusqu'en G${maxTargetGen}`
      );
    } else if (demand.byNode[side.nodeId]?.hasActiveChildInAnyRecipe) {
      const altChildren = getDirectDependentChildren(species, side.nodeId, demand);
      if (altChildren.length > 0) {
        const first = altChildren[0];
        const firstLabel = isEn ? first.nameEn : first.name;
        parts.push(
          isEn
            ? `Alternate parent for G${first.generation} ${firstLabel}`
            : `Parent alternatif pour G${first.generation} ${firstLabel}`
        );
      }
    }
    return parts.join(' · ');
  };

  const pushExtractionBySex = (
    target: ExtractionItem[],
    nodeId: string,
    generation: number,
    status: 'sterile' | 'fertile',
    reason: ExtractionReason,
    reasonLabel: string,
    countM: number,
    countF: number
  ) => {
    for (const [sex, count] of [
      ['M', countM],
      ['F', countF],
    ] as [Sex, number][]) {
      if (count <= 0) continue;
      target.push({
        nodeId,
        sex,
        count,
        generation,
        status,
        reason,
        reasonLabel,
        expectedResources: getExtractionYield(generation, count),
      });
    }
  };

  for (let gen = 1; gen <= 10; gen++) {
    const genNodes = meta.nodes.filter((n) => n.generation === gen);

    let totalSterileInGen = 0;
    const usefulBuckets: Record<string, { M: number; F: number; scoreM: number; scoreF: number }> = {};
    const rawExtractions: ExtractionItem[] = [];
    const fertileExtractions: ExtractionItem[] = [];
    const estimatedSteriles: EstimatedSterileItem[] = [];
    const reserveHeld: HeldCloningMount[] = [];

    for (const node of genNodes) {
      const sc = getStockForNode(stock, node.id);
      const dInfo = demand.byNode[node.id];
      const grossDown = dInfo?.downstreamGrossNeed ?? 0;
      const isUsefulDownstream = dInfo?.isUsefulDownstream ?? grossDown > 0;
      const isUsefulForAnyMissingAchievement =
        dInfo?.isUsefulForAnyMissingAchievement ?? isUsefulDownstream;

      // Completed / G10 fertile (non-feconde) mounts: never put in enclosure; sell or extract directly
      // Never extract mounts that are merely outside a temporary targetGeneration / targetNodeId focus filter.
      if (
        (gen === 10 || !isUsefulForAnyMissingAchievement) &&
        (sc.fertile.M > 0 || sc.fertile.F > 0)
      ) {
        const fertileReason: ExtractionReason = gen === 10 ? 'g10_terminal' : 'branch_completed';
        const fertileLabel =
          gen === 10
            ? isEn
              ? 'G10 max: not needed in paddock, sell or extract directly.'
              : 'G10 max : inutile en enclos, à vendre ou extraire directement.'
            : isEn
            ? 'Branch complete: not needed in paddock, all downstream achievements are done.'
            : 'Branche terminée : inutile en enclos, tous les succès aval sont validés.';
        pushExtractionBySex(
          fertileExtractions,
          node.id,
          gen,
          'fertile',
          fertileReason,
          fertileLabel,
          sc.fertile.M,
          sc.fertile.F
        );
      }

      const stM = sc.sterile.M;
      const stF = sc.sterile.F;
      if (stM === 0 && stF === 0) continue;

      totalSterileInGen += stM + stF;

      // Case A: Generation 10 or 0 demand across ALL missing species achievements -> 100% useless to clone!
      if (gen === 10 || !isUsefulForAnyMissingAchievement) {
        const reason: ExtractionReason = gen === 10 ? 'g10_terminal' : 'branch_completed';
        const reasonLabel =
          gen === 10
            ? isEn
              ? 'G10 max: final generation, extract or sell before cloning.'
              : 'G10 max : dernière génération, à extraire ou vendre avant clonage.'
            : isEn
            ? 'Branch complete: all achievements linked to this color are done.'
            : 'Branche terminée : tous les succès liés à cette couleur sont validés.';

        pushExtractionBySex(
          rawExtractions,
          node.id,
          gen,
          'sterile',
          reason,
          reasonLabel,
          stM,
          stF
        );
        continue;
      }

      // Case A1: Out of current focus (targetGeneration / targetNodeId) but still useful for the species -> protect in reserve!
      if (!isUsefulDownstream) {
        const outOfFocusReason = isEn
          ? 'Out of current focus · kept for later generations'
          : 'Hors objectif courant · conservée pour les générations suivantes';
        if (stM > 0) {
          reserveHeld.push({
            nodeId: node.id,
            sex: 'M',
            count: stM,
            reason: outOfFocusReason,
          });
        }
        if (stF > 0) {
          reserveHeld.push({
            nodeId: node.id,
            sex: 'F',
            count: stF,
            reason: outOfFocusReason,
          });
        }
        continue;
      }

      // Case A2: Sterile sexes are estimated -> isolate from sex_surplus extractions and exact pairs
      if (sc.sexEstimated?.sterile === true) {
        estimatedSteriles.push({
          nodeId: node.id,
          total: stM + stF,
          estM: stM,
          estF: stF,
        });
        continue;
      }

      // Case B: Node still has downstream demand! Separate into:
      // 1) True surplus (beyond total tree deficit * 2) -> sex_surplus extraction
      // 2) Immediate cloning cap (G2+ pauseCap without totalActive cliff) -> usefulBuckets
      // 3) Reserve (needed by tree, paused until a partner is ready) -> heldForNextCycle
      const activeM = sc.fecond.M + sc.fertile.M;
      const activeF = sc.fecond.F + sc.fertile.F;
      const mIdealInfo = computeEffectiveCloningIdeal(node.id, 'M');
      const fIdealInfo = computeEffectiveCloningIdeal(node.id, 'F');
      const idealM = mIdealInfo.ideal;
      const idealF = fIdealInfo.ideal;
      const cloneIdealM = mIdealInfo.effectiveIdeal;
      const cloneIdealF = fIdealInfo.effectiveIdeal;

      // 1. Total real tree need
      const treeDeficitM = Math.max(0, idealM - activeM);
      const treeDeficitF = Math.max(0, idealF - activeF);
      const maxUsefulForTreeM = treeDeficitM * 2;
      const maxUsefulForTreeF = treeDeficitF * 2;

      const keepForTreeM = Math.min(stM, maxUsefulForTreeM);
      const keepForTreeF = Math.min(stF, maxUsefulForTreeF);
      const trashM = Math.max(0, stM - maxUsefulForTreeM);
      const trashF = Math.max(0, stF - maxUsefulForTreeF);

      // 2. Immediate cloning cap (no cliff at totalActive >= 6)
      const cloneDeficitM = Math.max(0, cloneIdealM - activeM);
      const cloneDeficitF = Math.max(0, cloneIdealF - activeF);
      const keepNowM = Math.min(stM, cloneDeficitM * 2);
      const keepNowF = Math.min(stF, cloneDeficitF * 2);

      // 3. Reserve steriles (useful for tree, paused pending partner availability)
      const reserveM = Math.max(0, keepForTreeM - keepNowM);
      const reserveF = Math.max(0, keepForTreeF - keepNowF);

      const nonSterileWord = (n: number) => (n > 1 ? 'non stériles' : 'non stérile');
      const savedWord = (sex: Sex, n: number) =>
        sex === 'M' ? (n > 1 ? 'conservés' : 'conservé') : n > 1 ? 'conservées' : 'conservée';
      const missingWord = (sex: Sex, n: number) =>
        sex === 'M' ? (n > 1 ? 'manquants' : 'manquant') : n > 1 ? 'manquantes' : 'manquante';

      const buildSurplusReason = (
        sex: Sex,
        active: number,
        ideal: number,
        maxUsefulForTree: number,
        treeDeficit: number
      ): string => {
        const sexIcon = sex === 'M' ? '♂' : '♀';
        if (ideal === 0) {
          return isEn
            ? 'Sex not needed for upcoming crosses.'
            : 'Sexe non requis pour les prochains croisements.';
        }
        if (active >= ideal) {
          return isEn
            ? `Quota covered: ${active} ${sexIcon} non-sterile already kept (${ideal} required).`
            : `Quota couvert : ${active} ${sexIcon} ${nonSterileWord(active)} déjà ${savedWord(sex, active)} (${ideal} requis).`;
        }
        return isEn
          ? `Sterile surplus: ${maxUsefulForTree} sterile kept to cover ${treeDeficit} missing ${sexIcon}.`
          : `Surplus stérile : ${maxUsefulForTree} stérile${maxUsefulForTree > 1 ? 's' : ''} conservée${maxUsefulForTree > 1 ? 's' : ''} pour combler ${treeDeficit} ${sexIcon} ${missingWord(sex, treeDeficit)}.`;
      };

      const buildReserveReason = (sex: Sex, active: number): string => {
        const sexIcon = sex === 'M' ? '♂' : '♀';
        return isEn
          ? `${active} ${sexIcon} non-sterile, awaiting partner`
          : `${active} ${sexIcon} ${nonSterileWord(active)}, sans partenaire`;
      };

      if (trashM > 0) {
        pushExtractionBySex(
          rawExtractions,
          node.id,
          gen,
          'sterile',
          'sex_surplus',
          buildSurplusReason('M', activeM, idealM, maxUsefulForTreeM, treeDeficitM),
          trashM,
          0
        );
      }
      if (trashF > 0) {
        pushExtractionBySex(
          rawExtractions,
          node.id,
          gen,
          'sterile',
          'sex_surplus',
          buildSurplusReason('F', activeF, idealF, maxUsefulForTreeF, treeDeficitF),
          0,
          trashF
        );
      }

      if (reserveM > 0) {
        reserveHeld.push({
          nodeId: node.id,
          sex: 'M',
          count: reserveM,
          reason: buildReserveReason('M', activeM),
        });
      }
      if (reserveF > 0) {
        reserveHeld.push({
          nodeId: node.id,
          sex: 'F',
          count: reserveF,
          reason: buildReserveReason('F', activeF),
        });
      }

      if (keepNowM > 0 || keepNowF > 0) {
        usefulBuckets[node.id] = {
          M: keepNowM,
          F: keepNowF,
          scoreM: getSideMetrics({ nodeId: node.id, sex: 'M' }).urgency,
          scoreF: getSideMetrics({ nodeId: node.id, sex: 'F' }).urgency,
        };
      }
    }

    if (totalSterileInGen === 0 && fertileExtractions.length === 0) continue;

    const pairs: CloningPairPlan[] = [];
    const leftoversSameColor: Record<string, { M: number; F: number; scoreM: number; scoreF: number }> = {};

    // Pass 1: Identical pairs (same nodeId + same sex) -> 100% deterministic!
    for (const [nodeId, bucket] of Object.entries(usefulBuckets)) {
      const mPairs = Math.floor(bucket.M / 2);
      if (mPairs > 0) {
        const side: CloningSide = { nodeId, sex: 'M' };
        const priorityHint = getPairPriorityHint('identical', side, side);
        const tooltipDetail = formatSideTooltipDetails(side);
        pairs.push({
          id: `clone_id_${gen}_${nodeId}_M`,
          generation: gen,
          kind: 'identical',
          left: side,
          right: side,
          repeatCount: mPairs,
          explanation: isEn
            ? `100% guaranteed: 2 sterile ${nodeName(nodeId)} ♂ always yield 1 fertile ${nodeName(nodeId)} ♂.${tooltipDetail ? ` (${tooltipDetail})` : ''}`
            : `100% garanti : 2 ${meta.byId[nodeId].name} ♂ stériles donnent toujours 1 monture ${meta.byId[nodeId].name} ♂ non féconde.${tooltipDetail ? ` (${tooltipDetail})` : ''}`,
          priorityScore: getSideMetrics(side).urgency + 45,
          priorityHint,
          decisionHint: getPairDecisionHint(gen, 'identical', side, side, priorityHint),
        });
      }

      const fPairs = Math.floor(bucket.F / 2);
      if (fPairs > 0) {
        const side: CloningSide = { nodeId, sex: 'F' };
        const priorityHint = getPairPriorityHint('identical', side, side);
        const tooltipDetail = formatSideTooltipDetails(side);
        pairs.push({
          id: `clone_id_${gen}_${nodeId}_F`,
          generation: gen,
          kind: 'identical',
          left: side,
          right: side,
          repeatCount: fPairs,
          explanation: isEn
            ? `100% guaranteed: 2 sterile ${nodeName(nodeId)} ♀ always yield 1 fertile ${nodeName(nodeId)} ♀.${tooltipDetail ? ` (${tooltipDetail})` : ''}`
            : `100% garanti : 2 ${meta.byId[nodeId].name} ♀ stériles donnent toujours 1 monture ${meta.byId[nodeId].name} ♀ non féconde.${tooltipDetail ? ` (${tooltipDetail})` : ''}`,
          priorityScore: getSideMetrics(side).urgency + 45,
          priorityHint,
          decisionHint: getPairDecisionHint(gen, 'identical', side, side, priorityHint),
        });
      }

      leftoversSameColor[nodeId] = {
        M: bucket.M % 2,
        F: bucket.F % 2,
        scoreM: bucket.scoreM,
        scoreF: bucket.scoreF,
      };
    }

    // Pass 2: Same-color opposite-sex pairs (1 M + 1 F of same nodeId) -> 100% color guaranteed, 50/50 sex!
    const oddUnits: SterileUnit[] = [];
    for (const [nodeId, rem] of Object.entries(leftoversSameColor)) {
      if (rem.M === 1 && rem.F === 1) {
        const left: CloningSide = { nodeId, sex: 'M' };
        const right: CloningSide = { nodeId, sex: 'F' };
        const priorityHint = getPairPriorityHint('same_color', left, right);
        const tooltipDetail = formatSideTooltipDetails(
          getSideMetrics(left).urgency >= getSideMetrics(right).urgency ? left : right
        );
        pairs.push({
          id: `clone_samecol_${gen}_${nodeId}`,
          generation: gen,
          kind: 'same_color',
          left,
          right,
          repeatCount: 1,
          explanation: isEn
            ? `Color ${nodeName(nodeId)} 100% guaranteed (50% ♂ / 50% ♀). Click the obtained sex.${tooltipDetail ? ` (${tooltipDetail})` : ''}`
            : `Couleur ${meta.byId[nodeId].name} 100% garantie (50% ♂ / 50% ♀). Clique sur le sexe obtenu.${tooltipDetail ? ` (${tooltipDetail})` : ''}`,
          priorityScore: (getSideMetrics(left).urgency + getSideMetrics(right).urgency) / 2 + 20,
          priorityHint,
          decisionHint: getPairDecisionHint(gen, 'same_color', left, right, priorityHint),
        });
      } else if (rem.M === 1) {
        oddUnits.push({ nodeId, sex: 'M', priority: rem.scoreM });
      } else if (rem.F === 1) {
        oddUnits.push({ nodeId, sex: 'F', priority: rem.scoreF });
      }
    }

    // Pass 3: Pair remaining useful odd units of the same generation together:
    // pair same-sex units first (F×F then M×M by priority DESC), leaving at most one F×M pair (bucket 4).
    const compareOddUnits = (a: SterileUnit, b: SterileUnit) =>
      b.priority - a.priority ||
      a.nodeId.localeCompare(b.nodeId) ||
      a.sex.localeCompare(b.sex);

    const oddFemales = oddUnits.filter((u) => u.sex === 'F').sort(compareOddUnits);
    const oddMales = oddUnits.filter((u) => u.sex === 'M').sort(compareOddUnits);

    const pushMixedPair = (first: SterileUnit, second: SterileUnit) => {
      const left: CloningSide = { nodeId: first.nodeId, sex: first.sex };
      const right: CloningSide = { nodeId: second.nodeId, sex: second.sex };
      const priorityHint = getPairPriorityHint('mixed_useful', left, right);
      const tooltipDetail = formatSideTooltipDetails(
        getSideMetrics(left).urgency >= getSideMetrics(right).urgency ? left : right
      );
      pairs.push({
        id: `clone_mix_${gen}_${first.nodeId}_${first.sex}_${second.nodeId}_${second.sex}`,
        generation: gen,
        kind: 'mixed_useful',
        left,
        right,
        repeatCount: 1,
        explanation: isEn
          ? `Both mounts are useful in G${gen} (50/50 roll). Click the one obtained.${tooltipDetail ? ` (${tooltipDetail})` : ''}`
          : `Les deux montures sont utiles en G${gen} (tirage 50/50). Clique sur celle obtenue.${tooltipDetail ? ` (${tooltipDetail})` : ''}`,
        priorityScore: (getSideMetrics(left).urgency + getSideMetrics(right).urgency) / 2,
        priorityHint,
        decisionHint: getPairDecisionHint(gen, 'mixed_useful', left, right, priorityHint),
      });
    };

    while (oddFemales.length >= 2) {
      pushMixedPair(oddFemales.shift()!, oddFemales.shift()!);
    }
    while (oddMales.length >= 2) {
      pushMixedPair(oddMales.shift()!, oddMales.shift()!);
    }

    const remainingOddUnits: SterileUnit[] = [...oddFemales, ...oddMales];
    if (remainingOddUnits.length === 2) {
      pushMixedPair(remainingOddUnits[0], remainingOddUnits[1]);
      remainingOddUnits.length = 0;
    }

    // Pass 4: Handle at most 1 remaining odd useful unit, alongside any reserve mounts
    const heldForNextCycle: HeldCloningMount[] = [...reserveHeld];
    if (remainingOddUnits.length === 1) {
      const lone = remainingOddUnits[0];
      if (settings.salvageOddSterile5050 && rawExtractions.length > 0) {
        // Smart donor selection:
        // (1) Same nodeId (opposite sex in sex_surplus, guaranteeing color)
        // (2) Other sex_surplus
        // (3) Any other available extraction
        let donorIdx = rawExtractions.findIndex(
          (e) => e.nodeId === lone.nodeId && e.reason === 'sex_surplus'
        );
        if (donorIdx === -1) {
          donorIdx = rawExtractions.findIndex((e) => e.nodeId === lone.nodeId);
        }
        if (donorIdx === -1) {
          donorIdx = rawExtractions.findIndex((e) => e.reason === 'sex_surplus');
        }
        if (donorIdx === -1) {
          donorIdx = 0;
        }

        const donor = rawExtractions[donorIdx];
        const donorSide: CloningSide = { nodeId: donor.nodeId, sex: donor.sex };
        donor.count -= 1;
        donor.expectedResources = gen >= 2 ? gen * donor.count : 0;
        if (donor.count <= 0) {
          rawExtractions.splice(donorIdx, 1);
        }

        const left: CloningSide = { nodeId: lone.nodeId, sex: lone.sex };
        const isSameColorDonor = donorSide.nodeId === lone.nodeId;
        const loneSexIcon = lone.sex === 'M' ? '♂' : '♀';
        const donorSexIcon = donorSide.sex === 'M' ? '♂' : '♀';
        const priorityHint = getPairPriorityHint('salvage_50_50', left, donorSide);
        const tooltipDetail = formatSideTooltipDetails(left);

        pairs.push({
          id: `clone_salvage_${gen}_${lone.nodeId}_${lone.sex}_${donorSide.nodeId}_${donorSide.sex}`,
          generation: gen,
          kind: 'salvage_50_50',
          left,
          right: donorSide,
          repeatCount: 1,
          explanation: `${
            isSameColorDonor
              ? isEn
                ? `50/50 salvage (same color): ${nodeName(lone.nodeId)} color 100% guaranteed with surplus ${donorSexIcon} (50% useful ${loneSexIcon} / 50% ${donorSexIcon}).`
                : `Sauvetage 50/50 (même couleur) : couleur ${meta.byId[lone.nodeId].name} 100% garantie avec le surplus ${donorSexIcon} (50% ${loneSexIcon} utile / 50% ${donorSexIcon}).`
              : isEn
              ? `50/50 salvage: tries to save ${nodeName(lone.nodeId)} (${loneSexIcon}) using a sterile marked for extraction.`
              : `Sauvetage 50/50 : tente de sauver ${meta.byId[lone.nodeId].name} (${loneSexIcon}) avec une stérile à extraire.`
          }${tooltipDetail ? ` (${tooltipDetail})` : ''}`,
          priorityScore: getSideMetrics(left).urgency * 0.5 - 20,
          priorityHint,
          decisionHint: getPairDecisionHint(gen, 'salvage_50_50', left, donorSide, priorityHint),
        });
      } else {
        heldForNextCycle.push({ nodeId: lone.nodeId, sex: lone.sex });
      }
    }

    // Sort pairs deterministically:
    // 1. Display bucket ASC (0: identical F, 1: identical M, 2: same_color, 3: mixed same-sex, 4: mixed diff-sex)
    // 2. Within bucket 3: F before M
    // 3. Within buckets 3 & 4: mixed_useful before salvage_50_50
    // 4. repeatCount DESC (largest batches first)
    // 5. priorityScore DESC
    // 6. French left name, French right name, id
    pairs.sort((a, b) => {
      const bucketA = getCloningPairDisplayBucket(a);
      const bucketB = getCloningPairDisplayBucket(b);
      if (bucketA !== bucketB) {
        return bucketA - bucketB;
      }
      if (bucketA === 3 && a.left.sex !== b.left.sex) {
        return a.left.sex === 'F' ? -1 : 1;
      }
      if (bucketA === 3 || bucketA === 4) {
        const mixedRankA = a.kind === 'mixed_useful' ? 0 : 1;
        const mixedRankB = b.kind === 'mixed_useful' ? 0 : 1;
        if (mixedRankA !== mixedRankB) {
          return mixedRankA - mixedRankB;
        }
      }
      if (b.repeatCount !== a.repeatCount) {
        return b.repeatCount - a.repeatCount;
      }
      if (b.priorityScore !== a.priorityScore) {
        return b.priorityScore - a.priorityScore;
      }
      const aLeftName = meta.byId[a.left.nodeId]?.name ?? a.left.nodeId;
      const bLeftName = meta.byId[b.left.nodeId]?.name ?? b.left.nodeId;
      const aRightName = meta.byId[a.right.nodeId]?.name ?? a.right.nodeId;
      const bRightName = meta.byId[b.right.nodeId]?.name ?? b.right.nodeId;
      return (
        aLeftName.localeCompare(bLeftName, 'fr') ||
        aRightName.localeCompare(bRightName, 'fr') ||
        a.id.localeCompare(b.id)
      );
    });

    const getEstimatedPriority = (nodeId: string): number => {
      const d = demand.byNode[nodeId];
      const mScore = getSideMetrics({ nodeId, sex: 'M' }).urgency;
      const fScore = getSideMetrics({ nodeId, sex: 'F' }).urgency;
      return (
        Math.max(mScore, fScore) +
        (d?.unlockedTargets.length ?? 0) * 10 +
        (d?.downstreamGrossNeed ?? 0)
      );
    };

    estimatedSteriles.sort((a, b) => {
      const pa = getEstimatedPriority(a.nodeId);
      const pb = getEstimatedPriority(b.nodeId);
      if (pb !== pa) return pb - pa;
      const ua = demand.byNode[a.nodeId]?.unlockedTargets.length ?? 0;
      const ub = demand.byNode[b.nodeId]?.unlockedTargets.length ?? 0;
      if (ub !== ua) return ub - ua;
      const ga = demand.byNode[a.nodeId]?.downstreamGrossNeed ?? 0;
      const gb = demand.byNode[b.nodeId]?.downstreamGrossNeed ?? 0;
      if (gb !== ga) return gb - ga;
      const nameA = meta.byId[a.nodeId]?.name ?? a.nodeId;
      const nameB = meta.byId[b.nodeId]?.name ?? b.nodeId;
      return nameA.localeCompare(nameB, 'fr');
    });

    plans.push({
      generation: gen,
      totalSterile: totalSterileInGen,
      extractions: rawExtractions,
      fertileExtractions,
      pairs,
      heldForNextCycle,
      estimatedSteriles,
    });
  }

  // Show highest generation first (most valuable mounts first)
  return plans.sort((a, b) => b.generation - a.generation);
}
