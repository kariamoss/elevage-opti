import { SPECIES_REGISTRY } from '../data';
import { MountNode, SpeciesId } from '../types/breeding';

export interface PossibleFailureOutcomes {
  parents: MountNode[];
  crossAndDirect: MountNode[];
  ancestors: MountNode[];
  allNonTarget: MountNode[];
}

function getImmediateTreeNodes(
  node: MountNode,
  byId: Record<string, MountNode>
): { all: MountNode[]; ancestorCounts: Map<string, number> } {
  const ancestorCounts = new Map<string, number>();
  for (const [p1, p2] of node.recipes) {
    ancestorCounts.set(p1, (ancestorCounts.get(p1) ?? 0) + 1);
    ancestorCounts.set(p2, (ancestorCounts.get(p2) ?? 0) + 1);
  }

  const all: MountNode[] = [node];
  for (const id of ancestorCounts.keys()) {
    const anc = byId[id];
    if (anc && anc.id !== node.id) all.push(anc);
  }
  return { all, ancestorCounts };
}

/**
 * Computes all plausible Dofus 3.7 non-target ("Autres") birth outcomes for a pair
 * based on the parents themselves, cross-pairings between both immediate trees
 * (parents + grandparents), and direct genetic ancestors.
 */
export function getPossibleFailureOutcomes(
  species: SpeciesId,
  maleId: string,
  femaleId: string,
  targetId: string
): PossibleFailureOutcomes {
  const meta = SPECIES_REGISTRY[species];
  const maleNode = meta.byId[maleId];
  const femaleNode = meta.byId[femaleId];

  const seen = new Set<string>([targetId]);
  const parents: MountNode[] = [];
  const crossAndDirect: MountNode[] = [];
  const ancestors: MountNode[] = [];

  if (maleNode && !seen.has(maleNode.id)) {
    seen.add(maleNode.id);
    parents.push(maleNode);
  }
  if (femaleNode && !seen.has(femaleNode.id)) {
    seen.add(femaleNode.id);
    parents.push(femaleNode);
  }

  if (maleNode && femaleNode) {
    const treeA = getImmediateTreeNodes(maleNode, meta.byId);
    const treeB = getImmediateTreeNodes(femaleNode, meta.byId);

    // Cross-pairings between treeA and treeB (e.g. Pourpre-Orchidée x Orchidée-Indigo -> Pourpre-Indigo)
    for (const nodeA of treeA.all) {
      for (const nodeB of treeB.all) {
        const pairKey = [nodeA.id, nodeB.id].sort().join('|');
        const children = meta.pairToChildren[pairKey] ?? [];
        for (const child of children) {
          if (!seen.has(child.id)) {
            seen.add(child.id);
            crossAndDirect.push(child);
          }
        }
      }
    }

    // Direct genetic ancestors (grandparents of the baby)
    const sharedWeight = new Map<string, number>();
    for (const [id, cnt] of treeA.ancestorCounts.entries()) {
      sharedWeight.set(id, (sharedWeight.get(id) ?? 0) + cnt + 10);
    }
    for (const [id, cnt] of treeB.ancestorCounts.entries()) {
      const hadA = sharedWeight.has(id);
      sharedWeight.set(id, (sharedWeight.get(id) ?? 0) + cnt + (hadA ? 100 : 10));
    }

    for (const id of sharedWeight.keys()) {
      if (seen.has(id)) continue;
      const anc = meta.byId[id];
      if (anc) {
        seen.add(id);
        ancestors.push(anc);
      }
    }

    crossAndDirect.sort(
      (a, b) => b.generation - a.generation || a.name.localeCompare(b.name, 'fr')
    );
    ancestors.sort(
      (a, b) =>
        (sharedWeight.get(b.id) ?? 0) - (sharedWeight.get(a.id) ?? 0) ||
        b.generation - a.generation ||
        a.name.localeCompare(b.name, 'fr')
    );
  }

  const allNonTarget = meta.nodes
    .filter((n) => n.id !== targetId)
    .slice()
    .sort((a, b) => a.generation - b.generation || a.name.localeCompare(b.name, 'fr'));

  return { parents, crossAndDirect, ancestors, allNonTarget };
}
