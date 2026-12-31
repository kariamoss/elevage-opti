import React, { useMemo } from 'react';
import {
  Undo2,
  Settings,
  Sparkles,
  Trophy,
  Crosshair,
  X,
  Clock,
  VolumeX,
} from 'lucide-react';
import { SPECIES_LIST, SPECIES_REGISTRY } from '../../data';
import { useI18n } from '../../i18n';
import { ActiveTab, hasAnyRealStock, useBreedingStore } from '../../store/useBreedingStore';
import { useEnclosTimers } from '../../store/useEnclosTimersStore';
import { SpeciesId } from '../../types/breeding';
import { DofusAssetIcon } from '../common/DofusAssetIcon';
import { mergeCaptureSessionSuggestions } from '../../utils/captureSuggestions';

export type WorkspaceMode = 'elevage' | 'enclos';

interface UnifiedHeaderProps {
  workspaceMode: WorkspaceMode;
  onChangeWorkspaceMode: (mode: WorkspaceMode) => void;
  onOpenSettings: () => void;
}

export const UnifiedHeader: React.FC<UnifiedHeaderProps> = ({
  workspaceMode,
  onChangeWorkspaceMode,
  onOpenSettings,
}) => {
  const {
    state,
    computedPlan,
    genetonPlan,
    activeMatingLines,
    cloningPlans,
    canUndo,
    lastUndoLabel,
    undo,
    setActiveSpecies,
    setActiveTab,
    resumeGuide,
    updateSpeciesSettings,
    setPlannerMode,
  } = useBreedingStore();

  const enclos = useEnclosTimers();
  const { locale, t, getMountName, getSpeciesName } = useI18n();
  const isEn = locale === 'en';
  const guideProgress = state.onboarding.guideProgress;
  const isStockEmpty = !hasAnyRealStock(state);
  const dimOtherNavTabs =
    workspaceMode === 'elevage' &&
    state.activeTab === 'guide' &&
    Boolean(guideProgress?.active) &&
    isStockEmpty;
  const showGuideProgressPill =
    workspaceMode === 'elevage' &&
    Boolean(guideProgress?.active) &&
    state.activeTab !== 'guide';
  const visitedGuideCount = guideProgress?.visitedChapters.length ?? 0;

  const sp = state.activeSpecies;
  const meta = SPECIES_REGISTRY[sp];
  const ach = state.achievements[sp];
  const stock = state.stocks[sp];
  const settings = state.settings[sp];
  const isGenetonMode = (settings.plannerMode ?? 'achievements') === 'geneton';

  const getAchievementSummary = (speciesId: SpeciesId) => {
    const m = SPECIES_REGISTRY[speciesId];
    const a = state.achievements[speciesId];
    let done = 0;
    for (const node of m.nodes) {
      if (node.generation === 1) {
        if (a.captures[node.id]) done++;
      } else {
        if (a.births[node.id]) done++;
      }
    }
    return { done, total: m.nodes.length };
  };

  const badges = useMemo(() => {
    let fecondTotal = 0;
    let fertileTotal = 0;
    const remainingFecondPool: Record<string, { M: number; F: number }> = {};

    for (const [id, sc] of Object.entries(stock)) {
      const node = meta.byId[id];
      if (!node) continue;
      fecondTotal += sc.fecond.M + sc.fecond.F;
      if (!isGenetonMode) {
        const dInfo = computedPlan.demand.byNode[id];
        const isUsefulFertile =
          node.generation < 10 &&
          (dInfo?.isUsefulDownstream ?? (dInfo?.downstreamGrossNeed ?? 0) > 0);
        if (isUsefulFertile) {
          fertileTotal += sc.fertile.M + sc.fertile.F;
        }
      }
      remainingFecondPool[id] = { M: sc.fecond.M, F: sc.fecond.F };
    }

    if (isGenetonMode) {
      const genetonEnclosureTotal = genetonPlan.enclosureItems.reduce(
        (acc, item) => acc + item.count,
        0
      );
      const genetonPlannedMatings =
        genetonPlan.summary.productionMatings +
        genetonPlan.summary.duplicationG9Matings +
        genetonPlan.summary.duplicationCarrierMatings +
        genetonPlan.summary.g8FallbackMatings;
      const genetonCapturesCount = genetonPlan.captureSuggestions
        .filter((c) => c.urgency === 'immediate')
        .reduce((acc, c) => acc + c.immediateCount, 0);
      const genetonExtractCount = genetonPlan.extractions.reduce(
        (acc, e) => acc + e.count,
        0
      );
      const genetonCloneCount =
        genetonPlan.cloningPairs.reduce((acc, p) => acc + p.repeatCount, 0) +
        genetonPlan.carrierCloningPairs.reduce((acc, p) => acc + p.repeatCount, 0) +
        genetonPlan.mixedCloningPairs.length;

      return {
        fecondTotal,
        fertileTotal: genetonEnclosureTotal,
        urgentCapturesCount: genetonCapturesCount,
        remainingMatings: genetonPlannedMatings,
        toDestroyCount: genetonExtractCount,
        cloneResultCount: genetonCloneCount,
      };
    }

    let remainingMatings = 0;
    for (const l of activeMatingLines) {
      const wanted = Math.max(0, l.plannedCount - l.completedCount);
      if (wanted <= 0) continue;
      const mPool = remainingFecondPool[l.maleId];
      const fPool = remainingFecondPool[l.femaleId];
      const feasible = Math.min(wanted, mPool?.M ?? 0, fPool?.F ?? 0);
      if (feasible > 0 && mPool && fPool) {
        mPool.M -= feasible;
        fPool.F -= feasible;
        remainingMatings += feasible;
      }
    }

    const effectiveCaptures = mergeCaptureSessionSuggestions(
      computedPlan.captureSuggestions,
      state.captureSessions[sp]
    );
    const urgentCapturesCount = effectiveCaptures
      .filter((c) => c.urgency === 'immediate')
      .reduce((acc, c) => acc + c.immediateCount, 0);

    const toDestroyCount = cloningPlans.reduce(
      (acc, g) =>
        acc +
        g.extractions.reduce((s, e) => s + e.count, 0) +
        g.fertileExtractions.reduce((s, e) => s + e.count, 0),
      0
    );

    const cloneResultCount = cloningPlans.reduce(
      (acc, g) =>
        acc +
        g.pairs.reduce((s, p) => s + p.repeatCount, 0) +
        g.estimatedSteriles.reduce((s, item) => s + Math.floor(item.total / 2), 0),
      0
    );

    return {
      fecondTotal,
      fertileTotal,
      urgentCapturesCount,
      remainingMatings,
      toDestroyCount,
      cloneResultCount,
    };
  }, [
    meta,
    stock,
    isGenetonMode,
    genetonPlan,
    activeMatingLines,
    computedPlan.demand,
    computedPlan.captureSuggestions,
    state.captureSessions,
    sp,
    cloningPlans,
  ]);

  const generations = useMemo(() => {
    return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((gen) => {
      const genNodes = meta.nodes.filter((n) => n.generation === gen);
      let done = 0;
      let fecondCount = 0;
      let sterileCount = 0;

      for (const node of genNodes) {
        if (gen === 1) {
          if (ach.captures[node.id]) done++;
        } else {
          if (ach.births[node.id]) done++;
        }
        const sc = stock[node.id];
        if (sc) {
          fecondCount += sc.fecond.M + sc.fecond.F;
          sterileCount += sc.sterile.M + sc.sterile.F;
        }
      }

      return {
        gen,
        done,
        total: genNodes.length,
        complete: done === genNodes.length && genNodes.length > 0,
        fecondCount,
        sterileCount,
      };
    });
  }, [meta.nodes, ach, stock]);

  const activeSummary = getAchievementSummary(sp);

  const activeCanUndo = workspaceMode === 'enclos' ? enclos.canUndo : canUndo;
  const activeUndoLabel =
    workspaceMode === 'enclos' ? enclos.lastUndoLabel : lastUndoLabel;
  const activeUndo = workspaceMode === 'enclos' ? enclos.undo : undo;
  const activeScopeName =
    workspaceMode === 'enclos' ? t('header.workspace.enclosShort') : t('header.workspace.elevage');

  interface NavBadgeDef {
    value: number;
    className: string;
    title?: string;
    dotClassName?: string;
  }

  const navItems: {
    id: ActiveTab;
    stepNum?: string;
    label: string;
    badges?: NavBadgeDef[];
  }[] = [
    {
      id: 'stable',
      stepNum: '1',
      label: t('phase.stable'),
      badges: [
        {
          value: badges.fecondTotal,
          title: isEn
            ? `${badges.fecondTotal} breedable mount(s)`
            : `${badges.fecondTotal} monture(s) féconde(s)`,
          className:
            badges.fecondTotal > 0
              ? 'border border-white/10 bg-[#1a1d24] text-zinc-300'
              : 'border border-white/5 bg-[#1a1d24]/60 text-zinc-500',
        },
        ...(badges.urgentCapturesCount > 0
          ? [
              {
                value: badges.urgentCapturesCount,
                title: isEn
                  ? `${badges.urgentCapturesCount} urgent G1 capture${badges.urgentCapturesCount > 1 ? 's' : ''}`
                  : `${badges.urgentCapturesCount} capture${badges.urgentCapturesCount > 1 ? 's' : ''} G1 urgente${badges.urgentCapturesCount > 1 ? 's' : ''}`,
                className:
                  'inline-flex items-center gap-1 border border-amber-400/35 bg-[#1a1d24] text-amber-300',
                dotClassName: 'h-1.5 w-1.5 shrink-0 rounded-full bg-[#f5b82e]',
              },
            ]
          : []),
      ],
    },
    {
      id: 'enclosure',
      stepNum: '2',
      label: t('phase.enclosure'),
      badges: [
        {
          value: badges.fertileTotal,
          title: isEn
            ? `${badges.fertileTotal} fertile mount(s)`
            : `${badges.fertileTotal} monture(s) non féconde(s)`,
          className:
            badges.fertileTotal > 0
              ? 'border border-sky-400/25 bg-[#1a1d24] text-sky-300'
              : 'border border-white/5 bg-[#1a1d24]/60 text-zinc-500',
        },
      ],
    },
    {
      id: 'mating',
      stepNum: '3',
      label: t('phase.mating'),
      badges: [
        {
          value: badges.remainingMatings,
          title: isEn
            ? `${badges.remainingMatings} remaining mating${badges.remainingMatings > 1 ? 's' : ''}`
            : `${badges.remainingMatings} accouplement${badges.remainingMatings > 1 ? 's' : ''} réel${badges.remainingMatings > 1 ? 's' : ''} restant${badges.remainingMatings > 1 ? 's' : ''}`,
          className:
            badges.remainingMatings > 0
              ? 'border border-white/15 bg-[#1a1d24] text-zinc-100'
              : 'border border-white/5 bg-[#1a1d24]/60 text-zinc-500',
        },
      ],
    },
    {
      id: 'cloning',
      stepNum: '4',
      label: t('phase.cloning'),
      badges:
        badges.toDestroyCount === 0 && badges.cloneResultCount === 0
          ? [
              {
                value: 0,
                title: isEn
                  ? '0 mounts to extract or clone'
                  : '0 monture à supprimer / extraire ou cloner',
                className: 'border border-white/5 bg-[#1a1d24]/60 text-zinc-500',
              },
            ]
          : [
              {
                value: badges.toDestroyCount,
                title: isEn
                  ? `${badges.toDestroyCount} mount${badges.toDestroyCount > 1 ? 's' : ''} to release / extract`
                  : `${badges.toDestroyCount} monture${badges.toDestroyCount > 1 ? 's' : ''} à supprimer / extraire`,
                className:
                  badges.toDestroyCount > 0
                    ? 'border border-rose-400/25 bg-[#1a1d24] text-rose-300'
                    : 'border border-white/5 bg-[#1a1d24]/60 text-zinc-500',
              },
              {
                value: badges.cloneResultCount,
                title: isEn
                  ? `${badges.cloneResultCount} mount${badges.cloneResultCount > 1 ? 's' : ''} obtained via cloning (2 → 1)`
                  : `${badges.cloneResultCount} monture${badges.cloneResultCount > 1 ? 's' : ''} obtenue${badges.cloneResultCount > 1 ? 's' : ''} par clonage (2 → 1)`,
                className:
                  badges.cloneResultCount > 0
                    ? 'border border-emerald-400/25 bg-[#1a1d24] text-emerald-300'
                    : 'border border-white/5 bg-[#1a1d24]/60 text-zinc-500',
              },
            ],
    },
    {
      id: 'achievements',
      label: t('header.nav.achievements'),
    },
    {
      id: 'tree',
      label: t('header.nav.tree'),
    },
    {
      id: 'guide',
      label: t('header.nav.guide'),
    },
  ];

  const focusedNode = settings.targetNodeId ? meta.byId[settings.targetNodeId] : null;

  return (
    <header className="relative sm:sticky sm:top-0 z-40 border-b border-white/10 bg-[#0c0d10]/95 backdrop-blur-md">
      <div className="mx-auto max-w-[2080px] px-3 sm:px-6 lg:px-8">
        {/* Row 1: Brand + Mode Toggle + Species Switcher + Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 py-2 sm:gap-2.5">
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <div className="flex items-center gap-2">
              <img
                src="/icon-256.png"
                alt=""
                width={32}
                height={32}
                className="h-8 w-8 shrink-0 rounded-md ring-1 ring-white/10 select-none"
              />
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-zinc-100">
                  Élevage<span className="text-amber-400">.opti</span>
                </span>
                {workspaceMode === 'elevage' && state.almanaxBonusActive && (
                  <span className="inline-flex items-center gap-1.5 rounded bg-amber-400/15 px-2 py-0.5 text-xs font-bold text-amber-300 ring-1 ring-amber-400/40">
                    <DofusAssetIcon
                      src="/assets/dofus/almanax.png"
                      alt="Dolmanax"
                      size={16}
                      className="h-4 w-4"
                      fallback={<Sparkles className="h-3 w-3" />}
                    />
                    {t('header.almanax.active')}
                  </span>
                )}
              </div>
            </div>

            {/* Top-level Workspace Switcher: Élevage <-> Enclos & Timers */}
            <div
              role="group"
              aria-label={t('header.workspaceAria')}
              className="inline-flex items-center gap-0.5 rounded-lg border border-white/10 bg-[#13151a] p-0.5"
            >
              <button
                type="button"
                aria-pressed={workspaceMode === 'elevage'}
                onClick={() => onChangeWorkspaceMode('elevage')}
                className={`inline-flex items-center rounded-md border px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 sm:text-[0.8125rem] ${
                  workspaceMode === 'elevage'
                    ? 'border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                    : 'border-transparent text-zinc-400 hover:bg-zinc-800/70 hover:text-[#f4f4f5]'
                }`}
              >
                <span>{t('header.workspace.elevage')}</span>
              </button>
              <button
                type="button"
                data-tutorial="workspace-mode-enclos"
                aria-pressed={workspaceMode === 'enclos'}
                onClick={() => onChangeWorkspaceMode('enclos')}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 sm:text-[0.8125rem] ${
                  workspaceMode === 'enclos'
                    ? 'border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                    : 'border-transparent text-zinc-400 hover:bg-zinc-800/70 hover:text-[#f4f4f5]'
                }`}
              >
                <span>{t('header.workspace.enclos')}</span>
                {(enclos.activeTimerCount > 0 || enclos.doneTimerCount > 0) && (
                  <span
                    className={`rounded border px-1.5 py-0.5 font-mono text-xs font-semibold leading-none tabular-nums ${
                      enclos.doneTimerCount > 0
                        ? 'border-rose-400/35 bg-rose-500/20 text-rose-300'
                        : 'border-emerald-400/25 bg-[#1a1d24] text-emerald-300'
                    }`}
                  >
                    {enclos.doneTimerCount > 0
                      ? `${enclos.doneTimerCount}!`
                      : enclos.activeTimerCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-start sm:gap-2.5">
            {workspaceMode === 'elevage' && (
              /* Species Switcher (compact 3-col grid on mobile, inline flex on desktop) */
              <div
                data-tutorial="species-switcher"
                className="grid w-full grid-cols-3 gap-0.5 rounded-lg border border-white/10 bg-[#13151a] p-0.5 sm:flex sm:w-auto sm:items-center"
              >
                {SPECIES_LIST.map((speciesId) => {
                  const isActive = state.activeSpecies === speciesId;
                  const summary = getAchievementSummary(speciesId);
                  const spPlural = getSpeciesName(speciesId, true);
                  return (
                    <button
                      key={speciesId}
                      type="button"
                      onClick={() => setActiveSpecies(speciesId)}
                      className={`flex min-w-0 items-center justify-center gap-1 rounded-md border px-1.5 py-1.5 text-xs font-semibold transition sm:justify-start sm:gap-1.5 sm:px-3 sm:text-[0.8125rem] ${
                        isActive
                          ? 'border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                          : 'border-transparent text-zinc-400 hover:bg-zinc-800/70 hover:text-[#f4f4f5]'
                      }`}
                    >
                      <span className="truncate sm:hidden">
                        {speciesId === 'dragodinde' ? 'Drago' : spPlural}
                      </span>
                      <span className="hidden truncate sm:inline">{spPlural}</span>
                      <span
                        className={`shrink-0 rounded border px-1 py-0.5 font-mono text-[0.6875rem] font-semibold leading-none tabular-nums sm:px-1.5 sm:text-xs ${
                          isActive
                            ? 'border-white/10 bg-[#1a1d24] text-zinc-200'
                            : 'border-transparent bg-[#1a1d24]/70 text-zinc-400'
                        }`}
                      >
                        {summary.done}/{summary.total}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Shared Global Actions across both Élevage & Enclos & Timers */}
            <div className="flex flex-wrap items-center gap-2">
              {workspaceMode === 'enclos' && enclos.isAlarmRinging && (
                <button
                  type="button"
                  onClick={enclos.stopAlarmSound}
                  className="inline-flex items-center gap-1.5 rounded-md border border-rose-400/50 bg-rose-500/20 px-3 py-1.5 text-[0.8125rem] font-semibold text-rose-200 hover:bg-rose-500/30"
                >
                  <VolumeX className="h-4 w-4" />
                  {t('settings.enclos.mute')}
                </button>
              )}

              {workspaceMode === 'enclos' && (
                <div
                  title={isEn ? 'Local time' : 'Heure locale'}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#13151a] px-3 py-1.5 font-mono text-[0.8125rem] font-semibold text-zinc-200 tabular-nums"
                >
                  <Clock className="h-4 w-4 text-zinc-400" />
                  <span>{enclos.liveClock}</span>
                </div>
              )}

              <button
                type="button"
                disabled={!activeCanUndo}
                onClick={activeUndo}
                aria-label={
                  activeCanUndo
                    ? `${t('header.undo.label')} (${activeScopeName}): ${activeUndoLabel}`
                    : `${t('header.undo.label')} (${activeScopeName})`
                }
                title={
                  activeCanUndo
                    ? `${t('header.undo.label')} (${activeScopeName} · Ctrl+Z): ${activeUndoLabel}`
                    : t('header.undo.titleEmpty')
                }
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-[0.8125rem] font-semibold transition ${
                  activeCanUndo
                    ? 'border-white/20 bg-[#1a1d24] text-[#f4f4f5] hover:border-white/[0.28] hover:bg-[#27272a]'
                    : 'cursor-not-allowed border-white/10 bg-[#13151a] text-zinc-500'
                }`}
              >
                <Undo2 className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">{t('header.undo.label')}</span>
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                aria-label={t('header.settings.openAria')}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#13151a] px-3 py-1.5 text-[0.8125rem] font-semibold text-zinc-300 transition hover:border-white/25 hover:bg-[#1a1d24] hover:text-[#f4f4f5]"
              >
                <Settings className="h-4 w-4 text-zinc-400" />
                {workspaceMode === 'elevage' ? (
                  <span>
                    <span className="font-mono tabular-nums">
                      {t('common.lvlShort')} {settings.parentLevel}
                    </span>
                    <span className="hidden sm:inline"> · {t('header.settings.btnShort')}</span>
                  </span>
                ) : (
                  <span>{t('header.settings.btnShort')}</span>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Row 2 (Élevage): Phases + Compact Read-Only G1..G10 Progress + Explicit Target Selector */}
        {workspaceMode === 'elevage' && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 py-2">
            <nav
              aria-label={t('header.nav.phasesAria')}
              className="grid w-full grid-cols-2 gap-1.5 sm:flex sm:w-auto sm:flex-wrap lg:flex-nowrap sm:items-center sm:gap-1.5 xl:gap-2"
            >
              {navItems.map((item) => {
                const active = state.activeTab === item.id;
                return (
                  <React.Fragment key={item.id}>
                    {item.id === 'achievements' && (
                      <div
                        aria-hidden="true"
                        className="hidden sm:block h-5 w-px shrink-0 bg-white/10 mx-0.5"
                      />
                    )}
                    <button
                      type="button"
                      data-tutorial={`nav-${item.id}`}
                      onClick={() => {
                        if (item.id === 'guide' && guideProgress?.active) {
                          resumeGuide();
                        } else {
                          setActiveTab(item.id);
                        }
                      }}
                      className={`inline-flex items-center justify-center sm:justify-start gap-1.5 rounded-md border px-2 xl:px-2.5 py-1.5 text-[0.8125rem] font-semibold whitespace-nowrap transition ${
                        item.id === 'guide' ? 'col-span-2 sm:col-span-1' : ''
                      } ${
                        dimOtherNavTabs && item.id !== 'guide'
                          ? 'opacity-60 hover:opacity-100 transition-opacity'
                          : ''
                      } ${
                        active
                          ? 'border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                          : 'border-white/5 bg-[#13151a] text-zinc-400 hover:border-white/15 hover:bg-[#1a1d24] hover:text-[#f4f4f5]'
                      }`}
                    >
                      {item.stepNum && (
                        <span
                          className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded font-mono text-xs font-bold ${
                            active
                              ? 'border border-white/20 bg-[#1a1d24] text-[#f4f4f5]'
                              : 'bg-[#1a1d24] text-zinc-400'
                          }`}
                        >
                          {item.stepNum}
                        </span>
                      )}
                      <span className="truncate">{item.label}</span>
                      {item.id === 'guide' && showGuideProgressPill && (
                        <span
                          title={
                            isEn
                              ? `Resume Guide (Ch. 0${guideProgress?.lastChapter ?? 1})`
                              : `Reprendre le Guide (Ch. 0${guideProgress?.lastChapter ?? 1})`
                          }
                          className="rounded border border-white/20 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[0.6875rem] font-bold leading-none text-zinc-200 tabular-nums"
                        >
                          {visitedGuideCount}/3
                        </span>
                      )}
                      {item.badges && item.badges.length > 0 && (
                        <span className="inline-flex items-center gap-1">
                          {item.badges.map((b, bIdx) => (
                            <span
                              key={bIdx}
                              title={b.title}
                              className={`rounded px-1.5 py-0.5 font-mono text-xs font-semibold leading-none tabular-nums ${b.className}`}
                            >
                              {b.dotClassName && (
                                <span className={b.dotClassName} aria-hidden="true" />
                              )}
                              {b.value}
                            </span>
                          ))}
                        </span>
                      )}
                    </button>
                  </React.Fragment>
                );
              })}
            </nav>

            <div className="flex items-center gap-2.5 ml-auto">
              {/* Compact G1..G10 Progress Summary (full grid in Succès) */}
              <button
                type="button"
                onClick={() => setActiveTab('achievements')}
                title={isEn ? 'View G1 to G10 achievements' : 'Voir le détail des succès G1 à G10'}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#13151a] px-2.5 py-1.5 font-mono text-xs text-zinc-300 tabular-nums transition hover:border-white/25 hover:text-[#f4f4f5]"
              >
                <DofusAssetIcon
                  src="/assets/dofus/ui-succes.png"
                  alt=""
                  size={15}
                  className="h-4 w-4"
                  fallback={<Trophy className="h-3.5 w-3.5 text-emerald-400/80" />}
                />
                <span>
                  {activeSummary.done}/{activeSummary.total}
                </span>
                <span className="text-zinc-500">·</span>
                <span className="text-zinc-400">
                  {generations.filter((g) => g.complete).length}/10 G
                </span>
              </button>

              {/* Explicit Global Target Control */}
              <div data-tutorial="goal-selector" className="flex items-center gap-1.5">
                {focusedNode && !isGenetonMode ? (
                  <button
                    type="button"
                    onClick={() =>
                      updateSpeciesSettings({ targetNodeId: null, targetGeneration: null })
                    }
                    title={t('header.goal.clearTargetAria')}
                    className="inline-flex items-center gap-1 rounded-md border border-white/[0.28] bg-[#27272a] px-2.5 py-1.5 text-xs font-semibold text-[#f4f4f5] hover:bg-zinc-700"
                  >
                    <Crosshair className="h-3.5 w-3.5 text-zinc-300" />
                    <span>{t('header.goal.targetChip', { name: getMountName(focusedNode) })}</span>
                    <X className="h-3.5 w-3.5 text-zinc-400" />
                  </button>
                ) : (
                  <label className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                    <span className="font-semibold">{t('header.goal.label')} :</span>
                    <select
                      aria-label={t('header.goal.label')}
                      value={isGenetonMode ? 'geneton' : String(settings.targetGeneration ?? 10)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === 'geneton') {
                          setPlannerMode('geneton');
                          return;
                        }
                        const v = Number(raw);
                        updateSpeciesSettings({
                          plannerMode: 'achievements',
                          targetNodeId: null,
                          targetGeneration: v === 10 ? null : v,
                        });
                      }}
                      className={`rounded-md border px-2.5 py-1 font-mono text-xs font-semibold focus:border-amber-400 focus:outline-none ${
                        isGenetonMode
                          ? 'border-amber-400/45 bg-amber-400/15 text-amber-200'
                          : settings.targetGeneration !== null
                          ? 'border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                          : 'border-white/10 bg-[#13151a] text-zinc-200'
                      }`}
                    >
                      <optgroup label={t('header.goal.groupAchievements')}>
                        <option value="10">{isEn ? 'G10 (All)' : 'G10 (Tous)'}</option>
                        {[2, 3, 4, 5, 6, 7, 8, 9].map((g) => (
                          <option key={g} value={String(g)}>
                            ≤G{g}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label={t('header.goal.groupYield')}>
                        <option value="geneton">{t('header.goal.geneton')}</option>
                      </optgroup>
                    </select>
                  </label>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </header>
  );
};
