import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  MousePointerClick,
  Play,
  RotateCcw,
  Sparkles,
  Warehouse,
  X,
} from 'lucide-react';
import { ActiveTab, OnboardingStatus, StableSubTab } from '../../store/useBreedingStore';
import { WorkspaceMode } from '../layout/UnifiedHeader';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { SPECIES_LIST, SPECIES_REGISTRY } from '../../data';
import { SpeciesId } from '../../types/breeding';

export type TutorialPhase = 'closed' | 'tour' | 'choice';
export type TutorialSessionSource = 'first_visit' | 'replay_empty' | 'replay_with_backup';

interface TutorialStepDef {
  id: string;
  title: string;
  body: string;
  optimizationNote?: string;
  actionHint?: string;
  targetSelector: string;
  mobileTargetSelector?: string;
  requiredWorkspace: WorkspaceMode;
  requiredTab: ActiveTab;
  requiredStableSubTab?: StableSubTab;
  advanceOnClickTarget?: boolean;
}

export const TUTORIAL_STEPS: readonly TutorialStepDef[] = [
  {
    id: 'species',
    title: 'Bienvenue sur Élevage.opti',
    body: 'Un élevage Muldo fictif est chargé pour la visite. En haut, bascule entre Dragodindes, Muldos et Volkornes : chaque espèce garde son inventaire, ses succès G1–G10 et son objectif.',
    targetSelector: '[data-tutorial="species-switcher"]',
    requiredWorkspace: 'elevage',
    requiredTab: 'stable',
    requiredStableSubTab: 'fecond',
  },
  {
    id: 'stable-inventory',
    title: '1. Étable — Statuts & ajout des montures',
    body: 'Ces sous-onglets reprennent les statuts de ton étable en jeu : Fécondes (prêtes), Non fécondes (enclos) et Stériles (à trier). Ajuste ensuite tes montures ♂ et ♀ sur chaque carte avec − / + ou en tapant le nombre.',
    targetSelector: '[data-tutorial="stable-inventory-section"]',
    mobileTargetSelector: '[data-tutorial="stable-status-tabs"], [data-tutorial="stable-first-card"]',
    requiredWorkspace: 'elevage',
    requiredTab: 'stable',
    requiredStableSubTab: 'fecond',
  },
  {
    id: 'stable-import',
    title: '1. Étable — Importer via screenshot',
    body: 'Pour éviter de tout saisir à la main, « Importer » donne un prompt à copier : envoie-le avec des screenshots de ton étable à une IA (ChatGPT, Gemini…), puis colle sa réponse ici pour charger toutes tes montures d’un coup.',
    targetSelector: '[data-tutorial="stable-import-btn"]',
    requiredWorkspace: 'elevage',
    requiredTab: 'stable',
    requiredStableSubTab: 'fecond',
  },
  {
    id: 'stable-captures',
    title: '1. Étable — Captures G1 conseillées',
    body: 'Le 1er sous-onglet « Captures G1 » liste les montures sauvages G1 qui te manquent selon ton stock. Les badges « Urgent », « Relais G2+ » et « À terme » t’indiquent lesquelles capturer en priorité.',
    targetSelector: '[data-tutorial="stable-captures-tab"], [data-tutorial="stable-captures-first"]',
    mobileTargetSelector: '[data-tutorial="stable-captures-tab"], [data-tutorial="stable-captures-first"]',
    requiredWorkspace: 'elevage',
    requiredTab: 'stable',
    requiredStableSubTab: 'captures',
  },
  {
    id: 'stable-plan',
    title: '1. Étable — Lancer la suite du cycle',
    body: 'Quand tu as des Non fécondes en attente, ce bouton t’envoie directement vers « 2. Enclos ». Dès qu’un couple Fécond est prêt, il devient « Plan d’accouplement » vers « 3. Accoupler ».',
    targetSelector: '[data-tutorial="stable-go-mating"]',
    requiredWorkspace: 'elevage',
    requiredTab: 'stable',
    requiredStableSubTab: 'fecond',
  },
  {
    id: 'enclosure-promote',
    title: '2. Enclos — Relancer tes Non fécondes',
    body: 'Cet onglet liste uniquement les montures Non fécondes encore utiles pour la suite de ton élevage. Dès qu’elles deviennent fécondes en jeu, passe-les en Fécondes d’un clic.',
    optimizationNote: 'Les montures non fécondes dont tu n’as plus besoin sont envoyées dans « À détruire / extraire » en phase 4 : tu ne gaspilles aucune place d’enclos.',
    targetSelector: '[data-tutorial="enclosure-promote-section"]',
    mobileTargetSelector: '[data-tutorial="enclosure-promote-header"], [data-tutorial="enclosure-promote-first-card"]',
    requiredWorkspace: 'elevage',
    requiredTab: 'enclosure',
  },
  {
    id: 'enclosure-mating',
    title: 'Passer aux accouplements',
    body: 'Clique sur « Passer en Fécondes » pour valider tes montures montées en enclos et ouvrir automatiquement « 3. Accoupler ».',
    actionHint: 'Clique sur « Passer en Fécondes » pour continuer',
    targetSelector: '[data-tutorial="enclosure-promote-btn"]',
    requiredWorkspace: 'elevage',
    requiredTab: 'enclosure',
    advanceOnClickTarget: true,
  },
  {
    id: 'mating-group',
    title: '3. Accoupler — Les meilleurs couples',
    body: 'Les croisements sont classés par génération visée (ici Cible G3). Indique le résultat obtenu en jeu (+1 ♂, +1 ♀ ou +1 Échec) pour garder ton stock et tes succès à jour automatiquement.',
    optimizationNote: 'L’appli choisit automatiquement les paires qui débloquent un maximum de succès manquants en un minimum de cycles.',
    targetSelector: '[data-tutorial="mating-first-group"]',
    mobileTargetSelector: '[data-tutorial="mating-first-group-header"], [data-tutorial="mating-first-row"]',
    requiredWorkspace: 'elevage',
    requiredTab: 'mating',
  },
  {
    id: 'mating-cloning',
    title: 'Passer au tri des stériles',
    body: 'Clique sur « Trier & Cloner » pour ouvrir « 4. Cloner » et voir quelles montures stériles détruire et lesquelles cloner.',
    actionHint: 'Clique sur « Trier & Cloner » pour continuer',
    targetSelector: '[data-tutorial="mating-go-cloning"]',
    requiredWorkspace: 'elevage',
    requiredTab: 'mating',
    advanceOnClickTarget: true,
  },
  {
    id: 'cloning-destroy',
    title: '4. Cloner — À détruire / extraire (rouge)',
    body: 'Une fois accouplées, tes montures deviennent stériles. Retire d’abord celles en rouge qui ne servent plus à aucun croisement pour récupérer leurs ressources.',
    targetSelector: '[data-tutorial="cloning-first-gen-destroy"]',
    mobileTargetSelector: '[data-tutorial="cloning-first-gen-header"], [data-tutorial="cloning-first-gen-destroy"]',
    requiredWorkspace: 'elevage',
    requiredTab: 'cloning',
  },
  {
    id: 'cloning-pairs',
    title: '4. Cloner — Paires à cloner (vert)',
    body: 'Ensuite, clone deux stériles utiles en jeu pour obtenir une monture Non féconde, puis clique sur celle obtenue. Elle repartira ensuite en « 2. Enclos ».',
    optimizationNote: 'L’appli repère quelles montures détruire sans risque, lesquelles cloner et lesquelles garder de côté pour le prochain cycle.',
    targetSelector: '[data-tutorial="cloning-first-gen-pairs"]',
    requiredWorkspace: 'elevage',
    requiredTab: 'cloning',
  },
  {
    id: 'achievements-tree',
    title: 'Succès G1–G10 & Arbre généalogique',
    body: 'Dans « Succès », suis ta progression G1–G10 et cible une monture précise pour orienter tout le plan vers elle. Dans « Arbre », consulte les recettes parents et les descendants de n’importe quelle lignée.',
    targetSelector: '[data-tutorial="nav-achievements"], [data-tutorial="nav-tree"]',
    requiredWorkspace: 'elevage',
    requiredTab: 'cloning',
  },
  {
    id: 'enclos-timers',
    title: 'Enclos & Timers + Guide',
    body: 'Bascule ici pour suivre tes 6 enclos en direct avec calculateur d’objets d’élevage et alarmes sonores. L’onglet « Guide » dans la navigation ouvre l’aide-mémoire complet et permet de relancer ce tutoriel à tout moment.',
    targetSelector: '[data-tutorial="workspace-mode-enclos"]',
    requiredWorkspace: 'elevage',
    requiredTab: 'cloning',
  },
];

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface TutorialOverlayProps {
  phase: TutorialPhase;
  stepIndex: number;
  sessionSource: TutorialSessionSource;
  onboardingStatus: OnboardingStatus;
  workspaceMode: WorkspaceMode;
  activeTab: ActiveTab;
  stableSubTab?: StableSubTab;
  onSyncRoute: (workspace: WorkspaceMode, tab: ActiveTab, stableSubTab?: StableSubTab) => void;
  onStepChange: (nextIndex: number) => void;
  onSkipToChoice: () => void;
  onRestartTour: () => void;
  onStartToolTour: () => void;
  onStartBeginnerGuide: () => void;
  onExploreDemoFree: () => void;
  onDismissOnboarding: () => void;
  onChooseReset: (initialSpecies?: SpeciesId) => void;
  onChooseKeepDemo: () => void;
  onChooseRestoreBackup: () => void;
}

