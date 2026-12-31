import type { Locale } from './types';

const RAW_STAT_REPLACEMENTS: ReadonlyArray<readonly [string, string]> = [
  // Multi-word stats first so shorter tokens never match partially
  ['Dommages Critiques', 'Critical Damage'],
  ['Dommages Poussée', 'Pushback Damage'],
  ['Dommages Terre', 'Earth Damage'],
  ['Dommages Feu', 'Fire Damage'],
  ['Dommages Eau', 'Water Damage'],
  ['Dommages Air', 'Air Damage'],
  ['Dommages Neutre', 'Neutral Damage'],
  ['Dommages', 'Damage'],

  ['Résistances Critiques', 'Critical Resistance'],
  ['Résistances Poussée', 'Pushback Resistance'],
  ['Résistances Neutre', 'Neutral Resistance'],
  ['Résistances Terre', 'Earth Resistance'],
  ['Résistances Feu', 'Fire Resistance'],
  ['Résistances Eau', 'Water Resistance'],
  ['Résistances Air', 'Air Resistance'],
  ['Résistance Neutre', 'Neutral Resistance'],
  ['Résistance Terre', 'Earth Resistance'],
  ['Résistance Feu', 'Fire Resistance'],
  ['Résistance Eau', 'Water Resistance'],
  ['Résistance Air', 'Air Resistance'],
  ['Résistances', 'Resistances'],
  ['Résistance', 'Resistance'],

  ['Retrait PA', 'AP Reduction'],
  ['Retrait PM', 'MP Reduction'],
  ['Esquive PA', 'AP Parry'],
  ['Esquive PM', 'MP Parry'],

  ['Vitalité', 'Vitality'],
  ['Sagesse', 'Wisdom'],
  ['Force', 'Strength'],
  ['Intelligence', 'Intelligence'],
  ['Chance', 'Chance'],
  ['Agilité', 'Agility'],
  ['Puissance', 'Power'],
  ['Critique', 'Critical'],
  ['Portée', 'Range'],
  ['Soins', 'Heals'],
  ['Tacle', 'Lock'],
  ['Fuite', 'Dodge'],
  ['Prospection', 'Prospecting'],
  ['Invocations', 'Summons'],
  ['Invocation', 'Summon'],
  ['Initiative', 'Initiative'],
  ['Neutre', 'Neutral'],
  ['Terre', 'Earth'],
  ['Feu', 'Fire'],
  ['Eau', 'Water'],
  ['Air', 'Air'],
  ['PA', 'AP'],
  ['PM', 'MP'],
];

// Use Unicode letter boundaries so accented words (Vitalité, Agilité, Poussée, …) match reliably
const STAT_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = RAW_STAT_REPLACEMENTS.map(
  ([fr, en]) => [new RegExp(`(?<!\\p{L})${fr}(?!\\p{L})`, 'gu'), en] as const
);

/**
 * Translates Dofus mount stat strings (single stat or joined string) for the given locale.
 * French strings are returned verbatim for `locale === 'fr'`.
 */
export function formatMountStats(stats: string, locale: Locale): string {
  if (locale === 'fr' || !stats) return stats;
  let result = stats;
  for (const [pattern, replacement] of STAT_REPLACEMENTS) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

/** Convenience helper for mapping a MountNode's `stats` array. */
export function formatMountStatsList(stats: readonly string[], locale: Locale): string[] {
  if (locale === 'fr') return [...stats];
  return stats.map((s) => formatMountStats(s, locale));
}
