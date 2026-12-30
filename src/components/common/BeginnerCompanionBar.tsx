import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import {
  ActiveTab,
  GuideChapterNumber,
  StableSubTab,
  useBreedingStore,
} from '../../store/useBreedingStore';
import { WorkspaceMode } from '../layout/UnifiedHeader';
import { renderWithPhaseTags } from './PhaseTag';

interface BeginnerCompanionBarProps {
  workspaceMode: WorkspaceMode;
  onChangeWorkspaceMode: (mode: WorkspaceMode) => void;
}

interface CompanionStepDef {
  shortTitle: string;
  title: string;
  inGame: string;
  inTool: string;
  primaryLabel: string;
  targetWorkspace: WorkspaceMode;
  targetTab?: ActiveTab;
  targetStableSubTab?: StableSubTab;
  secondaryWorkspaceLabel?: string;
  guideLabel: string;
  guideChapter: GuideChapterNumber;
}

const COMPANION_STEPS: readonly CompanionStepDef[] = [
  {
    shortTitle: 'Capturer G1',
    title: 'Capturer tes premières G1',
    inGame:
      'Équipe un filet, capture 2–4 montures sauvages G1 (copie la commande /travel dans Captures G1 et colle-la dans le chat Dofus).',
    inTool: 'Clique +1 Enclos dans 1 Étable → Captures G1 (ou importe ton étable).',
    primaryLabel: 'Aller à 1 Étable (Captures G1)',
    targetWorkspace: 'elevage',
    targetTab: 'stable',
    targetStableSubTab: 'captures',
    guideLabel: 'Revoir Ch. 01',
    guideChapter: 1,
  },
  {
    shortTitle: 'Monter Féconde',
    title: 'Monter en enclos jusqu’à Féconde',
    inGame:
      'Place tes Non fécondes en enclos et remplis Endurance, Maturité et Amour à 20 000 (2 jauges actives max).',
    inTool: 'Suis tes durées d’enclos dans Enclos & Timers, puis clique ✓ Féconde dans 2 Enclos.',
    primaryLabel: 'Aller à 2 Enclos',
    targetWorkspace: 'elevage',
    targetTab: 'enclosure',
    secondaryWorkspaceLabel: 'Enclos & Timers',
    guideLabel: 'Simulateur Ch. 02',
    guideChapter: 2,
  },
  {
    shortTitle: '1er accouplement',
    title: 'Faire ton 1er accouplement',
    inGame: 'Accouple la paire recommandée en tête de liste (les deux parents deviennent Stériles).',
    inTool: 'Clique le résultat obtenu (♂, ♀ ou Échec) dans 3 Accoupler.',
    primaryLabel: 'Aller à 3 Accoupler',
    targetWorkspace: 'elevage',
    targetTab: 'mating',
    guideLabel: 'Règles Ch. 03',
    guideChapter: 3,
  },
  {
    shortTitle: 'Extraire & Cloner',
    title: 'Extraire les inutiles & cloner 2 → 1',
    inGame:
      'Extrais d’abord les montures terminées en carburants, puis clone les paires stériles restantes (2 → 1).',
    inTool: 'Valide tes extractions et clonages dans 4 Cloner.',
    primaryLabel: 'Aller à 4 Cloner',
    targetWorkspace: 'elevage',
    targetTab: 'cloning',
    guideLabel: 'Labo clonage Ch. 03',
    guideChapter: 3,
  },
  {
    shortTitle: 'Boucle prête',
    title: 'Boucle d’élevage prête !',
    inGame: '',
    inTool: '',
    primaryLabel: 'Terminer la checklist',
    targetWorkspace: 'elevage',
    guideLabel: 'Revoir le guide',
    guideChapter: 1,
  },
];