const VIEWPORT_MARGIN = 12;
const SPOTLIGHT_PAD = 4;
const NAV_GUARD_SELECTOR =
  '[data-tutorial="stable-go-mating"], [data-tutorial="mating-go-cloning"], [data-tutorial="cloning-go-enclosure"], [data-tutorial="enclosure-promote-btn"], header nav button';

export const TutorialOverlay: React.FC<TutorialOverlayProps> = ({
  phase,
  stepIndex,
  sessionSource,
  onboardingStatus,
  workspaceMode,
  activeTab,
  stableSubTab,
  onSyncRoute,
  onStepChange,
  onSkipToChoice,
  onRestartTour,
  onStartToolTour,
  onStartBeginnerGuide,
  onExploreDemoFree,
  onDismissOnboarding,
  onChooseReset,
  onChooseKeepDemo,
  onChooseRestoreBackup,
}) => {
  const step = TUTORIAL_STEPS[stepIndex] ?? TUTORIAL_STEPS[0];
  const maskId = useId();
  const [targetRect, setTargetRect] = useState<SpotlightRect | null>(null);
  const [targetInteractive, setTargetInteractive] = useState(false);
  const [navTabRect, setNavTabRect] = useState<SpotlightRect | null>(null);
  const [resetSpecies, setResetSpecies] = useState<SpeciesId>('dragodinde');
  const [boxSize, setBoxSize] = useState<{ width: number; height: number }>({
    width: 340,
    height: 180,
  });
  const boxRef = useRef<HTMLDivElement>(null);
  const choicePanelRef = useRef<HTMLDivElement>(null);
  const welcomePanelRef = useRef<HTMLDivElement>(null);
  const lastScrolledStepRef = useRef<number | null>(null);

  const showWelcomeSelector = phase === 'closed' && onboardingStatus === 'pending';

  useDialogFocus(showWelcomeSelector, welcomePanelRef, onDismissOnboarding, {
    initialFocus: 'container',
  });

  useDialogFocus(phase === 'choice', choicePanelRef, () => {
    // Keep choice explicit: if replay with backup, Escape can safely restore user data
    if (sessionSource === 'replay_with_backup') {
      onChooseRestoreBackup();
    }
  });

  // Ensure the active step's workspace, tab & stable sub-tab are shown
  useEffect(() => {
    if (phase !== 'tour') return;
    const expectedSubTab =
      step.requiredTab === 'stable' ? step.requiredStableSubTab ?? 'fecond' : undefined;
    if (
      workspaceMode !== step.requiredWorkspace ||
      activeTab !== step.requiredTab ||
      (expectedSubTab && stableSubTab !== expectedSubTab)
    ) {
      onSyncRoute(step.requiredWorkspace, step.requiredTab, expectedSubTab);
    }
  }, [
    phase,
    step.requiredWorkspace,
    step.requiredTab,
    step.requiredStableSubTab,
    workspaceMode,
    activeTab,
    stableSubTab,
    onSyncRoute,
  ]);

  const measureTarget = useCallback(() => {
    if (phase !== 'tour') {
      setTargetRect(null);
      setTargetInteractive(false);
      setNavTabRect(null);
      return;
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Measure current active menu tab in header so it stays un-dimmed across steps
    if (step.id !== 'achievements-tree' && step.requiredWorkspace === 'elevage') {
      const navEl = document.querySelector(
        `[data-tutorial="nav-${step.requiredTab}"]`
      ) as HTMLElement | null;
      if (navEl) {
        const nr = navEl.getBoundingClientRect();
        if (nr.width > 0 && nr.height > 0 && nr.bottom > 0 && nr.top < vh) {
          const nPad = 3;
          const nLeft = Math.max(2, nr.left - nPad);
          const nTop = Math.max(2, nr.top - nPad);
          const nRight = Math.min(vw - 2, nr.right + nPad);
          const nBottom = Math.min(vh - 2, nr.bottom + nPad);
          setNavTabRect({
            top: nTop,
            left: nLeft,
            width: Math.max(0, nRight - nLeft),
            height: Math.max(0, nBottom - nTop),
          });
        } else {
          setNavTabRect(null);
        }
      } else {
        setNavTabRect(null);
      }
    } else {
      setNavTabRect(null);
    }

    const activeSelector =
      vw < 640 && step.mobileTargetSelector
        ? step.mobileTargetSelector
        : step.targetSelector;

    const elements = Array.from(
      document.querySelectorAll(activeSelector)
    ) as HTMLElement[];
    const visibleRects = elements
      .map((el) => ({ el, rect: el.getBoundingClientRect() }))
      .filter(({ rect }) => rect.width > 0 || rect.height > 0);

    if (visibleRects.length === 0) {
      setTargetRect(null);
      setTargetInteractive(false);
      return;
    }

    const hasEnabledTarget = visibleRects.some(
      ({ el }) => !el.matches(':disabled') && el.getAttribute('aria-disabled') !== 'true'
    );
    setTargetInteractive(hasEnabledTarget);

    const unionLeft = Math.min(...visibleRects.map(({ rect }) => rect.left));
    const unionTop = Math.min(...visibleRects.map(({ rect }) => rect.top));
    const unionRight = Math.max(...visibleRects.map(({ rect }) => rect.right));
    const unionBottom = Math.max(...visibleRects.map(({ rect }) => rect.bottom));

    const left = Math.max(4, unionLeft - SPOTLIGHT_PAD);
    const top = Math.max(4, unionTop - SPOTLIGHT_PAD);
    const right = Math.min(vw - 4, unionRight + SPOTLIGHT_PAD);
    const bottom = Math.min(vh - 4, unionBottom + SPOTLIGHT_PAD);

    setTargetRect({
      top,
      left,
      width: Math.max(0, right - left),
      height: Math.max(0, bottom - top),
    });

    if (lastScrolledStepRef.current !== stepIndex) {
      lastScrolledStepRef.current = stepIndex;
      const firstEl = visibleRects[0].el;
      const inHeader = Boolean(firstEl.closest('header'));
      if (inHeader) {
        if (unionTop < 0 || unionBottom > vh) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      } else if (vw < 640) {
        if (unionTop < 12 || unionBottom > vh - 160) {
          window.scrollTo({
            top: Math.max(0, window.scrollY + unionTop - 12),
            behavior: 'smooth',
          });
        }
      } else if (unionTop < 110 || unionBottom > vh - 160) {
        firstEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }, [phase, step.id, step.requiredWorkspace, step.requiredTab, step.targetSelector, step.mobileTargetSelector, stepIndex]);

  // Keep spotlight synced on resize, scroll, and DOM transitions
  useLayoutEffect(() => {
    if (phase !== 'tour') {
      lastScrolledStepRef.current = null;
      return;
    }

    measureTarget();
    const raf1 = window.requestAnimationFrame(() => measureTarget());
    const t1 = window.setTimeout(() => measureTarget(), 80);
    const t2 = window.setTimeout(() => measureTarget(), 260);

    const onViewportChange = () => measureTarget();
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);

    const observer = new MutationObserver(() => measureTarget());
    const rootEl = document.getElementById('root') ?? document.body;
    observer.observe(rootEl, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'aria-disabled'],
    });

    return () => {
      window.cancelAnimationFrame(raf1);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
      observer.disconnect();
    };
  }, [phase, stepIndex, activeTab, workspaceMode, measureTarget]);

  // Measure floating card size for accurate placement without viewport clipping
  useLayoutEffect(() => {
    if (phase !== 'tour' || !boxRef.current) return;
    const rect = boxRef.current.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setBoxSize((prev) =>
        Math.abs(prev.width - rect.width) > 1 || Math.abs(prev.height - rect.height) > 1
          ? { width: rect.width, height: rect.height }
          : prev
      );
    }
  }, [phase, stepIndex, targetRect]);

  // Advance automatically when the user clicks the highlighted real button
  useEffect(() => {
    if (phase !== 'tour' || !step.advanceOnClickTarget) return;

    const handleDocClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (!target) return;
      if (target.closest(step.targetSelector)) {
        window.setTimeout(() => {
          if (stepIndex + 1 < TUTORIAL_STEPS.length) {
            onStepChange(stepIndex + 1);
          } else {
            onSkipToChoice();
          }
        }, 30);
      }
    };

    document.addEventListener('click', handleDocClick, true);
    return () => document.removeEventListener('click', handleDocClick, true);
  }, [phase, step.advanceOnClickTarget, step.targetSelector, stepIndex, onStepChange, onSkipToChoice]);

  // Prevent tab-switching buttons inside informational spotlights from causing route-bounce flashes
  useEffect(() => {
    if (phase !== 'tour' || step.advanceOnClickTarget) return;

    const handleBlockedNavClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (!target || boxRef.current?.contains(target)) return;
      if (target.closest(NAV_GUARD_SELECTOR)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    document.addEventListener('click', handleBlockedNavClick, true);
    return () => document.removeEventListener('click', handleBlockedNavClick, true);
  }, [phase, step.advanceOnClickTarget]);

  // Keyboard navigation during the tour: Escape exits to choice, Left/Right moves between steps
  useEffect(() => {
    if (phase !== 'tour') return;
    const isNextLocked = Boolean(step.advanceOnClickTarget && targetRect && targetInteractive);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onSkipToChoice();
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (e.key === 'ArrowLeft' && stepIndex > 0) {
        e.preventDefault();
        onStepChange(stepIndex - 1);
      } else if (e.key === 'ArrowRight' && !isNextLocked) {
        e.preventDefault();
        if (stepIndex + 1 < TUTORIAL_STEPS.length) {
          onStepChange(stepIndex + 1);
        } else {
          onSkipToChoice();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    phase,
    step.advanceOnClickTarget,
    targetRect,
    targetInteractive,
    stepIndex,
    onStepChange,
    onSkipToChoice,
  ]);

  if (showWelcomeSelector) {
    const welcomeChoices = [
      {
        id: 'beginner',
        title: "Débuter l'élevage 3.7",
        meta: 'Guide + checklist',
        description:
          'Je découvre la refonte ou je pars de zéro : bases interactives en 3 chapitres, puis visite guidée ou checklist en parallèle du jeu.',
        icon: <Compass className="h-4 w-4 shrink-0 text-[#f5b82e]" aria-hidden="true" />,
        onSelect: onStartBeginnerGuide,
      },
      {
        id: 'tour',
        title: "Découvrir l'outil",
        meta: '~1 min · visite guidée',
        description:
          "Je connais l'élevage 3.7, guide-moi clic par clic sur un élevage démo pré-rempli.",
        icon: <Play className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />,
        onSelect: onStartToolTour,
      },
      {
        id: 'direct',
        title: "Accéder directement à l'outil",
        meta: 'immédiat',
        description:
          "J'ai déjà mes montures, j'ouvre une étable vierge pour importer ou saisir mon stock.",
        icon: <Warehouse className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />,
        onSelect: onDismissOnboarding,
      },
    ] as const;

    return (
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-welcome-title"
      >
        <div
          ref={welcomePanelRef}
          tabIndex={-1}
          className="animate-toast-in w-full max-w-xl rounded-xl border border-white/15 bg-[#0c0d10] p-5 sm:p-6 text-[#f4f4f5] shadow-[0_20px_50px_rgba(0,0,0,0.85)] focus:outline-none space-y-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <img
                src="/icon-256.png"
                alt=""
                width={32}
                height={32}
                className="h-8 w-8 shrink-0 rounded-md ring-1 ring-white/10 select-none"
              />
              <div>
                <h2
                  id="onboarding-welcome-title"
                  className="text-base font-bold leading-snug text-[#f4f4f5]"
                >
                  Bienvenue sur Élevage.opti
                </h2>
                <p className="mt-0.5 text-xs text-[#a1a1aa]">
                  Choisis ton point de départ pour l&apos;élevage Dofus 3.7.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onDismissOnboarding}
              aria-label="Fermer et accéder directement à l'outil"
              className="rounded-md border border-white/10 bg-[#13151a] p-1.5 text-zinc-400 transition hover:border-white/25 hover:bg-[#27272a] hover:text-[#f4f4f5]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-2.5">
            {welcomeChoices.map((choice) => (
              <button
                key={choice.id}
                type="button"
                onClick={choice.onSelect}
                className="group flex w-full items-start justify-between gap-3 rounded-lg border border-white/10 bg-[#13151a] p-3.5 text-left transition hover:border-white/[0.28] hover:bg-[#27272a]"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/10 bg-[#0c0d10]">
                    {choice.icon}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#f4f4f5]">
                        {choice.title}
                      </span>
                      <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-[0.6875rem] font-semibold text-zinc-300 tabular-nums">
                        {choice.meta}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#a1a1aa]">
                      {choice.description}
                    </p>
                  </div>
                </div>
                <ArrowRight
                  className="mt-1 h-4 w-4 shrink-0 text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-[#f4f4f5]"
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>

          <div className="border-t border-white/10 pt-3 text-center">
            <button
              type="button"
              onClick={onExploreDemoFree}
              className="text-xs text-[#a1a1aa] underline decoration-white/25 underline-offset-4 transition hover:text-[#f4f4f5]"
            >
              Ou explorer librement l&apos;élevage démo sans tutoriel
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'closed') return null;

  if (phase === 'choice') {
    const isBackupReplay = sessionSource === 'replay_with_backup';

    return (
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tutorial-choice-title"
      >
        <div
          ref={choicePanelRef}
          tabIndex={-1}
          className="animate-toast-in w-full max-w-md rounded-lg border border-white/15 bg-[#13151a] p-5 text-[#f4f4f5] shadow-[0_20px_50px_rgba(0,0,0,0.8)] focus:outline-none space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-amber-400/35 bg-[#1a1d24] text-[#f5b82e]">
                <Check className="h-4 w-4" aria-hidden="true" />
              </div>
              <h2 id="tutorial-choice-title" className="text-sm font-bold text-[#f4f4f5]">
                Visite terminée
              </h2>
            </div>

            <button
              type="button"
              onClick={onRestartTour}
              className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#1a1d24] px-2.5 py-1 text-[0.7rem] font-semibold text-zinc-300 transition hover:border-white/25 hover:text-white"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Revoir
            </button>
          </div>

          <p className="text-xs leading-relaxed text-zinc-300">
            {isBackupReplay
              ? 'Tes données personnelles ont été mises de côté pendant la visite. Tu peux les restaurer maintenant ou repartir à zéro.'
              : 'Les données Muldo affichées sont fictives. Choisis si tu veux repartir d’une étable vierge pour tes propres montures ou continuer avec cet exemple.'}
          </p>

          <div className="space-y-2 pt-1">
            {isBackupReplay ? (
              <>
                <button
                  type="button"
                  onClick={onChooseRestoreBackup}
                  className="flex w-full items-center justify-between gap-3 rounded-md bg-[#f5b82e] px-3.5 py-2.5 text-left text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
                >
                  <span className="inline-flex items-center gap-2">
                    <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Revenir à mes données</span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onChooseReset('dragodinde')}
                  className="flex w-full items-center justify-between gap-3 rounded-md border border-white/15 bg-[#1a1d24] px-3.5 py-2.5 text-left text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:bg-[#27272a]"
                >
                  <span>Réinitialiser à zéro (étable vide)</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                </button>
              </>
            ) : (
              <>
                <div className="space-y-1.5 pb-1">
                  <span className="block text-[0.6875rem] font-semibold text-zinc-400">
                    Espèce de départ :
                  </span>
                  <div
                    role="group"
                    aria-label="Choisir l'espèce de départ"
                    className="grid grid-cols-3 gap-1.5"
                  >
                    {SPECIES_LIST.map((spId) => {
                      const active = resetSpecies === spId;
                      return (
                        <button
                          key={spId}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setResetSpecies(spId)}
                          className={`rounded-md border px-2 py-1.5 text-xs font-semibold transition sm:px-2.5 ${
                            active
                              ? 'border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                              : 'border-white/10 bg-[#0c0d10] text-zinc-400 hover:border-white/20 hover:text-zinc-200'
                          }`}
                        >
                          <span className="sm:hidden">
                            {spId === 'dragodinde'
                              ? 'Drago'
                              : SPECIES_REGISTRY[spId].labelPlural}
                          </span>
                          <span className="hidden sm:inline">
                            {SPECIES_REGISTRY[spId].labelPlural}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onChooseReset(resetSpecies)}
                  className="flex w-full items-center justify-between gap-3 rounded-md bg-[#f5b82e] px-3.5 py-2.5 text-left text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
                >
                  <span className="inline-flex items-center gap-2">
                    <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      Réinitialiser ({SPECIES_REGISTRY[resetSpecies].labelPlural})
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={onChooseKeepDemo}
                  className="flex w-full items-center justify-between gap-3 rounded-md border border-white/15 bg-[#1a1d24] px-3.5 py-2.5 text-left text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:bg-[#27272a]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Play className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                    <span>Continuer avec les données fictives</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Compute floating text-box position following the spotlight rect
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const maxCardW = vw < 640 ? 352 : 384;
  const cardW = Math.min(maxCardW, vw - VIEWPORT_MARGIN * 2);
  const cardH = boxSize.height || 180;
  const gap = 12;

  let boxTop = Math.max(VIEWPORT_MARGIN, (vh - cardH) / 2);
  let boxLeft = Math.max(VIEWPORT_MARGIN, (vw - cardW) / 2);

  if (targetRect) {
    const targetRight = targetRect.left + targetRect.width;
    const targetBottom = targetRect.top + targetRect.height;
    const spaceBelow = vh - targetBottom - VIEWPORT_MARGIN;
    const spaceAbove = targetRect.top - VIEWPORT_MARGIN;
    const spaceRight = vw - targetRight - VIEWPORT_MARGIN;
    const spaceLeft = targetRect.left - VIEWPORT_MARGIN;

    // Align horizontally near the highlighted button/zone while keeping within viewport
    const idealLeft = Math.min(
      Math.max(VIEWPORT_MARGIN, targetRect.left),
      vw - cardW - VIEWPORT_MARGIN
    );

    if (vw >= 640 && targetRect.left > vw * 0.55 && spaceLeft >= cardW + gap) {
      boxLeft = targetRect.left - cardW - gap;
      boxTop = Math.min(
        Math.max(VIEWPORT_MARGIN, targetRect.top),
        vh - cardH - VIEWPORT_MARGIN
      );
    } else if (spaceBelow >= cardH + gap) {
      boxTop = targetBottom + gap;
      boxLeft = idealLeft;
    } else if (spaceAbove >= cardH + gap) {
      boxTop = targetRect.top - cardH - gap;
      boxLeft = idealLeft;
    } else if (spaceRight >= cardW + gap) {
      boxLeft = targetRight + gap;
      boxTop = Math.min(
        Math.max(VIEWPORT_MARGIN, targetRect.top),
        vh - cardH - VIEWPORT_MARGIN
      );
    } else if (spaceLeft >= cardW + gap) {
      boxLeft = targetRect.left - cardW - gap;
      boxTop = Math.min(
        Math.max(VIEWPORT_MARGIN, targetRect.top),
        vh - cardH - VIEWPORT_MARGIN
      );
    } else {
      boxTop = Math.max(VIEWPORT_MARGIN, vh - cardH - VIEWPORT_MARGIN);
      boxLeft = idealLeft;
    }
  }

  const isFirstStep = stepIndex === 0;
  const isLastStep = stepIndex === TUTORIAL_STEPS.length - 1;
  const isNextLocked = Boolean(step.advanceOnClickTarget && targetRect && targetInteractive);

  return (
    <>
      {/* Dimming scrim with SVG mask leaving both targetRect and the current menu tab un-dimmed */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[60] h-full w-full"
      >
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {targetRect && (
              <rect
                x={targetRect.left}
                y={targetRect.top}
                width={targetRect.width}
                height={targetRect.height}
                rx={8}
                fill="black"
                style={{
                  x: targetRect.left,
                  y: targetRect.top,
                  width: targetRect.width,
                  height: targetRect.height,
                  transition: 'all 200ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              />
            )}
            {navTabRect && (
              <rect
                x={navTabRect.left}
                y={navTabRect.top}
                width={navTabRect.width}
                height={navTabRect.height}
                rx={6}
                fill="black"
                style={{
                  x: navTabRect.left,
                  y: navTabRect.top,
                  width: navTabRect.width,
                  height: navTabRect.height,
                  transition: 'all 280ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="rgba(5, 6, 8, 0.75)"
          mask={`url(#${maskId})`}
        />
      </svg>

      {/* Transparent 4-panel click-blocker leaving only targetRect interactive */}
      {targetRect ? (
        <>
          <div
            aria-hidden="true"
            className="fixed left-0 right-0 top-0 z-[60]"
            style={{ height: Math.max(0, targetRect.top) }}
          />
          <div
            aria-hidden="true"
            className="fixed bottom-0 left-0 right-0 z-[60]"
            style={{ top: targetRect.top + targetRect.height }}
          />
          <div
            aria-hidden="true"
            className="fixed left-0 z-[60]"
            style={{
              top: targetRect.top,
              height: targetRect.height,
              width: Math.max(0, targetRect.left),
            }}
          />
          <div
            aria-hidden="true"
            className="fixed right-0 z-[60]"
            style={{
              top: targetRect.top,
              height: targetRect.height,
              left: targetRect.left + targetRect.width,
            }}
          />
          {/* Spotlight Frame: pulsing amber when click required, clean static frame when informational */}
          <div
            aria-hidden="true"
            className={`pointer-events-none fixed z-[61] rounded-lg border-2 transition-all duration-200 ease-out ${
              step.advanceOnClickTarget
                ? 'border-[#f5b82e] animate-tutorial-click-ring'
                : 'border-white/55 shadow-[0_0_0_1px_rgba(12,13,16,0.9),0_10px_28px_rgba(0,0,0,0.65)]'
            }`}
            style={{
              top: targetRect.top,
              left: targetRect.left,
              width: targetRect.width,
              height: targetRect.height,
            }}
          />
        </>
      ) : (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[60]"
        />
      )}

      {/* Gliding Active Menu Tab Indicator (un-dimmed tab transition cue) */}
      {navTabRect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[61] rounded-md border border-white/40 transition-[top,left,width,height] duration-300 ease-out"
          style={{
            top: navTabRect.top,
            left: navTabRect.left,
            width: navTabRect.width,
            height: navTabRect.height,
          }}
        >
          <span
            key={step.requiredTab}
            className="absolute inset-0 rounded-md animate-tutorial-tab-hop"
          />
        </div>
      )}

      {/* Floating Concise Text-Box */}
      <div
        ref={boxRef}
        data-tutorial-overlay="true"
        role="dialog"
        aria-modal="false"
        aria-labelledby="tutorial-step-title"
        style={{
          top: boxTop,
          left: boxLeft,
          width: cardW,
        }}
        className="fixed z-[62] max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-lg border border-white/20 bg-[#13151a] p-3.5 text-[#f4f4f5] shadow-[0_18px_48px_rgba(0,0,0,0.82)] transition-all duration-150"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {step.advanceOnClickTarget ? (
              <MousePointerClick className="h-4 w-4 shrink-0 text-[#f5b82e]" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4 shrink-0 text-[#f5b82e]" aria-hidden="true" />
            )}
            <h2
              id="tutorial-step-title"
              className="text-[0.8125rem] font-bold leading-snug text-[#f4f4f5]"
            >
              {step.title}
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <span className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[0.6875rem] font-bold text-zinc-300 tabular-nums">
              {stepIndex + 1}/{TUTORIAL_STEPS.length}
            </span>
            <button
              type="button"
              onClick={onSkipToChoice}
              aria-label="Passer le tutoriel"
              title="Passer le tutoriel"
              className="rounded p-1 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-zinc-300">
          {step.body}
        </p>

        {step.optimizationNote && (
          <p className="mt-2 flex items-start gap-1.5 rounded border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1.5 text-[0.6875rem] leading-snug text-emerald-200">
            <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" aria-hidden="true" />
            <span>{step.optimizationNote}</span>
          </p>
        )}

        {step.actionHint && (
          <p className="mt-2 inline-flex items-center gap-1.5 rounded border border-amber-400/30 bg-amber-400/10 px-2 py-1 text-[0.6875rem] font-semibold text-amber-200">
            <MousePointerClick className="h-3 w-3 shrink-0 text-[#f5b82e]" aria-hidden="true" />
            <span>{step.actionHint}</span>
          </p>
        )}

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
          <div className="flex items-center gap-1.5">
            {!isFirstStep && (
              <button
                type="button"
                onClick={() => onStepChange(stepIndex - 1)}
                aria-label="Étape précédente"
                className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#1a1d24] px-2 py-1 text-[0.7rem] font-semibold text-zinc-300 transition hover:border-white/25 hover:text-white"
              >
                <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                <span>Précédent</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSkipToChoice}
              className="rounded-md px-2 py-1 text-[0.7rem] font-medium text-zinc-400 transition hover:bg-white/5 hover:text-zinc-200"
            >
              Passer
            </button>
          </div>

          <button
            type="button"
            disabled={isNextLocked}
            title={isNextLocked ? 'Clique sur le bouton surligné pour continuer' : undefined}
            onClick={() => {
              if (isNextLocked) return;
              if (isLastStep) {
                onSkipToChoice();
              } else {
                onStepChange(stepIndex + 1);
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-bold transition ${
              isNextLocked
                ? 'cursor-not-allowed border border-white/10 bg-[#1a1d24]/60 text-zinc-500 opacity-60'
                : 'bg-[#f5b82e] text-[#0c0d10] hover:bg-[#f7c54d]'
            }`}
          >
            <span>{isLastStep ? 'Terminer' : 'Suivant'}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </>
  );
};
