import React, { useEffect, useMemo, useRef } from 'react';
import { Check, ArrowRight } from 'lucide-react';
import { SPECIES_REGISTRY } from '../../data';
import { getDirectDependentChildren } from '../../engine/demandSolver';
import {
  GUIDE_CHAPTER_META,
  useBreedingStore,
} from '../../store/useBreedingStore';
import { Sex } from '../../types/breeding';
import { MountBadge } from '../common/MountBadge';
import { ConfirmActionButton } from '../common/ConfirmActionButton';
import { PhaseTag } from '../common/PhaseTag';
import { stabilizeOrderByKey } from '../../utils/stabilizeOrder';

interface EnclosurePhaseProps {
  onOpenEnclosTimers?: () => void;
}

export const EnclosurePhase: React.FC<EnclosurePhaseProps> = ({
  onOpenEnclosTimers,
}) => {
  const {
    state,
    computedPlan,
    activeMatingLines,
    promoteFertileToFecond,
    confirmAllFertileExtractions,
    setActiveTab,
    setStableSubTab,
    openStableCaptures,
    resumeGuide,
    dismissGuideProgress,
  } = useBreedingStore();

  const sp = state.activeSpecies;
  const meta = SPECIES_REGISTRY[sp];
  const stock = state.stocks[sp];
  const speciesSettings = state.settings[sp];
  const scopeKey = `${sp}|${speciesSettings.targetNodeId ?? ''}|${speciesSettings.targetGeneration ?? ''}`;

  const anchoredFertileKeysRef = useRef<string[] | undefined>(undefined);
  const lastScopeKeyRef = useRef(scopeKey);

  if (lastScopeKeyRef.current !== scopeKey) {
    anchoredFertileKeysRef.current = undefined;
    lastScopeKeyRef.current = scopeKey;
  }

  const { usefulFertileItems, outOfFocusFertileItems, totalFertileUseless } = useMemo(() => {
    const list: {
      nodeId: string;
      sex: Sex;
      count: number;
      priority: number;
      reason: string;
    }[] = [];
    const outOfFocus: {
      nodeId: string;
      sex: Sex;
      count: number;
      generation: number;
    }[] = [];
    let uselessCount = 0;

    for (const node of meta.nodes) {
      const sc = stock[node.id];
      if (!sc) continue;
      const dInfo = computedPlan.demand.byNode[node.id];
      const grossDown = dInfo?.downstreamGrossNeed ?? 0;
      const isAlternateParent =
        grossDown === 0 && !!dInfo?.hasActiveChildInAnyRecipe;
      const useful =
        node.generation < 10 && (dInfo?.isUsefulDownstream ?? grossDown > 0);
      const isUsefulForAnyMissing =
        dInfo?.isUsefulForAnyMissingAchievement ?? useful;
      const unlockedCount = dInfo?.unlockedTargets.length ?? 0;
      const sampleNames = (dInfo?.unlockedTargets ?? [])
        .slice(0, 2)
        .map((id) => meta.byId[id]?.name)
        .filter(Boolean)
        .join(', ');
      const altChildren = isAlternateParent
        ? getDirectDependentChildren(sp, node.id, computedPlan.demand)
        : [];
      const altChildLabel = altChildren
        .slice(0, 2)
        .map((c) => `G${c.generation} ${c.name}`)
        .join(', ');

      for (const sx of ['M', 'F'] as Sex[]) {
        const cnt = sc.fertile[sx];
        if (cnt <= 0) continue;
        if (!useful) {
          if (node.generation === 10 || !isUsefulForAnyMissing) {
            uselessCount += cnt;
          } else {
            outOfFocus.push({
              nodeId: node.id,
              sex: sx,
              count: cnt,
              generation: node.generation,
            });
          }
          continue;
        }
        list.push({
          nodeId: node.id,
          sex: sx,
          count: cnt,
          priority: 1000 + node.generation * 25 + unlockedCount * 10,
          reason: isAlternateParent
            ? altChildLabel
              ? `Parent alternatif pour ${altChildLabel}`
              : 'Parent alternatif pour un croisement supérieur'
            : unlockedCount > 0
              ? `Ouvre ${unlockedCount} succès aval${sampleNames ? ` (ex. ${sampleNames})` : ''}`
              : 'Utile pour les croisements suivants',
        });
      }
    }

    return {
      usefulFertileItems: list.sort((a, b) => b.priority - a.priority),
      outOfFocusFertileItems: outOfFocus.sort((a, b) => b.generation - a.generation),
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

  useEffect(() => {
    anchoredFertileKeysRef.current = stabilizedFertile.nextAnchoredKeys;
  }, [stabilizedFertile]);

  const orderedFertileItems = stabilizedFertile.orderedItems;

  const usefulNodeIds = useMemo(
    () => Array.from(new Set(usefulFertileItems.map((i) => i.nodeId))),
    [usefulFertileItems]
  );

  const readyMatingPairsCount = useMemo(() => {
    const remainingFecondPool: Record<string, { M: number; F: number }> = {};
    for (const [id, sc] of Object.entries(stock)) {
      remainingFecondPool[id] = { M: sc.fecond.M, F: sc.fecond.F };
    }
    let count = 0;
    for (const l of activeMatingLines) {
      const wanted = Math.max(0, l.plannedCount - l.completedCount);
      if (wanted <= 0) continue;
      const mPool = remainingFecondPool[l.maleId];
      const fPool = remainingFecondPool[l.femaleId];
      const feasible = Math.min(wanted, mPool?.M ?? 0, fPool?.F ?? 0);
      if (feasible > 0 && mPool && fPool) {
        mPool.M -= feasible;
        fPool.F -= feasible;
        count += feasible;
      }
    }
    return count;
  }, [activeMatingLines, stock]);

  const totalFertileUseful = usefulFertileItems.reduce((s, i) => s + i.count, 0);
  const totalFertileOutOfFocus = outOfFocusFertileItems.reduce(
    (s, i) => s + i.count,
    0
  );
  const guideProgress = state.onboarding.guideProgress;
  const isGuideBreadcrumbActive = Boolean(guideProgress?.active);
  const activeGuideMeta = guideProgress
    ? GUIDE_CHAPTER_META[guideProgress.lastChapter]
    : GUIDE_CHAPTER_META[1];
  const isBeginnerStep1 =
    state.onboarding.mode === 'beginner_guide' &&
    state.onboarding.status === 'in_progress' &&
    !guideProgress?.active &&
    !state.isDemo &&
    state.onboarding.beginnerStep === 1;

  return (
    <div className="space-y-4">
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

          <div className="flex flex-wrap items-center gap-2">
            {onOpenEnclosTimers && (
              <button
                type="button"
                onClick={onOpenEnclosTimers}
                className="inline-flex min-h-8 items-center rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-200 transition hover:border-white/[0.28] hover:bg-[#27272a] hover:text-[#f4f4f5]"
              >
                <span>Enclos &amp; Timers</span>
              </button>
            )}

            <button
              type="button"
              data-tutorial="enclosure-promote-btn"
              disabled={totalFertileUseful === 0}
              onClick={() => {
                promoteFertileToFecond(undefined, undefined, undefined, usefulNodeIds);
                setActiveTab('mating');
              }}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-md px-3.5 py-1.5 text-sm font-bold tabular-nums transition ${
                totalFertileUseful > 0
                  ? 'bg-[#f5b82e] text-[#0c0d10] hover:bg-[#f7c54d]'
                  : 'cursor-not-allowed border border-white/10 bg-[#1a1d24] text-zinc-500'
              }`}
            >
              <span>Passer en Fécondes ({totalFertileUseful})</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {usefulFertileItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/10 bg-[#0c0d10] p-6 text-center text-sm text-zinc-400 space-y-3">
            <p className="font-semibold text-zinc-200">
              Aucune monture non féconde utile en attente d’enclos.
            </p>
            <p className="text-xs text-zinc-400">
              Capture des sauvages G1 ou importe ton étable pour envoyer tes premières montures en enclos.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              {isGuideBreadcrumbActive ? (
                <>
                  <button
                    type="button"
                    onClick={resumeGuide}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#f5b82e] px-3.5 py-2 text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
                  >
                    <span>
                      Reprendre le Guide — Ch. {activeGuideMeta.step} ({activeGuideMeta.name})
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={dismissGuideProgress}
                    className="text-xs font-medium text-zinc-400 underline decoration-white/20 underline-offset-4 transition hover:text-zinc-200"
                  >
                    Ignorer le guide
                  </button>
                </>
              ) : (
                <>
                  {readyMatingPairsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('mating')}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#f5b82e] px-3.5 py-2 text-xs font-bold text-[#0c0d10] tabular-nums transition hover:bg-[#f7c54d]"
                    >
                      <PhaseTag phase="mating" variant="onAccent" />
                      <span>
                        ({readyMatingPairsCount} couple{readyMatingPairsCount > 1 ? 's' : ''})
                      </span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openStableCaptures}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-white/[0.28] hover:bg-[#27272a] hover:text-[#f4f4f5]"
                  >
                    <PhaseTag phase="stable" variant="bare" />
                    <span>→ Captures G1</span>
                    <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStableSubTab('fecond');
                      setActiveTab('stable');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-zinc-300 transition hover:border-white/[0.28] hover:bg-[#27272a] hover:text-[#f4f4f5]"
                  >
                    <PhaseTag phase="stable" variant="bare" />
                    <span>(Stock)</span>
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {orderedFertileItems.map((item, itemIdx) => {
              const node = meta.byId[item.nodeId];
              return (
                <div
                  key={`${item.nodeId}_${item.sex}`}
                  data-tutorial={itemIdx === 0 ? 'enclosure-promote-first-card' : undefined}
                  className="flex flex-col items-stretch gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3 rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-3 sm:px-4"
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
                    className={`inline-flex w-full justify-center min-h-8 shrink-0 items-center gap-1.5 rounded-md border border-emerald-400/35 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400/60 hover:bg-emerald-500/15 hover:text-emerald-200 sm:w-auto ${
                      isBeginnerStep1 && itemIdx === 0 ? 'animate-beginner-cue' : ''
                    }`}
                  >
                    <Check className="h-4 w-4 text-emerald-400" />
                    <span>Féconde</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {outOfFocusFertileItems.length > 0 && (
          <div className="space-y-2 rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-2.5 text-xs text-zinc-400">
            <p className="font-medium text-zinc-300 tabular-nums">
              {totalFertileOutOfFocus} monture{totalFertileOutOfFocus > 1 ? 's' : ''} non féconde
              {totalFertileOutOfFocus > 1 ? 's' : ''} hors objectif courant (conservée
              {totalFertileOutOfFocus > 1 ? 's' : ''} pour les générations suivantes)
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {outOfFocusFertileItems.map((item) => {
                const node = meta.byId[item.nodeId];
                if (!node) return null;
                return (
                  <span
                    key={`${item.nodeId}_${item.sex}`}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#13151a] px-2 py-1"
                  >
                    <span className="font-mono font-bold text-zinc-300 tabular-nums">
                      ×{item.count}
                    </span>
                    <MountBadge node={node} sex={item.sex} compact />
                  </span>
                );
              })}
            </div>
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
                <span>Voir dans</span>
                <PhaseTag phase="cloning" variant="bare" />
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
    </div>
  );
};
