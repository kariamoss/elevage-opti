import { MountNode } from '../types/breeding';
import { COLOR_PALETTE, getSpeciesColorHex, orderByColorPrecedence } from './colors';

/** Official Dofus precedence order for Volkorne bicolor names. */
const VOLKORNE_COLOR_ORDER: readonly string[] = [
  'jade',
  'rubis',
  'saphir',
  'amethyste',
  'dore',
  'prune',
  'emeraude',
  'amande',
  'roux',
  'ivoire',
  'turquoise',
  'pourpre',
  'orchidee',
  'indigo',
  'ebene',
];

interface MonoSpec {
  key: string;
  idSlug: string;
  gen: number;
  monoStat: string;
  biStat: string;
  recipes: [string, string][];
}

function bi(a: string, b: string): string {
  return [a, b].sort().join('_');
}

const VOLKORNE_MONOS: MonoSpec[] = [
  { key: 'ebene', idSlug: 'ebene', gen: 1, monoStat: '90 Agilité', biStat: '70 Agilité', recipes: [] },
  { key: 'indigo', idSlug: 'indigo', gen: 1, monoStat: '90 Chance', biStat: '70 Chance', recipes: [] },
  { key: 'pourpre', idSlug: 'pourpre', gen: 1, monoStat: '90 Force', biStat: '70 Force', recipes: [] },
  { key: 'orchidee', idSlug: 'orchidee', gen: 1, monoStat: '90 Intelligence', biStat: '70 Intelligence', recipes: [] },
  {
    key: 'roux',
    idSlug: 'roux',
    gen: 3,
    monoStat: '70 Dommages Poussée',
    biStat: '50 Dommages Poussée',
    recipes: [
      [bi('pourpre', 'orchidee'), bi('pourpre', 'indigo')],
      [bi('pourpre', 'orchidee'), bi('pourpre', 'ebene')],
      [bi('pourpre', 'ebene'), bi('pourpre', 'indigo')],
    ],
  },
  {
    key: 'amande',
    idSlug: 'amande',
    gen: 3,
    monoStat: '90 Résistances Poussée',
    biStat: '70 Résistances Poussée',
    recipes: [
      [bi('pourpre', 'ebene'), bi('orchidee', 'ebene')],
      [bi('pourpre', 'ebene'), bi('indigo', 'ebene')],
      [bi('indigo', 'ebene'), bi('orchidee', 'ebene')],
    ],
  },
  {
    key: 'ivoire',
    idSlug: 'ivoire',
    gen: 3,
    monoStat: '40 Retrait PA',
    biStat: '30 Retrait PA',
    recipes: [
      [bi('pourpre', 'indigo'), bi('indigo', 'ebene')],
      [bi('pourpre', 'indigo'), bi('orchidee', 'indigo')],
      [bi('orchidee', 'indigo'), bi('indigo', 'ebene')],
    ],
  },
  {
    key: 'turquoise',
    idSlug: 'turquoise',
    gen: 3,
    monoStat: '40 Retrait PM',
    biStat: '30 Retrait PM',
    recipes: [
      [bi('pourpre', 'orchidee'), bi('orchidee', 'ebene')],
      [bi('pourpre', 'orchidee'), bi('orchidee', 'indigo')],
      [bi('orchidee', 'indigo'), bi('orchidee', 'ebene')],
    ],
  },
  {
    key: 'prune',
    idSlug: 'prune',
    gen: 5,
    monoStat: '60 Résistances Critiques',
    biStat: '45 Résistances Critiques',
    recipes: [
      [bi('amande', 'roux'), bi('amande', 'pourpre')],
      [bi('amande', 'roux'), bi('amande', 'orchidee')],
      [bi('amande', 'roux'), bi('amande', 'indigo')],
      [bi('amande', 'roux'), bi('amande', 'ebene')],
      [bi('amande', 'roux'), bi('amande', 'turquoise')],
      [bi('amande', 'roux'), bi('amande', 'ivoire')],
      [bi('amande', 'roux'), bi('roux', 'pourpre')],
      [bi('amande', 'roux'), bi('roux', 'orchidee')],
      [bi('amande', 'roux'), bi('roux', 'indigo')],
      [bi('amande', 'roux'), bi('roux', 'ebene')],
      [bi('amande', 'roux'), bi('roux', 'ivoire')],
      [bi('amande', 'roux'), bi('roux', 'turquoise')],
    ],
  },
  {
    key: 'emeraude',
    idSlug: 'emeraude',
    gen: 5,
    monoStat: '9% Critique',
    biStat: '7% Critique',
    recipes: [
      [bi('ivoire', 'turquoise'), bi('ivoire', 'orchidee')],
      [bi('ivoire', 'turquoise'), bi('ivoire', 'indigo')],
      [bi('ivoire', 'turquoise'), bi('ivoire', 'ebene')],
      [bi('ivoire', 'turquoise'), bi('ivoire', 'pourpre')],
      [bi('ivoire', 'turquoise'), bi('amande', 'ivoire')],
      [bi('ivoire', 'turquoise'), bi('roux', 'ivoire')],
      [bi('ivoire', 'turquoise'), bi('roux', 'turquoise')],
      [bi('ivoire', 'turquoise'), bi('turquoise', 'orchidee')],
      [bi('ivoire', 'turquoise'), bi('turquoise', 'pourpre')],
      [bi('ivoire', 'turquoise'), bi('turquoise', 'indigo')],
      [bi('ivoire', 'turquoise'), bi('turquoise', 'ebene')],
      [bi('ivoire', 'turquoise'), bi('amande', 'turquoise')],
    ],
  },
  {
    key: 'dore',
    idSlug: 'dore',
    gen: 7,
    monoStat: '250 Vitalité',
    biStat: '200 Vitalité',
    recipes: [
      [bi('prune', 'pourpre'), bi('emeraude', 'roux')],
      [bi('prune', 'orchidee'), bi('emeraude', 'turquoise')],
      [bi('prune', 'indigo'), bi('emeraude', 'ivoire')],
      [bi('prune', 'ebene'), bi('emeraude', 'amande')],
      [bi('prune', 'amande'), bi('emeraude', 'ebene')],
      [bi('prune', 'turquoise'), bi('emeraude', 'orchidee')],
      [bi('prune', 'roux'), bi('emeraude', 'pourpre')],
      [bi('prune', 'ivoire'), bi('emeraude', 'indigo')],
    ],
  },
  {
    key: 'jade',
    idSlug: 'jade',
    gen: 9,
    monoStat: '14% Résistance Terre',
    biStat: '8% Résistance Terre',
    recipes: [
      [bi('dore', 'pourpre'), bi('prune', 'emeraude')],
      [bi('dore', 'prune'), bi('dore', 'roux')],
    ],
  },
  {
    key: 'rubis',
    idSlug: 'rubis',
    gen: 9,
    monoStat: '14% Résistance Feu',
    biStat: '8% Résistance Feu',
    recipes: [
      [bi('dore', 'orchidee'), bi('prune', 'emeraude')],
      [bi('dore', 'prune'), bi('dore', 'amande')],
    ],
  },
  {
    key: 'saphir',
    idSlug: 'saphir',
    gen: 9,
    monoStat: '14% Résistance Eau',
    biStat: '8% Résistance Eau',
    recipes: [
      [bi('dore', 'indigo'), bi('prune', 'emeraude')],
      [bi('dore', 'emeraude'), bi('dore', 'turquoise')],
    ],
  },
  {
    key: 'amethyste',
    idSlug: 'amethyste',
    gen: 9,
    monoStat: '14% Résistance Air',
    biStat: '8% Résistance Air',
    recipes: [
      [bi('dore', 'ebene'), bi('prune', 'emeraude')],
      [bi('dore', 'emeraude'), bi('dore', 'ivoire')],
    ],
  },
];

