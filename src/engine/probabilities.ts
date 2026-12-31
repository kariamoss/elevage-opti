import type { Locale } from '../i18n/types';
import {
  MakinaPolicy,
  MakinaRecommendation,
  Sex,
} from '../types/breeding';

export const GENETON_BY_GENERATION: Record<number, number> = {
  1: 2,
  2: 4,
  3: 8,
  4: 16,
  5: 30,
  6: 60,
  7: 120,
  8: 240,
  9: 500,
  10: 0,
};

/**
 * Dofus 3.7 target generation probability formula:
 * 30% base + 0.15% * (levelA + levelB) + 20% Optimakina + 20% Almanax (capped at 100%)
 */
export function computeTargetGenRate(
  levelA: number,
  levelB: number,
  useOptimakina: boolean,
  almanaxBonusActive: boolean
): number {
  const clampedA = Math.max(1, Math.min(200, levelA));
  const clampedB = Math.max(1, Math.min(200, levelB));
  const raw =
    30 +
    0.15 * (clampedA + clampedB) +
    (useOptimakina ? 20 : 0) +
    (almanaxBonusActive ? 20 : 0);
  return Math.min(100, Math.round(raw * 100) / 100);
}

/**
 * Minimum equal level on both parents to hit 100% target generation rate.
 * Returns > 200 if 100% is unreachable without Optimakina/Almanax.
 */
export function computeLevelFor100Percent(
  useOptimakina: boolean,
  almanaxBonusActive: boolean
): number {
  const bonus = (useOptimakina ? 20 : 0) + (almanaxBonusActive ? 20 : 0);
  const missing = Math.max(0, 100 - 30 - bonus);
  return Math.ceil(missing / 0.3);
}

export function computeExpectedGenetons(genA: number, genB: number): number {
  return (GENETON_BY_GENERATION[genA] ?? 0) + (GENETON_BY_GENERATION[genB] ?? 0);
}

export interface MakinaEvalContext {
  targetGen: number;
  isOddMonocolorJump: boolean;
  isMissingAchievement: boolean;
  plannedAttemptsForTarget: number;
  parentLevel: number;
  policy: MakinaPolicy;
  criticalMissingSexOnTarget: Sex | null; // Non-null only if target needs a specific sex to unblock downstream pair
}

/**
 * Community-aligned Makina advisor (Dofus 3.7 forums & Reddit):
 * - Only ONE Makina slot per mating (Optimakina vs Animakina are mutually exclusive).
 * - Never waste Makinas by default on G2-G4 (10 nuggets + boss resource > cost of volume).
 * - Never suggest Animakina on G10 (terminal generation for achievements, sex is irrelevant).
 * - Suggest Animakina on G2-G9 ONLY when there is a strict sex bottleneck on a required breeder
 *   AND base rate isn't too low on high gens (otherwise Optimakina is better first).
 * - Suggest Optimakina (+20%) from policy.optimakinaMinGen (default G7+), or on rare G5 odd jumps
 *   when <= 2 pairs are available, unless base rate already >= policy.optimakinaMaxBaseRate (or 100%).
 */
