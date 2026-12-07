import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RATES_10S,
  GAUGE_DEFS,
  GAUGE_MAP,
  MAX_FUEL,
  calcDrainMeta,
  computeSerenityPlan,
  computeTimerProgressPts,
  createDefaultEnclosState,
  fmtDurationExact,
  levelAndPctFromXp,
  mergeEnclosState,
  recommendSerenityGauge,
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

  describe('serenity batch wave planner', () => {
    it('plans a single wave without safety margin and tracks the controlling bound to 0', () => {
      // Case from user screenshot: [-650, -344] -> 0..+2k in Ser+ must stop when Min=-650 hits 0
      const crossSingle = computeSerenityPlan(
        'serPos',
        { fuel: 180000, mode: 'natural', serMin: -650, serMax: -344, serZone: '0_pos2k' },
        DEFAULT_RATES_10S,
        100
      );
      expect(crossSingle.wrongDir).toBe(false);
      expect(crossSingle.effectiveMargin).toBe(0);
      expect(crossSingle.waves).toHaveLength(1);
      expect(crossSingle.waves[0].cumPts).toBe(650);
      expect(crossSingle.waves[0].arrMin).toBe(0);
      expect(crossSingle.waves[0].arrMax).toBe(306);
      expect(crossSingle.waves[0].trackStart).toBe(-650);
      expect(crossSingle.waves[0].trackTarget).toBe(0);
      expect(crossSingle.waves[0].mood).toBe(3);

      // Single wave toward 0: [-3800, -2200] -> -2k..0 stops at 0 without safety margin
      const towardSingle = computeSerenityPlan(
        'serPos',
        { fuel: 140000, mode: 'natural', serMin: -3800, serMax: -2200, serZone: 'neg2k_0' },
        DEFAULT_RATES_10S,
        100
      );
      expect(towardSingle.effectiveMargin).toBe(0);
      expect(towardSingle.waves).toHaveLength(1);
      expect(towardSingle.waves[0].cumPts).toBe(2200);
      expect(towardSingle.waves[0].arrMin).toBe(-1600);
      expect(towardSingle.waves[0].arrMax).toBe(0);
      expect(towardSingle.waves[0].trackStart).toBe(-2200);
      expect(towardSingle.waves[0].trackTarget).toBe(0);
      expect(towardSingle.waves[0].mood).toBe(2);
    });

    it('splits near-limit batches into 2 waves when safety margin is active, and 1 wave when margin is 0', () => {
      // User screenshot case: [-3500, -1505] -> 0..+2k (spread=1995 > 2000-100=1900) must split into 2 waves
      const withMargin = computeSerenityPlan(
        'serPos',
        { fuel: 140000, mode: 'natural', serMin: -3500, serMax: -1505, serZone: '0_pos2k' },
        DEFAULT_RATES_10S,
        100
      );
      expect(withMargin.effectiveMargin).toBe(100);
      expect(withMargin.waves).toHaveLength(2);
      expect(withMargin.waves[0].arrMin).toBe(0);
      expect(withMargin.waves[0].arrMax).toBe(997);
      expect(withMargin.waves[1].arrMin).toBe(0);
      expect(withMargin.waves[1].arrMax).toBe(998);

      // With margin=0 in settings, spread=1995 fits in 1 wave
      const noMargin = computeSerenityPlan(
        'serPos',
        { fuel: 140000, mode: 'natural', serMin: -3500, serMax: -1505, serZone: '0_pos2k' },
        DEFAULT_RATES_10S,
        0
      );
      expect(noMargin.effectiveMargin).toBe(0);
      expect(noMargin.waves).toHaveLength(1);
      expect(noMargin.waves[0].arrMin).toBe(0);
      expect(noMargin.waves[0].arrMax).toBe(1995);
    });

    it('slices multi-wave batches without crossing 0 using configured safety margin on intermediate waves and smiley labels', () => {
      const plan = computeSerenityPlan(
        'serPos',
        { fuel: 140000, mode: 'natural', serMin: -4800, serMax: -2100, serZone: 'neg2k_0' },
        DEFAULT_RATES_10S,
        100
      );
      expect(plan.effectiveMargin).toBe(100);
      expect(plan.waves).toHaveLength(2);
      expect(plan.waves[0].cumPts).toBe(2000);
      expect(plan.waves[0].arrMin).toBe(-2000);
      expect(plan.waves[0].arrMax).toBe(-100);
      expect(plan.waves[0].trackStart).toBe(-2100);
      expect(plan.waves[0].trackTarget).toBe(-100);
      expect(plan.waves[0].mood).toBe(2);
      expect(plan.waves[0].actionText).toBe('Retirer celles en :( [−2\u202f000 .. −100]');

      expect(plan.waves[1].cumPts).toBe(4000);
      expect(plan.waves[1].arrMin).toBe(-800);
      expect(plan.waves[1].arrMax).toBe(0);
      expect(plan.waves[1].trackStart).toBe(-4000);
      expect(plan.waves[1].trackTarget).toBe(0);
      expect(plan.waves[1].actionText).toBe('Retirer tout le reste (−800 .. 0)');
    });

    it('splits crossing-0 multi-wave batches into N equal L/N slices closer to 0 (both directions)', () => {
      // [-4500, -1000] -> [0, +2000] in Ser+ (L=3500, N=2, slice=1750, tracks Min -> 0)
      const posPlan = computeSerenityPlan(
        'serPos',
        { fuel: 140000, mode: 'natural', serMin: -4500, serMax: -1000, serZone: '0_pos2k' },
        DEFAULT_RATES_10S,
        100
      );
      expect(posPlan.effectiveMargin).toBe(100);
      expect(posPlan.waves).toHaveLength(2);
      expect(posPlan.waves[0].cumPts).toBe(2750);
      expect(posPlan.waves[0].arrMin).toBe(0);
      expect(posPlan.waves[0].arrMax).toBe(1750);
      expect(posPlan.waves[0].trackStart).toBe(-2750);
      expect(posPlan.waves[0].trackTarget).toBe(0);
      expect(posPlan.waves[0].actionText).toBe('Retirer celles en :) [0 .. +1\u202f750]');
      expect(posPlan.waves[1].cumPts).toBe(4500);
      expect(posPlan.waves[1].arrMin).toBe(0);
      expect(posPlan.waves[1].arrMax).toBe(1750);
      expect(posPlan.waves[1].trackStart).toBe(-4500);
      expect(posPlan.waves[1].trackTarget).toBe(0);

      // Exact mirror in Ser-: [+1000, +4500] -> [-2000, 0]
      const negPlan = computeSerenityPlan(
        'serNeg',
        { fuel: 140000, mode: 'natural', serMin: 1000, serMax: 4500, serZone: 'neg2k_0' },
        DEFAULT_RATES_10S,
        100
      );
      expect(negPlan.effectiveMargin).toBe(100);
      expect(negPlan.waves).toHaveLength(2);
      expect(negPlan.waves[0].cumPts).toBe(2750);
      expect(negPlan.waves[0].arrMin).toBe(-1750);
      expect(negPlan.waves[0].arrMax).toBe(0);
      expect(negPlan.waves[0].trackStart).toBe(2750);
      expect(negPlan.waves[0].trackTarget).toBe(0);
      expect(negPlan.waves[1].cumPts).toBe(4500);
      expect(negPlan.waves[1].arrMin).toBe(-1750);
      expect(negPlan.waves[1].arrMax).toBe(0);
      expect(negPlan.waves[1].trackStart).toBe(4500);
      expect(negPlan.waves[1].trackTarget).toBe(0);
    });

    it('flags partial fuel exhaustion on later waves and clamps serSafetyMargin / legacy zones in state', () => {
      // Fuel = 2500 pts: Wave 1 (2000 pts) succeeds, Wave 2 (4000 pts) runs out of fuel
      const lowFuelPlan = computeSerenityPlan(
        'serPos',
        { fuel: 2500, mode: 'natural', serMin: -4800, serMax: -2100, serZone: 'neg2k_0' },
        DEFAULT_RATES_10S,
        100
      );
      expect(lowFuelPlan.waves).toHaveLength(2);
      expect(lowFuelPlan.waves[0].ok).toBe(true);
      expect(lowFuelPlan.waves[1].ok).toBe(false);
      expect(lowFuelPlan.allOk).toBe(false);
      expect(lowFuelPlan.feasibleCount).toBe(1);
      expect(lowFuelPlan.firstFailIndex).toBe(1);
      expect(lowFuelPlan.shortage).toBe(1500);

      const mergedMargin = mergeEnclosState({
        serSafetyMargin: 999,
        enclos: [{ gauges: { serPos: { serZone: 'neg2k_pos2k' } } }],
      });
      expect(mergedMargin.serSafetyMargin).toBe(500);
      expect(mergedMargin.enclos[0].gauges.serPos.serZone).toBe('neg2k_0');
      expect(createDefaultEnclosState().serSafetyMargin).toBe(100);
    });

    it('prompts the user directly to withdraw mounts already inside the target zone and flags wrong-side straddles', () => {
      const inZonePlan = computeSerenityPlan(
        'serPos',
        { fuel: 140000, mode: 'natural', serMin: -3500, serMax: -500, serZone: 'neg2k_0' },
        DEFAULT_RATES_10S,
        100
      );
      expect(inZonePlan.hasInZoneMounts).toBe(true);
      expect(inZonePlan.inZoneFrom).toBe(-2000);
      expect(inZonePlan.inZoneTo).toBe(-500);
      expect(inZonePlan.inZoneMood).toBe(2);
      expect(inZonePlan.trimInZoneField).toBe('serMax');
      expect(inZonePlan.trimInZoneValue).toBe(-2000);
      expect(inZonePlan.waves).toHaveLength(0);

      const inZoneHappyPlan = computeSerenityPlan(
        'serPos',
        { fuel: 140000, mode: 'natural', serMin: -1500, serMax: 800, serZone: '0_pos2k' },
        DEFAULT_RATES_10S,
        100
      );
      expect(inZoneHappyPlan.hasInZoneMounts).toBe(true);
      expect(inZoneHappyPlan.inZoneFrom).toBe(0);
      expect(inZoneHappyPlan.inZoneTo).toBe(800);
      expect(inZoneHappyPlan.inZoneMood).toBe(3);
      expect(inZoneHappyPlan.trimInZoneField).toBe('serMax');
      expect(inZoneHappyPlan.trimInZoneValue).toBe(0);

      const straddlePlan = computeSerenityPlan(
        'serPos',
        { fuel: 140000, mode: 'natural', serMin: -3500, serMax: 800, serZone: 'neg2k_0' },
        DEFAULT_RATES_10S,
        100
      );
      expect(straddlePlan.straddleWrongSide).toBe(true);
      expect(straddlePlan.straddleTrimField).toBe('serMax');
      expect(straddlePlan.straddleTrimValue).toBe(0);

      expect(recommendSerenityGauge(-4500, -1000, '0_pos2k')).toBe('serPos');
      expect(recommendSerenityGauge(1000, 4500, 'neg2k_0')).toBe('serNeg');

      const legacy = mergeEnclosState({
        enclos: [{ gauges: { serPos: { serCur: -3200, serTarget: -2000 } } }],
      });
      expect(legacy.enclos[0].gauges.serPos.serMin).toBe(-3200);
      expect(legacy.enclos[0].gauges.serPos.serMax).toBe(-3200);
      expect(legacy.enclos[0].gauges.serPos.serZone).toBe('exact');
    });
  });
});
