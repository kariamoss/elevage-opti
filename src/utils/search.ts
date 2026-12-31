import { MountNode } from '../types/breeding';

/**
 * Normalizes text for case-insensitive and accent-insensitive matching
 * (e.g. "Ébène" and "ebene" both normalize to "ebene").
 */
export function normalizeSearchText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/[-\s]+/g, ' ')
    .trim();
}

/**
 * Builds a predicate checking that all whitespace-separated normalized terms
 * in `query` appear in the target string (case- and accent-insensitive).
 */
export function createSearchMatcher(query: string): (target: string) => boolean {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return () => true;
  const terms = normQuery.split(' ');
  return (target: string) => {
    const normTarget = normalizeSearchText(target);
    return terms.every((term) => normTarget.includes(term));
  };
}

/**
 * Builds a MountNode predicate matching FR & EN names, stats, and optionally `g<generation>`.
 */
export function createMountSearchMatcher(
  query: string,
  options: { includeGeneration?: boolean } = {}
): (node: MountNode) => boolean {
  const { includeGeneration = true } = options;
  const matchText = createSearchMatcher(query);
  return (node: MountNode) => {
    const names = `${node.name} ${node.nameEn ?? ''}`;
    const target = includeGeneration
      ? `${names} g${node.generation} ${node.stats.join(' ')}`
      : `${names} ${node.stats.join(' ')}`;
    return matchText(target);
  };
}
