import { describe, expect, it } from 'vitest';
import { getPossibleFailureOutcomes } from '../engine/matingOutcomes';

describe('getPossibleFailureOutcomes', () => {
  it('includes direct parents, cross-breeds, and ancestors for Volkorne Pourpre-Orchidee x Orchidee-Indigo -> Turquoise', () => {
    const res = getPossibleFailureOutcomes(
      'volkorne',
      'orchidee_pourpre',
      'indigo_orchidee',
      'turquoise'
    );

    expect(res.parents.map((n) => n.id)).toEqual([
      'orchidee_pourpre',
      'indigo_orchidee',
    ]);
    expect(res.crossAndDirect.map((n) => n.id)).toContain('indigo_pourpre');
    expect(res.crossAndDirect.map((n) => n.id)).not.toContain('turquoise');
    expect(res.ancestors.map((n) => n.id)).toEqual(
      expect.arrayContaining(['orchidee', 'pourpre', 'indigo'])
    );
  });

  it('includes all 4 cross-bicolors and all 4 G1 ancestors for Pourpre-Orchidee x Indigo-Ebene', () => {
    const res = getPossibleFailureOutcomes(
      'volkorne',
      'orchidee_pourpre',
      'ebene_indigo',
      'turquoise'
    );

    expect(res.crossAndDirect.map((n) => n.id)).toEqual(
      expect.arrayContaining([
        'indigo_pourpre',
        'ebene_pourpre',
        'indigo_orchidee',
        'ebene_orchidee',
      ])
    );
    expect(res.ancestors.map((n) => n.id)).toEqual(
      expect.arrayContaining(['pourpre', 'orchidee', 'indigo', 'ebene'])
    );
  });

  it('returns only parents for G1 x G1 -> G2', () => {
    const res = getPossibleFailureOutcomes(
      'dragodinde',
      'amande',
      'doree',
      'amande_doree'
    );

    expect(res.parents.map((n) => n.id)).toEqual(['amande', 'doree']);
    expect(res.crossAndDirect).toEqual([]);
    expect(res.ancestors).toEqual([]);
  });
});
