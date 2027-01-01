import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import {
  ActiveTab,
  GuideChapterNumber,
  StableSubTab,
  useBreedingStore,
} from '../../store/useBreedingStore';
import { WorkspaceMode } from '../layout/UnifiedHeader';
import { useI18n } from '../../i18n';
import { renderWithPhaseTags } from './PhaseTag';

interface BeginnerCompanionBarProps {
  workspaceMode: WorkspaceMode;
  onChangeWorkspaceMode: (mode: WorkspaceMode) => void;
}

interface CompanionStepDef {
  shortTitle: string;
  shortTitleEn: string;
  title: string;
  titleEn: string;
  inGame: string;
  inGameEn: string;
  inTool: string;
  inToolEn: string;
  primaryLabel: string;
  primaryLabelEn: string;
  targetWorkspace: WorkspaceMode;
  targetTab?: ActiveTab;
  targetStableSubTab?: StableSubTab;
  secondaryWorkspaceLabel?: string;
  secondaryWorkspaceLabelEn?: string;
  guideLabel: string;
  guideLabelEn: string;
  guideChapter: GuideChapterNumber;
}

const COMPANION_STEPS: readonly CompanionStepDef[] = [
  {
    shortTitle: 'Capturer G1',
    shortTitleEn: 'Capture G1',
    title: 'Capturer tes premières G1',
    titleEn: 'Capture your first G1s',
    inGame:
      'Équipe un filet, capture 2–4 montures sauvages G1 (copie la commande /travel dans Captures G1 et colle-la dans le chat Dofus).',
    inGameEn:
      'Equip a net and capture 2–4 wild G1 mounts (copy the /travel command in G1 Captures and paste it in Dofus chat).',
    inTool: 'Clique +1 Enclos dans 1 Étable → Captures G1 (ou importe ton étable).',
    inToolEn: 'Click +1 Paddock in 1 Stable → G1 Captures (or import your stable).',
    primaryLabel: 'Aller à 1 Étable (Captures G1)',
    primaryLabelEn: 'Go to 1 Stable (G1 Captures)',
    targetWorkspace: 'elevage',
    targetTab: 'stable',
    targetStableSubTab: 'captures',
    guideLabel: 'Revoir Ch. 01',
    guideLabelEn: 'Review Ch. 01',
    guideChapter: 1,
  },
  {
    shortTitle: 'Monter Féconde',
    shortTitleEn: 'Train Breedable',
    title: 'Monter en enclos jusqu’à Féconde',
    titleEn: 'Train in paddock until Breedable',
    inGame:
      'Place tes Non fécondes en enclos et remplis Endurance, Maturité et Amour à 20 000 (2 jauges actives max).',
    inGameEn:
      'Place your Fertile mounts in a paddock and fill Stamina, Maturity, and Love to 20,000 (2 active gauges max).',
    inTool: 'Suis tes durées d’enclos dans Enclos & Timers, puis clique ✓ Féconde dans 2 Enclos.',
    inToolEn:
      'Track paddock durations in Paddocks & Timers, then click ✓ Breedable in 2 Paddock.',
    primaryLabel: 'Aller à 2 Enclos',
    primaryLabelEn: 'Go to 2 Paddock',
    targetWorkspace: 'elevage',
    targetTab: 'enclosure',
    secondaryWorkspaceLabel: 'Enclos & Timers',
    secondaryWorkspaceLabelEn: 'Paddocks & Timers',
    guideLabel: 'Simulateur Ch. 02',
    guideLabelEn: 'Simulator Ch. 02',
    guideChapter: 2,
  },
  {
    shortTitle: '1er accouplement',
    shortTitleEn: 'First mating',
    title: 'Faire ton 1er accouplement',
    titleEn: 'Run your first mating',
    inGame: 'Accouple la paire recommandée en tête de liste (les deux parents deviennent Stériles).',
    inGameEn: 'Mate the top recommended pair (both parents become Sterile).',
    inTool: 'Clique le résultat obtenu (♂, ♀ ou Échec) dans 3 Accoupler.',
    inToolEn: 'Click the outcome (♂, ♀, or Fail) in 3 Mate.',
    primaryLabel: 'Aller à 3 Accoupler',
    primaryLabelEn: 'Go to 3 Mate',
    targetWorkspace: 'elevage',
    targetTab: 'mating',
    guideLabel: 'Règles Ch. 03',
    guideLabelEn: 'Rules Ch. 03',
    guideChapter: 3,
  },
  {
    shortTitle: 'Extraire & Cloner',
    shortTitleEn: 'Extract & Clone',
    title: 'Extraire les inutiles & cloner 2 → 1',
    titleEn: 'Extract unneeded & clone 2 → 1',
    inGame:
      'Extrais d’abord les montures terminées en carburants, puis clone les paires stériles restantes (2 → 1).',
    inGameEn:
      'Extract unneeded mounts into fuel first, then clone the remaining sterile pairs (2 → 1).',
    inTool: 'Valide tes extractions et clonages dans 4 Cloner.',
    inToolEn: 'Confirm your extractions and clones in 4 Clone.',
    primaryLabel: 'Aller à 4 Cloner',
    primaryLabelEn: 'Go to 4 Clone',
    targetWorkspace: 'elevage',
    targetTab: 'cloning',
    guideLabel: 'Labo clonage Ch. 03',
    guideLabelEn: 'Cloning lab Ch. 03',
    guideChapter: 3,
  },
  {
    shortTitle: 'Boucle prête',
    shortTitleEn: 'Loop ready',
    title: 'Boucle d’élevage prête !',
    titleEn: 'Breeding loop ready!',
    inGame: '',
    inGameEn: '',
    inTool: '',
    inToolEn: '',
    primaryLabel: 'Terminer la checklist',
    primaryLabelEn: 'Finish checklist',
    targetWorkspace: 'elevage',
    guideLabel: 'Revoir le guide',
    guideLabelEn: 'Review guide',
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
  const { locale } = useI18n();
  const isEn = locale === 'en';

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
        ? isEn
          ? 'Breeding loop ready!'
          : 'Boucle d’élevage prête !'
        : isEn
        ? `Step ${validatedStepIndex + 1} completed`
        : `Étape ${validatedStepIndex + 1} validée`,
      subtitle: isLoopComplete
        ? isEn
          ? 'Steps 1 to 4 completed'
          : 'Étapes 1 à 4 terminées'
        : isEn
        ? COMPANION_STEPS[validatedStepIndex]?.shortTitleEn
        : COMPANION_STEPS[validatedStepIndex]?.shortTitle,
      accentColors: isLoopComplete ? ['#f5b82e', '#34d399'] : ['#34d399', '#f5b82e'],
      anchor,
      hideBanner: true,
    });
    if (isLoopComplete) {
      notifyToast(
        isEn
          ? 'Breeding loop ready! Steps 1 to 4 completed.'
          : 'Boucle d’élevage prête ! Étapes 1 à 4 terminées.',
        'success',
        false
      );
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
        aria-label={isEn ? 'Beginner checklist (collapsed)' : 'Checklist débutant (réduite)'}
        className="mb-3 flex min-h-[36px] flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/20 bg-amber-500/[0.04] px-3.5 py-1.5 text-xs"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="font-semibold text-[#f4f4f5]">
            {isEn ? 'Beginner checklist' : 'Checklist débutant'}
          </span>
          <span className="text-zinc-500">·</span>
          <span className="font-mono text-[0.75rem] font-bold text-[#a1a1aa] tabular-nums">
            {isEn ? `Step ${currentStep + 1}/5` : `Étape ${currentStep + 1}/5`}
          </span>
          <span className="hidden truncate text-[#a1a1aa] sm:inline">
            · {isEn ? stepDef.shortTitleEn : stepDef.shortTitle}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setBeginnerCollapsed(false)}
            className="inline-flex items-center rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1 text-[0.75rem] font-semibold text-[#f4f4f5] transition hover:border-white/[0.28] hover:bg-[#27272a]"
          >
            <span>{isEn ? 'Open' : 'Ouvrir'}</span>
          </button>
          <button
            type="button"
            onClick={dismissBeginnerGuide}
            aria-label={isEn ? 'Exit beginner checklist' : 'Quitter la checklist débutant'}
            title={isEn ? 'Exit checklist' : 'Quitter la checklist'}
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
      aria-label={isEn ? 'Step-by-step beginner checklist' : 'Checklist débutant pas-à-pas'}
      className="mb-4 rounded-xl border border-amber-400/20 bg-amber-500/[0.04] px-4 py-3 text-xs"
    >
      {/* Ligne haute : titre + mini-stepper + contrôles */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-400/10 pb-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-[0.6875rem] font-bold text-[#f4f4f5] tabular-nums">
            {isEn ? `Step ${currentStep + 1}/5` : `Étape ${currentStep + 1}/5`}
          </span>
          <h2 className="text-xs sm:text-sm font-bold text-[#f4f4f5]">
            {isEn ? stepDef.titleEn : stepDef.title}
          </h2>
          {currentStep === 4 && (
            <span className="animate-step-check inline-flex items-center gap-1 rounded border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[0.6875rem] font-semibold text-emerald-300">
              <Check className="h-3 w-3" aria-hidden="true" />
              {isEn ? 'Steps 1 to 4 completed' : 'Étapes 1 à 4 terminées'}
            </span>
          )}
          {isCurrentStepDone && currentStep < 4 && (
            <span className="animate-step-check inline-flex items-center gap-1 rounded border border-emerald-400/35 bg-emerald-500/10 px-2 py-0.5 text-[0.6875rem] font-semibold text-emerald-300">
              <Check className="h-3 w-3" aria-hidden="true" />
              {isEn ? 'Done' : 'Fait'}
            </span>
          )}
          {justValidatedStep !== null && (
            <span
              role="status"
              className="animate-step-check inline-flex items-center gap-1 rounded border border-emerald-400/35 bg-emerald-500/10 px-2 py-0.5 text-[0.6875rem] font-semibold text-emerald-300"
            >
              <Check className="h-3 w-3" aria-hidden="true" />
              {isEn
                ? `Step ${justValidatedStep} completed`
                : `Étape ${justValidatedStep} validée`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Mini-stepper 1 · 2 · 3 · 4 · 5 */}
          <nav
            aria-label={isEn ? 'Checklist steps' : 'Étapes de la checklist'}
            className="flex items-center gap-1 rounded-md border border-white/10 bg-[#0c0d10] p-0.5"
          >
            {COMPANION_STEPS.map((s, idx) => {
              const isSelected = idx === currentStep;
              const isFinalCompleted = idx === 4 && currentStep === 4;
              const isDone = stepCompletion[idx] || idx < currentStep || isFinalCompleted;
              const isJustValidatedPill = justValidatedStep === idx + 1;
              const label = isEn
                ? `Step ${idx + 1}: ${s.shortTitleEn}`
                : `Étape ${idx + 1} : ${s.shortTitle}`;
              return (
                <button
                  key={s.shortTitle}
                  ref={(el) => {
                    stepPillRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={() => setBeginnerStep(idx)}
                  aria-label={label}
                  aria-current={isSelected ? 'step' : undefined}
                  title={label}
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
              <span>{isEn ? 'Skip' : 'Passer'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setBeginnerCollapsed(true)}
            aria-label={isEn ? 'Collapse checklist' : 'Réduire la checklist'}
            className="inline-flex items-center rounded-md border border-white/10 bg-[#1a1d24] px-2.5 py-1 text-[0.75rem] font-semibold text-zinc-300 transition hover:border-white/[0.28] hover:bg-[#27272a] hover:text-[#f4f4f5]"
          >
            <span>{isEn ? 'Collapse' : 'Réduire'}</span>
          </button>

          <button
            type="button"
            onClick={dismissBeginnerGuide}
            aria-label={isEn ? 'Exit beginner checklist' : 'Quitter la checklist débutant'}
            title={isEn ? 'Exit checklist' : 'Quitter la checklist'}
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
        aria-label={isEn ? 'First loop progress' : 'Progression de la première boucle'}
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
              {isEn ? (
                <>
                  Congratulations, your breeding loop is running! Repeat each cycle{' '}
                  <span className="font-semibold text-[#f4f4f5]">Paddock → Mate → Clone</span> all
                  the way to G10.
                </>
              ) : (
                <>
                  Félicitations, ta boucle d&apos;élevage tourne ! Enchaîne chaque cycle{' '}
                  <span className="font-semibold text-[#f4f4f5]">
                    Enclos → Accoupler → Cloner
                  </span>{' '}
                  jusqu&apos;à la G10.
                </>
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={completeBeginnerGuide}
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400/45 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-semibold text-emerald-200 transition hover:border-emerald-400/65 hover:bg-emerald-500/25"
              >
                <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                <span>{isEn ? 'Finish checklist' : 'Terminer la checklist'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-2.5 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 space-y-1 text-xs leading-snug">
              <p className="text-zinc-300">
                <span className="font-semibold text-[#f4f4f5]">
                  {isEn ? 'In game:' : 'En jeu :'}
                </span>{' '}
                {isEn ? stepDef.inGameEn : stepDef.inGame}
              </p>
              <p className="text-[#a1a1aa]">
                <span className="font-semibold text-zinc-200">
                  {isEn ? 'In the tool:' : "Dans l'outil :"}
                </span>{' '}
                {renderWithPhaseTags(isEn ? stepDef.inToolEn : stepDef.inTool)}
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
                  <span>{isEn ? 'Next step' : 'Étape suivante'}</span>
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
                    <span>
                      {isEn
                        ? stepDef.secondaryWorkspaceLabelEn
                        : stepDef.secondaryWorkspaceLabel}
                    </span>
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
                    {renderWithPhaseTags(
                      isEn ? stepDef.primaryLabelEn : stepDef.primaryLabel,
                      'bare'
                    )}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={() => openGuideChapter(stepDef.guideChapter)}
                className="inline-flex items-center px-1.5 py-1 text-[0.75rem] font-medium text-[#a1a1aa] underline decoration-white/20 underline-offset-4 transition hover:text-[#f4f4f5]"
              >
                <span>{isEn ? stepDef.guideLabelEn : stepDef.guideLabel}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
