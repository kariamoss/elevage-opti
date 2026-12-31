import { resolveMountLabel } from '../data';
import type { Locale } from '../i18n/types';
import {
  FertilityStatus,
  SpeciesId,
  SpeciesStock,
} from '../types/breeding';

export type BatchKey =
  | 'total'
  | 'total_male'
  | 'feconde'
  | 'feconde_male'
  | 'breedable'
  | 'breedable_male'
  | 'fertile'
  | 'fertile_male'
  | 'non_feconde'
  | 'non_feconde_male'
  | 'sterile'
  | 'sterile_male';

export type MaleFallbackMode = 'smart' | 'estimate' | 'keep';

export interface UnifiedImportEntry {
  species: SpeciesId;
  nodeId: string;
  status: FertilityStatus; // 'fecond' | 'fertile' (enclos / non fécondes) | 'sterile'
  males: number;
  females: number;
  malesEstimated: boolean;
}

export interface SpeciesImportSummary {
  fecond: number;
  fertile: number;
  sterile: number;
  exactMaleMounts: number;
  estimatedMaleMounts: number;
}

export interface UnifiedImportResult {
  mode: 'unified_batches' | 'legacy_entries';
  entries: UnifiedImportEntry[];
  warnings: string[];
  touchedSpecies: SpeciesId[];
  touchedStatusesBySpecies: Record<SpeciesId, FertilityStatus[]>;
  malesOnlyDetected: boolean;
  summaryBySpecies: Record<SpeciesId, SpeciesImportSummary>;
}

export interface ParseImportOptions {
  currentSpecies: SpeciesId;
  defaultStatus?: FertilityStatus;
  malesOnlyPass?: boolean;
  maleFallbackMode?: MaleFallbackMode;
  existingStocks?: Record<SpeciesId, SpeciesStock>;
  locale?: Locale;
}

const BATCH_KEYS: BatchKey[] = [
  'total',
  'total_male',
  'feconde',
  'feconde_male',
  'breedable',
  'breedable_male',
  'fertile',
  'fertile_male',
  'non_feconde',
  'non_feconde_male',
  'sterile',
  'sterile_male',
];

const BATCH_KEY_ALIASES: Partial<Record<BatchKey, BatchKey>> = {
  breedable: 'feconde',
  breedable_male: 'feconde_male',
};

/**
 * Parses a human-readable FR or EN OCR status label into internal FertilityStatus.
 * Official Dofus 3.7+ terminology mapping:
 * - Internal `'fecond'`  = FR "Féconde"     / EN "Breedable" (ready to mate)
 * - Internal `'fertile'` = FR "Non féconde" / EN "Fertile"   (needs paddock)
 * - Internal `'sterile'` = FR "Stérile"     / EN "Sterile"
 */
export function parseOcrStatus(
  raw: unknown,
  _sourceLocale?: 'fr' | 'en'
): FertilityStatus | null {
  if (typeof raw !== 'string') return null;
  const norm = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ');

  if (!norm) return null;
  if (
    norm === 'fecond' ||
    norm === 'feconde' ||
    norm === 'feconds' ||
    norm === 'fecondes' ||
    norm === 'breedable' ||
    norm === 'breedables'
  ) {
    return 'fecond';
  }
  if (
    norm === 'fertile' ||
    norm === 'fertiles' ||
    norm === 'non fecond' ||
    norm === 'non feconde' ||
    norm === 'non feconds' ||
    norm === 'non fecondes' ||
    norm === 'not fertile'
  ) {
    return 'fertile';
  }
  if (norm === 'sterile' || norm === 'steriles') {
    return 'sterile';
  }
  return null;
}