function buildVolkornes(): MountNode[] {
  const nodes: MountNode[] = [];

  for (const oddGen of [1, 3, 5, 7, 9]) {
    const newMonos = VOLKORNE_MONOS.filter((m) => m.gen === oddGen);
    const prevMonos = VOLKORNE_MONOS.filter((m) => m.gen < oddGen);

    for (const m of newMonos) {
      const col = COLOR_PALETTE[m.key];
      nodes.push({
        id: m.idSlug,
        name: col.labelMasc,
        nameEn: col.labelEn,
        species: 'volkorne',
        generation: oddGen,
        colors: [getSpeciesColorHex('volkorne', m.key)],
        colorKeys: [m.key],
        stats: ['1 PA', m.monoStat],
        recipes: m.recipes,
      });
    }

    const evenGen = oddGen + 1;
    for (const mNew of newMonos) {
      for (const mOld of prevMonos) {
        const [first, second] = orderByColorPrecedence(mNew, mOld, VOLKORNE_COLOR_ORDER);
        const cf = COLOR_PALETTE[first.key];
        const cs = COLOR_PALETTE[second.key];
        nodes.push({
          id: bi(first.idSlug, second.idSlug),
          name: `${cf.labelMasc}-${cs.labelMasc}`,
          nameEn: `${cf.labelEn} and ${cs.labelEn}`,
          species: 'volkorne',
          generation: evenGen,
          colors: [
            getSpeciesColorHex('volkorne', first.key),
            getSpeciesColorHex('volkorne', second.key),
          ],
          colorKeys: [first.key, second.key],
          stats: ['1 PA', first.biStat, second.biStat],
          recipes: [[first.idSlug, second.idSlug]],
        });
      }
    }

    for (let i = 0; i < newMonos.length; i++) {
      for (let j = i + 1; j < newMonos.length; j++) {
        const [first, second] = orderByColorPrecedence(
          newMonos[i],
          newMonos[j],
          VOLKORNE_COLOR_ORDER
        );
        const cf = COLOR_PALETTE[first.key];
        const cs = COLOR_PALETTE[second.key];
        nodes.push({
          id: bi(first.idSlug, second.idSlug),
          name: `${cf.labelMasc}-${cs.labelMasc}`,
          nameEn: `${cf.labelEn} and ${cs.labelEn}`,
          species: 'volkorne',
          generation: evenGen,
          colors: [
            getSpeciesColorHex('volkorne', first.key),
            getSpeciesColorHex('volkorne', second.key),
          ],
          colorKeys: [first.key, second.key],
          stats: ['1 PA', first.biStat, second.biStat],
          recipes: [[first.idSlug, second.idSlug]],
        });
      }
    }
  }

  return nodes;
}

export const VOLKORNES: MountNode[] = buildVolkornes();
