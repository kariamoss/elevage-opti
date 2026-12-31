import { MountNode } from '../types/breeding';
import { COLOR_PALETTE, getSpeciesColorHex, orderByColorPrecedence } from './colors';

/** Official Dofus precedence order for Muldo bicolor names. */
const MULDO_COLOR_ORDER: readonly string[] = [
  'ambre',
  'corail',
  'azur',
  'aigue_marine',
  'prune',
  'turquoise',
  'roux',
  'dore',
  'ebene',
  'indigo',
  'orchidee',
  'pourpre',
  'amande',
  'ivoire',
  'emeraude',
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

const MULDO_MONOS: MonoSpec[] = [
  { key: 'ebene', idSlug: 'ebene', gen: 1, monoStat: '18% Résistance Air', biStat: '10% Résistance Air', recipes: [] },
  { key: 'indigo', idSlug: 'indigo', gen: 1, monoStat: '18% Résistance Eau', biStat: '10% Résistance Eau', recipes: [] },
  { key: 'pourpre', idSlug: 'pourpre', gen: 1, monoStat: '18% Résistance Terre', biStat: '10% Résistance Terre', recipes: [] },
  { key: 'orchidee', idSlug: 'orchidee', gen: 1, monoStat: '18% Résistance Feu', biStat: '10% Résistance Feu', recipes: [] },
  { key: 'dore', idSlug: 'dore', gen: 1, monoStat: '70 Puissance', biStat: '60 Puissance', recipes: [] },
  {
    key: 'roux',
    idSlug: 'roux',
    gen: 3,
    monoStat: '50 Tacle',
    biStat: '40 Tacle',
    recipes: [
      [bi('dore', 'pourpre'), bi('dore', 'indigo')],
      [bi('dore', 'pourpre'), bi('dore', 'ebene')],
      [bi('dore', 'pourpre'), bi('dore', 'orchidee')],
      [bi('dore', 'orchidee'), bi('dore', 'indigo')],
      [bi('dore', 'orchidee'), bi('dore', 'ebene')],
      [bi('dore', 'ebene'), bi('dore', 'indigo')],
    ],
  },
  {
    key: 'amande',
    idSlug: 'amande',
    gen: 3,
    monoStat: '50 Fuite',
    biStat: '40 Fuite',
    recipes: [
      [bi('indigo', 'pourpre'), bi('ebene', 'orchidee')],
      [bi('ebene', 'pourpre'), bi('indigo', 'orchidee')],
      [bi('orchidee', 'pourpre'), bi('ebene', 'indigo')],
    ],
  },
  {
    key: 'ivoire',
    idSlug: 'ivoire',
    gen: 5,
    monoStat: '50 Esquive PA',
    biStat: '40 Esquive PA',
    recipes: [
      [bi('roux', 'dore'), bi('ebene', 'amande')],
      [bi('roux', 'dore'), bi('indigo', 'amande')],
      [bi('roux', 'dore'), bi('orchidee', 'amande')],
      [bi('roux', 'dore'), bi('pourpre', 'amande')],
      [bi('roux', 'amande'), bi('ebene', 'amande')],
      [bi('roux', 'amande'), bi('pourpre', 'amande')],
      [bi('roux', 'amande'), bi('indigo', 'amande')],
      [bi('roux', 'amande'), bi('orchidee', 'amande')],
    ],
  },
  {
    key: 'turquoise',
    idSlug: 'turquoise',
    gen: 5,
    monoStat: '50 Esquive PM',
    biStat: '40 Esquive PM',
    recipes: [
      [bi('dore', 'amande'), bi('roux', 'ebene')],
      [bi('dore', 'amande'), bi('roux', 'orchidee')],
      [bi('dore', 'amande'), bi('roux', 'pourpre')],
      [bi('dore', 'amande'), bi('roux', 'indigo')],
      [bi('roux', 'amande'), bi('roux', 'ebene')],
      [bi('roux', 'amande'), bi('roux', 'indigo')],
      [bi('roux', 'amande'), bi('roux', 'orchidee')],
      [bi('roux', 'amande'), bi('roux', 'pourpre')],
    ],
  },
  {
    key: 'prune',
    idSlug: 'prune',
    gen: 7,
    monoStat: '12% Critique',
    biStat: '8% Critique',
    recipes: [
      [bi('ebene', 'ivoire'), bi('turquoise', 'pourpre')],
      [bi('indigo', 'ivoire'), bi('turquoise', 'orchidee')],
      [bi('orchidee', 'ivoire'), bi('turquoise', 'indigo')],
      [bi('pourpre', 'ivoire'), bi('turquoise', 'ebene')],
    ],
  },
  {
    key: 'emeraude',
    idSlug: 'emeraude',
    gen: 7,
    monoStat: '40 Dommages Critiques',
    biStat: '30 Dommages Critiques',
    recipes: [
      [bi('turquoise', 'ivoire'), bi('turquoise', 'dore')],
      [bi('turquoise', 'ivoire'), bi('turquoise', 'roux')],
      [bi('turquoise', 'ivoire'), bi('amande', 'ivoire')],
      [bi('turquoise', 'ivoire'), bi('dore', 'ivoire')],
      [bi('turquoise', 'ivoire'), bi('turquoise', 'amande')],
      [bi('turquoise', 'amande'), bi('roux', 'ivoire')],
      [bi('turquoise', 'amande'), bi('dore', 'ivoire')],
      [bi('dore', 'ivoire'), bi('turquoise', 'roux')],
    ],
  },
  {
    key: 'ambre',
    idSlug: 'ambre',
    gen: 9,
    monoStat: '40 Dommages Terre',
    biStat: '30 Dommages Terre',
    recipes: [
      [bi('pourpre', 'emeraude'), bi('roux', 'emeraude')],
      [bi('orchidee', 'emeraude'), bi('amande', 'emeraude')],
      [bi('indigo', 'emeraude'), bi('ivoire', 'emeraude')],
      [bi('ebene', 'emeraude'), bi('turquoise', 'emeraude')],
      [bi('dore', 'emeraude'), bi('prune', 'emeraude')],
    ],
  },
  {
    key: 'corail',
    idSlug: 'corail',
    gen: 9,
    monoStat: '40 Dommages Feu',
    biStat: '30 Dommages Feu',
    recipes: [
      [bi('prune', 'pourpre'), bi('prune', 'roux')],
      [bi('prune', 'orchidee'), bi('prune', 'amande')],
      [bi('prune', 'indigo'), bi('prune', 'ivoire')],
      [bi('prune', 'ebene'), bi('prune', 'turquoise')],
      [bi('prune', 'dore'), bi('prune', 'emeraude')],
    ],
  },
  {
    key: 'azur',
    idSlug: 'azur',
    gen: 9,
    monoStat: '40 Dommages Eau',
    biStat: '30 Dommages Eau',
    recipes: [
      [bi('pourpre', 'emeraude'), bi('prune', 'roux')],
      [bi('orchidee', 'emeraude'), bi('prune', 'amande')],
      [bi('indigo', 'emeraude'), bi('prune', 'ivoire')],
      [bi('ebene', 'emeraude'), bi('prune', 'turquoise')],
      [bi('dore', 'emeraude'), bi('prune', 'ivoire')],
    ],
  },
  {
    key: 'aigue_marine',
    idSlug: 'aigue_marine',
    gen: 9,
    monoStat: '40 Dommages Air',
    biStat: '30 Dommages Air',
    recipes: [
      [bi('prune', 'pourpre'), bi('roux', 'emeraude')],
      [bi('prune', 'orchidee'), bi('amande', 'emeraude')],
      [bi('prune', 'indigo'), bi('ivoire', 'emeraude')],
      [bi('prune', 'ebene'), bi('turquoise', 'emeraude')],
      [bi('prune', 'dore'), bi('turquoise', 'emeraude')],
    ],
  },
];

function buildMuldos(): MountNode[] {
  const nodes: MountNode[] = [];

  for (const oddGen of [1, 3, 5, 7, 9]) {
    const newMonos = MULDO_MONOS.filter((m) => m.gen === oddGen);
    const prevMonos = MULDO_MONOS.filter((m) => m.gen < oddGen);

    for (const m of newMonos) {
      const col = COLOR_PALETTE[m.key];
      nodes.push({
        id: m.idSlug,
        name: col.labelMasc,
        nameEn: col.labelEn,
        species: 'muldo',
        generation: oddGen,
        colors: [getSpeciesColorHex('muldo', m.key)],
        colorKeys: [m.key],
        stats: ['1 PM', m.monoStat],
        recipes: m.recipes,
      });
    }

    const evenGen = oddGen + 1;
    for (const mNew of newMonos) {
      for (const mOld of prevMonos) {
        const [first, second] = orderByColorPrecedence(mNew, mOld, MULDO_COLOR_ORDER);
        const cf = COLOR_PALETTE[first.key];
        const cs = COLOR_PALETTE[second.key];
        nodes.push({
          id: bi(first.idSlug, second.idSlug),
          name: `${cf.labelMasc}-${cs.labelMasc}`,
          nameEn: `${cf.labelEn} and ${cs.labelEn}`,
          species: 'muldo',
          generation: evenGen,
          colors: [
            getSpeciesColorHex('muldo', first.key),
            getSpeciesColorHex('muldo', second.key),
          ],
          colorKeys: [first.key, second.key],
          stats: ['1 PM', first.biStat, second.biStat],
          recipes: [[first.idSlug, second.idSlug]],
        });
      }
    }

    for (let i = 0; i < newMonos.length; i++) {
      for (let j = i + 1; j < newMonos.length; j++) {
        const [first, second] = orderByColorPrecedence(
          newMonos[i],
          newMonos[j],
          MULDO_COLOR_ORDER
        );
        const cf = COLOR_PALETTE[first.key];
        const cs = COLOR_PALETTE[second.key];
        nodes.push({
          id: bi(first.idSlug, second.idSlug),
          name: `${cf.labelMasc}-${cs.labelMasc}`,
          nameEn: `${cf.labelEn} and ${cs.labelEn}`,
          species: 'muldo',
          generation: evenGen,
          colors: [
            getSpeciesColorHex('muldo', first.key),
            getSpeciesColorHex('muldo', second.key),
          ],
          colorKeys: [first.key, second.key],
          stats: ['1 PM', first.biStat, second.biStat],
          recipes: [[first.idSlug, second.idSlug]],
        });
      }
    }
  }

  return nodes;
}

export const MULDOS: MountNode[] = buildMuldos();