function createEmptySummary(): Record<SpeciesId, SpeciesImportSummary> {
  return {
    dragodinde: { fecond: 0, fertile: 0, sterile: 0, exactMaleMounts: 0, estimatedMaleMounts: 0 },
    muldo: { fecond: 0, fertile: 0, sterile: 0, exactMaleMounts: 0, estimatedMaleMounts: 0 },
    volkorne: { fecond: 0, fertile: 0, sterile: 0, exactMaleMounts: 0, estimatedMaleMounts: 0 },
  };
}

function recordSummaryMounts(
  summary: Record<SpeciesId, SpeciesImportSummary>,
  species: SpeciesId,
  status: FertilityStatus,
  count: number,
  estimated: boolean
): void {
  summary[species][status] += count;
  if (estimated) summary[species].estimatedMaleMounts += count;
  else summary[species].exactMaleMounts += count;
}

/**
 * Generates the single universal OCR prompt for Dofus 3.7 COULEURS panel
 * (multi-species, multi-filter batches).
 */
export function buildUniversalOcrPrompt(locale: Locale = 'fr'): string {
  if (locale === 'en') {
    return `You are an OCR assistant for the Dofus breeding interface (COLORS panel).
I will give you one or more screenshot batches corresponding to different filters from: "total", "total_male", "breedable", "breedable_male", "feconde", "feconde_male", "fertile", "fertile_male", "non_feconde", "non_feconde_male", "sterile", "sterile_male" ("breedable"/"feconde" = Breedable / ready to mate, "fertile"/"non_feconde" = Fertile / Paddock).

Strict rules:
1. Respond ONLY with a valid JSON block, with no surrounding text.
2. For each provided batch, extract every visible row under "COLORS" with its exact label and integer count.
3. If a batch spans multiple overlapping screenshots (scroll), deduplicate identical rows.
4. You may omit rows with count: 0 to keep the output compact.

Expected format:
{
  "batches": {
    "breedable": [
      { "label": "Almond Dragoturkey", "count": 18 },
      { "label": "Golden Seemyool", "count": 10 }
    ],
    "breedable_male": [
      { "label": "Almond Dragoturkey", "count": 9 }
    ],
    "fertile": [
      { "label": "Almond Dragoturkey", "count": 5 }
    ],
    "sterile": [
      { "label": "Crimson Rhineetle", "count": 13 }
    ]
  }
}`;
  }
  return `Tu es un assistant OCR pour l'interface d'élevage Dofus (panneau COULEURS).
Je vais te fournir un ou plusieurs lots de captures d'écran correspondant à différents filtres parmi : "total", "total_male", "feconde", "feconde_male", "fertile", "fertile_male", "non_feconde", "non_feconde_male", "sterile", "sterile_male" ("fertile" = filtre natif Fertile / Enclos).

Règles strictes :
1. Réponds UNIQUEMENT avec un bloc JSON valide, sans aucun texte autour.
2. Pour chaque lot fourni, extrais chaque ligne visible sous "COULEURS" avec son libellé exact et son compteur entier.
3. Si un lot comporte plusieurs captures qui se chevauchent (scroll), dédoublonne les lignes identiques.
4. Tu peux omettre les lignes à count: 0 pour alléger la sortie.

Format attendu :
{
  "batches": {
    "feconde": [
      { "label": "Dragodinde Amande", "count": 18 },
      { "label": "Muldo Doré", "count": 10 }
    ],
    "feconde_male": [
      { "label": "Dragodinde Amande", "count": 9 }
    ],
    "fertile": [
      { "label": "Dragodinde Amande", "count": 5 }
    ],
    "sterile": [
      { "label": "Volkorne Pourpre", "count": 13 }
    ]
  }
}`;
}

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function parseStrictCount(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return 0;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0 || !Number.isInteger(raw)) return null;
    return clampInt(raw, 0, 99999);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return 0;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0 || !Number.isInteger(parsed)) return null;
    return clampInt(parsed, 0, 99999);
  }
  return null;
}

interface FecondDrop {
  dropM: number;
  dropF: number;
}

