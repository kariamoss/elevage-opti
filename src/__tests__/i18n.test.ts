import { describe, expect, it } from 'vitest';
import {
  DRAGODINDES,
  MULDOS,
  SPECIES_REGISTRY,
  VOLKORNES,
  resolveMountLabel,
} from '../data';
import { buildCloningPlan } from '../engine/cloningOptimizer';
import { analyzeSpeciesDemand } from '../engine/demandSolver';
import {
  computeSerenityPlan,
  fmtCompactXp,
  fmtFuelK,
  fmtNum,
  fmtPct,
  fmtSer,
  formatTimerLiveStatus,
  getLocalizedEnclosName,
} from '../engine/enclosTimers';
import { buildGenetonPlan, formatGenetonScrollCount } from '../engine/genetonOptimizer';
import { parseOcrStatus, parseStableImportJson } from '../engine/importExport';
import {
  detectDefaultLocale,
  en,
  formatDecimal,
  formatMountStats,
  formatMountStatsList,
  formatNumber,
  fr,
  getMountName,
  getResourceName,
  getSpeciesName,
} from '../i18n';
import { DEFAULT_SPECIES_MAKINA_POLICY } from '../store/useBreedingStore';
import type { SpeciesAchievements, SpeciesSettings, SpeciesStock } from '../types/breeding';