export function evaluateMakinaRecommendation(
  ctx: MakinaEvalContext,
  locale: Locale = 'fr'
): MakinaRecommendation {
  const isEn = locale === 'en';
  const {
    targetGen,
    isOddMonocolorJump,
    isMissingAchievement,
    plannedAttemptsForTarget,
    parentLevel,
    policy,
    criticalMissingSexOnTarget,
  } = ctx;

  const baseRate = computeTargetGenRate(
    parentLevel,
    parentLevel,
    false,
    policy.almanaxBonusActive
  );
  const optiRate = computeTargetGenRate(
    parentLevel,
    parentLevel,
    true,
    policy.almanaxBonusActive
  );
  const levelFor100WithOpti = computeLevelFor100Percent(
    true,
    policy.almanaxBonusActive
  );

  // 1. Check strict Animakina need (never on G10!)
  if (
    policy.enableAnimakinaOnBlock &&
    targetGen < 10 &&
    criticalMissingSexOnTarget !== null
  ) {
    // On G7-G9, only prioritize Animakina over Optimakina if baseRate is already decent (>= 65%)
    // or if Optimakina is disabled for this gen.
    const wantsOptiOnHighGen =
      targetGen >= policy.optimakinaMinGen && baseRate < 65;
    if (!wantsOptiOnHighGen) {
      const sexLabel =
        criticalMissingSexOnTarget === 'M'
          ? isEn
            ? 'Male ♂'
            : 'Mâle ♂'
          : isEn
          ? 'Female ♀'
          : 'Femelle ♀';
      return {
        type: criticalMissingSexOnTarget === 'M' ? 'animakina_M' : 'animakina_F',
        minMakinaGen: targetGen,
        effectiveRate: baseRate,
        baseRate,
        optimalLevelFor100: levelFor100WithOpti,
        reason: isEn
          ? `Critical pair block: no ${sexLabel} available for downstream breeding. Animakina G${targetGen}+ recommended to force the missing sex.`
          : `Blocage critique de paire : aucun(e) ${sexLabel} disponible pour la suite. Animakina G${targetGen}+ conseillée pour forcer le sexe manquant.`,
      };
    }
  }

  // 2. If base rate is already 100% (e.g. high level + Almanax), no Optimakina needed!
  if (baseRate >= 100) {
    return {
      type: 'none',
      minMakinaGen: targetGen,
      effectiveRate: baseRate,
      baseRate,
      optimalLevelFor100: levelFor100WithOpti,
      reason: isEn
        ? '100% already reached without Makina thanks to parent level / Almanax.'
        : '100% déjà atteint sans Makina grâce au niveau des parents / Almanax.',
    };
  }

  // 3. Rare G5 odd monocolor jump with scarce attempts (<= 2 pairs)
  if (
    policy.optimakinaMinGen <= 10 &&
    policy.enableOddG5Optimakina &&
    targetGen === 5 &&
    isOddMonocolorJump &&
    plannedAttemptsForTarget <= 2 &&
    baseRate < policy.optimakinaMaxBaseRate
  ) {
    return {
      type: 'optimakina',
      minMakinaGen: targetGen,
      effectiveRate: optiRate,
      baseRate,
      optimalLevelFor100: levelFor100WithOpti,
      reason: isEn
        ? `Rare G5 monocolor jump (${plannedAttemptsForTarget} attempt${plannedAttemptsForTarget > 1 ? 's' : ''}): Optimakina G5+ raises success rate from ${baseRate}% to ${optiRate}%.`
        : `Passage G5 monocolore rare (${plannedAttemptsForTarget} essai${plannedAttemptsForTarget > 1 ? 's' : ''}) : Optimakina G5+ monte la réussite de ${baseRate}% à ${optiRate}%.`,
    };
  }

  // 4. High generation threshold (default G7+)
  if (targetGen >= policy.optimakinaMinGen) {
    // On G9-G10 missing achievements or scarce breeders, recommend Optimakina unless already >= 95%
    const maxThreshold =
      targetGen >= 9 && (isMissingAchievement || plannedAttemptsForTarget <= 2)
        ? 95
        : policy.optimakinaMaxBaseRate;

    if (baseRate < maxThreshold) {
      const tip100 =
        levelFor100WithOpti <= 200 && parentLevel < levelFor100WithOpti
          ? isEn
            ? ` (100% guaranteed at parent lv. ${levelFor100WithOpti})`
            : ` (100% garanti si parents niv. ${levelFor100WithOpti})`
          : '';
      return {
        type: 'optimakina',
        minMakinaGen: targetGen,
        effectiveRate: optiRate,
        baseRate,
        optimalLevelFor100: levelFor100WithOpti,
        reason: isEn
          ? `Expensive G${targetGen} failure: Optimakina G${targetGen}+ raises the rate from ${baseRate}% to ${optiRate}%${tip100}.`
          : `Palier G${targetGen} coûteux en cas d'échec : Optimakina G${targetGen}+ passe le taux de ${baseRate}% à ${optiRate}%${tip100}.`,
      };
    }
  }

  // Default: No Makina (save nuggets & boss resources!)
  return {
    type: 'none',
    minMakinaGen: targetGen,
    effectiveRate: baseRate,
    baseRate,
    optimalLevelFor100: levelFor100WithOpti,
    reason:
      targetGen <= 4
        ? isEn
          ? `G${targetGen}: Makina not cost-effective (prioritize volume and cloning).`
          : `G${targetGen} : Makina non rentable (privilégier le volume et le clonage).`
        : isEn
        ? `Current rate (${baseRate}%) is sufficient without using a Makina.`
        : `Taux actuel (${baseRate}%) suffisant sans consommer de Makina.`,
  };
}
