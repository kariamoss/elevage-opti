import { SPECIES_REGISTRY } from '../data';
import {
  CloningPairPlan,
  CloningSide,
  EstimatedSterileItem,
  ExtractionItem,
  ExtractionReason,
  GenerationCloningPlan,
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
  settings: SpeciesSettings
): GenerationCloningPlan[] {
  const meta = SPECIES_REGISTRY[species];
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
      const isColorSaturated = totalActive >= 6;
      const saturationCap = isColorSaturated
        ? Math.max(2, partnerActiveOpp)
        : Math.max(4, partnerActiveOpp + 2);
      const effectiveIdeal = Math.min(ideal, saturationCap);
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
    sex === 'M' ? '0 ♂ actif' : '0 ♀ actif';

  const getSideBalanceHint = (sex: Sex): string =>
    sex === 'M' ? 'Équilibre ♂' : 'Équilibre ♀';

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
      return '0 ♂/♀ actif';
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
      return 'Équilibre ♂/♀';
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
    return children.length > 1
      ? `Pour G${first.generation} ${first.name} +${children.length - 1}`
      : `Pour G${first.generation} ${first.name}`;
  };

  const formatSideTooltipDetails = (side: CloningSide): string => {
    const m = getSideMetrics(side);
    const sexIcon = side.sex === 'M' ? '♂' : '♀';
    const parts: string[] = [];
    if (m.deficit > 0) {
      parts.push(
        `Manque ${m.deficit} ${sexIcon} (${m.active}/${m.ideal} non stérile${m.ideal > 1 ? 's' : ''})`
      );
    }
    if (m.unlockedTargets.length > 0) {
      parts.push(
        `Débloque ${m.unlockedTargets.length} succès jusqu'en G10`
      );
    } else if (demand.byNode[side.nodeId]?.hasActiveChildInAnyRecipe) {
      const altChildren = getDirectDependentChildren(species, side.nodeId, demand);
      if (altChildren.length > 0) {
        const first = altChildren[0];
        parts.push(
          `Parent alternatif pour G${first.generation} ${first.name}`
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
        expectedResources: generation >= 2 ? generation * count : 0,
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

    for (const node of genNodes) {
      const sc = getStockForNode(stock, node.id);
      const dInfo = demand.byNode[node.id];
      const grossDown = dInfo?.downstreamGrossNeed ?? 0;
      const isUsefulDownstream = dInfo?.isUsefulDownstream ?? grossDown > 0;

      // Completed / G10 fertile (non-feconde) mounts: never put in enclosure; sell or extract directly
      if ((gen === 10 || !isUsefulDownstream) && (sc.fertile.M > 0 || sc.fertile.F > 0)) {
        const fertileReason: ExtractionReason = gen === 10 ? 'g10_terminal' : 'branch_completed';
        const fertileLabel =
          gen === 10
            ? 'G10 terminale (non féconde) : à vendre ou extraire, ne pas mettre en enclos.'
            : 'Branche terminée (non féconde) : à vendre ou extraire, ne pas mettre en enclos.';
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

      // Case A: Generation 10 or 0 downstream demand (across all recipes) -> 100% useless to clone!
      if (gen === 10 || !isUsefulDownstream) {
        const reason: ExtractionReason = gen === 10 ? 'g10_terminal' : 'branch_completed';
        const reasonLabel =
          gen === 10
            ? 'G10 terminale : aucune génération supérieure, à purger avant clonage.'
            : 'Branche terminée : tous les succès utilisant cette couleur sont déjà couverts.';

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

      // Case B: Node still has downstream demand! Keep only steriles needed to cover sex deficits.
      const activeM = sc.fecond.M + sc.fertile.M;
      const activeF = sc.fecond.F + sc.fertile.F;
      const mIdealInfo = computeEffectiveCloningIdeal(node.id, 'M');
      const fIdealInfo = computeEffectiveCloningIdeal(node.id, 'F');
      const idealM = mIdealInfo.effectiveIdeal;
      const idealF = fIdealInfo.effectiveIdeal;

      const deficitM = Math.max(0, idealM - activeM);
      const deficitF = Math.max(0, idealF - activeF);

      const maxUsefulSterileM = deficitM > 0 ? deficitM * 2 : 0;
      const maxUsefulSterileF = deficitF > 0 ? deficitF * 2 : 0;

      const keepM = Math.min(stM, maxUsefulSterileM);
      const trashM = stM - keepM;

      const keepF = Math.min(stF, maxUsefulSterileF);
      const trashF = stF - keepF;

      const buildSurplusReason = (
        sex: Sex,
        active: number,
        ideal: number,
        rawIdeal: number,
        totalActive: number,
        partnerActiveOpp: number,
        keep: number,
        deficit: number
      ): string => {
        const sexIcon = sex === 'M' ? '♂' : '♀';
        const oppIcon = sex === 'M' ? '♀' : '♂';
        if (ideal === 0) {
          return `Sexe non requis : partenaire déjà couvert en ${oppIcon} (besoin 0 ${sexIcon}).`;
        }
        if (active >= ideal && active < rawIdeal) {
          return `Couleur déjà en excédent (${active} ${sexIcon} non stérile${active > 1 ? 's' : ''}, ${totalActive} au total pour ${partnerActiveOpp} partenaire${partnerActiveOpp > 1 ? 's' : ''} actif${partnerActiveOpp > 1 ? 's' : ''}).`;
        }
        if (active >= ideal) {
          return `Quota déjà couvert (${active} ${sexIcon} non stérile${active > 1 ? 's' : ''} pour un besoin de ${ideal}).`;
        }
        return `Surplus au-delà du besoin (${keep} gardées pour combler ${deficit} ${sexIcon} manquant${deficit > 1 ? 's' : ''}).`;
      };

      if (trashM > 0) {
        pushExtractionBySex(
          rawExtractions,
          node.id,
          gen,
          'sterile',
          'sex_surplus',
          buildSurplusReason(
            'M',
            activeM,
            idealM,
            mIdealInfo.ideal,
            mIdealInfo.totalActive,
            mIdealInfo.partnerActiveOpp,
            keepM,
            deficitM
          ),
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
          buildSurplusReason(
            'F',
            activeF,
            idealF,
            fIdealInfo.ideal,
            fIdealInfo.totalActive,
            fIdealInfo.partnerActiveOpp,
            keepF,
            deficitF
          ),
          0,
          trashF
        );
      }

      if (keepM > 0 || keepF > 0) {
        usefulBuckets[node.id] = {
          M: keepM,
          F: keepF,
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
          explanation: `100% garanti : 2 ${meta.byId[nodeId].name} ♂ stériles donnent toujours 1 ${meta.byId[nodeId].name} ♂ non féconde.${tooltipDetail ? ` (${tooltipDetail})` : ''}`,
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
          explanation: `100% garanti : 2 ${meta.byId[nodeId].name} ♀ stériles donnent toujours 1 ${meta.byId[nodeId].name} ♀ non féconde.${tooltipDetail ? ` (${tooltipDetail})` : ''}`,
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
          explanation: `Couleur ${meta.byId[nodeId].name} 100% garantie (50% ♂ / 50% ♀). Clique sur le sexe obtenu.${tooltipDetail ? ` (${tooltipDetail})` : ''}`,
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
        explanation: `Les deux montures sont utiles en G${gen} (tirage 50/50). Clique sur celle qui a survécu.${tooltipDetail ? ` (${tooltipDetail})` : ''}`,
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

    // Pass 4: Handle at most 1 remaining odd useful unit
    const heldForNextCycle: CloningSide[] = [];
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
              ? `Sauvetage 50/50 (même couleur) : couleur ${meta.byId[lone.nodeId].name} 100% garantie avec le surplus ${donorSexIcon} (50% ${loneSexIcon} utile / 50% ${donorSexIcon}).`
              : `Sauvetage 50/50 : tente de sauver ${meta.byId[lone.nodeId].name} (${loneSexIcon}) avec une stérile destinée à la destruction.`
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