describe('i18n Foundation & Bilingual Mount Support', () => {
  it('enforces exact key parity between fr and en with no empty values', () => {
    const frKeys = Object.keys(fr).sort();
    const enKeys = Object.keys(en).sort();
    expect(enKeys).toEqual(frKeys);

    for (const key of frKeys) {
      expect(fr[key as keyof typeof fr].trim().length, `Empty FR value for ${key}`).toBeGreaterThan(0);
      expect(en[key as keyof typeof en].trim().length, `Empty EN value for ${key}`).toBeGreaterThan(0);
      expect(en[key as keyof typeof en], `Forbidden "unfertile" in EN key ${key}`).not.toMatch(/unfertile/i);
    }

    // Official Dofus 3.7+ EN fertility statuses
    expect(en['status.fecond']).toBe('Breedable');
    expect(en['status.fertile']).toBe('Fertile');
    expect(en['status.sterile']).toBe('Sterile');
    expect(en['status.fecond.short']).toBe('Breed.');
    expect(en['status.fertile.short']).toBe('Fert.');
    expect(en['status.sterile.short']).toBe('Ster.');

    // Brand name remains identical in both locales
    expect(fr['brand.name']).toBe('Élevage.opti');
    expect(en['brand.name']).toBe('Élevage.opti');
  });

  it('formats integers and decimals according to locale', () => {
    expect(formatNumber(197840, 'en')).toBe('197,840');
    expect(formatNumber(197840, 'fr').replace(/\u202f|\u00a0/g, ' ')).toBe('197 840');
    expect(formatDecimal(40.5, 1, 'en')).toBe('40.5');
    expect(formatDecimal(40.5, 1, 'fr')).toBe('40,5');
    expect(formatDecimal(14.5, 1, 'en')).toBe('14.5');

    expect(fmtNum(2032, 'en')).toBe('2,032');
    expect(fmtSer(-2000, 'en')).toBe('−2,000');
    expect(fmtFuelK(14500, 'en')).toBe('14.5k');
    expect(fmtFuelK(14500, 'fr')).toBe('14,5k');
    expect(fmtCompactXp(20700, 'en')).toBe('20.7k');
    expect(fmtCompactXp(20700, 'fr')).toBe('20,7k');
    expect(fmtPct(40.5, 'en')).toBe('40.5%');
    expect(fmtPct(40.5, 'fr')).toBe('40,5%');
    expect(formatGenetonScrollCount(12.5, 'en')).toBe('12.5');
    expect(formatGenetonScrollCount(12.5, 'fr')).toBe('12,5');
  });

  it('detectDefaultLocale() returns fr only when a preferred language starts with fr', () => {
    expect(detectDefaultLocale(['fr-FR'])).toBe('fr');
    expect(detectDefaultLocale(['fr-CA', 'en-US'])).toBe('fr');
    expect(detectDefaultLocale(['en-US'])).toBe('en');
    expect(detectDefaultLocale(['es-ES'])).toBe('en');
    expect(detectDefaultLocale([])).toBe('en');
  });

  it('provides non-empty, unique official nameEn for all 306 mounts', () => {
    const speciesSets = [
      { id: 'dragodinde' as const, nodes: DRAGODINDES, expected: 66 },
      { id: 'muldo' as const, nodes: MULDOS, expected: 120 },
      { id: 'volkorne' as const, nodes: VOLKORNES, expected: 120 },
    ];

    for (const { id, nodes, expected } of speciesSets) {
      expect(nodes).toHaveLength(expected);
      const seen = new Set<string>();
      for (const node of nodes) {
        expect(node.nameEn.trim().length, `Missing nameEn for ${id}:${node.id}`).toBeGreaterThan(0);
        expect(seen.has(node.nameEn), `Duplicate nameEn "${node.nameEn}" in ${id}`).toBe(false);
        seen.add(node.nameEn);
      }
    }

    // Spot-check official Dofus EN mount names & bicolor convention
    expect(SPECIES_REGISTRY.dragodinde.byId['amande_doree'].nameEn).toBe('Almond and Golden');
    expect(SPECIES_REGISTRY.dragodinde.byId['emeraude_prune'].nameEn).toBe('Plum and Emerald');
    expect(SPECIES_REGISTRY.dragodinde.byId['rousse'].nameEn).toBe('Ginger');
    expect(SPECIES_REGISTRY.muldo.byId['dore_pourpre'].nameEn).toBe('Golden and Crimson');
    expect(SPECIES_REGISTRY.muldo.byId['aigue_marine'].nameEn).toBe('Aquamarine');
    expect(SPECIES_REGISTRY.volkorne.byId['jade'].nameEn).toBe('Jade');
    expect(SPECIES_REGISTRY.volkorne.byId['amethyste_saphir'].nameEn).toBe('Sapphire and Amethyst');
    expect(SPECIES_REGISTRY.volkorne.byId['rubis'].nameEn).toBe('Ruby');
  });

  it('exposes official EN species & resource names and pure helpers', () => {
    expect(SPECIES_REGISTRY.dragodinde.nameEn).toBe('Dragoturkey');
    expect(SPECIES_REGISTRY.dragodinde.labelPluralEn).toBe('Dragoturkeys');
    expect(SPECIES_REGISTRY.dragodinde.resourceNameEn).toBe('Neurons');

    expect(SPECIES_REGISTRY.muldo.nameEn).toBe('Seemyool');
    expect(SPECIES_REGISTRY.muldo.labelPluralEn).toBe('Seemyools');
    expect(SPECIES_REGISTRY.muldo.resourceNameEn).toBe('Ambers');

    expect(SPECIES_REGISTRY.volkorne.nameEn).toBe('Rhineetle');
    expect(SPECIES_REGISTRY.volkorne.labelPluralEn).toBe('Rhineetles');
    expect(SPECIES_REGISTRY.volkorne.resourceNameEn).toBe('Horns');

    const dd = SPECIES_REGISTRY.dragodinde.byId['amande_doree'];
    expect(getMountName(dd, 'fr')).toBe('Amande-Dorée');
    expect(getMountName(dd, 'en')).toBe('Almond and Golden');

    expect(getSpeciesName('dragodinde', 'en')).toBe('Dragoturkey');
    expect(getSpeciesName('dragodinde', 'en', true)).toBe('Dragoturkeys');
    expect(getSpeciesName('muldo', 'fr', true)).toBe('Muldos');
    expect(getSpeciesName('volkorne', 'en', true)).toBe('Rhineetles');

    expect(getResourceName('dragodinde', 'en')).toBe('Neurons');
    expect(getResourceName('muldo', 'en')).toBe('Ambers');
    expect(getResourceName('volkorne', 'en')).toBe('Horns');
  });

  it('resolves bilingual FR/EN OCR mount labels across all 3 species (mono, bicolor, reversed, wild, plural)', () => {
    expect(resolveMountLabel('Almond and Golden Dragoturkey')).toEqual({
      species: 'dragodinde',
      node_id: 'amande_doree',
    });
    expect(resolveMountLabel('Golden and Almond Dragoturkey')).toEqual({
      species: 'dragodinde',
      node_id: 'amande_doree',
    });
    expect(resolveMountLabel('Almond-Golden Dragoturkeys')).toEqual({
      species: 'dragodinde',
      node_id: 'amande_doree',
    });
    expect(resolveMountLabel('Wild Almond Dragoturkey')).toEqual({
      species: 'dragodinde',
      node_id: 'amande',
    });
    expect(resolveMountLabel('Plum and Emerald Dragoturkey')).toEqual({
      species: 'dragodinde',
      node_id: 'emeraude_prune',
    });
    expect(resolveMountLabel('Golden and Crimson Seemyool')).toEqual({
      species: 'muldo',
      node_id: 'dore_pourpre',
    });
    expect(resolveMountLabel('Crimson-Golden Seemyool')).toEqual({
      species: 'muldo',
      node_id: 'dore_pourpre',
    });
    expect(resolveMountLabel('Aquamarine and Golden Seemyool')).toEqual({
      species: 'muldo',
      node_id: 'aigue_marine_dore',
    });
    expect(resolveMountLabel('Jade Rhineetle')).toEqual({
      species: 'volkorne',
      node_id: 'jade',
    });
    expect(resolveMountLabel('Amethyst and Ruby Rhineetles')).toEqual({
      species: 'volkorne',
      node_id: 'amethyste_rubis',
    });
    // French labels keep resolving seamlessly
    expect(resolveMountLabel('Dragodinde Amande-Dorée')).toEqual({
      species: 'dragodinde',
      node_id: 'amande_doree',
    });
    expect(resolveMountLabel('Dragodinde Sauvage Amande')).toEqual({
      species: 'dragodinde',
      node_id: 'amande',
    });
  });

  it('parses bilingual FR/EN OCR statuses and English labels in import JSON', () => {
    expect(parseOcrStatus('Féconde')).toBe('fecond');
    expect(parseOcrStatus('Breedable', 'en')).toBe('fecond');
    expect(parseOcrStatus('Breedable')).toBe('fecond');
    expect(parseOcrStatus('Non féconde')).toBe('fertile');
    expect(parseOcrStatus('Fertile', 'en')).toBe('fertile');
    expect(parseOcrStatus('Fertile')).toBe('fertile');
    expect(parseOcrStatus('Stérile')).toBe('sterile');
    expect(parseOcrStatus('Sterile', 'en')).toBe('sterile');

    const json = JSON.stringify({
      batches: {
        breedable: [
          { label: 'Almond and Golden Dragoturkey', count: 4 },
          { label: 'Golden and Crimson Seemyool', count: 2 },
        ],
        fertile: [
          { label: 'Jade Rhineetle', count: 3 },
        ],
        sterile: [
          { label: 'Plum and Emerald Dragoturkey', count: 1 },
        ],
      },
    });

    const res = parseStableImportJson(json, {
      currentSpecies: 'dragodinde',
      maleFallbackMode: 'estimate',
    });

    expect(res.warnings).toHaveLength(0);
    expect(
      res.entries.find((e) => e.species === 'dragodinde' && e.nodeId === 'amande_doree' && e.status === 'fecond')
    ).toMatchObject({ males: 2, females: 2 });
    expect(
      res.entries.find((e) => e.species === 'muldo' && e.nodeId === 'dore_pourpre' && e.status === 'fecond')
    ).toMatchObject({ males: 1, females: 1 });
    expect(
      res.entries.find((e) => e.species === 'volkorne' && e.nodeId === 'jade' && e.status === 'fertile')
    ).toMatchObject({ males: 2, females: 1 });
    expect(
      res.entries.find((e) => e.species === 'dragodinde' && e.nodeId === 'emeraude_prune' && e.status === 'sterile')
    ).toMatchObject({ males: 1, females: 0 });
  });

  it('translates mount stats across all 306 mounts without leaking French stat names in EN', () => {
    expect(formatMountStats('300 Vitalité, 100 Force, 2 Portée', 'en')).toBe(
      '300 Vitality, 100 Strength, 2 Range'
    );
    expect(formatMountStats('1 PA, 1 PM, 40 Sagesse, 10 Critique', 'en')).toBe(
      '1 AP, 1 MP, 40 Wisdom, 10 Critical'
    );
    expect(formatMountStats('20 Dommages Critiques, 10% Résistance Terre, 15 Fuite, 15 Tacle', 'en')).toContain(
      'Critical Damage'
    );
    expect(formatMountStats('20 Dommages Critiques, 10% Résistance Terre, 15 Fuite, 15 Tacle', 'en')).toContain(
      'Earth Resistance'
    );
    expect(formatMountStats('300 Vitalité, 100 Force', 'fr')).toBe('300 Vitalité, 100 Force');

    const forbiddenFr = [
      'Vitalité',
      'Sagesse',
      'Portée',
      'Critique',
      'Dommages',
      'Résistance',
      'Soins',
      'Tacle',
      'Fuite',
      'Prospection',
      'Invocation',
      'Retrait',
      'Esquive',
      'Neutre',
      'Terre',
      'Feu',
      'Eau',
      'Agilité',
      'Puissance',
      'Force',
      'Poussée',
    ];

    for (const node of [...DRAGODINDES, ...MULDOS, ...VOLKORNES]) {
      const stats = node.stats;
      if (!stats || stats.length === 0) continue;
      const enStats = formatMountStatsList(stats, 'en').join(', ');
      for (const word of forbiddenFr) {
        expect(enStats, `French word "${word}" leaked in "${enStats}" (from "${stats.join(', ')}")`).not.toMatch(
          new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, 'iu')
        );
      }
      expect(enStats).not.toMatch(/\bPA\b/);
      expect(enStats).not.toMatch(/\bPM\b/);
    }
  });

  it('produces English outputs in cloning, geneton, and serenity engines when locale=en (and defaults to fr)', () => {
    const baseSettings: SpeciesSettings = {
      parentLevel: 50,
      enclosureCount: 6,
      targetNodeId: null,
      targetGeneration: null,
      salvageOddSterile5050: false,
    };

    // 1. buildCloningPlan
    const ddStock: SpeciesStock = {
      amande_doree: {
        fecond: { M: 0, F: 0 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 2, F: 0 },
      },
    };
    const emptyAch: SpeciesAchievements = { captures: {}, births: {} };
    const demand = analyzeSpeciesDemand(
      'dragodinde',
      ddStock,
      emptyAch,
      baseSettings,
      { ...DEFAULT_SPECIES_MAKINA_POLICY, almanaxBonusActive: false }
    );
    const cloningFr = buildCloningPlan('dragodinde', ddStock, demand, baseSettings);
    const cloningEn = buildCloningPlan('dragodinde', ddStock, demand, baseSettings, 'en');
    expect(cloningFr[0].pairs[0].explanation).toContain('100%');
    expect(cloningEn[0].pairs[0].explanation).toMatch(/Guaranteed|100%/i);
    expect(cloningEn[0].pairs[0].explanation).not.toMatch(/garanti|cloner|obtenue/i);

    // 2. buildGenetonPlan
    const genStock: SpeciesStock = {
      emeraude_prune: {
        fecond: { M: 1, F: 1 },
        fertile: { M: 0, F: 0 },
        sterile: { M: 0, F: 0 },
      },
    };
    const genSettings: SpeciesSettings = { ...baseSettings, plannerMode: 'geneton' };
    const genFr = buildGenetonPlan('dragodinde', genStock, {}, genSettings);
    const genEn = buildGenetonPlan('dragodinde', genStock, {}, genSettings, { locale: 'en' });
    expect(genFr.loopStatusMessage).not.toBe(genEn.loopStatusMessage);
    expect(genEn.loopStatusMessage).not.toMatch(/féconde|étable|accoupler|manquant/i);

    // 3. computeSerenityPlan & formatTimerLiveStatus
    const serGs = {
      fuel: 140000,
      mode: 'natural' as const,
      serMin: 1200,
      serMax: 2800,
      serZone: 'neg2k_0' as const,
    };
    const serFr = computeSerenityPlan('serNeg', serGs, [10, 20, 30, 40], 100);
    const serEn = computeSerenityPlan('serNeg', serGs, [10, 20, 30, 40], 100, 'en');
    expect(serFr.waves[0].actionText).toMatch(/Retirer|Retirez/i);
    expect(serEn.waves[0].actionText).toMatch(/Remove/i);
    expect(serEn.waves[0].actionText).not.toMatch(/Retirer|Retirez|montures/i);

    const dropStatusEn = formatTimerLiveStatus(
      {
        id: 't1',
        enclosId: 0,
        enclosName: 'Enclos 1 (Débutant)',
        gaugeKey: 'endu',
        kind: 'drop',
        type: 'drop',
        shortLabel: 'End T2',
        label: 'End T2',
        color: '#f5b82e',
        tierCode: 'T2',
        startFuel: 140000,
        targetFuel: 80000,
        segments: [],
        startAt: 0,
        endAt: 1000,
        done: true,
      },
      2000,
      'en'
    );
    expect(dropStatusEn).toBe('T2 done (80k)');
    expect(getLocalizedEnclosName('Enclos 1 (Débutant)', 0, 'en')).toBe('Paddock 1 (Beginner)');
  });
});
