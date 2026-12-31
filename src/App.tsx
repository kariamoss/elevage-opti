import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, Undo2, X, Bell, RotateCcw, Play } from 'lucide-react';
import { UnifiedHeader, WorkspaceMode } from './components/layout/UnifiedHeader';
import { SettingsModal } from './components/common/SettingsModal';
import { GenetonBanner } from './components/common/GenetonBanner';
import { ConfirmActionButton } from './components/common/ConfirmActionButton';
import { ConfettiOverlay } from './components/common/ConfettiOverlay';
import { BeginnerCompanionBar } from './components/common/BeginnerCompanionBar';
import {
  TUTORIAL_STEPS,
  TutorialOverlay,
  TutorialPhase,
  TutorialSessionSource,
} from './components/common/TutorialOverlay';
import { StablePhase } from './components/phases/StablePhase';
import { MatingPhase } from './components/phases/MatingPhase';
import { GenetonMatingView } from './components/phases/GenetonMatingView';
import { CloningPhase } from './components/phases/CloningPhase';
import { GenetonCloningView } from './components/phases/GenetonCloningView';
import { EnclosurePhase } from './components/phases/EnclosurePhase';
import { AchievementsView } from './components/achievements/AchievementsView';
import { LineageExplorer } from './components/tree/LineageExplorer';
import { GuideView } from './components/guide/GuideView';
import { EnclosTimersView } from './components/enclos/EnclosTimersView';
import {
  ActiveTab,
  BreedingProvider,
  StableSubTab,
  useBreedingStore,
} from './store/useBreedingStore';
import { SpeciesId } from './types/breeding';
import { useI18n } from './i18n';
import {
  EnclosTimersProvider,
  useEnclosTimers,
} from './store/useEnclosTimersStore';

const WORKSPACE_MODE_KEY = 'dofus_elevage_workspace_mode';

function loadWorkspaceMode(): WorkspaceMode {
  try {
    const raw = window.localStorage.getItem(WORKSPACE_MODE_KEY);
    if (raw === 'enclos' || raw === 'elevage') return raw;
  } catch {
    // ignore
  }
  return 'elevage';
}

