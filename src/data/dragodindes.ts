import { MountNode } from '../types/breeding';
import { COLOR_PALETTE, getSpeciesColorHex, orderByColorPrecedence } from './colors';

/** Official Dofus precedence order for Dragodinde bicolor names. */
const DD_COLOR_ORDER: readonly string[] = [
  'prune',
  'amande',
  'dore',
  'ebene',
  'emeraude',
  'indigo',
  'ivoire',
  'turquoise',
  'orchidee',
  'pourpre',
  'roux',
];

interface MonoSpec {
  key: string;
  idSlug: string;
  gen: number;
  monoStat: string;
  biStat: string;
  recipes: [string, string][];
}

const DD_MONOS: MonoSpec[] = [
  { key: 'amande', idSlug: 'amande', gen: 1, monoStat: '1700 Initiative', biStat: '1200 Initiative', recipes: [] },
  { key: 'dore', idSlug: 'doree', gen: 1, monoStat: '2 Invocations', biStat: '1 Invocation', recipes: [] },
  { key: 'roux', idSlug: 'rousse', gen: 1, monoStat: '60 Soins', biStat: '45 Soins', recipes: [] },
  {
    key: 'ebene',
    idSlug: 'ebene',
    gen: 3,
    monoStat: '120 Agilité',
    biStat: '90 Agilité',
    recipes: [['amande_doree', 'doree_rousse']],
  },
  {
    key: 'indigo',
    idSlug: 'indigo',
    gen: 3,
    monoStat: '120 Chance',
    biStat: '90 Chance',
    recipes: [['amande_doree', 'amande_rousse']],
  },
  {
    key: 'pourpre',
    idSlug: 'pourpre',
    gen: 5,
    monoStat: '120 Force',
    biStat: '90 Force',
    recipes: [['ebene_indigo', 'amande_rousse']],
  },
  {
    key: 'orchidee',
    idSlug: 'orchidee',
    gen: 5,
    monoStat: '120 Intelligence',
    biStat: '90 Intelligence',
    recipes: [['ebene_indigo', 'doree_rousse']],
  },
  {
    key: 'ivoire',
    idSlug: 'ivoire',
    gen: 7,
    monoStat: '90 Puissance',
    biStat: '70 Puissance',
    recipes: [['indigo_pourpre', 'orchidee_pourpre']],
  },
  {
    key: 'turquoise',
    idSlug: 'turquoise',
    gen: 7,
    monoStat: '90 Prospection',
    biStat: '70 Prospection',
    recipes: [['ebene_orchidee', 'orchidee_pourpre']],
  },
  {
    key: 'emeraude',
    idSlug: 'emeraude',
    gen: 9,
    monoStat: '14% Critique',
    biStat: '10% Critique',
    recipes: [['ivoire_pourpre', 'ivoire_turquoise']],
  },
  {
    key: 'prune',
    idSlug: 'prune',
    gen: 9,
    monoStat: '2 Portée',
    biStat: '1 Portée',
    recipes: [['ivoire_turquoise', 'orchidee_turquoise']],
  },
];

function buildBicolorId(s1: string, s2: string): string {
  return [s1, s2].sort().join('_');
}

function buildDragodindes(): MountNode[] {
  const nodes: MountNode[] = [];

  for (const oddGen of [1, 3, 5, 7, 9]) {
    const newMonos = DD_MONOS.filter((m) => m.gen === oddGen);
    const prevMonos = DD_MONOS.filter((m) => m.gen < oddGen);

    // Odd generation: add monocolors
    for (const m of newMonos) {
      const col = COLOR_PALETTE[m.key];
      nodes.push({
        id: m.idSlug,
        name: col.labelFem,
        nameEn: col.labelEn,
        species: 'dragodinde',
        generation: oddGen,
        colors: [getSpeciesColorHex('dragodinde', m.key)],
        colorKeys: [m.key],
        stats: ['400 Vitalité', m.monoStat],
        recipes: m.recipes,
      });
    }

    // Even generation (oddGen + 1): cross newMonos x prevMonos and pairs within newMonos
    const evenGen = oddGen + 1;
    for (const mNew of newMonos) {
      for (const mOld of prevMonos) {
        const id = buildBicolorId(mNew.idSlug, mOld.idSlug);
        const [first, second] = orderByColorPrecedence(mNew, mOld, DD_COLOR_ORDER);
        const cf = COLOR_PALETTE[first.key];
        const cs = COLOR_PALETTE[second.key];
        nodes.push({
          id,
          name: `${cf.labelFem}-${cs.labelFem}`,
          nameEn: `${cf.labelEn} and ${cs.labelEn}`,
          species: 'dragodinde',
          generation: evenGen,
          colors: [
            getSpeciesColorHex('dragodinde', first.key),
            getSpeciesColorHex('dragodinde', second.key),
          ],
          colorKeys: [first.key, second.key],
          stats: ['400 Vitalité', first.biStat, second.biStat],
          recipes: [[first.idSlug, second.idSlug]],
        });
      }
    }

    for (let i = 0; i < newMonos.length; i++) {
      for (let j = i + 1; j < newMonos.length; j++) {
        const [first, second] = orderByColorPrecedence(
          newMonos[i],
          newMonos[j],
          DD_COLOR_ORDER
        );
        const cf = COLOR_PALETTE[first.key];
        const cs = COLOR_PALETTE[second.key];
        nodes.push({
          id: buildBicolorId(first.idSlug, second.idSlug),
          name: `${cf.labelFem}-${cs.labelFem}`,
          nameEn: `${cf.labelEn} and ${cs.labelEn}`,
          species: 'dragodinde',
          generation: evenGen,
          colors: [
            getSpeciesColorHex('dragodinde', first.key),
            getSpeciesColorHex('dragodinde', second.key),
          ],
          colorKeys: [first.key, second.key],
          stats: ['400 Vitalité', first.biStat, second.biStat],
          recipes: [[first.idSlug, second.idSlug]],
        });
      }
    }
  }

  return nodes;
}

export const DRAGODINDES: MountNode[] = buildDragodindes();