function resolveFallbackMales(
  count: number,
  species: SpeciesId,
  nodeId: string,
  status: FertilityStatus,
  mode: MaleFallbackMode,
  existingStocks?: Record<SpeciesId, SpeciesStock>,
  fecondDrop?: FecondDrop
): { males: number; estimated: boolean } {
  if (count === 0) {
    return { males: 0, estimated: false };
  }

  if (mode === 'smart') {
    const prevNode = existingStocks?.[species]?.[nodeId];
    const prev = prevNode?.[status];
    const prevTotal = prev ? prev.M + prev.F : 0;
    const prevExact = Boolean(prev) && !prevNode?.sexEstimated?.[status];

    if (prev && prevExact && count === prevTotal) {
      return { males: prev.M, estimated: false };
    }

    if (prev && prevExact && count > prevTotal) {
      const delta = count - prevTotal;
      const totalDrop = fecondDrop ? fecondDrop.dropM + fecondDrop.dropF : 0;
      let deltaM: number;

      if (status === 'sterile' && fecondDrop && totalDrop > 0) {
        if (delta <= totalDrop) {
          deltaM = clampInt(Math.round((delta * fecondDrop.dropM) / totalDrop), 0, delta);
        } else {
          const surplus = delta - totalDrop;
          deltaM = fecondDrop.dropM + clampInt(Math.round(surplus / 2), 0, surplus);
        }
      } else {
        deltaM = clampInt(Math.round(delta / 2), 0, delta);
      }

      return {
        males: clampInt(prev.M + deltaM, 0, count),
        estimated: true,
      };
    }

    if (prev && prevTotal > 0) {
      const ratio = prev.M / prevTotal;
      return {
        males: clampInt(Math.round(count * ratio), 0, count),
        estimated: true,
      };
    }

    return {
      males: clampInt(Math.round(count / 2), 0, count),
      estimated: true,
    };
  }

  if (mode === 'keep' && existingStocks) {
    const prevNode = existingStocks[species]?.[nodeId];
    const prev = prevNode?.[status];
    if (prev) {
      const prevTotal = prev.M + prev.F;
      const prevExact = !prevNode?.sexEstimated?.[status];
      if (prevTotal > 0) {
        const ratio = prev.M / prevTotal;
        return {
          males: clampInt(Math.round(count * ratio), 0, count),
          estimated: !(count === prevTotal && prevExact),
        };
      }
    }
  }

  return {
    males: clampInt(Math.round(count / 2), 0, count),
    estimated: true,
  };
}

