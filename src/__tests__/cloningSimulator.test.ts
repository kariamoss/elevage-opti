import { describe, expect, it } from 'vitest';
import { getCloningOutcomes } from '../components/guide/components/CloningSimulator';
import { getExtractionYield } from '../engine/cloningOptimizer';

describe('CloningSimulator outcomes (Dofus 3.7 2 -> 1 cloning)', () => {
  it('returns 100% when both sterile mounts share color and sex', () => {
    expect(getCloningOutcomes('roux', 'F', 'roux', 'F')).toEqual([
      { nodeId: 'roux', sex: 'F', probability: 100 },
    ]);
  });

  it('returns 50/50 when color matches and sex differs', () => {
    expect(getCloningOutcomes('roux', 'M', 'roux', 'F')).toEqual([
      { nodeId: 'roux', sex: 'M', probability: 50 },
      { nodeId: 'roux', sex: 'F', probability: 50 },
    ]);
  });

  it('returns 50/50 when color differs and sex matches', () => {
    expect(getCloningOutcomes('roux', 'M', 'amande', 'M')).toEqual([
      { nodeId: 'roux', sex: 'M', probability: 50 },
      { nodeId: 'amande', sex: 'M', probability: 50 },
    ]);
  });

  it('returns 50/50 keeping each parent verbatim when both color and sex differ (never 25%)', () => {
    const outcomes = getCloningOutcomes('roux', 'F', 'amande', 'M');
    expect(outcomes).toHaveLength(2);
    expect(outcomes).toEqual([
      { nodeId: 'roux', sex: 'F', probability: 50 },
      { nodeId: 'amande', sex: 'M', probability: 50 },
    ]);
  });
});

describe('getExtractionYield', () => {
  it('returns 0 for G1 mounts regardless of quantity', () => {
    expect(getExtractionYield(1, 1)).toBe(0);
    expect(getExtractionYield(1, 10)).toBe(0);
  });

  it('returns generation * count for G2..G10 mounts', () => {
    expect(getExtractionYield(2, 1)).toBe(2);
    expect(getExtractionYield(6, 1)).toBe(6);
    expect(getExtractionYield(10, 1)).toBe(10);
    expect(getExtractionYield(6, 10)).toBe(60);
    expect(getExtractionYield(10, 5)).toBe(50);
  });

  it('returns 0 for non-positive counts or invalid generations', () => {
    expect(getExtractionYield(5, 0)).toBe(0);
    expect(getExtractionYield(5, -3)).toBe(0);
    expect(getExtractionYield(0, 4)).toBe(0);
  });
});
