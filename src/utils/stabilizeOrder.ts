/**
 * Preserves the visible order of items during repeated user actions so clicking
 * action buttons never causes rows or cards to jump under the cursor.
 *
 * Removed items keep a tombstone in `nextAnchoredKeys` so an Undo (Ctrl+Z)
 * restores them to their original slot; newly added items are appended at the end.
 * If no anchored key overlaps with the current items, the fresh order is adopted.
 */
export function stabilizeOrderByKey<T>(
  items: T[],
  getKey: (item: T) => string,
  anchoredKeys: string[] | undefined
): { orderedItems: T[]; nextAnchoredKeys: string[] } {
  if (!anchoredKeys || anchoredKeys.length === 0) {
    return { orderedItems: items, nextAnchoredKeys: items.map(getKey) };
  }

  const byKey = new Map(items.map((item) => [getKey(item), item]));
  const hasAnyOverlap = anchoredKeys.some((key) => byKey.has(key));
  if (!hasAnyOverlap) {
    return { orderedItems: items, nextAnchoredKeys: items.map(getKey) };
  }

  const orderedItems: T[] = [];
  const seen = new Set<string>();

  for (const key of anchoredKeys) {
    const item = byKey.get(key);
    if (item) {
      orderedItems.push(item);
      seen.add(key);
    }
  }

  const nextAnchoredKeys = [...anchoredKeys];
  for (const item of items) {
    const key = getKey(item);
    if (!seen.has(key)) {
      orderedItems.push(item);
      nextAnchoredKeys.push(key);
      seen.add(key);
    }
  }

  return { orderedItems, nextAnchoredKeys };
}
