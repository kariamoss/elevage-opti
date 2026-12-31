import { MountNode, SpeciesId } from '../types/breeding';
import { COLOR_PALETTE } from './colors';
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
  nameEn: string;
  labelPluralEn: string;
  singularPrefix: string;
  captureZone: string;
  captureTravel: CaptureTravelCommands;
  extractionResource: string;
  resourceNameEn: string;
  baseBonus: string;
  accentColor: string;
  nodes: MountNode[];
  byId: Record<string, MountNode>;
  aliasToId: Record<string, string>;
  childrenByParentId: Record<string, MountNode[]>;
  pairToChildren: Record<string, MountNode[]>; // key: sorted "parentA|parentB"
}

export type SpeciesMeta = SpeciesMetadata;

function normalizeToken(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(
      /\b(dragodindes?|dragoturkeys?|dd|dt|muldos?|seemyools?|volkornes?|rhineetles?|sauvages?|wild|et|and)\b/g,
      ' '
    )
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const COLOR_SYNONYMS: Record<string, string[]> = {
  doree: ['doree', 'dore'],
  dore: ['dore', 'doree'],
  rousse: ['rousse', 'roux'],
  roux: ['roux', 'rousse'],
  aigue_marine: ['aigue_marine', 'aiguemarine'],
  aquamarine: ['aquamarine', 'aqua_marine'],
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

function buildCaptureTravel(destination: string): CaptureTravelCommands {
  return {
    display: `/travel ${destination}`,
    copy: `/travel ${destination}`,
  };
}

function buildSpeciesMetadata(
  id: SpeciesId,
  label: string,
  labelPlural: string,
  nameEn: string,
  labelPluralEn: string,
  singularPrefix: string,
  captureZone: string,
  captureTravel: CaptureTravelCommands,
  extractionResource: string,
  resourceNameEn: string,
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

    // Register aliases: exact id, FR & EN names, swapped order, masc/fem variants
    aliasToId[node.id] = node.id;
    aliasToId[normalizeToken(node.name)] = node.id;
    aliasToId[normalizeToken(node.nameEn)] = node.id;

    if (node.colorKeys.length === 1) {
      const baseSlug = normalizeToken(node.id);
      for (const v of expandSlugVariants(baseSlug)) {
        aliasToId[v] = node.id;
      }
      const enSlug = normalizeToken(node.nameEn);
      for (const v of expandSlugVariants(enSlug)) {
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

      // Register EN bicolor variants in both orders
      const en0 = COLOR_PALETTE[node.colorKeys[0]]?.labelEn;
      const en1 = COLOR_PALETTE[node.colorKeys[1]]?.labelEn;
      if (en0 && en1) {
        const enV0List = expandSlugVariants(normalizeToken(en0));
        const enV1List = expandSlugVariants(normalizeToken(en1));
        for (const a of enV0List) {
          for (const b of enV1List) {
            aliasToId[`${a}_${b}`] = node.id;
            aliasToId[`${b}_${a}`] = node.id;
          }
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
    nameEn,
    labelPluralEn,
    singularPrefix,
    captureZone,
    captureTravel,
    extractionResource,
    resourceNameEn,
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
    'Dragoturkey',
    'Dragoturkeys',
    'une Dragodinde',
    'Territoire des dragodindes sauvages',
    buildCaptureTravel('-16,-2'),
    'Neurones de dragodinde',
    'Neurons',
    '400 Vitalité',
    'amber',
    DRAGODINDES
  ),
  muldo: buildSpeciesMetadata(
    'muldo',
    'Muldo',
    'Muldos',
    'Seemyool',
    'Seemyools',
    'un Muldo',
    'Bassin des Muldos',
    buildCaptureTravel('19,18'),
    'Ambres de muldo',
    'Ambers',
    '1 PM',
    'cyan',
    MULDOS
  ),
  volkorne: buildSpeciesMetadata(
    'volkorne',
    'Volkorne',
    'Volkornes',
    'Rhineetle',
    'Rhineetles',
    'un Volkorne',
    'Haras de Brâkmar',
    buildCaptureTravel('-26,41'),
    'Cornes de volkorne',
    'Horns',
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

  if (/\b(dragodindes?|dragoturkeys?|dd|dt)\b/.test(norm)) return 'dragodinde';
  if (/\b(muldos?|seemyools?)\b/.test(norm)) return 'muldo';
  if (/\b(volkornes?|rhineetles?)\b/.test(norm)) return 'volkorne';
  return null;
}

/**
 * Resolves a raw Dofus 3.7 COULEURS label (FR or EN, e.g. "Dragodinde Dorée",
 * "Almond and Golden Dragoturkey", "Muldo Ébène et Indigo", "Golden and Crimson Seemyool",
 * "Volkorne Aigue-Marine", "Jade Rhineetle") into canonical { species, node_id }.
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
