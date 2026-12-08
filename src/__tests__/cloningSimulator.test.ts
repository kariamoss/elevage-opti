import { describe, expect, it } from 'vitest';
import { getCloningOutcomes } from '../components/guide/components/CloningSimulator';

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
