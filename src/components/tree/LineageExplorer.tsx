import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { SPECIES_REGISTRY } from '../../data';
import { useI18n } from '../../i18n';
import { useBreedingStore } from '../../store/useBreedingStore';
import { MountBadge } from '../common/MountBadge';
import { CaptureTravelCommand } from '../common/CaptureTravelCommand';
import { createMountSearchMatcher } from '../../utils/search';

export const LineageExplorer: React.FC = () => {
  const {
    state,
    computedPlan,
    updateSpeciesSettings,
    setActiveTab,
  } = useBreedingStore();

  const sp = state.activeSpecies;
  const meta = SPECIES_REGISTRY[sp];
  const stock = state.stocks[sp];
  const ach = state.achievements[sp];
  const { locale, t, getSpeciesName, formatStats } = useI18n();
  const isEn = locale === 'en';
  const spSingle = getSpeciesName(sp, false);
  const spPlural = getSpeciesName(sp, true);
  const captureZoneLabel = t(`zone.${sp}`);

  const [selectedId, setSelectedId] = useState<string>(() => {
    const firstG3 = meta.nodes.find((n) => n.generation === 3);
    return firstG3?.id ?? meta.nodes[0].id;
  });
  const [search, setSearch] = useState('');
  const [genFilter, setGenFilter] = useState<number | 'all'>('all');

  const activeNode = meta.byId[selectedId] ?? meta.nodes[0];

  const filteredList = useMemo(() => {
    const q = search.trim();
    const matchNode = q ? createMountSearchMatcher(q) : null;
    return meta.nodes.filter((n) => {
      if (genFilter !== 'all' && n.generation !== genFilter) return false;
      if (!matchNode) return true;
      return matchNode(n);
    });
  }, [meta.nodes, search, genFilter]);

  const childrenNodes = meta.childrenByParentId[activeNode.id] ?? [];
  const chosenRecipe = computedPlan.demand.byNode[activeNode.id]?.chosenRecipe;

  const getCountLabel = (id: string) => {
    const sc = stock[id];
    const fecLbl = isEn ? 'Breed' : 'Féc';
    const ferLbl = isEn ? 'Fert' : 'Enc';
    const steLbl = isEn ? 'Ster' : 'Sté';
    if (!sc) return `0 ${fecLbl} · 0 ${ferLbl} · 0 ${steLbl}`;
    const fec = sc.fecond.M + sc.fecond.F;
    const fer = sc.fertile.M + sc.fertile.F;
    const ste = sc.sterile.M + sc.sterile.F;
    return `${fec} ${fecLbl} · ${fer} ${ferLbl} · ${ste} ${steLbl}`;
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[310px_1fr] xl:grid-cols-[340px_1fr]">
      {/* Left Sidebar: Mount Picker with G1..G10 filter chips */}
      <aside className="rounded-xl border border-white/10 bg-[#13151a] p-4 space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
          <input
            type="text"
            aria-label={isEn ? `Search a ${spSingle}` : `Rechercher une monture ${meta.singularPrefix}`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isEn ? `Choose a ${spSingle}...` : `Choisir ${meta.singularPrefix}...`}
            className="w-full rounded-md border border-white/10 bg-[#0c0d10] py-2 pl-9 pr-8 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-white/[0.28] focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label={isEn ? 'Clear search' : 'Effacer la recherche'}
              className="absolute right-2 top-2 rounded p-0.5 text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label={isEn ? 'Filter by generation' : 'Filtrer par génération'}
          className="grid grid-cols-6 gap-1.5"
        >
          <button
            type="button"
            aria-pressed={genFilter === 'all'}
            onClick={() => setGenFilter('all')}
            className={`col-span-2 rounded border px-2 py-1.5 text-center text-xs font-semibold transition ${
              genFilter === 'all'
                ? 'border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                : 'border-white/10 bg-[#1a1d24] text-zinc-400 hover:border-white/20 hover:text-[#f4f4f5]'
            }`}
          >
            {isEn ? 'All' : 'Tous'}
          </button>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((g) => {
            const isActive = genFilter === g;
            return (
              <button
                key={g}
                type="button"
                aria-pressed={isActive}
                onClick={() => setGenFilter(isActive ? 'all' : g)}
                className={`rounded border px-1.5 py-1.5 text-center font-mono text-xs font-semibold tabular-nums transition ${
                  isActive
                    ? 'border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                    : 'border-white/10 bg-[#1a1d24] text-zinc-400 hover:border-white/20 hover:text-[#f4f4f5]'
                }`}
              >
                G{g}
              </button>
            );
          })}
        </div>

        <div className="max-h-[min(65vh,680px)] space-y-1 overflow-y-auto pr-1">
          {filteredList.length === 0 ? (
            <p className="rounded-md border border-white/10 bg-[#0c0d10] px-3 py-4 text-center text-sm text-zinc-400">
              {t('tree.noMatch')}
            </p>
          ) : (
            filteredList.map((n) => {
              const isSelected = n.id === activeNode.id;
              const obtained =
                n.generation === 1 ? !!ach.captures[n.id] : !!ach.births[n.id];
              return (
                <button
                  key={n.id}
                  type="button"
                  aria-current={isSelected ? 'true' : undefined}
                  onClick={() => setSelectedId(n.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left text-sm transition ${
                    isSelected
                      ? 'border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                      : 'border-transparent text-zinc-300 hover:bg-white/[0.04] hover:text-[#f4f4f5]'
                  }`}
                >
                  <MountBadge node={n} variant="plain" compact starred={!obtained && n.generation >= 2} />
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Detail View */}
      <section className="rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
          <div className="space-y-2">
            <h1 className="sr-only">
              {t('tree.title')} — {spPlural}
            </h1>
            <div className="flex flex-wrap items-center gap-2.5">
              <MountBadge node={activeNode} />
              <span className="rounded border border-white/10 bg-[#0c0d10] px-2.5 py-1 font-mono text-xs text-zinc-300 tabular-nums">
                {getCountLabel(activeNode.id)}
              </span>
            </div>
            <p className="text-sm text-zinc-400">
              {isEn ? 'Lv. 200 Bonus:' : 'Bonus Niv. 200 :'}{' '}
              <strong className="text-zinc-200">
                {activeNode.stats.map((s) => formatStats(s)).join(' · ')}
              </strong>
            </p>
          </div>

          {activeNode.generation >= 2 && (
            <button
              type="button"
              onClick={() => {
                updateSpeciesSettings({
                  targetNodeId: activeNode.id,
                  targetGeneration: null,
                });
                setActiveTab('mating');
              }}
              className="inline-flex min-h-8 items-center rounded-md bg-[#f5b82e] px-3.5 py-1.5 text-sm font-bold text-[#0c0d10] transition hover:bg-amber-300"
            >
              {t('tree.focusBtn')}
            </button>
          )}
        </div>

        {/* Parent Recipes */}
        <div className="space-y-3">
          <h2 className="text-base font-bold text-zinc-100">
            {isEn
              ? `Breeding recipes (${activeNode.recipes.length})`
              : `Recettes d’obtention (${activeNode.recipes.length})`}
          </h2>

          {activeNode.generation === 1 ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-[#0c0d10] p-3.5 text-sm text-zinc-300">
              <span>
                {isEn ? (
                  <>
                    <strong>Generation 1 (wild)</strong> mount: capture with a net in{' '}
                    <strong>{captureZoneLabel}</strong>.
                  </>
                ) : (
                  <>
                    Monture de <strong>Génération 1 (sauvage)</strong> : capture avec filet dans la zone{' '}
                    <strong>{captureZoneLabel}</strong>.
                  </>
                )}
              </span>
              <CaptureTravelCommand travel={meta.captureTravel} />
            </div>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {activeNode.recipes.map(([pA, pB], idx) => {
                const nA = meta.byId[pA];
                const nB = meta.byId[pB];
                const isBest =
                  chosenRecipe &&
                  ((chosenRecipe[0] === pA && chosenRecipe[1] === pB) ||
                    (chosenRecipe[0] === pB && chosenRecipe[1] === pA));

                return (
                  <div
                    key={`${pA}_${pB}_${idx}`}
                    className={`rounded-lg p-3.5 ${
                      isBest
                        ? 'border-2 border-emerald-400/60 bg-[#13151a]'
                        : 'border border-white/10 bg-[#0c0d10]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-start gap-x-2.5 gap-y-2">
                        <div className="flex min-w-0 flex-col items-start gap-1">
                          <MountBadge node={nA} compact onClick={() => setSelectedId(nA.id)} />
                          <span className="pl-0.5 font-mono text-xs text-zinc-400 tabular-nums">
                            {getCountLabel(nA.id)}
                          </span>
                        </div>
                        <span className="pt-0.5 font-bold text-zinc-500" aria-hidden="true">
                          ×
                        </span>
                        <div className="flex min-w-0 flex-col items-start gap-1">
                          <MountBadge node={nB} compact onClick={() => setSelectedId(nB.id)} />
                          <span className="pl-0.5 font-mono text-xs text-zinc-400 tabular-nums">
                            {getCountLabel(nB.id)}
                          </span>
                        </div>
                      </div>
                      {isBest && activeNode.recipes.length > 1 && (
                        <span className="shrink-0 rounded border border-emerald-400/35 bg-[#0c0d10] px-2 py-0.5 text-xs font-semibold text-emerald-300">
                          {isEn ? 'Optimal' : 'Optimale'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Unlocked Children */}
        <div className="space-y-2.5 border-t border-white/10 pt-4">
          <h2 className="text-base font-bold text-zinc-100">
            {isEn
              ? `Used as parent for (${childrenNodes.length} mount${childrenNodes.length > 1 ? 's' : ''})`
              : `Sert de parent pour (${childrenNodes.length} monture${childrenNodes.length > 1 ? 's' : ''})`}
          </h2>
          {childrenNodes.length === 0 ? (
            <p className="text-sm text-zinc-400">
              {t('tree.g10Max')}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {childrenNodes.map((child) => {
                const done = !!ach.births[child.id];
                return (
                  <MountBadge
                    key={child.id}
                    node={child}
                    compact
                    starred={!done}
                    onClick={() => setSelectedId(child.id)}
                  />
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
