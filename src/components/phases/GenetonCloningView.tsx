import React from 'react';
import { ArrowRight, Check, ShieldCheck, Wind } from 'lucide-react';
import { SPECIES_REGISTRY } from '../../data';
import { useI18n } from '../../i18n';
import { useBreedingStore } from '../../store/useBreedingStore';
import { CloningPairPlan, ExtractionItem } from '../../types/breeding';
import { CarrierMountBadge } from '../common/CarrierMountBadge';
import { ConfirmActionButton } from '../common/ConfirmActionButton';
import { DofusAssetIcon } from '../common/DofusAssetIcon';
import { MountBadge } from '../common/MountBadge';
import { PhaseTag } from '../common/PhaseTag';
import { SexIcon } from '../common/SexIcon';

const EMERALD_ACTION_BTN =
  'inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-md border border-emerald-400/35 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400/60 hover:bg-emerald-500/15 hover:text-emerald-200 font-mono tabular-nums';

export const GenetonCloningView: React.FC = () => {
  const {
    state,
    genetonPlan,
    confirmExtractionItem,
    resolveCloningPair,
    recordGenetonCarrierClone,
    recordGenetonCarrierCloneMixed,
    executeAllGuaranteedGenetonClones,
    setActiveTab,
  } = useBreedingStore();

  const sp = state.activeSpecies;
  const meta = SPECIES_REGISTRY[sp];
  const { locale, getMountName, getSpeciesName, getResourceName } = useI18n();
  const isEn = locale === 'en';
  const resourceName = getResourceName(sp);
  const neutralG1Node = genetonPlan.neutralG1Id
    ? meta.byId[genetonPlan.neutralG1Id]
    : null;

  const totalToExtract = genetonPlan.extractions.reduce((s, e) => s + e.count, 0);
  const totalExpectedRes = genetonPlan.extractions.reduce(
    (s, e) => s + e.expectedResources,
    0
  );
  const totalToRelease = genetonPlan.releaseItems.reduce((s, e) => s + e.count, 0);
  const guaranteedCloneOps =
    genetonPlan.cloningPairs.reduce((s, p) => s + p.repeatCount, 0) +
    genetonPlan.carrierCloningPairs.reduce((s, p) => s + p.repeatCount, 0);
  const totalMixedOps = genetonPlan.mixedCloningPairs.length;
  const totalCloneOps = guaranteedCloneOps + totalMixedOps;

  const g9Pairs = genetonPlan.cloningPairs.filter((p) => p.generation === 9);
  const g8Pairs = genetonPlan.cloningPairs.filter((p) => p.generation === 8);
  const g1Pairs = genetonPlan.cloningPairs.filter((p) => p.generation === 1);
  const nonProtectedHeld = genetonPlan.heldForNextCycle.filter(
    (h) => !h.isProtectedOutOfLoop
  );
  const protectedCount = genetonPlan.protectedOutOfLoop.reduce(
    (s, h) => s + h.count,
    0
  );

  const handleConfirmAllGenetonExtractions = () => {
    for (const item of genetonPlan.extractions) {
      confirmExtractionItem(item);
    }
  };

  const handleConfirmAllReleases = () => {
    for (const item of genetonPlan.releaseItems) {
      confirmExtractionItem(item);
    }
  };

  const handleResolveIdentical = (nodeId: string, generation: number, sex: 'M' | 'F') => {
    const syntheticPair: CloningPairPlan = {
      id: `geneton_clone__${nodeId}_${sex}`,
      generation,
      kind: 'identical',
      left: { nodeId, sex },
      right: { nodeId, sex },
      repeatCount: 1,
      explanation: `Clonage 100 % identique`,
      priorityScore: 1000,
    };
    resolveCloningPair(syntheticPair, 'left');
  };

  const handleResolveMixedStock = (nodeId: string, generation: number, resultSex: 'M' | 'F') => {
    const syntheticPair: CloningPairPlan = {
      id: `geneton_clone_mixed__${nodeId}`,
      generation,
      kind: 'same_color',
      left: { nodeId, sex: 'M' },
      right: { nodeId, sex: 'F' },
      repeatCount: 1,
      explanation: `Clonage mixte 50/50`,
      priorityScore: 500,
    };
    resolveCloningPair(syntheticPair, resultSex === 'M' ? 'left' : 'right');
  };

  const renderExtractionRow = (ext: ExtractionItem) => {
    const node = meta.byId[ext.nodeId];
    if (!node) return null;
    const isFertile = ext.status === 'fertile';
    const btnClass = isFertile
      ? 'inline-flex min-h-8 shrink-0 items-center justify-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-200 transition hover:border-white/30 hover:bg-zinc-800 hover:text-zinc-100'
      : 'inline-flex min-h-8 shrink-0 items-center justify-center gap-1.5 rounded-md border border-rose-400/35 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-rose-200 transition hover:border-rose-400/60 hover:bg-rose-500/15';

    return (
      <div
        key={`${ext.status}_${ext.nodeId}_${ext.sex}`}
        className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between rounded-md border border-white/10 bg-[#0c0d10] px-3.5 py-2.5"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                isFertile ? 'text-sky-300' : 'text-rose-300'
              }`}
            >
              ×{ext.count}
            </span>
            <MountBadge node={node} sex={ext.sex} showGen compact />
            <span className="inline-flex items-center gap-1 font-mono text-xs text-zinc-400 tabular-nums">
              <DofusAssetIcon
                src={`/assets/dofus/ressource-${node.species}.png`}
                alt=""
                size={16}
                className="h-4 w-4"
              />
              <span>
                +{ext.expectedResources} {resourceName}
              </span>
            </span>
          </div>
          <p className="text-xs text-zinc-400">{ext.reasonLabel}</p>
        </div>

        {ext.count > 1 ? (
          <ConfirmActionButton
            label={
              <>
                <Check
                  className={`h-4 w-4 ${isFertile ? 'text-zinc-300' : 'text-rose-400'}`}
                  aria-hidden="true"
                />
                <span>{isEn ? 'Extract' : 'Extraire'}</span>
              </>
            }
            confirmLabel={isEn ? `Extract ×${ext.count}` : `Extraire ×${ext.count}`}
            tone={isFertile ? 'neutral' : 'danger'}
            onConfirm={() => confirmExtractionItem(ext)}
            className={btnClass}
          />
        ) : (
          <button
            type="button"
            onClick={() => confirmExtractionItem(ext)}
            className={btnClass}
          >
            <Check
              className={`h-4 w-4 ${isFertile ? 'text-zinc-300' : 'text-rose-400'}`}
              aria-hidden="true"
            />
            <span>{isEn ? 'Extract' : 'Extraire'}</span>
          </button>
        )}
      </div>
    );
  };

  const renderReleaseRow = (rel: ExtractionItem) => {
    const node = meta.byId[rel.nodeId];
    if (!node) return null;
    const btnClass =
      'inline-flex min-h-8 shrink-0 items-center justify-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-sm font-semibold text-zinc-200 transition hover:border-white/30 hover:bg-zinc-800 hover:text-zinc-100';

    return (
      <div
        key={`release_${rel.status}_${rel.nodeId}_${rel.sex}`}
        className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between rounded-md border border-white/10 bg-[#0c0d10] px-3.5 py-2.5"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-bold text-zinc-300 tabular-nums">
              ×{rel.count}
            </span>
            <MountBadge node={node} sex={rel.sex} showGen compact />
            <span className="font-mono text-xs text-zinc-500">
              {isEn ? '0 resources' : '0 ressource'}
            </span>
          </div>
          <p className="text-xs text-zinc-400">{rel.reasonLabel}</p>
        </div>

        {rel.count > 1 ? (
          <ConfirmActionButton
            label={
              <>
                <Wind className="h-4 w-4 text-zinc-400" aria-hidden="true" />
                <span>{isEn ? 'Release' : 'Libérer'}</span>
              </>
            }
            confirmLabel={isEn ? `Release ×${rel.count}` : `Libérer ×${rel.count}`}
            tone="neutral"
            onConfirm={() => confirmExtractionItem(rel)}
            className={btnClass}
          />
        ) : (
          <button
            type="button"
            onClick={() => confirmExtractionItem(rel)}
            className={btnClass}
          >
            <Wind className="h-4 w-4 text-zinc-400" aria-hidden="true" />
            <span>{isEn ? 'Release' : 'Libérer'}</span>
          </button>
        )}
      </div>
    );
  };

  const isEmpty =
    totalToExtract === 0 &&
    totalToRelease === 0 &&
    totalCloneOps === 0 &&
    nonProtectedHeld.length === 0;

  return (
    <div className="space-y-4">
      {/* Header KPI bar */}
      <section className="rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-sm">
            <h1 className="text-base font-bold text-zinc-100 mr-1">
              {isEn
                ? `Cloning & Extraction — Genetons Mode (${getSpeciesName(sp, true)})`
                : `Clonage & Extraction — Mode Génétons (${meta.labelPlural})`}
            </h1>

            <div className="flex items-center gap-1.5 rounded border border-white/10 bg-[#0c0d10] px-3 py-1.5 text-xs">
              <span
                className={`h-2 w-2 rounded-full ${totalToExtract > 0 ? 'bg-rose-400' : 'bg-zinc-600'}`}
                aria-hidden="true"
              />
              <span className="text-zinc-400">{isEn ? 'To extract' : 'À extraire'}</span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  totalToExtract > 0 ? 'text-rose-300' : 'text-zinc-100'
                }`}
              >
                {totalToExtract}
              </span>
              {totalExpectedRes > 0 && (
                <span className="font-mono text-xs text-zinc-400 tabular-nums">
                  (+{totalExpectedRes} {resourceName})
                </span>
              )}
            </div>

            {totalToRelease > 0 && (
              <div className="flex items-center gap-1.5 rounded border border-white/10 bg-[#0c0d10] px-3 py-1.5 text-xs">
                <span className="text-zinc-400">{isEn ? 'To release' : 'À libérer'}</span>
                <span className="font-mono font-bold text-zinc-200 tabular-nums">
                  {totalToRelease}
                </span>
              </div>
            )}

            <div className="flex items-center gap-1.5 rounded border border-white/10 bg-[#0c0d10] px-3 py-1.5 text-xs">
              <span
                className={`h-2 w-2 rounded-full ${totalCloneOps > 0 ? 'bg-emerald-400' : 'bg-zinc-600'}`}
                aria-hidden="true"
              />
              <span className="text-zinc-400">{isEn ? 'To clone' : 'À cloner'}</span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  totalCloneOps > 0 ? 'text-emerald-300' : 'text-zinc-100'
                }`}
              >
                {totalCloneOps}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('enclosure')}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3.5 py-1.5 text-sm font-semibold text-zinc-200 transition hover:border-white/[0.28] hover:bg-[#27272a]"
          >
            <span>{isEn ? 'Go to paddocks' : 'Passer aux enclos'}</span>
            <ArrowRight className="h-4 w-4 text-zinc-400" aria-hidden="true" />
          </button>
        </div>
      </section>

      {isEmpty ? (
        <section className="rounded-xl border border-dashed border-white/10 bg-[#13151a] p-8 text-center space-y-3">
          <p className="text-base font-semibold text-zinc-200">
            {isEn
              ? 'No extractions or cloning pairs in the Genetons loop.'
              : 'Aucune extraction ni paire à cloner dans la boucle Génétons.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setActiveTab('mating')}
              className="inline-flex items-center rounded-md border border-white/15 bg-[#1a1d24] px-3.5 py-2 text-sm font-semibold text-zinc-200 transition hover:border-white/25 hover:bg-zinc-800"
            >
              <PhaseTag phase="mating" variant="bare" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('enclosure')}
              className="inline-flex items-center rounded-md border border-white/10 bg-[#1a1d24] px-3.5 py-2 text-sm font-semibold text-zinc-200 transition hover:border-white/25 hover:bg-zinc-800"
            >
              <PhaseTag phase="enclosure" variant="bare" />
            </button>
          </div>
        </section>
      ) : (
        <div className="space-y-6">
          {/* 1. À EXTRAIRE */}
          {totalToExtract > 0 && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="w-9 h-9 flex items-center justify-center shrink-0">
                    <DofusAssetIcon
                      src="/assets/dofus/ui-extraction.png"
                      alt=""
                      size={28}
                      className="w-7 h-7 object-contain"
                    />
                  </span>
                  <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-100 tabular-nums">
                    {isEn ? `1. To extract (${totalToExtract})` : `1. À extraire (${totalToExtract})`}
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-semibold text-zinc-200 tabular-nums">
                    <DofusAssetIcon
                      src={`/assets/dofus/ressource-${sp}.png`}
                      alt=""
                      size={14}
                      className="h-3.5 w-3.5"
                    />
                    <span>
                      +{totalExpectedRes} {resourceName}
                    </span>
                  </span>
                </div>

                <ConfirmActionButton
                  label={isEn ? `Extract all (${totalToExtract})` : `Tout extraire (${totalToExtract})`}
                  confirmLabel={isEn ? `Extract ${totalToExtract}` : `Extraire ${totalToExtract}`}
                  onConfirm={handleConfirmAllGenetonExtractions}
                  className="rounded-md border border-rose-400/35 bg-[#1a1d24] px-3 py-1 text-xs font-semibold text-rose-200 transition hover:border-rose-400/60 hover:bg-rose-500/15"
                />
              </div>

              <section className="rounded-xl border border-rose-400/30 bg-[#13151a] p-4 sm:p-5 space-y-3">
                <p className="text-xs text-zinc-400">
                  {isEn ? (
                    <>
                      Only <strong className="text-zinc-200">G10</strong> mounts (sterile and
                      fertile). No other color in your stable is sent to extraction.
                    </>
                  ) : (
                    <>
                      Uniquement les <strong className="text-zinc-200">G10</strong> (stériles et non
                      fécondes). Aucune autre couleur de l&apos;étable n&apos;est envoyée en extraction.
                    </>
                  )}
                </p>
                <div className="grid gap-2.5 lg:grid-cols-2">
                  {genetonPlan.extractions.map(renderExtractionRow)}
                </div>
              </section>
            </div>
          )}

          {/* 2. PAIRES À CLONER */}
          {(totalCloneOps > 0 || nonProtectedHeld.length > 0) && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="w-9 h-9 flex items-center justify-center shrink-0">
                    <DofusAssetIcon
                      src="/assets/dofus/ui-clonage.png"
                      alt=""
                      size={36}
                      className="w-9 h-9 object-contain"
                    />
                  </span>
                  <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-100 tabular-nums">
                    {totalToExtract > 0 ? '2. ' : ''}
                    {isEn ? 'Pairs to clone' : 'Paires à cloner'}
                    {totalCloneOps > 0 ? ` (${totalCloneOps})` : ''}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {guaranteedCloneOps >= 2 && (
                    <button
                      type="button"
                      onClick={executeAllGuaranteedGenetonClones}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-emerald-400/45 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-200 tabular-nums transition hover:border-emerald-400/70 hover:bg-emerald-500/25"
                    >
                      <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                      <span>
                        {isEn
                          ? `Clone all (${guaranteedCloneOps})`
                          : `Tout cloner (${guaranteedCloneOps})`}
                      </span>
                    </button>
                  )}
                  <span className="font-mono text-xs text-zinc-500">
                    {isEn
                      ? '100% same sex · then 50/50 mixed'
                      : '100 % même sexe · puis mixte 50/50'}
                  </span>
                </div>
              </div>

              <section className="rounded-xl border border-emerald-400/25 bg-[#13151a] p-4 sm:p-5 space-y-4">
                {g9Pairs.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                      {isEn ? 'G9 Strain' : 'Souche G9'}
                    </h3>
                    <div className="grid gap-2.5 lg:grid-cols-2">
                      {g9Pairs.map((pair) => {
                        const node = meta.byId[pair.nodeId];
                        if (!node) return null;
                        return (
                          <div
                            key={pair.id}
                            className="flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-white/10 bg-[#0c0d10] px-3.5 py-2.5"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <MountBadge node={node} sex={pair.sex} compact />
                              <span className="font-mono text-xs text-zinc-400 tabular-nums">
                                {pair.repeatCount} {isEn ? (pair.repeatCount > 1 ? 'pairs' : 'pair') : `paire${pair.repeatCount > 1 ? 's' : ''}`}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleResolveIdentical(pair.nodeId, 9, pair.sex)}
                              className={EMERALD_ACTION_BTN}
                            >
                              <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                              <span>{isEn ? 'Confirm +1' : 'Valider +1'}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {genetonPlan.carrierCloningPairs.length > 0 && (
                  <div className="space-y-2 border-t border-white/10 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-amber-200">
                        {isEn
                          ? 'G1 carriers (same G9, same sex)'
                          : 'G1 porteuses (même G9, même sexe)'}
                      </h3>
                      <span className="text-xs text-zinc-400">
                        {isEn
                          ? 'Only between carriers of the same G9 — never mix with a wild/pure G1'
                          : 'Uniquement entre porteuses de la même G9 — ne pas mélanger avec une G1 sauvage / pure'}
                      </span>
                    </div>
                    <div className="grid gap-2.5 lg:grid-cols-2">
                      {genetonPlan.carrierCloningPairs.map((pair) => {
                        const g9Node = meta.byId[pair.g9NodeId];
                        if (!g9Node) return null;
                        return (
                          <div
                            key={pair.id}
                            className="flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-amber-400/25 bg-[#0c0d10] px-3.5 py-2.5"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <CarrierMountBadge
                                g1Node={neutralG1Node}
                                g9Node={g9Node}
                                sex={pair.sex}
                                compact
                              />
                              <span className="font-mono text-xs text-zinc-400 tabular-nums">
                                {pair.repeatCount} {isEn ? (pair.repeatCount > 1 ? 'pairs' : 'pair') : `paire${pair.repeatCount > 1 ? 's' : ''}`}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => recordGenetonCarrierClone(pair.g9NodeId, pair.sex)}
                              className={EMERALD_ACTION_BTN}
                            >
                              <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                              <span>{isEn ? 'Confirm +1' : 'Valider +1'}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {g8Pairs.length > 0 && (
                  <div className="space-y-2 border-t border-white/10 pt-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                      {isEn ? 'Useful G8 relays' : 'Relais G8 utiles'}
                    </h3>
                    <div className="grid gap-2.5 lg:grid-cols-2">
                      {g8Pairs.map((pair) => {
                        const node = meta.byId[pair.nodeId];
                        if (!node) return null;
                        return (
                          <div
                            key={pair.id}
                            className="flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-white/10 bg-[#0c0d10] px-3.5 py-2.5"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <MountBadge node={node} sex={pair.sex} compact />
                              <span className="font-mono text-xs text-zinc-400 tabular-nums">
                                {pair.repeatCount} {isEn ? (pair.repeatCount > 1 ? 'pairs' : 'pair') : `paire${pair.repeatCount > 1 ? 's' : ''}`}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleResolveIdentical(pair.nodeId, 8, pair.sex)}
                              className={EMERALD_ACTION_BTN}
                            >
                              <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                              <span>{isEn ? 'Confirm +1' : 'Valider +1'}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {g1Pairs.length > 0 && (
                  <div className="space-y-2 border-t border-white/10 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                        {isEn
                          ? 'Wild / pure G1 (duplication buffer)'
                          : 'G1 sauvages / pures (tampon duplication)'}
                      </h3>
                      <span className="text-xs text-zinc-400">
                        {isEn
                          ? 'Identical cloning to maintain the active duplication buffer'
                          : 'Clonage identique pour maintenir le tampon actif de duplication'}
                      </span>
                    </div>
                    <div className="grid gap-2.5 lg:grid-cols-2">
                      {g1Pairs.map((pair) => {
                        const node = meta.byId[pair.nodeId];
                        if (!node) return null;
                        return (
                          <div
                            key={pair.id}
                            className="flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-white/10 bg-[#0c0d10] px-3.5 py-2.5"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <MountBadge node={node} sex={pair.sex} compact />
                              <span className="font-mono text-xs text-zinc-400 tabular-nums">
                                {pair.repeatCount} {isEn ? (pair.repeatCount > 1 ? 'pairs' : 'pair') : `paire${pair.repeatCount > 1 ? 's' : ''}`}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleResolveIdentical(pair.nodeId, 1, pair.sex)}
                              className={EMERALD_ACTION_BTN}
                            >
                              <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                              <span>{isEn ? 'Confirm +1' : 'Valider +1'}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {genetonPlan.mixedCloningPairs.length > 0 && (
                  <div className="space-y-2 border-t border-white/10 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                        {isEn ? '50/50 mixed cloning ♂ + ♀' : 'Clonage mixte ♂ + ♀ (50/50)'}
                      </h3>
                      <span className="text-xs text-zinc-400">
                        {isEn
                          ? 'Same color (or same G9 for carriers) · click the obtained sex'
                          : 'Même couleur (ou même G9 pour porteuses) · clique le sexe obtenu'}
                      </span>
                    </div>
                    <div className="grid gap-2.5 lg:grid-cols-2">
                      {genetonPlan.mixedCloningPairs.map((pair) => {
                        const node = meta.byId[pair.nodeId];
                        if (!node) return null;
                        return (
                          <div
                            key={pair.id}
                            title={pair.explanation}
                            className={`flex flex-wrap items-center justify-between gap-2.5 rounded-md border bg-[#0c0d10] px-3.5 py-2.5 ${
                              pair.isCarrier ? 'border-amber-400/25' : 'border-white/10'
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              {pair.isCarrier ? (
                                <CarrierMountBadge
                                  g1Node={neutralG1Node}
                                  g9Node={node}
                                  compact
                                />
                              ) : (
                                <MountBadge node={node} showGen compact />
                              )}
                              <span className="inline-flex shrink-0 items-center gap-1 font-mono text-xs font-bold">
                                <SexIcon sex="M" className="h-3.5 w-3.5 text-sky-300" />
                                <span className="text-zinc-500">+</span>
                                <SexIcon sex="F" className="h-3.5 w-3.5 text-pink-300" />
                              </span>
                              <span className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[0.6875rem] font-bold text-zinc-300">
                                50/50
                              </span>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <span className="text-xs text-zinc-400">
                                {isEn ? 'Obtained:' : 'Obtenue :'}
                              </span>
                              <button
                                type="button"
                                aria-label={
                                  isEn
                                    ? `Mixed clone ${getMountName(node)} male obtained`
                                    : `Clonage mixte ${node.name} mâle obtenu`
                                }
                                onClick={() =>
                                  pair.isCarrier
                                    ? recordGenetonCarrierCloneMixed(pair.nodeId, 'M')
                                    : handleResolveMixedStock(pair.nodeId, pair.generation, 'M')
                                }
                                className={EMERALD_ACTION_BTN}
                              >
                                <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                                <SexIcon sex="M" className="h-3.5 w-3.5 text-sky-300" />
                              </button>
                              <button
                                type="button"
                                aria-label={
                                  isEn
                                    ? `Mixed clone ${getMountName(node)} female obtained`
                                    : `Clonage mixte ${node.name} femelle obtenue`
                                }
                                onClick={() =>
                                  pair.isCarrier
                                    ? recordGenetonCarrierCloneMixed(pair.nodeId, 'F')
                                    : handleResolveMixedStock(pair.nodeId, pair.generation, 'F')
                                }
                                className={EMERALD_ACTION_BTN}
                              >
                                <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                                <SexIcon sex="F" className="h-3.5 w-3.5 text-pink-300" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {nonProtectedHeld.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-white/10 bg-[#0c0d10] px-3.5 py-2 text-xs">
                    <span className="text-zinc-400">
                      {isEn ? 'On hold (next cycle):' : 'En attente (prochain cycle) :'}
                    </span>
                    {nonProtectedHeld.map((h, idx) => {
                      const node = meta.byId[h.nodeId];
                      if (!node) return null;
                      return (
                        <span
                          key={`${h.isCarrier ? 'c' : 's'}_${h.nodeId}_${h.sex}_${idx}`}
                          title={h.reason}
                          className="inline-flex items-center gap-1.5"
                        >
                          {h.count > 1 && (
                            <span className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono font-bold text-zinc-200 tabular-nums">
                              ×{h.count}
                            </span>
                          )}
                          {h.isCarrier ? (
                            <CarrierMountBadge
                              g1Node={neutralG1Node}
                              g9Node={node}
                              sex={h.sex}
                              compact
                            />
                          ) : (
                            <MountBadge node={node} sex={h.sex} showGen={false} compact />
                          )}
                        </span>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* Dedicated À libérer */}
          {totalToRelease > 0 && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Wind className="h-4 w-4 text-zinc-400" aria-hidden="true" />
                  <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-300 tabular-nums">
                    {isEn
                      ? `To release (${totalToRelease}) · 0 resources`
                      : `À libérer (${totalToRelease}) · 0 ressource`}
                  </h2>
                </div>
                <ConfirmActionButton
                  label={isEn ? `Release all (${totalToRelease})` : `Tout libérer (${totalToRelease})`}
                  confirmLabel={isEn ? `Release ${totalToRelease}` : `Libérer ${totalToRelease}`}
                  tone="neutral"
                  onConfirm={handleConfirmAllReleases}
                  className="rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1 text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:bg-zinc-800"
                />
              </div>

              <section className="rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5 space-y-3">
                <p className="text-xs text-zinc-400">
                  {isEn
                    ? 'Sterile wild/pure G1s above the duplication buffer — 0 extraction resources, release or sell freely.'
                    : "G1 sauvages / pures stériles au-delà du tampon de duplication — aucune ressource d'extraction, à libérer ou vendre librement."}
                </p>
                <div className="grid gap-2.5 lg:grid-cols-2">
                  {genetonPlan.releaseItems.map(renderReleaseRow)}
                </div>
              </section>
            </div>
          )}
        </div>
      )}

      {/* Discrete protected out-of-loop herd notice */}
      {protectedCount > 0 && (
        <details className="rounded-xl border border-white/10 bg-[#13151a] px-4 py-3">
          <summary className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-zinc-300 select-none hover:text-zinc-100">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
            <span>
              {isEn
                ? `${protectedCount} out-of-loop mount${protectedCount > 1 ? 's' : ''} protected (Achievements mode preserved)`
                : `${protectedCount} monture${protectedCount > 1 ? 's' : ''} hors boucle Généton conservée${protectedCount > 1 ? 's' : ''} (mode Succès préservé)`}
            </span>
          </summary>
          <div className="mt-3 flex flex-wrap gap-2">
            {genetonPlan.protectedOutOfLoop.map((h, idx) => {
              const node = meta.byId[h.nodeId];
              if (!node) return null;
              return (
                <span
                  key={`${h.status}_${h.nodeId}_${h.sex}_${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#0c0d10] px-2 py-1 text-xs"
                >
                  <span className="font-mono font-bold text-zinc-300 tabular-nums">×{h.count}</span>
                  <MountBadge node={node} sex={h.sex} compact />
                </span>
              );
            })}
          </div>
        </details>
      )}
    </div>
  );
};