const MainShell: React.FC<{
  workspaceMode: WorkspaceMode;
  onChangeWorkspaceMode: (mode: WorkspaceMode) => void;
}> = ({ workspaceMode, onChangeWorkspaceMode }) => {
  const {
    state,
    toast,
    dismissToast,
    undo,
    celebrationEvent,
    dismissCelebration,
    initialFirstVisitTutorial,
    hasDemoBackup,
    tourLaunchNonce,
    guideLaunchNonce,
    demoFreeLaunchNonce,
    setActiveSpecies,
    setActiveTab,
    stableSubTab,
    setStableSubTab,
    startToolTour,
    startBeginnerGuide,
    exploreDemoFree,
    dismissOnboarding,
    completeToolTour,
    exitDemoMode,
    restoreDemoBackup,
  } = useBreedingStore();
  const enclos = useEnclosTimers();
  const { t } = useI18n();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tutorialPhase, setTutorialPhase] = useState<TutorialPhase>(() =>
    initialFirstVisitTutorial ? 'tour' : 'closed'
  );
  const [tutorialStep, setTutorialStep] = useState(0);
  const prevTourNonceRef = useRef(tourLaunchNonce);
  const prevGuideNonceRef = useRef(guideLaunchNonce);
  const prevDemoNonceRef = useRef(demoFreeLaunchNonce);

  useEffect(() => {
    if (tourLaunchNonce !== prevTourNonceRef.current) {
      prevTourNonceRef.current = tourLaunchNonce;
      setSettingsOpen(false);
      onChangeWorkspaceMode('elevage');
      setTutorialStep(0);
      setTutorialPhase('tour');
    }
  }, [tourLaunchNonce, onChangeWorkspaceMode]);

  useEffect(() => {
    if (guideLaunchNonce !== prevGuideNonceRef.current) {
      prevGuideNonceRef.current = guideLaunchNonce;
      setSettingsOpen(false);
      onChangeWorkspaceMode('elevage');
      setTutorialPhase('closed');
    }
  }, [guideLaunchNonce, onChangeWorkspaceMode]);

  useEffect(() => {
    if (demoFreeLaunchNonce !== prevDemoNonceRef.current) {
      prevDemoNonceRef.current = demoFreeLaunchNonce;
      setSettingsOpen(false);
      onChangeWorkspaceMode('elevage');
      setTutorialPhase('closed');
    }
  }, [demoFreeLaunchNonce, onChangeWorkspaceMode]);

  const tutorialSource: TutorialSessionSource = hasDemoBackup
    ? 'replay_with_backup'
    : initialFirstVisitTutorial
    ? 'first_visit'
    : 'replay_empty';

  const handleStartTutorial = useCallback(() => {
    setSettingsOpen(false);
    startToolTour();
  }, [startToolTour]);

  const handleSyncTutorialRoute = useCallback(
    (workspace: WorkspaceMode, tab: ActiveTab, nextStableSubTab?: StableSubTab) => {
      if (workspaceMode !== workspace) {
        onChangeWorkspaceMode(workspace);
      }
      if (state.activeTab !== tab) {
        setActiveTab(tab);
      }
      if (tab === 'stable' && nextStableSubTab && stableSubTab !== nextStableSubTab) {
        setStableSubTab(nextStableSubTab);
      }
    },
    [
      workspaceMode,
      onChangeWorkspaceMode,
      state.activeTab,
      setActiveTab,
      stableSubTab,
      setStableSubTab,
    ]
  );

  const handleTutorialStepChange = useCallback(
    (nextIndex: number) => {
      if (nextIndex >= 1 && state.activeSpecies !== 'muldo') {
        setActiveSpecies('muldo');
      }
      setTutorialStep(nextIndex);
    },
    [state.activeSpecies, setActiveSpecies]
  );

  const handleTutorialStartChecklist = useCallback(
    (initialSpecies: SpeciesId = 'dragodinde') => {
      completeToolTour('start_checklist', initialSpecies);
      onChangeWorkspaceMode('elevage');
      setTutorialPhase('closed');
    },
    [completeToolTour, onChangeWorkspaceMode]
  );

  const handleTutorialReset = useCallback(
    (initialSpecies: SpeciesId = 'dragodinde') => {
      completeToolTour('reset', initialSpecies);
      onChangeWorkspaceMode('elevage');
      setTutorialPhase('closed');
    },
    [completeToolTour, onChangeWorkspaceMode]
  );

  const handleTutorialKeepDemo = useCallback(() => {
    completeToolTour('keep_demo');
    setTutorialPhase('closed');
  }, [completeToolTour]);

  const handleTutorialRestoreBackup = useCallback(() => {
    completeToolTour('restore_backup');
    setTutorialPhase('closed');
  }, [completeToolTour]);

  const activeToast =
    workspaceMode === 'enclos'
      ? enclos.toast
        ? {
            id: enclos.toast.id,
            text: enclos.toast.text,
            tone: enclos.toast.tone,
            canUndo: enclos.toast.canUndo,
            onUndo: enclos.undo,
            onDismiss: enclos.dismissToast,
          }
        : null
      : toast
      ? {
          id: toast.id,
          text: toast.text,
          tone: toast.tone,
          canUndo: toast.canUndo,
          onUndo: undo,
          onDismiss: dismissToast,
        }
      : null;

  const isBeginnerChecklistActive =
    state.onboarding.mode === 'beginner_guide' &&
    state.onboarding.status === 'in_progress' &&
    !state.onboarding.guideProgress?.active &&
    !state.isDemo &&
    tutorialPhase === 'closed';

  const isGenetonMode =
    (state.settings[state.activeSpecies].plannerMode ?? 'achievements') === 'geneton';
  const isPhaseTab =
    state.activeTab === 'stable' ||
    state.activeTab === 'enclosure' ||
    state.activeTab === 'mating' ||
    state.activeTab === 'cloning';

  return (
    <div className="min-h-screen flex flex-col bg-[#0c0d10] text-zinc-100">
      <UnifiedHeader
        workspaceMode={workspaceMode}
        onChangeWorkspaceMode={onChangeWorkspaceMode}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main
        className={`mx-auto w-full max-w-[2080px] flex-1 px-3 sm:px-6 lg:px-8 py-4 sm:py-5 ${
          tutorialPhase === 'tour' ? 'pb-56' : ''
        }`}
      >
        {isBeginnerChecklistActive &&
          !(workspaceMode === 'elevage' && state.activeTab === 'guide') && (
            <BeginnerCompanionBar
              workspaceMode={workspaceMode}
              onChangeWorkspaceMode={onChangeWorkspaceMode}
            />
          )}

        {state.isDemo &&
          tutorialPhase === 'closed' &&
          state.onboarding.status !== 'pending' && (
            <div
              role="region"
              aria-label={t('app.demo.regionAria')}
              className="mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-white/10 bg-[#13151a] px-4 py-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center gap-2 text-zinc-300">
                <span className="rounded border border-white/15 bg-[#1a1d24] px-2 py-0.5 font-mono text-[0.6875rem] font-bold text-[#f4f4f5]">
                  {t('app.demo.badge')}
                </span>
                <span>{t('app.demo.description')}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {hasDemoBackup && (
                  <button
                    type="button"
                    onClick={restoreDemoBackup}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1 font-semibold text-[#f4f4f5] transition hover:border-white/[0.28] hover:bg-[#27272a]"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-zinc-400" />
                    <span>{t('app.demo.restoreBackup')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleStartTutorial}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1 font-semibold text-[#f4f4f5] transition hover:border-white/[0.28] hover:bg-[#27272a]"
                >
                  <Play className="h-3.5 w-3.5 text-zinc-400" />
                  <span>{t('app.demo.startTour')}</span>
                </button>
                {hasDemoBackup ? (
                  <ConfirmActionButton
                    label={
                      <span className="inline-flex items-center gap-1.5">
                        <RotateCcw className="h-3.5 w-3.5 text-zinc-400" />
                        <span>{t('app.demo.exitEmpty')}</span>
                      </span>
                    }
                    confirmLabel={t('app.demo.exitConfirm')}
                    tone="danger"
                    title={t('app.demo.exitTitle')}
                    onConfirm={() => exitDemoMode('dragodinde')}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1 font-semibold text-[#f4f4f5] transition hover:border-rose-400/50 hover:bg-rose-500/15 hover:text-rose-200"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => exitDemoMode('dragodinde')}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1 font-semibold text-[#f4f4f5] transition hover:border-white/[0.28] hover:bg-[#27272a]"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-zinc-400" />
                    <span>{t('app.demo.exitEmpty')}</span>
                  </button>
                )}
              </div>
            </div>
          )}

        {workspaceMode === 'enclos' ? (
          <EnclosTimersView />
        ) : (
          <>
            {isGenetonMode && isPhaseTab && <GenetonBanner />}
            {state.activeTab === 'stable' && (
              <StablePhase
                onReplayTutorial={handleStartTutorial}
                suppressImportGlow={
                  tutorialPhase !== 'closed' ||
                  state.onboarding.status === 'pending' ||
                  isBeginnerChecklistActive ||
                  Boolean(state.onboarding.guideProgress?.active)
                }
                suppressQuickStart={isBeginnerChecklistActive}
                glowCapturesInTour={
                  tutorialPhase === 'tour' &&
                  TUTORIAL_STEPS[tutorialStep]?.id === 'stable-captures'
                }
              />
            )}
            {state.activeTab === 'mating' &&
              (isGenetonMode ? <GenetonMatingView /> : <MatingPhase />)}
            {state.activeTab === 'cloning' &&
              (isGenetonMode ? <GenetonCloningView /> : <CloningPhase />)}
            {state.activeTab === 'enclosure' && (
              <EnclosurePhase
                onOpenEnclosTimers={() => onChangeWorkspaceMode('enclos')}
              />
            )}
            {state.activeTab === 'achievements' && <AchievementsView />}
            {state.activeTab === 'tree' && <LineageExplorer />}
            {state.activeTab === 'guide' && (
              <GuideView
                onReturnToChecklist={(target) => {
                  if (workspaceMode !== target.workspace) {
                    onChangeWorkspaceMode(target.workspace);
                  }
                  if (target.workspace === 'elevage') {
                    if (target.tab === 'stable' && target.stableSubTab) {
                      setStableSubTab(target.stableSubTab);
                    }
                    setActiveTab(target.tab);
                  }
                }}
              />
            )}
          </>
        )}
      </main>

      <footer className="mt-auto border-t border-white/[0.06] px-4 py-2.5 text-[11px] text-zinc-500">
        <div className="mx-auto flex max-w-[2080px] flex-col items-center justify-between gap-1.5 text-center sm:flex-row sm:text-left">
          <p>{t('app.footer.disclaimer')}</p>
          <div className="flex shrink-0 flex-wrap items-center justify-center gap-3">
            <a
              href="https://github.com/kariamoss/elevage-opti"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t('app.footer.githubAria')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-zinc-400 transition-colors hover:text-zinc-200"
            >
              <svg
                viewBox="0 0 16 16"
                width="14"
                height="14"
                fill="currentColor"
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0"
              >
                <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
              </svg>
              <span>{t('app.footer.github')}</span>
            </a>
            <span aria-hidden="true" className="text-white/15">
              ·
            </span>
            <a
              href="https://github.com/kariamoss/elevage-opti/issues"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t('app.footer.issuesAria')}
              className="inline-flex items-center gap-1 whitespace-nowrap text-zinc-400 transition-colors hover:text-zinc-200"
            >
              <span>{t('app.footer.issues')}</span>
              <span aria-hidden="true" className="text-[10px] opacity-80">
                ↗
              </span>
            </a>
          </div>
        </div>
      </footer>

      {/* Non-blocking Alarm Completion Alert (works across both Élevage & Enclos modes) */}
      {enclos.alarmBanner && (
        <div
          role="alert"
          aria-live="assertive"
          className="animate-toast-in fixed top-16 right-4 z-50 w-[calc(100%-2rem)] max-w-sm rounded-lg border-2 border-amber-400 bg-[#19140c] p-3.5 shadow-2xl space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
              <Bell className="h-4 w-4 shrink-0" />
              <span>{enclos.alarmBanner.title}</span>
            </div>
            <button
              type="button"
              onClick={enclos.dismissAlarmBanner}
              aria-label={t('app.alarm.closeAria')}
              className="rounded border border-white/10 bg-[#1a1d24] p-1 text-zinc-300 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="text-xs text-zinc-200 leading-relaxed">
            {enclos.alarmBanner.message}
          </p>
          <div className="flex items-center justify-end gap-2 pt-1">
            {workspaceMode !== 'enclos' && (
              <button
                type="button"
                onClick={() => onChangeWorkspaceMode('enclos')}
                className="rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:text-white"
              >
                {t('app.alarm.viewEnclos')}
              </button>
            )}
            <button
              type="button"
              onClick={enclos.dismissAlarmBanner}
              className="rounded-md bg-amber-400 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-300"
            >
              {t('app.alarm.acknowledge')}
            </button>
          </div>
        </div>
      )}

      {/* Non-blocking Action Feedback & Ctrl+Z Toast */}
      {activeToast && (
        <div
          key={activeToast.id}
          role="status"
          aria-live="polite"
          className={`animate-toast-in fixed bottom-4 left-3 right-3 sm:left-auto sm:right-4 z-50 flex max-w-[calc(100vw-1.5rem)] sm:max-w-md items-center gap-2 sm:gap-3 rounded-lg border px-3.5 py-2.5 text-xs shadow-2xl ${
            activeToast.tone === 'error'
              ? 'border-rose-500/50 bg-[#1f1216] text-rose-100'
              : activeToast.tone === 'success'
              ? 'border-emerald-500/40 bg-[#111a16] text-emerald-100'
              : 'border-white/15 bg-[#1a1d24] text-zinc-100'
          }`}
        >
          <div className="flex min-w-0 flex-1 flex-wrap sm:flex-nowrap items-center gap-2">
            {activeToast.tone === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            ) : activeToast.tone === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <Info className="h-4 w-4 shrink-0 text-amber-400" />
            )}

            <span className="min-w-0 flex-1 font-medium">{activeToast.text}</span>

            {activeToast.canUndo && (
              <button
                type="button"
                onClick={activeToast.onUndo}
                className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 font-mono text-[0.7rem] font-bold text-amber-200 transition hover:bg-amber-400/25"
              >
                <Undo2 className="h-3 w-3" />
                {t('common.undoShortcut')}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={activeToast.onDismiss}
            aria-label={t('app.toast.dismissAria')}
            className="shrink-0 rounded p-0.5 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <SettingsModal
        open={settingsOpen}
        initialTab={workspaceMode}
        onClose={() => setSettingsOpen(false)}
      />
      <ConfettiOverlay
        celebration={celebrationEvent}
        onDismiss={dismissCelebration}
      />
      <TutorialOverlay
        phase={tutorialPhase}
        stepIndex={tutorialStep}
        sessionSource={tutorialSource}
        onboardingStatus={state.onboarding.status}
        workspaceMode={workspaceMode}
        activeTab={state.activeTab}
        stableSubTab={stableSubTab}
        onSyncRoute={handleSyncTutorialRoute}
        onStepChange={handleTutorialStepChange}
        onSkipToChoice={() => setTutorialPhase('choice')}
        onRestartTour={startToolTour}
        onStartToolTour={startToolTour}
        onStartBeginnerGuide={startBeginnerGuide}
        onExploreDemoFree={exploreDemoFree}
        onDismissOnboarding={dismissOnboarding}
        onChooseStartChecklist={handleTutorialStartChecklist}
        onChooseReset={handleTutorialReset}
        onChooseKeepDemo={handleTutorialKeepDemo}
        onChooseRestoreBackup={handleTutorialRestoreBackup}
      />
    </div>
  );
};

export const App: React.FC = () => {
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(() =>
    loadWorkspaceMode()
  );

  const handleChangeWorkspaceMode = (mode: WorkspaceMode) => {
    setWorkspaceMode(mode);
    try {
      window.localStorage.setItem(WORKSPACE_MODE_KEY, mode);
    } catch {
      // ignore
    }
  };

  return (
    <BreedingProvider isWorkspaceActive={workspaceMode === 'elevage'}>
      <EnclosTimersProvider isWorkspaceActive={workspaceMode === 'enclos'}>
        <MainShell
          workspaceMode={workspaceMode}
          onChangeWorkspaceMode={handleChangeWorkspaceMode}
        />
      </EnclosTimersProvider>
    </BreedingProvider>
  );
};

export default App;
