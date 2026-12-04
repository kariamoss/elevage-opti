import { describe, expect, it } from 'vitest';
import { DRAGODINDES, MULDOS, VOLKORNES } from '../data';
import {
  createMountSearchMatcher,
  createSearchMatcher,
  normalizeSearchText,
} from '../utils/search';

describe('search normalization and matching', () => {
  it('strips accents, normalizes case, ligatures, and hyphens/spaces', () => {
    expect(normalizeSearchText('Ébène')).toBe('ebene');
    expect(normalizeSearchText('  ÉBÈNE  ')).toBe('ebene');
    expect(normalizeSearchText('Amande-Dorée')).toBe('amande doree');
    expect(normalizeSearchText('Aigue-marine')).toBe('aigue marine');
    expect(normalizeSearchText('Œuf')).toBe('oeuf');
  });

  it('matches all query terms regardless of case, accents, or word order', () => {
    const matchEbene = createSearchMatcher('ebene');
    expect(matchEbene('Ébène')).toBe(true);
    expect(matchEbene('Dorée-Ébène')).toBe(true);
    expect(matchEbene('Indigo')).toBe(false);

    const matchReversed = createSearchMatcher('indigo ebene');
    expect(matchReversed('Ébène-Indigo')).toBe(true);

    const matchEmpty = createSearchMatcher('   ');
    expect(matchEmpty('Amande')).toBe(true);
  });

  it('finds accented mount names and stats across Dragodindes, Muldos, and Volkornes', () => {
    const ddEbene = DRAGODINDES.filter(createMountSearchMatcher('ebene'));
    expect(ddEbene.some((n) => n.id === 'ebene')).toBe(true);
    expect(ddEbene.some((n) => n.name === 'Ébène')).toBe(true);

    const ddEbeneUpper = DRAGODINDES.filter(createMountSearchMatcher('EBENE'));
    expect(ddEbeneUpper.map((n) => n.id)).toEqual(ddEbene.map((n) => n.id));

    const ddDore = DRAGODINDES.filter(createMountSearchMatcher('dore'));
    expect(ddDore.some((n) => n.id === 'doree')).toBe(true);

    const ddEmeraude = DRAGODINDES.filter(createMountSearchMatcher('emeraude'));
    expect(ddEmeraude.some((n) => n.id === 'emeraude')).toBe(true);

    const ddOrchidee = DRAGODINDES.filter(createMountSearchMatcher('orchidee'));
    expect(ddOrchidee.some((n) => n.id === 'orchidee')).toBe(true);

    const ddAgilite = DRAGODINDES.filter(createMountSearchMatcher('agilite'));
    expect(ddAgilite.some((n) => n.id === 'ebene')).toBe(true);

    const muldoAigue = MULDOS.filter(createMountSearchMatcher('aigue marine'));
    expect(muldoAigue.some((n) => n.id === 'aigue_marine')).toBe(true);

    const volkAmethyste = VOLKORNES.filter(createMountSearchMatcher('amethyste'));
    expect(volkAmethyste.some((n) => n.id === 'amethyste')).toBe(true);
  });

  it('respects includeGeneration option for mount matching', () => {
    const ebeneNode = DRAGODINDES.find((n) => n.id === 'ebene')!;
    expect(createMountSearchMatcher('g3')(ebeneNode)).toBe(true);
    expect(createMountSearchMatcher('g3', { includeGeneration: false })(ebeneNode)).toBe(false);
  });
});
