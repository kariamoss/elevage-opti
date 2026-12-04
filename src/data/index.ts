import { MountNode, SpeciesId } from '../types/breeding';
import { DRAGODINDES } from './dragodindes';
import { MULDOS } from './muldos';
import { VOLKORNES } from './volkornes';

export interface CaptureTravelCommands {
  display: string;
  copy: string;
}

export interface SpeciesMetadata {
  id: SpeciesId;
  label: string;
  labelPlural: string;
  singularPrefix: string;
  captureZone: string;
  captureTravel: CaptureTravelCommands;
  extractionResource: string;
  baseBonus: string;
  accentColor: string;
  nodes: MountNode[];
  byId: Record<string, MountNode>;
  aliasToId: Record<string, string>;
  childrenByParentId: Record<string, MountNode[]>;
  pairToChildren: Record<string, MountNode[]>; // key: sorted "parentA|parentB"
}

function normalizeToken(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(dragodinde|dragodindes|muldo|muldos|volkorne|volkornes|et)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const COLOR_SYNONYMS: Record<string, string[]> = {
  doree: ['doree', 'dore'],
  dore: ['dore', 'doree'],
  rousse: ['rousse', 'roux'],
  roux: ['roux', 'rousse'],
  aigue_marine: ['aigue_marine', 'aiguemarine'],
};

function expandSlugVariants(slug: string): string[] {
  if (COLOR_SYNONYMS[slug]) return COLOR_SYNONYMS[slug];
  for (const [canon, variants] of Object.entries(COLOR_SYNONYMS)) {
    if (slug.includes(canon)) {
      return variants.map((v) => slug.replace(canon, v));
    }
  }
  return [slug];
}

function buildCaptureTravel(zaap: string, destination: string): CaptureTravelCommands {
  return {
    display: `/zaap ${zaap};/travel ${destination}`,
    copy: `/zaap ${zaap};/zaap ${zaap};/travel ${destination}`,
  };
}

function buildSpeciesMetadata(
  id: SpeciesId,
  label: string,
  labelPlural: string,
  singularPrefix: string,
  captureZone: string,
  captureTravel: CaptureTravelCommands,
  extractionResource: string,
  baseBonus: string,
  accentColor: string,
  nodes: MountNode[]
): SpeciesMetadata {
  const byId: Record<string, MountNode> = {};
  const aliasToId: Record<string, string> = {};
  const childrenByParentId: Record<string, MountNode[]> = {};
  const pairToChildren: Record<string, MountNode[]> = {};

  for (const node of nodes) {
    byId[node.id] = node;
    childrenByParentId[node.id] = [];

    // Register aliases: exact id, name, swapped order, masc/fem variants
    aliasToId[node.id] = node.id;
    aliasToId[normalizeToken(node.name)] = node.id;

    if (node.colorKeys.length === 1) {
      const baseSlug = normalizeToken(node.id);
      for (const v of expandSlugVariants(baseSlug)) {
        aliasToId[v] = node.id;
      }
    } else {
      // Split bicolor keys accurately even when one key is aigue_marine
      const parts = node.colorKeys.map((k) => {
        if (id === 'dragodinde' && k === 'dore') return 'doree';
        if (id === 'dragodinde' && k === 'roux') return 'rousse';
        return k;
      });
      const v0List = expandSlugVariants(parts[0]);
      const v1List = expandSlugVariants(parts[1]);
      for (const a of v0List) {
        for (const b of v1List) {
          aliasToId[`${a}_${b}`] = node.id;
          aliasToId[`${b}_${a}`] = node.id;
        }
      }
    }
  }

  for (const node of nodes) {
    for (const [p1, p2] of node.recipes) {
      if (childrenByParentId[p1] && !childrenByParentId[p1].some((c) => c.id === node.id)) {
        childrenByParentId[p1].push(node);
      }
      if (childrenByParentId[p2] && !childrenByParentId[p2].some((c) => c.id === node.id)) {
        childrenByParentId[p2].push(node);
      }
      const pairKey = [p1, p2].sort().join('|');
      if (!pairToChildren[pairKey]) pairToChildren[pairKey] = [];
      if (!pairToChildren[pairKey].some((c) => c.id === node.id)) {
        pairToChildren[pairKey].push(node);
      }
    }
  }

  return {
    id,
    label,
    labelPlural,
    singularPrefix,
    captureZone,
    captureTravel,
    extractionResource,
    baseBonus,
    accentColor,
    nodes,
    byId,
    aliasToId,
    childrenByParentId,
    pairToChildren,
  };
}

export const SPECIES_LIST: readonly SpeciesId[] = ['dragodinde', 'muldo', 'volkorne'];

export const SPECIES_REGISTRY: Record<SpeciesId, SpeciesMetadata> = {
  dragodinde: buildSpeciesMetadata(
    'dragodinde',
    'Dragodinde',
    'Dragodindes',
    'une Dragodinde',
    'Territoire des dragodindes sauvages',
    buildCaptureTravel('-16,1', '-16,-2'),
    'Neurones de dragodinde',
    '400 Vitalité',
    'amber',
    DRAGODINDES
  ),
  muldo: buildSpeciesMetadata(
    'muldo',
    'Muldo',
    'Muldos',
    'un Muldo',
    'Bassin des Muldos',
    buildCaptureTravel('10,22', '19,18'),
    'Ambres de muldo',
    '1 PM',
    'cyan',
    MULDOS
  ),
  volkorne: buildSpeciesMetadata(
    'volkorne',
    'Volkorne',
    'Volkornes',
    'un Volkorne',
    'Haras de Brâkmar',
    buildCaptureTravel('-26,37', '-26,41'),
    'Cornes de volkorne',
    '1 PA',
    'fuchsia',
    VOLKORNES
  ),
};

export function resolveMountNodeId(species: SpeciesId, rawKey: string): string | null {
  const meta = SPECIES_REGISTRY[species];
  const cleaned = normalizeToken(rawKey);
  if (meta.aliasToId[cleaned]) return meta.aliasToId[cleaned];
  return null;
}

export interface ResolvedMountLabel {
  species: SpeciesId;
  node_id: string;
}

function detectSpeciesFromLabel(rawLabel: string): SpeciesId | null {
  const norm = rawLabel
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (/\b(dragodindes?|dd)\b/.test(norm)) return 'dragodinde';
  if (/\bmuldos?\b/.test(norm)) return 'muldo';
  if (/\bvolkornes?\b/.test(norm)) return 'volkorne';
  return null;
}

/**
 * Resolves a raw Dofus 3.7 COULEURS label (e.g. "Dragodinde Dorée", "Muldo Ébène et Indigo",
 * "Volkorne Aigue-Marine", "Dragodinde Amande et Rousse") into canonical { species, node_id }.
 */
export function resolveMountLabel(
  rawLabel: string,
  fallbackSpecies?: SpeciesId
): ResolvedMountLabel | null {
  if (!rawLabel || typeof rawLabel !== 'string') return null;

  const detectedSpecies = detectSpeciesFromLabel(rawLabel) ?? fallbackSpecies ?? null;
  if (!detectedSpecies) return null;

  const nodeId = resolveMountNodeId(detectedSpecies, rawLabel);
  if (!nodeId) return null;

  return {
    species: detectedSpecies,
    node_id: nodeId,
  };
}

export { DRAGODINDES, MULDOS, VOLKORNES };
