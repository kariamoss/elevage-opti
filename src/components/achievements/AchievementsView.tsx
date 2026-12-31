import React, { useMemo, useState } from 'react';
import {
  Check,
  Search,
  X,
  ChevronRight,
  ChevronDown,
} from 'lucide-react';
import { SPECIES_REGISTRY } from '../../data';
import { useI18n } from '../../i18n';
import { useBreedingStore } from '../../store/useBreedingStore';
import { SpeciesAchievements, SpeciesId } from '../../types/breeding';
import { MountBadge } from '../common/MountBadge';
import { DofusAssetIcon } from '../common/DofusAssetIcon';
import { ConfirmActionButton } from '../common/ConfirmActionButton';
import { createMountSearchMatcher } from '../../utils/search';

function getDefaultCollapsedByGen(
  speciesId: SpeciesId,
  speciesAch: SpeciesAchievements
): Record<number, boolean> {
  const nodes = SPECIES_REGISTRY[speciesId].nodes;
  const collapsed: Record<number, boolean> = {};

  for (const gen of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    const genNodes = nodes.filter((n) => n.generation === gen);
    const doneInGen = genNodes.filter((n) =>
      gen === 1 ? !!speciesAch.captures[n.id] : !!speciesAch.births[n.id]
    ).length;
    collapsed[gen] = genNodes.length > 0 && doneInGen === genNodes.length;
  }

  return collapsed;
}