function parseUnifiedBatches(
  batchesObj: Record<string, unknown>,
  options: ParseImportOptions
): UnifiedImportResult {
  const warnings: string[] = [];
  const isEn = options.locale === 'en';
  const maleFallbackMode = options.maleFallbackMode ?? 'smart';
  const existingStocks = options.existingStocks;

  // Map: `${species}::${nodeId}` -> { species, nodeId, vals: Partial<Record<BatchKey, number>> }
  const mountMap = new Map<
    string,
    { species: SpeciesId; nodeId: string; vals: Partial<Record<BatchKey, number>> }
  >();

  const presentBatches = new Set<BatchKey>();

  for (const rawKey of BATCH_KEYS) {
    const rawArr = batchesObj[rawKey];
    if (!Array.isArray(rawArr)) continue;
    const key = BATCH_KEY_ALIASES[rawKey] ?? rawKey;
    presentBatches.add(key);

    for (const item of rawArr) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const rawLabel = String(rec.label ?? rec.node_id ?? rec.name ?? rec.id ?? '').trim();
      if (!rawLabel) continue;

      const resolved = resolveMountLabel(rawLabel, options.currentSpecies);
      if (!resolved) {
        warnings.push(
          isEn
            ? `[${key}] Unrecognized label ignored: "${rawLabel}"`
            : `[${key}] Libellé non reconnu ignoré : "${rawLabel}"`
        );
        continue;
      }

      const count = parseStrictCount(rec.count);
      if (count === null) {
        warnings.push(
          isEn
            ? `[${key}] Invalid count ignored for "${rawLabel}": "${String(rec.count)}"`
            : `[${key}] Compteur invalide ignoré pour "${rawLabel}" : "${String(rec.count)}"`
        );
        continue;
      }
      const compositeKey = `${resolved.species}::${resolved.node_id}`;
      let entry = mountMap.get(compositeKey);
      if (!entry) {
        entry = { species: resolved.species, nodeId: resolved.node_id, vals: {} };
        mountMap.set(compositeKey, entry);
      }

      // Deduplicate scroll overlaps cleanly
      if (entry.vals[key] === undefined) {
        entry.vals[key] = count;
      } else {
        entry.vals[key] = Math.max(entry.vals[key]!, count);
      }
    }
  }

  const hasAnyStatusBatch =
    presentBatches.has('feconde') ||
    presentBatches.has('fertile') ||
    presentBatches.has('non_feconde') ||
    presentBatches.has('sterile');

  const hasAnyBaseTotalBatch = presentBatches.has('total') || hasAnyStatusBatch;

  const hasAnyMaleBatch =
    presentBatches.has('total_male') ||
    presentBatches.has('feconde_male') ||
    presentBatches.has('fertile_male') ||
    presentBatches.has('non_feconde_male') ||
    presentBatches.has('sterile_male');

  if (presentBatches.has('total') && !hasAnyStatusBatch) {
    warnings.push(
      isEn
        ? 'The "total" batch alone cannot distinguish Breedable, Paddock (Fertile), and Sterile: provide at least one status filter ("breedable", "feconde", "fertile", "non_feconde", or "sterile").'
        : 'Le lot "total" seul ne permet pas de distinguer Fécondes, Enclos (Fertile) et Stériles : fournis au moins un filtre de statut ("feconde", "fertile", "non_feconde" ou "sterile").'
    );
  }

  const isMalesOnly =
    options.malesOnlyPass || (!hasAnyBaseTotalBatch && hasAnyMaleBatch);

  const entries: UnifiedImportEntry[] = [];
  const touchedSpeciesSet = new Set<SpeciesId>();
  const touchedStatusesMap: Record<SpeciesId, Set<FertilityStatus>> = {
    dragodinde: new Set(),
    muldo: new Set(),
    volkorne: new Set(),
  };
  const summaryBySpecies = createEmptySummary();

  for (const { species, nodeId, vals } of mountMap.values()) {
    const prevNode = existingStocks?.[species]?.[nodeId];
    const getVal = (key: BatchKey): number | undefined =>
      presentBatches.has(key) ? vals[key] ?? 0 : undefined;

    if (isMalesOnly) {
      // Update only M/F split on existing totals
      const updateMaleStatus = (status: FertilityStatus, malesVal: number) => {
        const prev = prevNode?.[status] ?? { M: 0, F: 0 };
        const prevTotal = prev.M + prev.F;
        if (prevTotal === 0 && malesVal === 0) return;
        const clampedM = clampInt(malesVal, 0, prevTotal);
        entries.push({
          species,
          nodeId,
          status,
          males: clampedM,
          females: Math.max(0, prevTotal - clampedM),
          malesEstimated: false,
        });
        touchedSpeciesSet.add(species);
        touchedStatusesMap[species].add(status);
        recordSummaryMounts(summaryBySpecies, species, status, prevTotal, false);
      };

      const vTotalM = getVal('total_male');
      const vFecondeM = getVal('feconde_male');
      const vFertileM = getVal('fertile_male');
      const vNonFecondeM = getVal('non_feconde_male');
      const vSterileM = getVal('sterile_male');

      if (vFecondeM !== undefined) {
        updateMaleStatus('fecond', vFecondeM);
      } else if (vTotalM !== undefined && vNonFecondeM !== undefined) {
        updateMaleStatus('fecond', Math.max(0, vTotalM - vNonFecondeM));
      } else if (
        vTotalM !== undefined &&
        vFertileM !== undefined &&
        vSterileM !== undefined
      ) {
        updateMaleStatus('fecond', Math.max(0, vTotalM - vFertileM - vSterileM));
      }

      if (vSterileM !== undefined) {
        updateMaleStatus('sterile', vSterileM);
      } else if (vNonFecondeM !== undefined && vFertileM !== undefined) {
        updateMaleStatus('sterile', Math.max(0, vNonFecondeM - vFertileM));
      } else if (
        vTotalM !== undefined &&
        vFecondeM !== undefined &&
        vFertileM !== undefined
      ) {
        updateMaleStatus('sterile', Math.max(0, vTotalM - vFecondeM - vFertileM));
      }

      if (vFertileM !== undefined) {
        updateMaleStatus('fertile', vFertileM);
      } else if (vNonFecondeM !== undefined && vSterileM !== undefined) {
        updateMaleStatus('fertile', Math.max(0, vNonFecondeM - vSterileM));
      } else if (
        vTotalM !== undefined &&
        vFecondeM !== undefined &&
        vSterileM !== undefined
      ) {
        updateMaleStatus(
          'fertile',
          Math.max(0, vTotalM - vFecondeM - vSterileM)
        );
      } else if (vNonFecondeM !== undefined) {
        updateMaleStatus('fertile', vNonFecondeM);
      }
      continue;
    }

    // Full import with deduction rules (getVal safely fills omitted 0 lines when batch is present)
    const vFeconde = getVal('feconde');
    const vFertile = getVal('fertile');
    const vNonFeconde = getVal('non_feconde');
    const vSterile = getVal('sterile');

    const vTotalM = getVal('total_male');
    const vFecondeM = getVal('feconde_male');
    const vFertileM = getVal('fertile_male');
    const vNonFecondeM = getVal('non_feconde_male');
    const vSterileM = getVal('sterile_male');

    let fecondCount: number | undefined;
    if (vFeconde !== undefined) {
      fecondCount = vFeconde;
    } else if (vals.total !== undefined && vNonFeconde !== undefined) {
      fecondCount = Math.max(0, vals.total - vNonFeconde);
    } else if (
      vals.total !== undefined &&
      vFertile !== undefined &&
      vSterile !== undefined
    ) {
      fecondCount = Math.max(0, vals.total - vFertile - vSterile);
    }

    let sterileCount: number | undefined;
    if (vals.sterile !== undefined) {
      sterileCount = vals.sterile;
    } else if (vals.non_feconde !== undefined && vFertile !== undefined) {
      sterileCount = Math.max(0, vals.non_feconde - vFertile);
    } else if (
      vals.total !== undefined &&
      vFeconde !== undefined &&
      vFertile !== undefined
    ) {
      sterileCount = Math.max(0, vals.total - vFeconde - vFertile);
    }

    let enclosCount: number | undefined;
    if (vals.fertile !== undefined) {
      enclosCount = vals.fertile;
    } else if (vals.non_feconde !== undefined && vSterile !== undefined) {
      enclosCount = Math.max(0, vals.non_feconde - vSterile);
    } else if (
      vals.total !== undefined &&
      vFeconde !== undefined &&
      vSterile !== undefined
    ) {
      enclosCount = Math.max(0, vals.total - vFeconde - vSterile);
    } else if (vals.non_feconde !== undefined) {
      enclosCount = vals.non_feconde;
    }

    // Push resolved statuses
    let resolvedFecond: { M: number; F: number } | undefined;
    if (fecondCount !== undefined) {
      let mVal: number;
      let est = false;
      if (vFecondeM !== undefined) {
        mVal = clampInt(vFecondeM, 0, fecondCount);
      } else if (vTotalM !== undefined && vNonFecondeM !== undefined) {
        mVal = clampInt(vTotalM - vNonFecondeM, 0, fecondCount);
      } else if (
        vTotalM !== undefined &&
        vFertileM !== undefined &&
        vSterileM !== undefined
      ) {
        mVal = clampInt(vTotalM - vFertileM - vSterileM, 0, fecondCount);
      } else {
        const fb = resolveFallbackMales(
          fecondCount,
          species,
          nodeId,
          'fecond',
          maleFallbackMode,
          existingStocks
        );
        mVal = fb.males;
        est = fb.estimated;
      }

      const fVal = Math.max(0, fecondCount - mVal);
      resolvedFecond = { M: mVal, F: fVal };

      entries.push({
        species,
        nodeId,
        status: 'fecond',
        males: mVal,
        females: fVal,
        malesEstimated: est,
      });
      touchedSpeciesSet.add(species);
      touchedStatusesMap[species].add('fecond');
      recordSummaryMounts(summaryBySpecies, species, 'fecond', fecondCount, est);
    } else if (vFeconde !== undefined) {
      resolvedFecond = { M: 0, F: 0 };
    }

    if (enclosCount !== undefined) {
      let mVal: number;
      let est = false;
      if (vFertileM !== undefined) {
        mVal = clampInt(vFertileM, 0, enclosCount);
      } else if (vNonFecondeM !== undefined && vSterileM !== undefined) {
        mVal = clampInt(vNonFecondeM - vSterileM, 0, enclosCount);
      } else if (
        vTotalM !== undefined &&
        vFecondeM !== undefined &&
        vSterileM !== undefined
      ) {
        mVal = clampInt(
          vTotalM - vFecondeM - vSterileM,
          0,
          enclosCount
        );
      } else if (vNonFecondeM !== undefined && vSterile === undefined) {
        mVal = clampInt(vNonFecondeM, 0, enclosCount);
      } else {
        const fb = resolveFallbackMales(
          enclosCount,
          species,
          nodeId,
          'fertile',
          maleFallbackMode,
          existingStocks
        );
        mVal = fb.males;
        est = fb.estimated;
      }

      entries.push({
        species,
        nodeId,
        status: 'fertile',
        males: mVal,
        females: Math.max(0, enclosCount - mVal),
        malesEstimated: est,
      });
      touchedSpeciesSet.add(species);
      touchedStatusesMap[species].add('fertile');
      recordSummaryMounts(summaryBySpecies, species, 'fertile', enclosCount, est);
    }

    if (sterileCount !== undefined) {
      let mVal: number;
      let est = false;
      if (vSterileM !== undefined) {
        mVal = clampInt(vSterileM, 0, sterileCount);
      } else if (vNonFecondeM !== undefined && vFertileM !== undefined) {
        mVal = clampInt(vNonFecondeM - vFertileM, 0, sterileCount);
      } else if (
        vTotalM !== undefined &&
        vFecondeM !== undefined &&
        vFertileM !== undefined
      ) {
        mVal = clampInt(vTotalM - vFecondeM - vFertileM, 0, sterileCount);
      } else {
        let fecondDrop: FecondDrop | undefined;
        if (resolvedFecond && prevNode?.fecond) {
          const dropM = Math.max(0, prevNode.fecond.M - resolvedFecond.M);
          const dropF = Math.max(0, prevNode.fecond.F - resolvedFecond.F);
          if (dropM > 0 || dropF > 0) {
            fecondDrop = { dropM, dropF };
          }
        }
        const fb = resolveFallbackMales(
          sterileCount,
          species,
          nodeId,
          'sterile',
          maleFallbackMode,
          existingStocks,
          fecondDrop
        );
        mVal = fb.males;
        est = fb.estimated;
      }

      entries.push({
        species,
        nodeId,
        status: 'sterile',
        males: mVal,
        females: Math.max(0, sterileCount - mVal),
        malesEstimated: est,
      });
      touchedSpeciesSet.add(species);
      touchedStatusesMap[species].add('sterile');
      recordSummaryMounts(summaryBySpecies, species, 'sterile', sterileCount, est);
    }
  }

  return {
    mode: 'unified_batches',
    entries,
    warnings,
    touchedSpecies: Array.from(touchedSpeciesSet),
    touchedStatusesBySpecies: {
      dragodinde: Array.from(touchedStatusesMap.dragodinde),
      muldo: Array.from(touchedStatusesMap.muldo),
      volkorne: Array.from(touchedStatusesMap.volkorne),
    },
    malesOnlyDetected: isMalesOnly,
    summaryBySpecies,
  };
}

