import { SpeciesId } from '../types/breeding';

export interface ColorVisual {
  key: string;
  hex: string;
  labelMasc: string;
  labelFem: string;
}

export const COLOR_PALETTE: Record<string, ColorVisual> = {
  amande: { key: 'amande', hex: '#ffebcd', labelMasc: 'Amande', labelFem: 'Amande' },
  dore: { key: 'dore', hex: '#ffd700', labelMasc: 'Doré', labelFem: 'Dorée' },
  roux: { key: 'roux', hex: '#ff8c00', labelMasc: 'Roux', labelFem: 'Rousse' },
  ebene: { key: 'ebene', hex: '#130000', labelMasc: 'Ébène', labelFem: 'Ébène' },
  indigo: { key: 'indigo', hex: '#4b0082', labelMasc: 'Indigo', labelFem: 'Indigo' },
  pourpre: { key: 'pourpre', hex: '#dc143c', labelMasc: 'Pourpre', labelFem: 'Pourpre' },
  orchidee: { key: 'orchidee', hex: '#f200f2', labelMasc: 'Orchidée', labelFem: 'Orchidée' },
  ivoire: { key: 'ivoire', hex: '#fffff0', labelMasc: 'Ivoire', labelFem: 'Ivoire' },
  turquoise: { key: 'turquoise', hex: '#40e0d0', labelMasc: 'Turquoise', labelFem: 'Turquoise' },
  emeraude: { key: 'emeraude', hex: '#32cd32', labelMasc: 'Émeraude', labelFem: 'Émeraude' },
  prune: { key: 'prune', hex: '#dda0dd', labelMasc: 'Prune', labelFem: 'Prune' },
  // Muldo G9
  ambre: { key: 'ambre', hex: '#f5a618', labelMasc: 'Ambre', labelFem: 'Ambre' },
  corail: { key: 'corail', hex: '#f88358', labelMasc: 'Corail', labelFem: 'Corail' },
  azur: { key: 'azur', hex: '#288cf8', labelMasc: 'Azur', labelFem: 'Azur' },
  aigue_marine: { key: 'aigue_marine', hex: '#60e0d8', labelMasc: 'Aigue-marine', labelFem: 'Aigue-marine' },
  // Volkorne G9
  jade: { key: 'jade', hex: '#5fb644', labelMasc: 'Jade', labelFem: 'Jade' },
  rubis: { key: 'rubis', hex: '#c11525', labelMasc: 'Rubis', labelFem: 'Rubis' },
  saphir: { key: 'saphir', hex: '#495dd3', labelMasc: 'Saphir', labelFem: 'Saphir' },
  amethyste: { key: 'amethyste', hex: '#a472be', labelMasc: 'Améthyste', labelFem: 'Améthyste' },
};

/** Official per-species primary body colors (from Dofus game look data / sprites). */
export const SPECIES_COLOR_HEX: Record<SpeciesId, Record<string, string>> = {
  dragodinde: {
    amande: '#ffebcd',
    dore: '#ffd700',
    roux: '#ff8c00',
    ebene: '#130000',
    indigo: '#4b0082',
    pourpre: '#dc143c',
    orchidee: '#f200f2',
    ivoire: '#fffff0',
    turquoise: '#40e0d0',
    emeraude: '#32cd32',
    prune: '#dda0dd',
  },
  muldo: {
    ebene: '#1a1004',
    indigo: '#757fcb',
    pourpre: '#6b1c23',
    orchidee: '#da70d6',
    dore: '#e6b100',
    roux: '#c16100',
    amande: '#d8ca7c',
    ivoire: '#f7f7e5',
    turquoise: '#27c2f7',
    prune: '#660099',
    emeraude: '#287223',
    ambre: '#f5a618',
    corail: '#f88358',
    azur: '#288cf8',
    aigue_marine: '#60e0d8',
  },
  volkorne: {
    ebene: '#392a30',
    indigo: '#5d00a2',
    pourpre: '#7b2027',
    orchidee: '#eab1e8',
    roux: '#d8620b',
    amande: '#dfccc6',
    ivoire: '#f7f7e5',
    turquoise: '#079cce',
    prune: '#a11867',
    emeraude: '#318957',
    dore: '#e7bd42',
    jade: '#5fb644',
    rubis: '#c11525',
    saphir: '#495dd3',
    amethyste: '#a472be',
  },
};

export function getSpeciesColorHex(species: SpeciesId, colorKey: string): string {
  return SPECIES_COLOR_HEX[species][colorKey] ?? COLOR_PALETTE[colorKey]?.hex ?? '#71717a';
}

export function canonicalPairKey(c1: string, c2: string): string {
  return [c1, c2].sort().join('_');
}

export function orderByColorPrecedence<T extends { key: string }>(
  a: T,
  b: T,
  order: readonly string[]
): [T, T] {
  const ia = order.indexOf(a.key);
  const ib = order.indexOf(b.key);
  if (ia === -1 || ib === -1) {
    throw new Error(`Missing color precedence for ${a.key} or ${b.key}`);
  }
  return ia <= ib ? [a, b] : [b, a];
}