export const AchievementsView: React.FC = () => {
  const {
    state,
    toggleAchievement,
    setGenerationAchievements,
    updateSpeciesSettings,
    setActiveTab,
  } = useBreedingStore();

  const sp = state.activeSpecies;
  const meta = SPECIES_REGISTRY[sp];
  const ach = state.achievements[sp];
  const { locale, t, getMountName, getSpeciesName, formatStats } = useI18n();
  const isEn = locale === 'en';

  const [filterMode, setFilterMode] = useState<'all' | 'missing' | 'obtained'>('all');
  const [search, setSearch] = useState('');
  const [collapseSpecies, setCollapseSpecies] = useState<SpeciesId>(sp);
  const [collapsedByGen, setCollapsedByGen] = useState<Record<number, boolean>>(() =>
    getDefaultCollapsedByGen(sp, ach)
  );

  // Reset default collapsed state when switching species, without auto-collapsing
  // a generation the user just completed interactively in the current view.
  if (collapseSpecies !== sp) {
    setCollapseSpecies(sp);
    setCollapsedByGen(getDefaultCollapsedByGen(sp, ach));
  }

  const toggleGenerationCollapsed = (gen: number) => {
    setCollapsedByGen((prev) => ({
      ...prev,
      [gen]: !prev[gen],
    }));
  };

  const forceExpand = search.trim() !== '' || filterMode === 'obtained';

  const globalProgress = useMemo(() => {
    let capturesDone = 0;
    let capturesTotal = 0;
    let birthsDone = 0;
    let birthsTotal = 0;

    for (const n of meta.nodes) {
      if (n.generation === 1) {
        capturesTotal++;
        if (ach.captures[n.id]) capturesDone++;
      } else {
        birthsTotal++;
        if (ach.births[n.id]) birthsDone++;
      }
    }

    const total = capturesTotal + birthsTotal;
    const done = capturesDone + birthsDone;
    return {
      capturesDone,
      capturesTotal,
      birthsDone,
      birthsTotal,
      done,
      total,
      pct: total > 0 ? Math.round((done / total) * 100) : 0,
    };
  }, [meta.nodes, ach]);

  const generationSections = useMemo(() => {
    const q = search.trim();
    const matchNode = q ? createMountSearchMatcher(q, { includeGeneration: false }) : null;
    return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
      .map((gen) => {
        const allGenNodes = meta.nodes.filter((n) => n.generation === gen);
        const doneInGen = allGenNodes.filter((n) =>
          gen === 1 ? !!ach.captures[n.id] : !!ach.births[n.id]
        ).length;

        const visibleNodes = allGenNodes.filter((n) => {
          const isDone = gen === 1 ? !!ach.captures[n.id] : !!ach.births[n.id];
          if (filterMode === 'missing' && isDone) return false;
          if (filterMode === 'obtained' && !isDone) return false;
          if (matchNode && !matchNode(n)) return false;
          return true;
        });

        return {
          gen,
          totalInGen: allGenNodes.length,
          doneInGen,
          visibleNodes,
        };
      })
      .filter((section) => section.visibleNodes.length > 0);
  }, [meta.nodes, ach, search, filterMode]);

  return (
    <div className="space-y-4">
      {/* Global Summary + Filters */}
      <section className="rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <DofusAssetIcon
              src="/assets/dofus/ui-succes.png"
              alt=""
              size={20}
              className="h-5 w-5"
            />
            <h1 className="text-base font-bold text-zinc-100">
              {t('ach.title')} {getSpeciesName(sp, true)} —{' '}
              <span
                className={`font-mono tabular-nums ${
                  globalProgress.done === globalProgress.total && globalProgress.total > 0
                    ? 'text-emerald-400'
                    : 'text-zinc-100'
                }`}
              >
                {globalProgress.done}/{globalProgress.total} ({globalProgress.pct}%)
              </span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded border border-white/10 bg-[#0c0d10] px-3 py-1.5 font-mono text-zinc-400 tabular-nums">
              {t('ach.progress.captures')}:{' '}
              <strong
                className={
                  globalProgress.capturesDone === globalProgress.capturesTotal &&
                  globalProgress.capturesTotal > 0
                    ? 'text-emerald-400'
                    : 'text-zinc-100'
                }
              >
                {globalProgress.capturesDone}/{globalProgress.capturesTotal}
              </strong>
            </span>
            <span className="rounded border border-white/10 bg-[#0c0d10] px-3 py-1.5 font-mono text-zinc-400 tabular-nums">
              {t('ach.progress.births')}:{' '}
              <strong
                className={
                  globalProgress.birthsDone === globalProgress.birthsTotal &&
                  globalProgress.birthsTotal > 0
                    ? 'text-emerald-400'
                    : 'text-zinc-100'
                }
              >
                {globalProgress.birthsDone}/{globalProgress.birthsTotal}
              </strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 border-t border-white/10 pt-3">
          <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[200px] sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
            <input
              type="text"
              aria-label={t('ach.search.placeholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('ach.search.placeholder')}
              className="w-full rounded-md border border-white/10 bg-[#0c0d10] py-2 pl-9 pr-8 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-white/[0.28] focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label={isEn ? 'Clear search filter' : 'Effacer le filtre des succès'}
                className="absolute right-2 top-2 rounded p-0.5 text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label={isEn ? 'Filter achievements by status' : 'Filtrer les succès par statut'}
            className="flex items-center gap-0.5 rounded-md border border-white/10 bg-[#0c0d10] p-0.5 text-sm"
          >
            {(
              [
                { id: 'all', label: t('ach.filter.all') },
                { id: 'missing', label: t('ach.filter.missing') },
                { id: 'obtained', label: t('ach.filter.done') },
              ] as const
            ).map((f) => {
              const isActive = filterMode === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setFilterMode(f.id)}
                  className={`rounded border px-2.5 sm:px-3 py-1 font-semibold transition ${
                    isActive
                      ? 'border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                      : 'border-transparent text-zinc-400 hover:bg-zinc-800/70 hover:text-[#f4f4f5]'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Per Generation Grids */}
      {generationSections.length === 0 ? (
        <section className="rounded-xl border border-white/10 bg-[#13151a] p-8 text-center space-y-3">
          <p className="text-sm text-zinc-400">
            {t('ach.empty')}
          </p>
          {(search.trim() !== '' || filterMode !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setFilterMode('all');
              }}
              className="inline-flex min-h-8 items-center rounded-md border border-white/15 bg-[#1a1d24] px-3.5 py-1.5 text-sm font-semibold text-zinc-200 transition hover:border-white/[0.28] hover:bg-[#27272a]"
            >
              {isEn ? 'Reset filters' : 'Réinitialiser les filtres'}
            </button>
          )}
        </section>
      ) : (
        generationSections.map(({ gen, totalInGen, doneInGen, visibleNodes }) => {
          const isExpanded = forceExpand || !collapsedByGen[gen];
          const panelId = `ach-gen-${gen}-panel`;

          return (
            <section
              key={gen}
              className="rounded-xl border border-white/10 bg-[#13151a] overflow-hidden"
            >
              <div
                className={`flex flex-wrap items-center justify-between gap-2 bg-[#0c0d10] px-4 py-2.5 ${
                  isExpanded ? 'border-b border-white/10' : ''
                }`}
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  aria-controls={panelId}
                  onClick={() => toggleGenerationCollapsed(gen)}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded py-0.5 text-left transition hover:text-zinc-100"
                >
                  {isExpanded ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" />
                  )}
                  <span className="rounded border border-white/10 bg-[#1a1d24] px-2.5 py-0.5 font-mono text-xs font-bold text-zinc-100">
                    G{gen}
                  </span>
                  <span className="text-sm text-zinc-400">
                    {gen === 1
                      ? isEn
                        ? 'Wild captures'
                        : 'Captures sauvages'
                      : t('ach.bulk.birth')}{' '}
                    ·{' '}
                    <strong
                      className={`font-mono tabular-nums ${
                        doneInGen === totalInGen ? 'text-emerald-400' : 'text-zinc-200'
                      }`}
                    >
                      {doneInGen}/{totalInGen}
                    </strong>
                  </span>
                </button>

                <div className="flex shrink-0 items-center gap-2">
                  {doneInGen < totalInGen && (
                    <button
                      type="button"
                      onClick={() => setGenerationAchievements(gen, true)}
                      className="inline-flex min-h-8 items-center gap-1 rounded-md border border-white/10 bg-[#1a1d24] px-2.5 py-1 text-xs font-semibold text-zinc-200 transition hover:border-white/25 hover:bg-[#27272a]"
                    >
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      {t('ach.bulk.checkAll')} G{gen}
                    </button>
                  )}
                  {doneInGen > 0 && (
                    <ConfirmActionButton
                      label={t('common.reset')}
                      confirmLabel={isEn ? `Uncheck G${gen}` : `Décocher G${gen}`}
                      title={isEn ? `Uncheck all G${gen} achievements` : `Décocher tous les succès G${gen}`}
                      ariaLabel={isEn ? `Reset G${gen} achievements` : `Réinitialiser les succès G${gen}`}
                      onConfirm={() => {
                        setGenerationAchievements(gen, false);
                        setCollapsedByGen((prev) => ({ ...prev, [gen]: false }));
                      }}
                      className="min-h-8 rounded-md border border-white/10 bg-[#13151a] px-2.5 py-1 text-xs font-medium text-zinc-400 transition hover:border-rose-400/40 hover:text-rose-200"
                    />
                  )}
                </div>
              </div>

              {isExpanded && (
                <div
                  id={panelId}
                  className="grid grid-cols-1 gap-2.5 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
                >
                  {visibleNodes.map((node) => {
                    const isDone =
                      gen === 1 ? !!ach.captures[node.id] : !!ach.births[node.id];

                    return (
                      <div
                        key={node.id}
                        className={`flex h-full items-center justify-between gap-2 rounded-lg border p-3 transition ${
                          isDone
                            ? 'border-white/10 bg-[#13151a] opacity-75 hover:opacity-100'
                            : 'border-white/15 bg-[#0c0d10]'
                        }`}
                      >
                        {/* Accessible checkbox button (no nested interactive controls) */}
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={isDone}
                          onClick={() =>
                            toggleAchievement(gen === 1 ? 'captures' : 'births', node.id)
                          }
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs transition ${
                              isDone
                                ? 'border-white/10 bg-[#13151a] text-emerald-400'
                                : 'border-white/20 bg-[#13151a] text-transparent'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0 flex-1 space-y-1">
                            <MountBadge node={node} variant="plain" showGen={false} compact />
                            <p className="text-xs leading-snug text-zinc-400">
                              {node.stats.map((s) => formatStats(s)).join(' · ')}
                            </p>
                          </div>
                        </button>

                        {/* Sibling target button — explicit label on keyboard/touch */}
                        {gen >= 2 && !isDone && (
                          <button
                            type="button"
                            onClick={() => {
                              updateSpeciesSettings({
                                targetNodeId: node.id,
                                targetGeneration: null,
                              });
                              setActiveTab('mating');
                            }}
                            aria-label={t('ach.card.targetAria', { name: getMountName(node) })}
                            title={t('ach.card.targetTitle', { name: getMountName(node) })}
                            className="inline-flex min-h-8 shrink-0 items-center rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1 text-xs font-semibold text-zinc-200 transition hover:border-amber-400/50 hover:bg-amber-400/10 hover:text-amber-300"
                          >
                            <span>{isEn ? 'Target' : 'Cibler'}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })
      )}
    </div>
  );
};