export const BeginnerCompanionBar: React.FC<BeginnerCompanionBarProps> = ({
  workspaceMode,
  onChangeWorkspaceMode,
}) => {
  const {
    state,
    stableSubTab,
    setActiveTab,
    openStableCaptures,
    openGuideFromChecklist,
    setBeginnerStep,
    setBeginnerCollapsed,
    completeBeginnerGuide,
    dismissBeginnerGuide,
    triggerCelebration,
    notifyToast,
  } = useBreedingStore();

  const currentStep = Math.min(4, Math.max(0, state.onboarding.beginnerStep));
  const isCollapsed = state.onboarding.beginnerCollapsed === true;
  const stepDef = COMPANION_STEPS[currentStep];

  const [justValidatedStep, setJustValidatedStep] = useState<number | null>(null);
  const stepPillRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const species = state.activeSpecies;
  const stock = state.stocks[species];
  const achievements = state.achievements[species];
  const stats = state.stats[species];

  const stepCompletion = useMemo<[boolean, boolean, boolean, boolean, boolean]>(() => {
    let totalM = 0;
    let totalF = 0;
    let fecondM = 0;
    let fecondF = 0;
    let totalSterile = 0;

    for (const counts of Object.values(stock ?? {})) {
      totalM += counts.fecond.M + counts.fertile.M + counts.sterile.M;
      totalF += counts.fecond.F + counts.fertile.F + counts.sterile.F;
      fecondM += counts.fecond.M;
      fecondF += counts.fecond.F;
      totalSterile += counts.sterile.M + counts.sterile.F;
    }

    const hasBirthAchievement = Object.values(achievements?.births ?? {}).some(Boolean);

    return [
      totalM >= 1 && totalF >= 1,
      fecondM >= 1 && fecondF >= 1,
      totalSterile >= 1 || hasBirthAchievement || (stats?.totalMatings ?? 0) > 0,
      (stats?.totalClones ?? 0) > 0 || (stats?.totalExtractedMounts ?? 0) > 0,
      false,
    ];
  }, [stock, achievements, stats]);

  const prevStepDoneRef = useRef<boolean>(stepCompletion[currentStep] ?? false);
  const prevStepIndexRef = useRef<number>(currentStep);
  const autoAdvancedRef = useRef<Set<number>>(new Set());

  const celebrateStepValidated = (validatedStepIndex: number) => {
    const pillEl = stepPillRefs.current[validatedStepIndex];
    const rect = pillEl?.getBoundingClientRect();
    const anchor =
      rect && (rect.width > 0 || rect.height > 0)
        ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
        : undefined;
    const isLoopComplete = validatedStepIndex >= 3;
    triggerCelebration({
      kind: isLoopComplete ? 'achievement' : 'mount',
      species,
      unlockedNodeIds: [],
      completedGenerations: [],
      completedSpecies: false,
      title: isLoopComplete
        ? 'Boucle d’élevage prête !'
        : `Étape ${validatedStepIndex + 1} validée`,
      subtitle: isLoopComplete
        ? 'Étapes 1 à 4 terminées'
        : COMPANION_STEPS[validatedStepIndex]?.shortTitle,
      accentColors: isLoopComplete ? ['#f5b82e', '#34d399'] : ['#34d399', '#f5b82e'],
      anchor,
      hideBanner: true,
    });
    if (isLoopComplete) {
      notifyToast('Boucle d’élevage prête ! Étapes 1 à 4 terminées.', 'success', false);
    }
  };

  useEffect(() => {
    const isSameStep = prevStepIndexRef.current === currentStep;
    const isDoneNow = Boolean(stepCompletion[currentStep]);
    const wasDoneBefore = prevStepDoneRef.current;

    if (
      isSameStep &&
      !wasDoneBefore &&
      isDoneNow &&
      currentStep < 4 &&
      !autoAdvancedRef.current.has(currentStep)
    ) {
      autoAdvancedRef.current.add(currentStep);
      celebrateStepValidated(currentStep);
      setBeginnerStep(currentStep + 1);
      setJustValidatedStep(currentStep + 1);
    }

    prevStepIndexRef.current = currentStep;
    prevStepDoneRef.current = isDoneNow;
  }, [currentStep, stepCompletion, setBeginnerStep]);

  useEffect(() => {
    if (justValidatedStep === null) return;
    const timer = window.setTimeout(() => setJustValidatedStep(null), 3500);
    return () => window.clearTimeout(timer);
  }, [justValidatedStep]);

  const navigateToTarget = (
    workspace: WorkspaceMode,
    tab?: ActiveTab,
    subTab?: StableSubTab
  ) => {
    if (workspaceMode !== workspace) {
      onChangeWorkspaceMode(workspace);
    }
    if (workspace === 'elevage') {
      if (tab === 'stable' && subTab === 'captures') {
        openStableCaptures();
      } else if (tab && state.activeTab !== tab) {
        setActiveTab(tab);
      }
    }
  };

  const openGuideChapter = (chapter: GuideChapterNumber) => {
    const returnTarget = {
      workspace: workspaceMode,
      tab: state.activeTab,
      stableSubTab: state.activeTab === 'stable' ? stableSubTab : undefined,
      stepNumber: currentStep + 1,
    };
    if (workspaceMode !== 'elevage') {
      onChangeWorkspaceMode('elevage');
    }
    openGuideFromChecklist(chapter, returnTarget);
  };

  if (isCollapsed) {
    return (
      <section
        aria-label="Checklist débutant (réduite)"
        className="mb-3 flex min-h-[36px] flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#13151a] px-3.5 py-1.5 text-xs"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="font-semibold text-[#f4f4f5]">Checklist débutant</span>
          <span className="text-zinc-500">·</span>
          <span className="font-mono text-[0.75rem] font-bold text-[#a1a1aa] tabular-nums">
            Étape {currentStep + 1}/5
          </span>
          <span className="hidden truncate text-[#a1a1aa] sm:inline">
            · {stepDef.shortTitle}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setBeginnerCollapsed(false)}
            className="inline-flex items-center rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1 text-[0.75rem] font-semibold text-[#f4f4f5] transition hover:border-white/[0.28] hover:bg-[#27272a]"
          >
            <span>Ouvrir</span>
          </button>
          <button
            type="button"
            onClick={dismissBeginnerGuide}
            aria-label="Quitter la checklist débutant"
            title="Quitter la checklist"
            className="rounded-md border border-white/10 bg-[#1a1d24] p-1 text-zinc-400 transition hover:border-white/[0.28] hover:bg-[#27272a] hover:text-[#f4f4f5]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>
    );
  }

  const isCurrentStepDone = stepCompletion[currentStep];
  const completedStepsCount =
    currentStep === 4
      ? 4
      : Math.max(
          currentStep,
          stepCompletion.slice(0, 4).filter(Boolean).length
        );
  const progressPct = Math.min(100, Math.round((completedStepsCount / 4) * 100));
  const isAlreadyOnPrimaryTarget =
    workspaceMode === stepDef.targetWorkspace &&
    (!stepDef.targetTab || state.activeTab === stepDef.targetTab) &&
    (!stepDef.targetStableSubTab || stableSubTab === stepDef.targetStableSubTab);

  return (
    <section
      aria-label="Checklist débutant pas-à-pas"
      className="mb-4 rounded-xl border border-white/10 bg-[#13151a] px-4 py-3 text-xs"
    >
      {/* Ligne haute : titre + mini-stepper + contrôles */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-[0.6875rem] font-bold text-[#f4f4f5] tabular-nums">
            Étape {currentStep + 1}/5
          </span>
          <h2 className="text-xs sm:text-sm font-bold text-[#f4f4f5]">{stepDef.title}</h2>
          {currentStep === 4 && (
            <span className="animate-step-check inline-flex items-center gap-1 rounded border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[0.6875rem] font-semibold text-emerald-300">
              <Check className="h-3 w-3" aria-hidden="true" />
              Étapes 1 à 4 terminées
            </span>
          )}
          {isCurrentStepDone && currentStep < 4 && (
            <span className="animate-step-check inline-flex items-center gap-1 rounded border border-emerald-400/35 bg-emerald-500/10 px-2 py-0.5 text-[0.6875rem] font-semibold text-emerald-300">
              <Check className="h-3 w-3" aria-hidden="true" />
              Fait
            </span>
          )}
          {justValidatedStep !== null && (
            <span
              role="status"
              className="animate-step-check inline-flex items-center gap-1 rounded border border-emerald-400/35 bg-emerald-500/10 px-2 py-0.5 text-[0.6875rem] font-semibold text-emerald-300"
            >
              <Check className="h-3 w-3" aria-hidden="true" />
              Étape {justValidatedStep} validée
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Mini-stepper 1 · 2 · 3 · 4 · 5 */}
          <nav
            aria-label="Étapes de la checklist"
            className="flex items-center gap-1 rounded-md border border-white/10 bg-[#0c0d10] p-0.5"
          >
            {COMPANION_STEPS.map((s, idx) => {
              const isSelected = idx === currentStep;
              const isFinalCompleted = idx === 4 && currentStep === 4;
              const isDone = stepCompletion[idx] || idx < currentStep || isFinalCompleted;
              const isJustValidatedPill = justValidatedStep === idx + 1;
              return (
                <button
                  key={s.shortTitle}
                  ref={(el) => {
                    stepPillRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={() => setBeginnerStep(idx)}
                  aria-label={`Étape ${idx + 1} : ${s.shortTitle}`}
                  aria-current={isSelected ? 'step' : undefined}
                  title={`Étape ${idx + 1} : ${s.shortTitle}`}
                  className={`inline-flex h-6 min-w-[24px] items-center justify-center rounded px-1.5 font-mono text-[0.6875rem] font-bold tabular-nums transition ${
                    isFinalCompleted
                      ? 'border border-emerald-400/45 bg-emerald-500/15 text-emerald-300'
                      : isSelected
                      ? 'border border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                      : isDone
                      ? 'border border-emerald-400/25 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                      : 'border border-transparent text-[#a1a1aa] hover:bg-[#1a1d24] hover:text-[#f4f4f5]'
                  } ${isJustValidatedPill || isFinalCompleted ? 'animate-step-check' : ''}`}
                >
                  {isFinalCompleted || (isDone && !isSelected) ? (
                    <Check className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    idx + 1
                  )}
                </button>
              );
            })}
          </nav>

          {currentStep < 4 && (
            <button
              type="button"
              onClick={() => setBeginnerStep(currentStep + 1)}
              className="inline-flex items-center rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1 text-[0.75rem] font-semibold text-[#a1a1aa] transition hover:border-white/[0.28] hover:bg-[#27272a] hover:text-[#f4f4f5]"
            >
              <span>Passer</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setBeginnerCollapsed(true)}
            aria-label="Réduire la checklist"
            className="inline-flex items-center rounded-md border border-white/10 bg-[#1a1d24] px-2.5 py-1 text-[0.75rem] font-semibold text-zinc-300 transition hover:border-white/[0.28] hover:bg-[#27272a] hover:text-[#f4f4f5]"
          >
            <span>Réduire</span>
          </button>

          <button
            type="button"
            onClick={dismissBeginnerGuide}
            aria-label="Quitter la checklist débutant"
            title="Quitter la checklist"
            className="rounded-md border border-white/10 bg-[#1a1d24] p-1 text-zinc-400 transition hover:border-white/[0.28] hover:bg-[#27272a] hover:text-[#f4f4f5]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Barre de progression sobre */}
      <div
        className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/[0.06]"
        role="progressbar"
        aria-valuenow={progressPct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Progression de la première boucle"
      >
        <div
          className="h-full rounded-full bg-emerald-400/80 transition-[width] duration-300 ease-out"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Corps compact avec transition fluide entre étapes */}
      <div key={currentStep} className="animate-panel-enter">
        {currentStep === 4 ? (
          <div className="mt-2.5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs leading-relaxed text-zinc-200">
              Félicitations, ta boucle d&apos;élevage tourne ! Enchaîne chaque cycle{' '}
              <span className="font-semibold text-[#f4f4f5]">
                Enclos → Accoupler → Cloner
              </span>{' '}
              jusqu&apos;à la G10.
            </p>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={completeBeginnerGuide}
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400/45 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-semibold text-emerald-200 transition hover:border-emerald-400/65 hover:bg-emerald-500/25"
              >
                <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                <span>Terminer la checklist</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-2.5 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 space-y-1 text-xs leading-snug">
              <p className="text-zinc-300">
                <span className="font-semibold text-[#f4f4f5]">En jeu :</span> {stepDef.inGame}
              </p>
              <p className="text-[#a1a1aa]">
                <span className="font-semibold text-zinc-200">Dans l&apos;outil :</span>{' '}
                {renderWithPhaseTags(stepDef.inTool)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isCurrentStepDone && (
                <button
                  type="button"
                  onClick={() => {
                    celebrateStepValidated(currentStep);
                    setBeginnerStep(currentStep + 1);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Étape suivante</span>
                </button>
              )}

              {stepDef.secondaryWorkspaceLabel &&
                workspaceMode === 'elevage' &&
                state.activeTab === stepDef.targetTab && (
                  <button
                    type="button"
                    onClick={() => navigateToTarget('enclos')}
                    className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1.5 text-xs font-semibold text-[#f4f4f5] transition hover:border-white/[0.28] hover:bg-[#27272a]"
                  >
                    <span>{stepDef.secondaryWorkspaceLabel}</span>
                  </button>
                )}

              {!isAlreadyOnPrimaryTarget && (
                <button
                  type="button"
                  onClick={() =>
                    navigateToTarget(
                      stepDef.targetWorkspace,
                      stepDef.targetTab,
                      stepDef.targetStableSubTab
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-[#f4f4f5] transition hover:border-white/[0.28] hover:bg-[#27272a]"
                >
                  <span className="inline-flex items-center gap-1">
                    {renderWithPhaseTags(stepDef.primaryLabel, 'bare')}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={() => openGuideChapter(stepDef.guideChapter)}
                className="inline-flex items-center px-1.5 py-1 text-[0.75rem] font-medium text-[#a1a1aa] underline decoration-white/20 underline-offset-4 transition hover:text-[#f4f4f5]"
              >
                <span>{stepDef.guideLabel}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
