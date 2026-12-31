import { SPECIES_REGISTRY } from '../data';
import {
  FertilityStatus,
  GenetonCarriersStock,
  Sex,
  SpeciesId,
  SpeciesStock,
} from '../types/breeding';

export const ACTION_LOG_STORAGE_KEY = 'elevage-opti-action-log-v1';
export const MAX_ACTION_LOG_ENTRIES = 100;

export type ActionLogKind =
  | 'mating'
  | 'cloning'
  | 'extraction'
  | 'promote'
  | 'capture'
  | 'manual'
  | 'import'
  | 'undo'
  | 'reset';

export interface ActionLogDelta {
  nodeId: string;
  nodeName: string;
  status: FertilityStatus;
  sex: Sex;
  delta: number;
  isCarrier?: boolean;
}

export interface ActionLogEntry {
  id: string;
  timestamp: number;
  species: SpeciesId;
  kind: ActionLogKind;
  summary: string;
  deltas: ActionLogDelta[];
}

const STATUSES: readonly FertilityStatus[] = ['fecond', 'fertile', 'sterile'];
const SEXES: readonly Sex[] = ['M', 'F'];

const STATUS_SHORT_LABEL: Record<FertilityStatus, string> = {
  fecond: 'fécond',
  fertile: 'non fécond',
  sterile: 'stérile',
};

/**
 * Computes exact stock deltas between two `SpeciesStock` snapshots for a species.
 * Only non-zero changes are included.
 */
export function computeStockDeltas(
  species: SpeciesId,
  beforeStock: SpeciesStock | undefined,
  afterStock: SpeciesStock | undefined
): ActionLogDelta[] {
  const meta = SPECIES_REGISTRY[species];
  const nodeIds = new Set<string>([
    ...Object.keys(beforeStock ?? {}),
    ...Object.keys(afterStock ?? {}),
  ]);

  const deltas: ActionLogDelta[] = [];
  for (const nodeId of nodeIds) {
    const before = beforeStock?.[nodeId];
    const after = afterStock?.[nodeId];
    const nodeName = meta.byId[nodeId]?.name ?? nodeId;

    for (const status of STATUSES) {
      for (const sex of SEXES) {
        const prevVal = before?.[status]?.[sex] ?? 0;
        const nextVal = after?.[status]?.[sex] ?? 0;
        const delta = nextVal - prevVal;
        if (delta !== 0) {
          deltas.push({ nodeId, nodeName, status, sex, delta });
        }
      }
    }
  }

  deltas.sort((a, b) => {
    const statusDiff = STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status);
    if (statusDiff !== 0) return statusDiff;
    const nameDiff = a.nodeName.localeCompare(b.nodeName, 'fr');
    if (nameDiff !== 0) return nameDiff;
    return a.sex.localeCompare(b.sex);
  });

  return deltas;
}

/**
 * Computes exact deltas between two `GenetonCarriersStock` snapshots for a species.
 * Only non-zero changes are included, tagged with `isCarrier: true`.
 */
export function computeGenetonCarrierDeltas(
  species: SpeciesId,
  beforeCarriers: GenetonCarriersStock | undefined,
  afterCarriers: GenetonCarriersStock | undefined
): ActionLogDelta[] {
  const meta = SPECIES_REGISTRY[species];
  const g9Ids = new Set<string>([
    ...Object.keys(beforeCarriers ?? {}),
    ...Object.keys(afterCarriers ?? {}),
  ]);

  const deltas: ActionLogDelta[] = [];
  for (const g9Id of g9Ids) {
    const before = beforeCarriers?.[g9Id];
    const after = afterCarriers?.[g9Id];
    const baseName = meta.byId[g9Id]?.name ?? g9Id;
    const nodeName = `Porteuse de ${baseName}`;

    for (const status of STATUSES) {
      for (const sex of SEXES) {
        const prevVal = before?.[status]?.[sex] ?? 0;
        const nextVal = after?.[status]?.[sex] ?? 0;
        const delta = nextVal - prevVal;
        if (delta !== 0) {
          deltas.push({ nodeId: g9Id, nodeName, status, sex, delta, isCarrier: true });
        }
      }
    }
  }

  deltas.sort((a, b) => {
    const statusDiff = STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status);
    if (statusDiff !== 0) return statusDiff;
    const nameDiff = a.nodeName.localeCompare(b.nodeName, 'fr');
    if (nameDiff !== 0) return nameDiff;
    return a.sex.localeCompare(b.sex);
  });

  return deltas;
}

/**
 * Appends an entry to a circular action log buffer capped at `maxEntries`
 * (drops the oldest entries first).
 */
export function appendActionLogEntry(
  entries: ActionLogEntry[],
  entry: ActionLogEntry,
  maxEntries = MAX_ACTION_LOG_ENTRIES
): ActionLogEntry[] {
  if (maxEntries <= 0) return [];
  const next = [...entries, entry];
  return next.length > maxEntries ? next.slice(next.length - maxEntries) : next;
}

export function createActionLogEntry(params: {
  species: SpeciesId;
  kind: ActionLogKind;
  summary: string;
  deltas: ActionLogDelta[];
  timestamp?: number;
  id?: string;
}): ActionLogEntry {
  const timestamp = params.timestamp ?? Date.now();
  const id = params.id ?? `${timestamp}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    timestamp,
    species: params.species,
    kind: params.kind,
    summary: params.summary,
    deltas: params.deltas,
  };
}

export function readActionLog(): ActionLogEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ACTION_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ActionLogEntry =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.timestamp === 'number' &&
          typeof item.species === 'string' &&
          typeof item.kind === 'string' &&
          typeof item.summary === 'string' &&
          Array.isArray(item.deltas)
      )
      .slice(-MAX_ACTION_LOG_ENTRIES);
  } catch {
    return [];
  }
}

export function writeActionLog(entries: ActionLogEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      ACTION_LOG_STORAGE_KEY,
      JSON.stringify(entries.slice(-MAX_ACTION_LOG_ENTRIES))
    );
  } catch {
    // ignore storage errors
  }
}

export function clearStoredActionLog(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ACTION_LOG_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function formatActionLogTime(timestamp: number): string {
  const d = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function formatActionLogText(entries: ActionLogEntry[]): string {
  if (entries.length === 0) return 'Journal vide.';
  const lines = entries
    .slice()
    .reverse()
    .map((entry) => {
      const time = formatActionLogTime(entry.timestamp);
      const spLabel = SPECIES_REGISTRY[entry.species]?.labelPlural ?? entry.species;
      const deltasStr =
        entry.deltas.length === 0
          ? 'aucun delta de stock'
          : entry.deltas
              .map((d) => {
                const sign = d.delta > 0 ? `+${d.delta}` : String(d.delta);
                const sexSymbol = d.sex === 'M' ? '♂' : '♀';
                return `${sign} ${d.nodeName} ${sexSymbol} (${STATUS_SHORT_LABEL[d.status]})`;
              })
              .join(', ');
      return `[${time}] [${spLabel}] ${entry.summary} — ${deltasStr}`;
    });
  return lines.join('\n');
}
