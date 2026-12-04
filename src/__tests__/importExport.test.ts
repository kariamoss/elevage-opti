import { describe, expect, it } from 'vitest';
import { resolveMountLabel } from '../data';
import { parseStableImportJson } from '../engine/importExport';
import { SpeciesStock } from '../types/breeding';

describe('Universal Label Resolver & Multi-Species/Multi-Status Import', () => {
  it('resolves raw Dofus 3.7 COULEURS labels across all 3 species regardless of gender/order/accents', () => {
    expect(resolveMountLabel('Dragodinde Dorée')).toEqual({
      species: 'dragodinde',
      node_id: 'doree',
    });
    expect(resolveMountLabel('Dragodinde Amande et Rousse')).toEqual({
      species: 'dragodinde',
      node_id: 'amande_rousse',
    });
    expect(resolveMountLabel('Dragodinde Rousse - Amande')).toEqual({
      species: 'dragodinde',
      node_id: 'amande_rousse',
    });
    expect(resolveMountLabel('Muldo Ébène et Indigo')).toEqual({
      species: 'muldo',
      node_id: 'ebene_indigo',
    });
    expect(resolveMountLabel('Muldo Indigo et Ébène')).toEqual({
      species: 'muldo',
      node_id: 'ebene_indigo',
    });
    expect(resolveMountLabel('Muldo Aigue-Marine')).toEqual({
      species: 'muldo',
      node_id: 'aigue_marine',
    });
    expect(resolveMountLabel('Volkorne Pourpre')).toEqual({
      species: 'volkorne',
      node_id: 'pourpre',
    });
    expect(resolveMountLabel('Dragodinde Licorne Spatiale')).toBeNull();
  });

  it('deduplicates scroll overlaps, deduces enclos = non_feconde - sterile, and handles multi-species', () => {
    const json = JSON.stringify({
      batches: {
        feconde: [
          { label: 'Dragodinde Amande', count: 10 },
          { label: 'Dragodinde Amande', count: 10 }, // scroll overlap duplicate
          { label: 'Muldo Doré', count: 6 },
        ],
        feconde_male: [
          { label: 'Dragodinde Amande', count: 5 },
        ],
        non_feconde: [
          { label: 'Dragodinde Amande', count: 8 },
        ],
        non_feconde_male: [
          { label: 'Dragodinde Amande', count: 4 },
        ],
        sterile: [
          { label: 'Dragodinde Amande', count: 3 },
          { label: 'Volkorne Pourpre', count: 13 },
        ],
        sterile_male: [
          { label: 'Dragodinde Amande', count: 1 },
        ],
      },
    });

    const res = parseStableImportJson(json, {
      currentSpecies: 'muldo',
      maleFallbackMode: 'estimate',
    });

    expect(res.warnings).toHaveLength(0);
    expect(res.touchedSpecies).toEqual(['dragodinde', 'muldo', 'volkorne']);

    const ddFecond = res.entries.find(
      (e) => e.species === 'dragodinde' && e.nodeId === 'amande' && e.status === 'fecond'
    );
    expect(ddFecond).toMatchObject({ males: 5, females: 5, malesEstimated: false });

    // enclos = non_feconde (8) - sterile (3) = 5 ; enclos_male = 4 - 1 = 3
    const ddEnclos = res.entries.find(
      (e) => e.species === 'dragodinde' && e.nodeId === 'amande' && e.status === 'fertile'
    );
    expect(ddEnclos).toMatchObject({ males: 3, females: 2, malesEstimated: false });

    const ddSterile = res.entries.find(
      (e) => e.species === 'dragodinde' && e.nodeId === 'amande' && e.status === 'sterile'
    );
    expect(ddSterile).toMatchObject({ males: 1, females: 2, malesEstimated: false });

    const muldoFecond = res.entries.find(
      (e) => e.species === 'muldo' && e.nodeId === 'dore' && e.status === 'fecond'
    );
    expect(muldoFecond).toMatchObject({ males: 0, females: 6, malesEstimated: false });

    const volkSterile = res.entries.find(
      (e) => e.species === 'volkorne' && e.nodeId === 'pourpre' && e.status === 'sterile'
    );
    expect(volkSterile).toMatchObject({ males: 0, females: 13, malesEstimated: false });

    expect(res.summaryBySpecies.dragodinde).toMatchObject({
      exactMaleMounts: 18,
      estimatedMaleMounts: 0,
    });
    expect(res.summaryBySpecies.muldo).toMatchObject({
      exactMaleMounts: 6,
      estimatedMaleMounts: 0,
    });
    expect(res.summaryBySpecies.volkorne).toMatchObject({
      exactMaleMounts: 13,
      estimatedMaleMounts: 0,
    });
  });

  it('estimates 50/50 only when the corresponding *_male batch is absent, not for omitted 0-male lines', () => {
    const json = JSON.stringify({
      batches: {
        feconde: [
          { label: 'Dragodinde Amande', count: 6 },
          { label: 'Muldo Doré', count: 4 },
        ],
        feconde_male: [{ label: 'Dragodinde Amande', count: 2 }],
        fertile: [{ label: 'Volkorne Indigo', count: 5 }],
      },
    });

    const res = parseStableImportJson(json, {
      currentSpecies: 'dragodinde',
      maleFallbackMode: 'estimate',
    });

    expect(
      res.entries.find((e) => e.species === 'muldo' && e.nodeId === 'dore' && e.status === 'fecond')
    ).toMatchObject({ males: 0, females: 4, malesEstimated: false });

    expect(
      res.entries.find((e) => e.species === 'volkorne' && e.nodeId === 'indigo' && e.status === 'fertile')
    ).toMatchObject({ males: 3, females: 2, malesEstimated: true });

    expect(res.summaryBySpecies.dragodinde).toMatchObject({
      exactMaleMounts: 6,
      estimatedMaleMounts: 0,
    });
    expect(res.summaryBySpecies.muldo).toMatchObject({
      exactMaleMounts: 4,
      estimatedMaleMounts: 0,
    });
    expect(res.summaryBySpecies.volkorne).toMatchObject({
      exactMaleMounts: 0,
      estimatedMaleMounts: 5,
    });
  });

  it('deduces enclos = total - feconde - sterile when non_feconde is omitted and reports unknown labels in warnings', () => {
    const json = JSON.stringify({
      batches: {
        total: [{ label: 'Muldo Pourpre', count: 15 }],
        total_male: [{ label: 'Muldo Pourpre', count: 8 }],
        feconde: [{ label: 'Muldo Pourpre', count: 6 }],
        feconde_male: [{ label: 'Muldo Pourpre', count: 3 }],
        sterile: [{ label: 'Muldo Pourpre', count: 4 }, { label: 'Muldo Inconnue', count: 2 }],
        sterile_male: [{ label: 'Muldo Pourpre', count: 2 }],
      },
    });

    const res = parseStableImportJson(json, { currentSpecies: 'muldo' });
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings[0]).toContain('Muldo Inconnue');

    // enclos = 15 - 6 - 4 = 5 ; enclos_male = 8 - 3 - 2 = 3
    const muldoEnclos = res.entries.find(
      (e) => e.species === 'muldo' && e.nodeId === 'pourpre' && e.status === 'fertile'
    );
    expect(muldoEnclos).toMatchObject({ males: 3, females: 2 });
  });

  it('maintains backwards compatibility with legacy entries format', () => {
    const json = JSON.stringify({
      entries: [
        { node_id: 'dore', count: 10, males: 5 },
        { node_id: 'dore_pourpre', count: 4, males: 2 },
      ],
    });

    const res = parseStableImportJson(json, {
      currentSpecies: 'muldo',
      defaultStatus: 'fecond',
    });

    expect(res.mode).toBe('legacy_entries');
    expect(res.entries).toHaveLength(2);
    expect(res.entries[0]).toMatchObject({
      species: 'muldo',
      nodeId: 'dore',
      status: 'fecond',
      males: 5,
      females: 5,
    });
  });

  it('maps fertile & fertile_male directly before non_feconde - sterile, uses getVal for omitted 0 lines, and warns on total-only JSON', () => {
    // 1) Direct fertile & fertile_male priority over non_feconde - sterile
    const directFertileJson = JSON.stringify({
      batches: {
        fertile: [{ label: 'Dragodinde Amande', count: 7 }],
        fertile_male: [{ label: 'Dragodinde Amande', count: 2 }],
        non_feconde: [{ label: 'Dragodinde Amande', count: 10 }],
        sterile: [{ label: 'Dragodinde Amande', count: 4 }],
      },
    });
    const resDirect = parseStableImportJson(directFertileJson, { currentSpecies: 'dragodinde' });
    const enclosEntry = resDirect.entries.find((e) => e.status === 'fertile');
    expect(enclosEntry).toMatchObject({ males: 2, females: 5, malesEstimated: false });

    // 2) Omitted 0-count lines in sterile batch handled safely via getVal
    const omittedZeroJson = JSON.stringify({
      batches: {
        non_feconde: [{ label: 'Dragodinde Amande', count: 5 }],
        sterile: [],
      },
    });
    const resOmitted = parseStableImportJson(omittedZeroJson, { currentSpecies: 'dragodinde' });
    expect(resOmitted.entries.find((e) => e.status === 'fertile')).toMatchObject({
      males: 3,
      females: 2,
    });

    // 3) Total-only JSON triggers an explicit warning
    const totalOnlyJson = JSON.stringify({
      batches: {
        total: [{ label: 'Dragodinde Amande', count: 12 }],
      },
    });
    const resTotalOnly = parseStableImportJson(totalOnlyJson, { currentSpecies: 'dragodinde' });
    expect(resTotalOnly.entries).toHaveLength(0);
    expect(resTotalOnly.warnings.some((w) => w.includes('total'))).toBe(true);
  });

  it('uses smart incremental fallback by default: preserves exact same-total stocks, anchors growth, and uses fecond drops for steriles', () => {
    const emptyStock: SpeciesStock = {};
    const existingStocks: Record<'dragodinde' | 'muldo' | 'volkorne', SpeciesStock> = {
      dragodinde: {
        // 1) Exact sterile held from previous cycle (1 M, 0 F) with unchanged total (1) -> preserved as exact!
        amande: {
          fecond: { M: 0, F: 0 },
          fertile: { M: 0, F: 0 },
          sterile: { M: 1, F: 0 },
        },
        // 2) Exact sterile (0 M, 2 F) + fecond drop (2 M, 0 F -> 0 M, 0 F) and sterile grows to 4 (delta 2)
        //    -> 2 delta must come from dropM=2 -> { males: 2, females: 2, estimated: true }!
        doree: {
          fecond: { M: 2, F: 0 },
          fertile: { M: 0, F: 0 },
          sterile: { M: 0, F: 2 },
        },
        // 3) Exact sterile (1 M, 0 F) + fecond drop (1 M, 0 F -> 0 M, 0 F) and sterile grows to 4 (delta 3)
        //    -> 1 from dropM=1, surplus 2 split 50/50 (1M, 1F) -> total males = 1 + 1 + 1 = 3, females = 1!
        rousse: {
          fecond: { M: 1, F: 0 },
          fertile: { M: 0, F: 0 },
          sterile: { M: 1, F: 0 },
        },
        // 4) Exact sterile (2 M, 4 F -> ratio 1/3) decreases to 3 -> 1 M, 2 F, estimated: true
        amande_doree: {
          fecond: { M: 0, F: 0 },
          fertile: { M: 0, F: 0 },
          sterile: { M: 2, F: 4 },
        },
        // 5) Already estimated sterile (4 M, 0 F, sexEstimated.sterile = true) stays 4 -> keeps ratio 100% M, estimated: true
        amande_rousse: {
          fecond: { M: 0, F: 0 },
          fertile: { M: 0, F: 0 },
          sterile: { M: 4, F: 0 },
          sexEstimated: { sterile: true },
        },
      },
      muldo: emptyStock,
      volkorne: emptyStock,
    };

    const json = JSON.stringify({
      batches: {
        feconde: [
          { label: 'Dragodinde Rousse', count: 0 },
        ],
        sterile: [
          { label: 'Dragodinde Amande', count: 1 },
          { label: 'Dragodinde Dorée', count: 4 },
          { label: 'Dragodinde Rousse', count: 4 },
          { label: 'Dragodinde Amande et Dorée', count: 3 },
          { label: 'Dragodinde Amande et Rousse', count: 4 },
          { label: 'Muldo Doré', count: 0 },
        ],
      },
    });

    const res = parseStableImportJson(json, {
      currentSpecies: 'dragodinde',
      existingStocks,
    });

    expect(
      res.entries.find((e) => e.nodeId === 'amande' && e.status === 'sterile')
    ).toMatchObject({ males: 1, females: 0, malesEstimated: false });

    expect(
      res.entries.find((e) => e.nodeId === 'doree' && e.status === 'sterile')
    ).toMatchObject({ males: 2, females: 2, malesEstimated: true });

    expect(
      res.entries.find((e) => e.nodeId === 'rousse' && e.status === 'sterile')
    ).toMatchObject({ males: 3, females: 1, malesEstimated: true });

    expect(
      res.entries.find((e) => e.nodeId === 'amande_doree' && e.status === 'sterile')
    ).toMatchObject({ males: 1, females: 2, malesEstimated: true });

    expect(
      res.entries.find((e) => e.nodeId === 'amande_rousse' && e.status === 'sterile')
    ).toMatchObject({ males: 4, females: 0, malesEstimated: true });

    expect(
      res.entries.find((e) => e.species === 'muldo' && e.nodeId === 'dore' && e.status === 'sterile')
    ).toMatchObject({ males: 0, females: 0, malesEstimated: false });
  });
});
