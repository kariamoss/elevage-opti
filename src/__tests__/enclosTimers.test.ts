import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RATES_10S,
  GAUGE_DEFS,
  GAUGE_MAP,
  MAX_FUEL,
  calcDrainMeta,
  computeTimerProgressPts,
  createDefaultEnclosState,
  fmtDurationExact,
  levelAndPctFromXp,
  mergeEnclosState,
  simulatePoints,
  sortGaugeKeys,
  targetGenChance,
  xpForLevel,
} from '../engine/enclosTimers';

describe('enclosTimers engine (Dofus 3.7)', () => {
  it('computes unified 3.7 XP curve anchors and inverse lookup', () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(19);
    expect(xpForLevel(100)).toBe(172668);
    expect(xpForLevel(200)).toBe(867582);

    const mid = levelAndPctFromXp(xpForLevel(50));
    expect(mid.level).toBe(50);
    expect(mid.pct).toBe(0);

    expect(targetGenChance(50, false)).toBeCloseTo(45, 5);
    expect(targetGenChance(50, true)).toBeCloseTo(65, 5);
    expect(targetGenChance(167, true)).toBe(100);
  });

  it('computes exact tier drain times for 200k fuel at 10/20/30/40 per 10s', () => {
    const meta = calcDrainMeta(MAX_FUEL, DEFAULT_RATES_10S);
    expect(meta.curTier?.code).toBe('T4');
    // T4: 20k @ 4/s = 5000s (1h23m20s)
    expect(meta.dropSec).toBe(5000);
    // Total 200k -> 0: 5000 + 40000/3 + 60000/2 + 80000/1 = 128333.33s (35h38m53s)
    expect(Math.round(meta.emptySec)).toBe(128333);
  });

  it('simulates multi-tier natural descent and tracks segmented progress', () => {
    // 140 500 fuel: 500 pts in T3 (3/s = 166.67s) + 19 500 pts in T2 (2/s = 9750s)
    const sim = simulatePoints(140500, 20000, 'natural', DEFAULT_RATES_10S);
    expect(sim.ok).toBe(true);
    expect(sim.segments).toHaveLength(2);
    expect(sim.fuelLeft).toBe(120500);
    expect(sim.totalSec).toBeCloseTo(500 / 3 + 19500 / 2, 2);

    const t0 = 1_000_000;
    const ptsAfterT3 = computeTimerProgressPts(
      {
        id: 't1',
        enclosId: 0,
        enclosName: 'Enclos 1',
        gaugeKey: 'amour',
        kind: 'goal',
        type: 'stat',
        shortLabel: 'Amour',
        label: 'Amour → 20 000',
        color: '#fb7185',
        segments: sim.segments,
        startAt: t0,
        endAt: t0 + Math.round(sim.totalSec * 1000),
        done: false,
      },
      t0 + Math.round((500 / 3) * 1000)
    );
    expect(ptsAfterT3).toBeCloseTo(500, 1);
  });

  it('keeps constant tier rate in maintained mode', () => {
    const sim = simulatePoints(185000, 20000, 'maintained', DEFAULT_RATES_10S);
    expect(sim.ok).toBe(true);
    expect(sim.totalSec).toBe(5000); // 20k @ 4/s
    expect(sim.fuelLeft).toBe(185000);
  });

  it('safely defaults massScope to active and migrates bugged legacy rates', () => {
    const def = createDefaultEnclosState();
    expect(def.massScope).toBe('active');

    const migrated = mergeEnclosState({ rates10s: [20, 40, 60, 80], selectedEnclos: 99 });
    expect(migrated.rates10s).toEqual([10, 20, 30, 40]);
    expect(migrated.selectedEnclos).toBe(0);

    const customIgnored = mergeEnclosState({ rates10s: [15, 25, 35, 45] });
    expect(customIgnored.rates10s).toEqual([10, 20, 30, 40]);
  });

  it('returns 0s for sub-0.5s durations in fmtDurationExact and deduplicates/excludes simultaneous serNeg+serPos in mergeEnclosState', () => {
    expect(fmtDurationExact(0.2)).toBe('0s');
    expect(fmtDurationExact(0.49)).toBe('0s');
    expect(fmtDurationExact(5)).toBe('05s');

    const merged = mergeEnclosState({
      enclos: [
        { active: ['amour', 'amour', 'xp'] },
        { active: ['serNeg', 'serPos', 'matu'] },
        { active: ['serPos', 'serNeg'] },
      ],
    });
    expect(merged.enclos[0].active).toEqual(['amour', 'xp']);
    expect(merged.enclos[1].active).toEqual(['serNeg', 'matu']);
    expect(merged.enclos[2].active).toEqual(['serPos']);
  });

  it('sorts active gauge keys in canonical left-to-right order and separates endu/xp colors from primary amber', () => {
    expect(sortGaugeKeys(['xp', 'serNeg'])).toEqual(['serNeg', 'xp']);
    expect(sortGaugeKeys(['matu', 'serPos'])).toEqual(['serPos', 'matu']);
    expect(sortGaugeKeys(['amour', 'endu'])).toEqual(['endu', 'amour']);
    expect(GAUGE_MAP.endu.color).toBe('#fde047');
    expect(GAUGE_MAP.xp.color).toBe('#4ade80');
    expect(GAUGE_MAP.endu.color).not.toBe('#f5b82e');
  });

  it('uses Dofus 3.7 gauge labels without legacy pre-3.7 breeding object names', () => {
    const legacyNames = ['Baffeur', 'Caresseur', 'Foudroyeur', 'Abreuvoir', 'Dragofesse', 'Mangeoire'];
    for (const def of GAUGE_DEFS) {
      expect('machine' in def).toBe(false);
      for (const legacy of legacyNames) {
        expect(def.label).not.toContain(legacy);
        expect(def.shortLabel).not.toContain(legacy);
      }
    }
    expect(GAUGE_MAP.serNeg.label).toBe('Sérénité −');
    expect(GAUGE_MAP.serPos.label).toBe('Sérénité +');
  });
});
