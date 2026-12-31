import React from 'react';
import { ArrowRight, Coins, Info } from 'lucide-react';
import { SPECIES_REGISTRY } from '../../data';
import { getExtractionYield } from '../../engine/cloningOptimizer';
import {
  GENETON_G9_G1_GAIN,
  formatGenetonScrollCount,
} from '../../engine/genetonOptimizer';
import { formatNumber, useI18n } from '../../i18n';
import { useBreedingStore } from '../../store/useBreedingStore';
import { Sex } from '../../types/breeding';
import { CarrierMountBadge } from '../common/CarrierMountBadge';
import { DofusAssetIcon } from '../common/DofusAssetIcon';
import { MountBadge } from '../common/MountBadge';
import { PhaseTag } from '../common/PhaseTag';
import { SexIcon } from '../common/SexIcon';

function fmt(n: number, locale: 'fr' | 'en'): string {
  return formatNumber(n, locale);
}

export const GenetonMatingView: React.FC = () => {
  const {
    state,
    genetonPlan,
    recordGenetonMating,
    recordGenetonDuplicationG9,
    recordGenetonDuplicationCarrier,
    recordG10BonusMating,
    setActiveTab,
    openStableCaptures,
  } = useBreedingStore();

  const sp = state.activeSpecies;
  const meta = SPECIES_REGISTRY[sp];
  const stock = state.stocks[sp];
  const carriers = state.genetonCarriers[sp];
  const { summary } = genetonPlan;
  const { locale, getMountName, getSpeciesName, getResourceName } = useI18n();
  const isEn = locale === 'en';
  const g10ResourceLabel = getResourceName(sp);
  const g10BabyYield = getExtractionYield(10);
  const neutralG1Node = genetonPlan.neutralG1Id
    ? meta.byId[genetonPlan.neutralG1Id]
    : null;
  const powerfulScrollLabel = formatGenetonScrollCount(summary.equivalentPowerfulScrolls, locale);
  const smallScrollLabel = formatGenetonScrollCount(summary.equivalentSmallScrolls, locale);
  const isPluralPowerful = summary.equivalentPowerfulScrolls >= 2;
  const isPluralSmall = summary.equivalentSmallScrolls >= 2;

  const hasAnySection =
    genetonPlan.productionLines.length > 0 ||
    genetonPlan.duplicationG9Lines.length > 0 ||
    genetonPlan.duplicationCarrierLines.length > 0 ||
    genetonPlan.g8FallbackLines.length > 0 ||
    genetonPlan.g10BonusLines.length > 0;

  return (
    <div className="space-y-4">
      {/* Synthetic KPI header */}
      <section className="rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-sm">
            <h1 className="inline-flex items-center gap-2.5 text-base font-bold text-zinc-100 mr-1">
              <span className="w-9 h-9 flex items-center justify-center shrink-0">
                <DofusAssetIcon
                  src="/assets/dofus/ui-accouplement.png"
                  alt=""
                  size={32}
                  className="w-8 h-8 object-contain"
                />
              </span>
              <span>
                {isEn
                  ? `Matings — Genetons Mode (${getSpeciesName(sp, true)})`
                  : `Accouplements — Mode Génétons (${meta.labelPlural})`}
              </span>
            </h1>

            <div className="flex items-center gap-1.5 rounded border border-white/10 bg-[#0c0d10] px-3 py-1.5 text-xs">
              <span className="text-zinc-400">{isEn ? 'Wave' : 'Vague'}</span>
              <span className="font-mono font-bold text-zinc-100 tabular-nums">
                {summary.totalPlannedMatings}
              </span>
              <span className="text-zinc-500">{isEn ? 'matings' : 'accoupl.'}</span>
            </div>

            <div className="flex items-center gap-1.5 rounded border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-xs">
              <Coins className="h-3.5 w-3.5 text-[#f5b82e]" aria-hidden="true" />
              <span className="font-mono font-bold text-amber-200 tabular-nums">
                +{fmt(summary.expectedGenetonsTotal, locale)} {isEn ? 'genetons' : 'génétons'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 rounded border border-white/10 bg-[#0c0d10] px-3 py-1.5 font-mono text-xs text-zinc-300 tabular-nums">
              <span>
                ≈ <strong className="text-zinc-100">{powerfulScrollLabel}</strong>{' '}
                {isEn ? 'Powerful' : isPluralPowerful ? 'Puissants' : 'Puissant'}
              </span>
              <span className="text-zinc-600">/</span>
              <span>
                <strong className="text-zinc-100">{smallScrollLabel}</strong>{' '}
                {isEn ? 'Small' : isPluralSmall ? 'Petits' : 'Petit'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 rounded border border-white/10 bg-[#0c0d10] px-2.5 py-1.5 font-mono text-xs text-zinc-400 tabular-nums">
              <span>{isEn ? 'Target rate:' : 'Taux cible :'}</span>
              <strong className="text-zinc-200">{summary.targetRatePercent}%</strong>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('cloning')}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3.5 py-1.5 text-sm font-semibold text-zinc-200 transition hover:border-white/[0.28] hover:bg-[#27272a]"
          >
            <span>{isEn ? 'Cloning & Extraction' : 'Clonage & Extraction'}</span>
            <ArrowRight className="h-4 w-4 text-zinc-400" aria-hidden="true" />
          </button>
        </div>

        <p className="text-xs text-zinc-400">{genetonPlan.loopStatusMessage}</p>
      </section>

      {!hasAnySection && (
        <section className="rounded-xl border border-dashed border-white/10 bg-[#13151a] p-8 text-center space-y-3">
          <p className="text-base font-semibold text-zinc-200">
            {isEn
              ? 'No Genetons matings ready with current breedable mounts.'
              : 'Aucun accouplement Génétons prêt avec les montures fécondes actuelles.'}
          </p>
          <p className="text-sm text-zinc-400">
            {isEn ? (
              <>
                Add mounts in <PhaseTag phase="stable" />, train them in{' '}
                <PhaseTag phase="enclosure" />, or capture pure G1s to duplicate your G9 strain.
              </>
            ) : (
              <>
                Ajoute des montures en <PhaseTag phase="stable" />, fais-les monter en{' '}
                <PhaseTag phase="enclosure" /> ou capture des G1 pures pour dupliquer ta souche G9.
              </>
            )}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={openStableCaptures}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#f5b82e] px-3.5 py-2 text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
            >
              <span>{isEn ? 'Pure G1 captures' : 'Captures G1 pures'}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('enclosure')}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:border-white/[0.28] hover:bg-[#27272a]"
            >
              <PhaseTag phase="enclosure" variant="bare" />
            </button>
          </div>
        </section>
      )}

      {/* Section 1 — Production G9 x G9 -> G10 */}
      {genetonPlan.productionLines.length > 0 && (
        <section className="rounded-xl border border-amber-400/30 bg-[#13151a] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0c0d10] px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 font-mono text-xs font-bold text-amber-200">
                Production
              </span>
              <h2 className="text-sm font-bold text-zinc-100">
                {isEn
                  ? 'G9 × G9 → G10 (+1,000 genetons / success)'
                  : 'G9 × G9 → G10 (+1 000 génétons / succès)'}
              </h2>
            </div>
            <span className="font-mono text-xs text-amber-200 tabular-nums">
              {isEn
                ? `${summary.productionMatings} matings · ~${fmt(summary.expectedGenetonsProduction, locale)} genetons`
                : `${summary.productionMatings} accoupl. · ~${fmt(summary.expectedGenetonsProduction, locale)} génétons`}
            </span>
          </div>

          <div className="divide-y divide-white/5">
            {genetonPlan.productionLines.map((line) => {
              const maleNode = meta.byId[line.maleId];
              const femaleNode = meta.byId[line.femaleId];
              const targetNode = meta.byId[line.targetG10Id];
              if (!maleNode || !femaleNode || !targetNode) return null;
              const availM = stock[line.maleId]?.fecond.M ?? 0;
              const availF = stock[line.femaleId]?.fecond.F ?? 0;
              const canMate = availM >= 1 && availF >= 1;

              return (
                <div
                  key={line.id}
                  className="flex flex-col gap-3 px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <MountBadge node={maleNode} sex="M" compact />
                    <span className="text-xs font-mono text-zinc-400 tabular-nums">({availM})</span>
                    <span className="font-bold text-zinc-500">×</span>
                    <MountBadge node={femaleNode} sex="F" compact />
                    <span className="text-xs font-mono text-zinc-400 tabular-nums">({availF})</span>
                    <ArrowRight className="h-4 w-4 text-zinc-400" aria-hidden="true" />
                    <MountBadge node={targetNode} compact />
                    <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs text-zinc-300 tabular-nums">
                      ×{line.plannedCount} · {line.targetRatePercent}% · ~{fmt(line.expectedGenetonsPerMating, locale)}/{isEn ? 'pair' : 'acc.'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 lg:shrink-0">
                    <button
                      type="button"
                      disabled={!canMate}
                      onClick={() =>
                        recordGenetonMating(line.maleId, line.femaleId, line.targetG10Id, 'M')
                      }
                      className={`inline-flex min-h-8 items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                        canMate
                          ? 'border-sky-400/35 bg-[#1a1d24] text-sky-100 hover:border-sky-400/60 hover:bg-sky-500/15'
                          : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                      }`}
                    >
                      <span>+1 G10</span>
                      <SexIcon sex="M" className="h-3.5 w-3.5 text-sky-300" />
                    </button>
                    <button
                      type="button"
                      disabled={!canMate}
                      onClick={() =>
                        recordGenetonMating(line.maleId, line.femaleId, line.targetG10Id, 'F')
                      }
                      className={`inline-flex min-h-8 items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                        canMate
                          ? 'border-pink-400/35 bg-[#1a1d24] text-pink-100 hover:border-pink-400/60 hover:bg-pink-500/15'
                          : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                      }`}
                    >
                      <span>+1 G10</span>
                      <SexIcon sex="F" className="h-3.5 w-3.5 text-pink-300" />
                    </button>
                    <span className="text-[0.6875rem] text-zinc-500 px-1">
                      {isEn ? 'Fail:' : 'Échec :'}
                    </span>
                    {([line.maleId, line.femaleId] as const).map((g9Id) => {
                      const g9Node = meta.byId[g9Id];
                      if (!g9Node) return null;
                      return (
                        <button
                          key={g9Id}
                          type="button"
                          disabled={!canMate}
                          onClick={() => recordGenetonMating(line.maleId, line.femaleId, g9Id)}
                          className={`inline-flex min-h-8 items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                            canMate
                              ? 'border-white/15 bg-[#1a1d24] text-zinc-200 hover:border-white/30 hover:bg-zinc-800'
                              : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                          }`}
                        >
                          <span>+1 {getMountName(g9Node)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Section 2 — Duplication G9 x G1 pure */}
      {genetonPlan.duplicationG9Lines.length > 0 && (
        <section className="rounded-xl border border-emerald-400/25 bg-[#13151a] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0c0d10] px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-emerald-400/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-xs font-bold text-emerald-200">
                Duplication
              </span>
              <h2 className="text-sm font-bold text-zinc-100">
                {isEn ? 'G9 × wild / pure G1' : 'G9 × G1 sauvage / pure'}
              </h2>
              {genetonPlan.hasCrossG10Recipe && (
                <span className="rounded border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 font-mono text-[0.6875rem] font-semibold text-amber-200">
                  {isEn
                    ? `Bicolor G10 bonus: +${GENETON_G9_G1_GAIN} genetons`
                    : `Bonus G10 bicolore : +${GENETON_G9_G1_GAIN} génétons`}
                </span>
              )}
            </div>
            <span className="font-mono text-xs text-zinc-300 tabular-nums">
              {summary.duplicationG9Matings} {isEn ? 'matings' : 'accoupl.'}
              {summary.expectedGenetonsDuplicationG9 > 0 &&
                ` · ~${fmt(summary.expectedGenetonsDuplicationG9, locale)} ${isEn ? 'genetons' : 'génétons'}`}
            </span>
          </div>

          <div className="divide-y divide-white/5">
            {genetonPlan.duplicationG9Lines.map((line) => {
              const g9Node = meta.byId[line.g9NodeId];
              const g1Node = meta.byId[line.g1NodeId];
              const crossNode = line.crossG10Id ? meta.byId[line.crossG10Id] : null;
              if (!g9Node || !g1Node) return null;
              const availG9 = stock[line.g9NodeId]?.fecond[line.g9Sex] ?? 0;
              const availG1 = stock[line.g1NodeId]?.fecond[line.g1Sex] ?? 0;
              const canMate = availG9 >= 1 && availG1 >= 1;

              return (
                <div
                  key={line.id}
                  className="flex flex-col gap-3 px-4 py-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <MountBadge node={g9Node} sex={line.g9Sex} compact />
                      <span className="text-xs font-mono text-zinc-400 tabular-nums">({availG9})</span>
                      <span className="font-bold text-zinc-500">×</span>
                      <MountBadge node={g1Node} sex={line.g1Sex} compact />
                      <span className="text-xs font-mono text-zinc-400 tabular-nums">({availG1})</span>
                      <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs text-zinc-300 tabular-nums">
                        ×{line.plannedCount} · {line.targetRatePercent}% ({isEn ? 'lv.' : 'niv.'} {line.duplicationLevel})
                      </span>
                      {crossNode && (
                        <span className="rounded border border-amber-400/25 bg-[#0c0d10] px-2 py-0.5 font-mono text-xs text-amber-200 tabular-nums">
                          {isEn ? 'Bicolor:' : 'Bicolore :'} {getMountName(crossNode)} (~{fmt(line.expectedGenetonsPerMating, locale)}/{isEn ? 'pair' : 'acc.'})
                        </span>
                      )}
                      {line.makina.type !== 'none' && (
                        <span
                          title={line.makina.reason}
                          className="inline-flex items-center gap-1 rounded border border-amber-400/35 bg-amber-400/15 px-2 py-0.5 text-xs font-semibold text-amber-200"
                        >
                          <Info className="h-3.5 w-3.5" aria-hidden="true" />
                          Animakina {line.makina.type === 'animakina_M' ? '♂' : '♀'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['M', 'F'] as Sex[]).map((s) => (
                      <button
                        key={`g9_${s}`}
                        type="button"
                        disabled={!canMate}
                        onClick={() =>
                          recordGenetonDuplicationG9(
                            line.g9NodeId,
                            line.g9Sex,
                            line.g1NodeId,
                            'g9',
                            s
                          )
                        }
                        className={`inline-flex min-h-8 items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                          canMate
                            ? s === 'M'
                              ? 'border-sky-400/35 bg-[#1a1d24] text-sky-100 hover:border-sky-400/60 hover:bg-sky-500/15'
                              : 'border-pink-400/35 bg-[#1a1d24] text-pink-100 hover:border-pink-400/60 hover:bg-pink-500/15'
                            : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                        }`}
                      >
                        <span>+1 {getMountName(g9Node)}</span>
                        <SexIcon sex={s} className={`h-3.5 w-3.5 ${s === 'M' ? 'text-sky-300' : 'text-pink-300'}`} />
                      </button>
                    ))}

                    {crossNode && (
                      <>
                        {(['M', 'F'] as Sex[]).map((s) => (
                          <button
                            key={`g10_${s}`}
                            type="button"
                            disabled={!canMate}
                            onClick={() =>
                              recordGenetonDuplicationG9(
                                line.g9NodeId,
                                line.g9Sex,
                                line.g1NodeId,
                                'g10',
                                s
                              )
                            }
                            className={`inline-flex min-h-8 items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                              canMate
                                ? 'border-amber-400/40 bg-[#1a1d24] text-amber-100 hover:border-amber-400/70 hover:bg-amber-400/15'
                                : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                            }`}
                          >
                            <span>+1 {getMountName(crossNode)}</span>
                            <SexIcon sex={s} className={`h-3.5 w-3.5 ${s === 'M' ? 'text-sky-300' : 'text-pink-300'}`} />
                          </button>
                        ))}
                      </>
                    )}

                    {(['M', 'F'] as Sex[]).map((s) => (
                      <button
                        key={`car_${s}`}
                        type="button"
                        disabled={!canMate}
                        onClick={() =>
                          recordGenetonDuplicationG9(
                            line.g9NodeId,
                            line.g9Sex,
                            line.g1NodeId,
                            'carrier',
                            s
                          )
                        }
                        className={`inline-flex min-h-8 items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                          canMate
                            ? 'border-white/15 bg-[#1a1d24] text-zinc-200 hover:border-amber-400/40 hover:bg-zinc-800'
                            : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                        }`}
                      >
                        <span>{isEn ? '+1 Carrier' : '+1 Porteuse'}</span>
                        <SexIcon sex={s} className={`h-3.5 w-3.5 ${s === 'M' ? 'text-sky-300' : 'text-pink-300'}`} />
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Section 3 — Récupération G1 porteuse x G1 pure */}
      {genetonPlan.duplicationCarrierLines.length > 0 && (
        <section className="rounded-xl border border-white/15 bg-[#13151a] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0c0d10] px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-white/15 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-bold text-zinc-200">
                {isEn ? 'Recovery' : 'Récupération'}
              </span>
              <h2 className="text-sm font-bold text-zinc-100">
                {isEn ? 'G1 carrier × wild / pure G1' : 'G1 porteuse × G1 sauvage / pure'}
              </h2>
            </div>
            <span className="font-mono text-xs text-zinc-400 tabular-nums">
              {isEn
                ? `${summary.duplicationCarrierMatings} matings · Failure = recycled to standard G1 (max ancestor ≤ G9, non-carrier)`
                : `${summary.duplicationCarrierMatings} accoupl. · Échec = recyclée en G1 standard (max ancêtre ≤ G9, hors porteuses)`}
            </span>
          </div>

          <div className="divide-y divide-white/5">
            {genetonPlan.duplicationCarrierLines.map((line) => {
              const g9Node = meta.byId[line.g9NodeId];
              const g1Node = meta.byId[line.g1NodeId];
              if (!g9Node || !g1Node) return null;
              const availCarrier = carriers[line.g9NodeId]?.fecond[line.carrierSex] ?? 0;
              const availG1 = stock[line.g1NodeId]?.fecond[line.g1Sex] ?? 0;
              const canMate = availCarrier >= 1 && availG1 >= 1;

              return (
                <div
                  key={line.id}
                  className="flex flex-col gap-3 px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <CarrierMountBadge
                      g1Node={g1Node}
                      g9Node={g9Node}
                      sex={line.carrierSex}
                      compact
                    />
                    <span className="text-xs font-mono text-zinc-400 tabular-nums">({availCarrier})</span>
                    <span className="font-bold text-zinc-500">×</span>
                    <MountBadge node={g1Node} sex={line.g1Sex} compact />
                    <span className="text-xs font-mono text-zinc-400 tabular-nums">({availG1})</span>
                    <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs text-zinc-300 tabular-nums">
                      ×{line.plannedCount} · {isEn ? 'Heredity (tree)' : 'Hérédité (arbre)'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 lg:shrink-0">
                    {(['M', 'F'] as Sex[]).map((s) => (
                      <button
                        key={`cg9_${s}`}
                        type="button"
                        disabled={!canMate}
                        onClick={() =>
                          recordGenetonDuplicationCarrier(
                            line.g9NodeId,
                            line.carrierSex,
                            line.g1NodeId,
                            'g9',
                            s
                          )
                        }
                        className={`inline-flex min-h-8 items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                          canMate
                            ? s === 'M'
                              ? 'border-sky-400/35 bg-[#1a1d24] text-sky-100 hover:border-sky-400/60 hover:bg-sky-500/15'
                              : 'border-pink-400/35 bg-[#1a1d24] text-pink-100 hover:border-pink-400/60 hover:bg-pink-500/15'
                            : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                        }`}
                      >
                        <span>+1 {getMountName(g9Node)}</span>
                        <SexIcon sex={s} className={`h-3.5 w-3.5 ${s === 'M' ? 'text-sky-300' : 'text-pink-300'}`} />
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={!canMate}
                      onClick={() =>
                        recordGenetonDuplicationCarrier(
                          line.g9NodeId,
                          line.carrierSex,
                          line.g1NodeId,
                          'diluted',
                          'M'
                        )
                      }
                      className={`inline-flex min-h-8 items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                        canMate
                          ? 'border-white/15 bg-[#1a1d24] text-zinc-200 hover:border-white/30 hover:bg-zinc-800'
                          : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                      }`}
                    >
                      <span>{isEn ? '+1 recycled G1' : '+1 G1 recyclée'}</span>
                      <SexIcon sex="M" className="h-3.5 w-3.5 text-sky-300" />
                    </button>
                    <button
                      type="button"
                      disabled={!canMate}
                      onClick={() =>
                        recordGenetonDuplicationCarrier(
                          line.g9NodeId,
                          line.carrierSex,
                          line.g1NodeId,
                          'diluted',
                          'F'
                        )
                      }
                      className={`inline-flex min-h-8 items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                        canMate
                          ? 'border-white/15 bg-[#1a1d24] text-zinc-200 hover:border-white/30 hover:bg-zinc-800'
                          : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                      }`}
                    >
                      <span>{isEn ? '+1 recycled G1' : '+1 G1 recyclée'}</span>
                      <SexIcon sex="F" className="h-3.5 w-3.5 text-pink-300" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Section 4 — Double palier G8 x G8 -> G9 */}
      {genetonPlan.g8FallbackLines.length > 0 && (
        <section className="rounded-xl border border-white/15 bg-[#13151a] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0c0d10] px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-white/15 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-bold text-zinc-200">
                {isEn ? 'G8 Relay' : 'Relais G8'}
              </span>
              <h2 className="text-sm font-bold text-zinc-100">
                {isEn
                  ? 'G8 × G8 → G9 (+480 genetons / success)'
                  : 'G8 × G8 → G9 (+480 génétons / succès)'}
              </h2>
            </div>
            <span className="font-mono text-xs text-zinc-300 tabular-nums">
              {isEn
                ? `${summary.g8FallbackMatings} matings · ~${fmt(summary.expectedGenetonsG8Fallback, locale)} genetons`
                : `${summary.g8FallbackMatings} accoupl. · ~${fmt(summary.expectedGenetonsG8Fallback, locale)} génétons`}
            </span>
          </div>

          <div className="divide-y divide-white/5">
            {genetonPlan.g8FallbackLines.map((line) => {
              const maleNode = meta.byId[line.maleId];
              const femaleNode = meta.byId[line.femaleId];
              const targetNode = meta.byId[line.targetG9Id];
              if (!maleNode || !femaleNode || !targetNode) return null;
              const availM = stock[line.maleId]?.fecond.M ?? 0;
              const availF = stock[line.femaleId]?.fecond.F ?? 0;
              const canMate = availM >= 1 && availF >= 1;

              return (
                <div
                  key={line.id}
                  className="flex flex-col gap-3 px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <MountBadge node={maleNode} sex="M" compact />
                    <span className="text-xs font-mono text-zinc-400 tabular-nums">({availM})</span>
                    <span className="font-bold text-zinc-500">×</span>
                    <MountBadge node={femaleNode} sex="F" compact />
                    <span className="text-xs font-mono text-zinc-400 tabular-nums">({availF})</span>
                    <ArrowRight className="h-4 w-4 text-zinc-400" aria-hidden="true" />
                    <MountBadge node={targetNode} compact />
                    <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs text-zinc-300 tabular-nums">
                      ×{line.plannedCount} · ~{fmt(line.expectedGenetonsPerMating, locale)}/{isEn ? 'pair' : 'acc.'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 lg:shrink-0">
                    {(['M', 'F'] as Sex[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        disabled={!canMate}
                        onClick={() =>
                          recordGenetonMating(line.maleId, line.femaleId, line.targetG9Id, s)
                        }
                        className={`inline-flex min-h-8 items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                          canMate
                            ? s === 'M'
                              ? 'border-sky-400/35 bg-[#1a1d24] text-sky-100 hover:border-sky-400/60 hover:bg-sky-500/15'
                              : 'border-pink-400/35 bg-[#1a1d24] text-pink-100 hover:border-pink-400/60 hover:bg-pink-500/15'
                            : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                        }`}
                      >
                        <span>+1 {getMountName(targetNode)}</span>
                        <SexIcon sex={s} className={`h-3.5 w-3.5 ${s === 'M' ? 'text-sky-300' : 'text-pink-300'}`} />
                      </button>
                    ))}
                    <span className="text-[0.6875rem] text-zinc-500 px-1">
                      {isEn ? 'Fail:' : 'Échec :'}
                    </span>
                    {([line.maleId, line.femaleId] as const).map((g8Id) => {
                      const g8Node = meta.byId[g8Id];
                      if (!g8Node) return null;
                      return (
                        <button
                          key={g8Id}
                          type="button"
                          disabled={!canMate}
                          onClick={() => recordGenetonMating(line.maleId, line.femaleId, g8Id)}
                          className={`inline-flex min-h-8 items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                            canMate
                              ? 'border-white/15 bg-[#1a1d24] text-zinc-200 hover:border-white/30 hover:bg-zinc-800'
                              : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                          }`}
                        >
                          <span>+1 {getMountName(g8Node)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Section 5 — Bonus extraction G10 */}
      {genetonPlan.g10BonusLines.length > 0 && (
        <section className="rounded-xl border border-amber-400/20 bg-[#13151a] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0c0d10] px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-white/15 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-bold text-zinc-200">
                {isEn ? 'G10 extraction bonus' : 'Bonus extraction G10'}
              </span>
              <span className="font-mono text-xs text-zinc-400 tabular-nums">
                {isEn
                  ? `0 genetons · +50% resources (${g10ResourceLabel})`
                  : `0 généton · +50 % ressources (${g10ResourceLabel})`}
              </span>
            </div>
            <span className="font-mono text-xs text-zinc-400 tabular-nums">
              {summary.g10BonusMatings} {isEn ? (summary.g10BonusMatings > 1 ? 'pairs' : 'pair') : `paire${summary.g10BonusMatings > 1 ? 's' : ''}`}
            </span>
          </div>

          <div className="divide-y divide-white/5">
            {genetonPlan.g10BonusLines.map((line) => {
              const g10Node = meta.byId[line.g10Id];
              if (!g10Node) return null;
              const availM = stock[line.maleId]?.fecond.M ?? 0;
              const availF = stock[line.femaleId]?.fecond.F ?? 0;
              const canMate = availM >= 1 && availF >= 1;

              return (
                <div
                  key={line.id}
                  className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <MountBadge node={g10Node} sex="M" compact />
                    <span className="text-xs font-mono text-zinc-400 tabular-nums">({availM})</span>
                    <span className="font-bold text-zinc-500">×</span>
                    <MountBadge node={g10Node} sex="F" compact />
                    <span className="text-xs font-mono text-zinc-400 tabular-nums">({availF})</span>
                    <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs text-zinc-300 tabular-nums">
                      {isEn
                        ? `100% G10 baby · +${g10BabyYield} ${g10ResourceLabel}`
                        : `100 % bébé G10 · +${g10BabyYield} ${g10ResourceLabel}`}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                    {(['M', 'F'] as Sex[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        disabled={!canMate}
                        onClick={() =>
                          recordG10BonusMating(line.maleId, line.femaleId, line.g10Id, s)
                        }
                        className={`inline-flex min-h-8 items-center justify-center gap-1 rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
                          canMate
                            ? s === 'M'
                              ? 'border-sky-400/35 bg-[#1a1d24] text-sky-100 hover:border-sky-400/60 hover:bg-sky-500/15'
                              : 'border-pink-400/35 bg-[#1a1d24] text-pink-100 hover:border-pink-400/60 hover:bg-pink-500/15'
                            : 'cursor-not-allowed border-white/10 bg-[#0c0d10] text-zinc-500'
                        }`}
                      >
                        <span>+1</span>
                        <SexIcon sex={s} className={`h-3.5 w-3.5 ${s === 'M' ? 'text-sky-300' : 'text-pink-300'}`} />
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Resting mounts */}
      {genetonPlan.restingMounts.length > 0 && (
        <details className="rounded-xl border border-white/10 bg-[#13151a] p-4">
          <summary className="cursor-pointer text-sm font-semibold text-zinc-300 tabular-nums select-none hover:text-zinc-100">
            {isEn ? 'Breedable mounts resting this cycle (' : 'Montures fécondes au repos ce tour ('}
            {genetonPlan.restingMounts.reduce((s, r) => s + r.count, 0)})
          </summary>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {genetonPlan.restingMounts.map((r, i) => {
              const node = meta.byId[r.nodeId];
              if (!node) return null;
              return (
                <div
                  key={`${r.isCarrier ? 'c' : 's'}_${r.nodeId}_${r.sex}_${i}`}
                  className="flex items-start justify-between gap-2 rounded-md border border-white/10 bg-[#0c0d10] px-3 py-2.5 text-sm"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {r.isCarrier ? (
                        <CarrierMountBadge
                          g1Node={neutralG1Node}
                          g9Node={node}
                          sex={r.sex}
                          compact
                        />
                      ) : (
                        <MountBadge node={node} sex={r.sex} compact />
                      )}
                    </div>
                    <p className="text-xs leading-snug text-zinc-400">{r.reason}</p>
                  </div>
                  <span className="shrink-0 rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-bold text-zinc-200 tabular-nums">
                    ×{r.count}
                  </span>
                </div>
              );
            })}
          </div>
        </details>
      )}
    </div>
  );
};
