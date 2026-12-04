import React, { useEffect, useMemo, useRef } from 'react';
import {
  Sparkles,
  Check,
  Compass,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import { SPECIES_REGISTRY } from '../../data';
import { captureKey, useBreedingStore } from '../../store/useBreedingStore';
import { CaptureSession, CaptureSuggestion, CaptureUrgency, Sex } from '../../types/breeding';
import { MountBadge } from '../common/MountBadge';
import { ConfirmActionButton } from '../common/ConfirmActionButton';
import { CaptureTravelCommand } from '../common/CaptureTravelCommand';
import { stabilizeOrderByKey } from '../../utils/stabilizeOrder';

/**
 * Merges a frozen capture session's targets with live planner suggestions.
 * Once a target's remaining need reaches 0, it drops out of `liveSuggestions`,
 * so its remaining long-term count and proportion must fall back to 0 rather
 * than reverting to the initial session snapshot.
 */
export function mergeCaptureSessionSuggestions(
  liveSuggestions: CaptureSuggestion[],
  captureSession: CaptureSession | null
): CaptureSuggestion[] {
  if (!captureSession) return liveSuggestions;

  const liveByKey = new Map(
    liveSuggestions.map((c) => [captureKey(c.nodeId, c.sex), c])
  );
  const merged: CaptureSuggestion[] = [];

  for (const key of captureSession.order) {
    const st = captureSession.targets[key];
    if (!st) continue;
    const live = liveByKey.get(key);
    merged.push({
      nodeId: st.nodeId,
      sex: st.sex,
      urgency: st.urgency,
      immediateCount: Math.max(0, st.target - st.done),
      recommendedCount: live?.recommendedCount ?? 0,
      priorityScore: live?.priorityScore ?? 0,
      impactLabel: st.impactLabel,
      proportionPercent: live?.proportionPercent ?? 0,
      reason: st.reason,
    });
  }

  for (const cap of liveSuggestions) {
    const key = captureKey(cap.nodeId, cap.sex);
    if (captureSession.targets[key]) continue;
    merged.push({
      ...cap,
      urgency: 'longterm',
      immediateCount: 0,
      impactLabel: 'Branches G2+ à terme',
      reason: 'Alimente les branches G2+ à terme',
    });
  }

  return merged;
}

/**
 * Preserves the visible order of G1 capture suggestions across clicks on
 * "+1 Enclos" / "+1 Féconde" so cards never jump under the cursor.
 */
export function stabilizeCaptureSuggestionsOrder(
  suggestions: CaptureSuggestion[],
  anchoredKeys: string[] | undefined
): { orderedSuggestions: CaptureSuggestion[]; nextAnchoredKeys: string[] } {
  const { orderedItems, nextAnchoredKeys } = stabilizeOrderByKey(
    suggestions,
    (cap) => `${cap.nodeId}_${cap.sex}`,
    anchoredKeys
  );
  return { orderedSuggestions: orderedItems, nextAnchoredKeys };
}

const URGENCY_BADGE_CONFIG: Record<
  CaptureUrgency,
  {
    className: string;
    dotClassName?: string;
    formatLabel: (immediateCount: number) => string;
  }
> = {
  immediate: {
    className:
      'inline-flex items-center gap-1.5 rounded border border-amber-400/35 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-semibold text-amber-200 tabular-nums',
    dotClassName: 'h-1.5 w-1.5 shrink-0 rounded-full bg-[#f5b82e]',
    formatLabel: (count) => `Urgent · +${count}`,
  },
  pipeline: {
    className:
      'inline-flex items-center rounded border border-white/25 bg-[#27272a] px-2 py-0.5 font-mono text-xs font-semibold text-zinc-100 tabular-nums',
    formatLabel: (count) => `Relais G2+ · +${count}`,
  },
  longterm: {
    className:
      'inline-flex items-center rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-medium text-zinc-400',
    formatLabel: () => 'À terme',
  },
};

export const EnclosurePhase: React.FC = () => {
  const {
    state,
    computedPlan,
    promoteFertileToFecond,
    confirmAllFertileExtractions,
    addCapturedG1,
    resetCaptureSession,
    setActiveTab,
    recalculateMatingWave,
  } = useBreedingStore();

  const sp = state.activeSpecies;
  const meta = SPECIES_REGISTRY[sp];
  const stock = state.stocks[sp];
  const speciesSettings = state.settings[sp];
  const captureSession = state.captureSessions[sp];
  const scopeKey = `${sp}|${speciesSettings.targetNodeId ?? ''}|${speciesSettings.targetGeneration ?? ''}`;

  const anchoredFertileKeysRef = useRef<string[] | undefined>(undefined);
  const anchoredCaptureKeysRef = useRef<string[] | undefined>(undefined);
  const lastScopeKeyRef = useRef(scopeKey);
  const wasSessionActiveRef = useRef(Boolean(captureSession));

  if (lastScopeKeyRef.current !== scopeKey) {
    anchoredFertileKeysRef.current = undefined;
    anchoredCaptureKeysRef.current = undefined;
    lastScopeKeyRef.current = scopeKey;
  }

  if (wasSessionActiveRef.current && !captureSession) {
    anchoredCaptureKeysRef.current = undefined;
  }
  wasSessionActiveRef.current = Boolean(captureSession);

  const { usefulFertileItems, totalFertileUseless } = useMemo(() => {
    const list: {
      nodeId: string;
      sex: Sex;
      count: number;
      priority: number;
      reason: string;
    }[] = [];
    let uselessCount = 0;

    for (const node of meta.nodes) {
      const sc = stock[node.id];
      if (!sc) continue;
      const dInfo = computedPlan.demand.byNode[node.id];
      const grossDown = dInfo?.downstreamGrossNeed ?? 0;
      const useful = node.generation < 10 && grossDown > 0;
      const unlockedCount = dInfo?.unlockedTargets.length ?? 0;
      const sampleNames = (dInfo?.unlockedTargets ?? [])
        .slice(0, 2)
        .map((id) => meta.byId[id]?.name)
        .filter(Boolean)
        .join(', ');

      for (const sx of ['M', 'F'] as Sex[]) {
        const cnt = sc.fertile[sx];
        if (cnt <= 0) continue;
        if (!useful) {
          uselessCount += cnt;
          continue;
        }
        list.push({
          nodeId: node.id,
          sex: sx,
          count: cnt,
          priority: 1000 + node.generation * 25 + unlockedCount * 10,
          reason:
            unlockedCount > 0
              ? `Ouvre ${unlockedCount} succès aval${sampleNames ? ` (ex. ${sampleNames})` : ''}`
              : 'Utile pour les croisements suivants',
        });
      }
    }

    return {
      usefulFertileItems: list.sort((a, b) => b.priority - a.priority),
      totalFertileUseless: uselessCount,
    };
  }, [meta, stock, computedPlan.demand]);

  const stabilizedFertile = useMemo(
    () =>
      stabilizeOrderByKey(
        usefulFertileItems,
        (item) => `${item.nodeId}_${item.sex}`,
        anchoredFertileKeysRef.current
      ),
    [usefulFertileItems, scopeKey]
  );

  const effectiveCaptureSuggestions = useMemo(
    () =>
      mergeCaptureSessionSuggestions(
        computedPlan.captureSuggestions,
        captureSession
      ),
    [captureSession, computedPlan.captureSuggestions]
  );

  const stabilizedCaptures = useMemo(
    () =>
      stabilizeCaptureSuggestionsOrder(
        effectiveCaptureSuggestions,
        anchoredCaptureKeysRef.current
      ),
    [effectiveCaptureSuggestions, scopeKey]
  );

  useEffect(() => {
    anchoredFertileKeysRef.current = stabilizedFertile.nextAnchoredKeys;
  }, [stabilizedFertile]);

  useEffect(() => {
    anchoredCaptureKeysRef.current = stabilizedCaptures.nextAnchoredKeys;
  }, [stabilizedCaptures]);

  const orderedFertileItems = stabilizedFertile.orderedItems;
  const orderedCaptureSuggestions = stabilizedCaptures.orderedSuggestions;

  const usefulNodeIds = useMemo(
    () => Array.from(new Set(usefulFertileItems.map((i) => i.nodeId))),
    [usefulFertileItems]
  );

  const totalFertileUseful = usefulFertileItems.reduce((s, i) => s + i.count, 0);

  const totalImmediateCaptures = computedPlan.captureSuggestions.reduce(
    (s, c) => s + c.immediateCount,
    0
  );
  const totalTheoreticalCaptures = computedPlan.captureSuggestions.reduce(
    (s, c) => s + c.recommendedCount,
    0
  );

  const sessionStats = useMemo(() => {
    if (!captureSession) return null;
    const entries = Object.values(captureSession.targets);
    const totalTarget = entries.reduce((s, t) => s + t.target, 0);
    const remaining = entries.reduce(
      (s, t) => s + Math.max(0, t.target - t.done),
      0
    );
    return {
      totalTarget,
      remaining,
      done: totalTarget - remaining,
    };
  }, [captureSession]);

  return (
    <div className="space-y-4">
      {/* Section 1: Enclosures (Fertile -> Fecond) */}
      <section
        data-tutorial="enclosure-promote-section"
        className="rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5 space-y-3.5"
      >
        <div
          data-tutorial="enclosure-promote-header"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <h1 className="text-base font-bold text-zinc-100">
            Enclos — Montures non fécondes à monter ({totalFertileUseful})
          </h1>

          <button
            type="button"
            data-tutorial="enclosure-promote-btn"
            disabled={totalFertileUseful === 0}
            onClick={() => {
              promoteFertileToFecond(undefined, undefined, undefined, usefulNodeIds);
              recalculateMatingWave();
              setActiveTab('mating');
            }}
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-md px-3.5 py-1.5 text-sm font-bold tabular-nums transition ${
              totalFertileUseful > 0
                ? 'bg-[#f5b82e] text-[#0c0d10] hover:bg-[#f7c54d]'
                : 'cursor-not-allowed border border-white/10 bg-[#1a1d24] text-zinc-500'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            <span>Passer en Fécondes ({totalFertileUseful})</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        {usefulFertileItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/10 bg-[#0c0d10] p-6 text-center text-sm text-zinc-400">
            Aucune monture non féconde utile en attente d’enclos.
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {orderedFertileItems.map((item, itemIdx) => {
              const node = meta.byId[item.nodeId];
              return (
                <div
                  key={`${item.nodeId}_${item.sex}`}
                  data-tutorial={itemIdx === 0 ? 'enclosure-promote-first-card' : undefined}
                  className="flex flex-wrap items-center justify-between gap-2.5 sm:flex-nowrap sm:gap-3 rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-3 sm:px-4"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-bold text-sky-300 tabular-nums">
                        ×{item.count}
                      </span>
                      <MountBadge node={node} sex={item.sex} />
                    </div>
                    <p className="text-xs text-zinc-400">{item.reason}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => promoteFertileToFecond(item.nodeId, item.sex)}
                    className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-md border border-emerald-400/35 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400/60 hover:bg-emerald-500/15 hover:text-emerald-200"
                  >
                    <Check className="h-4 w-4 text-emerald-400" />
                    <span>Féconde</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {totalFertileUseless > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-2.5 text-sm text-zinc-400">
            <span className="tabular-nums">
              {totalFertileUseless} monture{totalFertileUseless > 1 ? 's' : ''} terminée
              {totalFertileUseless > 1 ? 's' : ''} hors enclos (à vendre/extraire)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('cloning')}
                className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#1a1d24] px-2.5 py-1 text-xs font-semibold text-zinc-300 transition hover:border-white/25 hover:bg-zinc-800 hover:text-zinc-100"
              >
                <span>Voir dans Purge</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <ConfirmActionButton
                label="Tout retirer"
                confirmLabel={`Retirer ${totalFertileUseless}`}
                tone="neutral"
                title="Retirer toutes les montures non fécondes terminées du stock (annulable avec Ctrl+Z)"
                onConfirm={() => confirmAllFertileExtractions()}
                className="rounded-md border border-white/10 bg-[#1a1d24] px-2.5 py-1 text-xs font-semibold text-zinc-300 transition hover:border-white/25 hover:bg-zinc-800 hover:text-zinc-100"
              />
            </div>
          </div>
        )}
      </section>

      {/* Section 2: G1 Capture Suggestions */}
      <section className="rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Compass className="h-4 w-4 shrink-0 text-zinc-400" />
            <h2 className="text-base font-bold text-zinc-100">
              Captures G1 conseillées — {meta.captureZone}
            </h2>
            <CaptureTravelCommand travel={meta.captureTravel} />
          </div>

          {sessionStats ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <p className="text-sm text-zinc-400 tabular-nums">
                Session :{' '}
                <strong className="font-mono font-semibold text-zinc-100">
                  {sessionStats.done}/{sessionStats.totalTarget}
                </strong>{' '}
                · Reste{' '}
                <strong className="font-mono font-semibold text-zinc-100">
                  {sessionStats.remaining}
                </strong>
                {totalTheoreticalCaptures > 0 && (
                  <>
                    {' '}
                    · Total théorique :{' '}
                    <strong className="font-mono font-semibold text-zinc-100">
                      {totalTheoreticalCaptures}
                    </strong>
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={() => {
                  anchoredCaptureKeysRef.current = undefined;
                  resetCaptureSession();
                }}
                title="Réinitialiser la session de capture et recalculer les besoins selon le stock actuel"
                className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#1a1d24] px-2.5 py-1 text-xs font-semibold text-zinc-300 transition hover:border-white/25 hover:bg-zinc-800 hover:text-zinc-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Réinitialiser / Recalculer</span>
              </button>
            </div>
          ) : (
            computedPlan.captureSuggestions.length > 0 && (
              <p className="text-sm text-zinc-400 tabular-nums">
                À capturer maintenant :{' '}
                <strong className="font-mono font-semibold text-zinc-100">
                  {totalImmediateCaptures}
                </strong>{' '}
                · Total théorique :{' '}
                <strong className="font-mono font-semibold text-zinc-100">
                  {totalTheoreticalCaptures}
                </strong>{' '}
                (enclos partagés 3 espèces)
              </p>
            )
          )}
        </div>

        {orderedCaptureSuggestions.length === 0 ? (
          <p className="rounded-lg border border-white/10 bg-[#0c0d10] px-4 py-3 text-sm text-emerald-300">
            Ton stock de G1 couvre déjà tous les besoins actuels.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {orderedCaptureSuggestions.map((cap, capIdx) => {
              const node = meta.byId[cap.nodeId];
              const badge = URGENCY_BADGE_CONFIG[cap.urgency];
              const sessionEntry = captureSession?.targets[captureKey(cap.nodeId, cap.sex)];
              const isSessionDone = sessionEntry
                ? sessionEntry.done >= sessionEntry.target
                : false;
              const batchCount = sessionEntry
                ? Math.max(0, sessionEntry.target - sessionEntry.done)
                : cap.immediateCount;

              return (
                <div
                  key={`${cap.nodeId}_${cap.sex}`}
                  data-tutorial={capIdx === 0 ? 'enclosure-captures-first' : undefined}
                  className={`flex h-full flex-col justify-between gap-2.5 rounded-lg border border-white/10 bg-[#0c0d10] px-4 py-3 transition ${
                    isSessionDone ? 'opacity-75 hover:opacity-100' : ''
                  }`}
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {sessionEntry ? (
                        isSessionDone ? (
                          <span
                            title={sessionEntry.impactLabel}
                            className="inline-flex items-center gap-1 rounded border border-emerald-400/35 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-semibold text-emerald-300 tabular-nums"
                          >
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span>
                              Fait ({sessionEntry.done}/{sessionEntry.target})
                            </span>
                          </span>
                        ) : (
                          <span title={sessionEntry.impactLabel} className={badge.className}>
                            {badge.dotClassName && (
                              <span className={badge.dotClassName} aria-hidden="true" />
                            )}
                            <span>
                              {sessionEntry.urgency === 'immediate' ? 'Urgent' : 'Relais G2+'} ·{' '}
                              {sessionEntry.done}/{sessionEntry.target}
                            </span>
                          </span>
                        )
                      ) : (
                        <span title={cap.impactLabel} className={badge.className}>
                          {badge.dotClassName && (
                            <span className={badge.dotClassName} aria-hidden="true" />
                          )}
                          <span>{badge.formatLabel(cap.immediateCount)}</span>
                        </span>
                      )}
                      <MountBadge node={node} sex={cap.sex} showGen={false} compact />
                    </div>
                    <p className="font-mono text-xs text-zinc-400 tabular-nums">
                      ~{cap.recommendedCount} à terme · {cap.proportionPercent}%
                    </p>
                    <p className="text-xs text-zinc-400">{cap.reason}</p>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => addCapturedG1(cap.nodeId, cap.sex, 1, false)}
                      title="Ajoute +1 en Non féconde (à monter en enclos)"
                      className="inline-flex min-h-8 items-center whitespace-nowrap rounded-md border border-white/10 bg-[#1a1d24] px-3 py-1.5 font-mono text-xs font-semibold text-zinc-200 tabular-nums transition hover:border-white/25 hover:bg-zinc-800 hover:text-zinc-100"
                    >
                      +1 Enclos
                    </button>
                    {batchCount > 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          addCapturedG1(cap.nodeId, cap.sex, batchCount, false)
                        }
                        title={`Ajoute le lot restant (+${batchCount}) en Non fécondes (à monter en enclos)`}
                        className="inline-flex min-h-8 items-center whitespace-nowrap rounded-md border border-white/[0.28] bg-[#27272a] px-3 py-1.5 font-mono text-xs font-semibold text-zinc-100 tabular-nums transition hover:border-white/40 hover:bg-zinc-700"
                      >
                        +{batchCount} Enclos
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => addCapturedG1(cap.nodeId, cap.sex, 1, true)}
                        title="Ajoute +1 directement en Féconde"
                        className="inline-flex min-h-8 items-center gap-1 whitespace-nowrap rounded-md border border-emerald-400/35 bg-[#1a1d24] px-3 py-1.5 font-mono text-xs font-semibold text-emerald-200 tabular-nums transition hover:border-emerald-400/60 hover:bg-emerald-500/15"
                      >
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span>+1 Féconde</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