/**
 * Parses both:
 * 1) Unified multi-species/multi-status batches JSON: { "batches": { ... } }
 * 2) Legacy format: { "species": "muldo", "entries": [{ "node_id": "dore", "count": 10, "males": 5 }] }
 */
export function parseStableImportJson(
  rawText: string,
  options: ParseImportOptions
): UnifiedImportResult {
  const emptySummary = createEmptySummary();
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim();

  if (!cleaned) {
    return {
      mode: 'unified_batches',
      entries: [],
      warnings: [],
      touchedSpecies: [],
      touchedStatusesBySpecies: { dragodinde: [], muldo: [], volkorne: [] },
      malesOnlyDetected: false,
      summaryBySpecies: emptySummary,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return {
      mode: 'unified_batches',
      entries: [],
      warnings: [
        options.locale === 'en'
          ? 'Invalid JSON: make sure there are no missing braces or quotes.'
          : 'JSON invalide : vérifie qu’il ne manque pas une accolade ou un guillemet.',
      ],
      touchedSpecies: [],
      touchedStatusesBySpecies: { dragodinde: [], muldo: [], volkorne: [] },
      malesOnlyDetected: false,
      summaryBySpecies: emptySummary,
    };
  }

  const obj = parsed as Record<string, unknown>;

  if (obj && typeof obj === 'object' && obj.batches && typeof obj.batches === 'object') {
    return parseUnifiedBatches(obj.batches as Record<string, unknown>, options);
  }

  // Legacy fallback: { species?, entries: [...] } or root array [...]
  const warnings: string[] = [];
  const isEn = options.locale === 'en';
  const defaultSpecies: SpeciesId =
    obj.species === 'dragodinde' || obj.species === 'muldo' || obj.species === 'volkorne'
      ? obj.species
      : options.currentSpecies;
  const defaultStatus: FertilityStatus = options.defaultStatus ?? 'fecond';
  const maleFallbackMode = options.maleFallbackMode ?? 'smart';

  const rawList = Array.isArray(parsed)
    ? parsed
    : Array.isArray(obj.entries)
    ? obj.entries
    : [];

  if (rawList.length === 0) {
    return {
      mode: 'legacy_entries',
      entries: [],
      warnings: [
        isEn
          ? 'No data found in "batches" or "entries".'
          : 'Aucune donnée trouvée dans "batches" ou "entries".',
      ],
      touchedSpecies: [],
      touchedStatusesBySpecies: { dragodinde: [], muldo: [], volkorne: [] },
      malesOnlyDetected: false,
      summaryBySpecies: emptySummary,
    };
  }

  const entries: UnifiedImportEntry[] = [];
  const touchedSpeciesSet = new Set<SpeciesId>();
  const touchedStatusesMap: Record<SpeciesId, Set<FertilityStatus>> = {
    dragodinde: new Set(),
    muldo: new Set(),
    volkorne: new Set(),
  };

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawKey = String(rec.label ?? rec.node_id ?? rec.id ?? rec.color ?? rec.name ?? '');
    if (!rawKey) continue;

    const resolved = resolveMountLabel(rawKey, defaultSpecies);
    if (!resolved) {
      warnings.push(
        isEn
          ? `Unrecognized color ignored: "${rawKey}"`
          : `Couleur non reconnue ignorée : "${rawKey}"`
      );
      continue;
    }

    const sp = resolved.species;
    const nodeId = resolved.node_id;
    const status: FertilityStatus =
      rec.status === 'fecond' || rec.status === 'fertile' || rec.status === 'sterile'
        ? rec.status
        : parseOcrStatus(rec.status) ?? defaultStatus;

    if (options.malesOnlyPass && options.existingStocks) {
      const prev = options.existingStocks[sp]?.[nodeId]?.[status] ?? { M: 0, F: 0 };
      const prevTotal = prev.M + prev.F;
      const rawMales = parseStrictCount(rec.males ?? rec.count);
      if (rawMales === null) {
        warnings.push(
          isEn
            ? `Invalid male count ignored for "${rawKey}": "${String(rec.males ?? rec.count)}"`
            : `Compteur mâles invalide ignoré pour "${rawKey}" : "${String(rec.males ?? rec.count)}"`
        );
        continue;
      }
      const malesCount = clampInt(rawMales, 0, prevTotal);
      entries.push({
        species: sp,
        nodeId,
        status,
        males: malesCount,
        females: Math.max(0, prevTotal - malesCount),
        malesEstimated: false,
      });
      touchedSpeciesSet.add(sp);
      touchedStatusesMap[sp].add(status);
      recordSummaryMounts(emptySummary, sp, status, prevTotal, false);
      continue;
    }

    if (rec.males !== undefined && rec.females !== undefined) {
      const m = parseStrictCount(rec.males);
      const f = parseStrictCount(rec.females);
      if (m === null || f === null) {
        warnings.push(
          isEn
            ? `Invalid count ignored for "${rawKey}".`
            : `Compteur invalide ignoré pour "${rawKey}".`
        );
        continue;
      }
      entries.push({
        species: sp,
        nodeId,
        status,
        males: m,
        females: f,
        malesEstimated: false,
      });
      touchedSpeciesSet.add(sp);
      touchedStatusesMap[sp].add(status);
      recordSummaryMounts(emptySummary, sp, status, m + f, false);
    } else {
      const total = parseStrictCount(rec.count);
      if (total === null) {
        warnings.push(
          isEn
            ? `Invalid count ignored for "${rawKey}": "${String(rec.count)}"`
            : `Compteur invalide ignoré pour "${rawKey}" : "${String(rec.count)}"`
        );
        continue;
      }
      let males: number;
      let est = false;
      if (rec.males !== undefined) {
        const parsedMales = parseStrictCount(rec.males);
        if (parsedMales === null) {
          warnings.push(
            isEn
              ? `Invalid male count ignored for "${rawKey}": "${String(rec.males)}"`
              : `Compteur mâles invalide ignoré pour "${rawKey}" : "${String(rec.males)}"`
          );
          continue;
        }
        males = clampInt(parsedMales, 0, total);
      } else {
        const fb = resolveFallbackMales(
          total,
          sp,
          nodeId,
          status,
          maleFallbackMode,
          options.existingStocks
        );
        males = fb.males;
        est = fb.estimated;
      }

      entries.push({
        species: sp,
        nodeId,
        status,
        males,
        females: Math.max(0, total - males),
        malesEstimated: est,
      });
      touchedSpeciesSet.add(sp);
      touchedStatusesMap[sp].add(status);
      recordSummaryMounts(emptySummary, sp, status, total, est);
    }
  }

  return {
    mode: 'legacy_entries',
    entries,
    warnings,
    touchedSpecies: Array.from(touchedSpeciesSet),
    touchedStatusesBySpecies: {
      dragodinde: Array.from(touchedStatusesMap.dragodinde),
      muldo: Array.from(touchedStatusesMap.muldo),
      volkorne: Array.from(touchedStatusesMap.volkorne),
    },
    malesOnlyDetected: Boolean(options.malesOnlyPass),
    summaryBySpecies: emptySummary,
  };
}
