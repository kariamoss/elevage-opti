import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  Play,
  RotateCcw,
  Sparkles,
  Warehouse,
  X,
} from 'lucide-react';
import { ActiveTab, OnboardingStatus, StableSubTab } from '../../store/useBreedingStore';
import { WorkspaceMode } from '../layout/UnifiedHeader';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { useI18n } from '../../i18n';
import { SpeciesId } from '../../types/breeding';
import { CaptureUrgency } from '../../types/breeding';
import { URGENCY_BADGE_CONFIG } from '../phases/StablePhase';
import { renderWithPhaseTags } from './PhaseTag';

export type TutorialPhase = 'closed' | 'tour' | 'choice';
export type TutorialSessionSource = 'first_visit' | 'replay_empty' | 'replay_with_backup';

interface TutorialLegendItem {
  urgency: CaptureUrgency;
  label: string;
  labelEn: string;
  description: string;
  descriptionEn: string;
}

interface TutorialStepDef {
  id: string;
  title: string;
  titleEn: string;
  body: string;
  bodyEn: string;
  legend?: readonly TutorialLegendItem[];
  optimizationNote?: string;
  optimizationNoteEn?: string;
  actionHint?: string;
  targetSelector: string;
  requiredSelectors?: readonly string[];
  fallbackTargetSelector?: string;
  mobileTargetSelector?: string;
  multiCutout?: boolean;
  requiredWorkspace: WorkspaceMode;
  requiredTab: ActiveTab;
  requiredStableSubTab?: StableSubTab;
  advanceOnClickTarget?: boolean;
  blockTargetClick?: boolean;
}

export const TUTORIAL_STEPS: readonly TutorialStepDef[] = [
  {
    id: 'species',
    title: 'Espèces & Objectif',
    titleEn: 'Species & Goal',
    body: 'Un élevage Muldo fictif est chargé pour la visite. Bascule entre Dragodindes, Muldos et Volkornes : chaque espèce garde son stock, ses succès G1–G10 et son objectif de génération.',
    bodyEn:
      'A sample Seemyool stable is loaded for this tour. Switch between Dragoturkeys, Seemyools, and Rhineetles: each species keeps its own stock, G1–G10 achievements, and generation goal.',
    targetSelector: '[data-tutorial="species-switcher"], [data-tutorial="goal-selector"]',
    mobileTargetSelector: '[data-tutorial="species-switcher"]',
    multiCutout: true,
    requiredWorkspace: 'elevage',
    requiredTab: 'stable',
    requiredStableSubTab: 'fecond',
  },
  {
    id: 'stable-inventory',
    title: '1. Étable — Stock & import',
    titleEn: '1. Stable — Stock & import',
    body: 'Saisis tes Fécondes, Non fécondes et Stériles avec − / +, ou clique sur « Importer » pour charger ton étable entière via un screenshot envoyé à une IA (ChatGPT, Gemini…).',
    bodyEn:
      'Enter your Breedable, Fertile, and Sterile mounts with − / +, or click "Import" to load your entire stable from a screenshot sent to an AI (ChatGPT, Gemini…).',
    targetSelector: '[data-tutorial="stable-inventory-section"]',
    requiredSelectors: ['[data-tutorial="stable-inventory-section"]'],
    requiredWorkspace: 'elevage',
    requiredTab: 'stable',
    requiredStableSubTab: 'fecond',
    blockTargetClick: true,
  },
  {
    id: 'stable-captures',
    title: '1. Étable → Captures G1',
    titleEn: '1. Stable → G1 Captures',
    body: 'Liste les sauvages G1 qui te manquent selon ton stock, triées par priorité pour débloquer ton prochain cycle.',
    bodyEn:
      'Lists the wild G1s missing from your stock, sorted by priority to unlock your next breeding cycle.',
    legend: [
      {
        urgency: 'immediate',
        label: 'Urgent',
        labelEn: 'Urgent',
        description: 'débloque un couple prêt.',
        descriptionEn: 'unlocks a ready pair.',
      },
      {
        urgency: 'pipeline',
        label: 'Relais G2+',
        labelEn: 'G2+ Relay',
        description: 'évite une pénurie G2+.',
        descriptionEn: 'prevents a G2+ shortage.',
      },
      {
        urgency: 'longterm',
        label: 'À terme',
        labelEn: 'Later',
        description: 'pour la suite de l’arbre.',
        descriptionEn: 'for the rest of the tree.',
      },
    ],
    targetSelector:
      '[data-tour="capture-header"], [data-tour="capture-first-card"], [data-tour="capture-top-card"]',
    mobileTargetSelector: '[data-tour="capture-header"], [data-tour="capture-first-card"]',
    fallbackTargetSelector: '[data-tour="capture-header"]',
    requiredSelectors: ['[data-tutorial="stable-captures-tab"]', '[data-tour="capture-header"]'],
    requiredWorkspace: 'elevage',
    requiredTab: 'stable',
    requiredStableSubTab: 'captures',
    blockTargetClick: true,
  },
  {
    id: 'enclosure',
    title: '2. Enclos — Monter & Passer en Fécondes',
    titleEn: '2. Paddock — Train & Mark Breedable',
    body: 'Seules les Non fécondes encore utiles sont listées ici. Dès qu’elles sont prêtes en jeu, clique sur « Passer en Fécondes » pour lancer la vague d’accouplements.',
    bodyEn:
      'Only still-useful Fertile mounts are listed here. Once they are ready in game, click "Mark all Breedable" to kick off the mating wave.',
    optimizationNote:
      'Les non fécondes inutiles sont automatiquement envoyées vers « À extraire » en 4 Cloner.',
    optimizationNoteEn:
      'Unneeded Fertile mounts are automatically routed to "To extract" in 4 Clone.',
    targetSelector: '[data-tutorial="enclosure-promote-section"]',
    requiredSelectors: ['[data-tutorial="enclosure-promote-section"]'],
    requiredWorkspace: 'elevage',
    requiredTab: 'enclosure',
    blockTargetClick: true,
  },
  {
    id: 'mating',
    title: '3. Accoupler — Couples optimaux',
    titleEn: '3. Mate — Optimal pairs',
    body: 'Enregistre tes succès (+1 ♂, +1 ♀) ou tes échecs (+1 Échec). Les stocks, les succès et la réoptimisation automatique des couples restants se mettent à jour instantanément.',
    bodyEn:
      'Log your successes (+1 ♂, +1 ♀) or failures (+1 Fail). Stock, achievements, and remaining pair optimization update instantly.',
    optimizationNote:
      'Les paires affichées maximisent le nombre de succès débloqués en un minimum de cycles.',
    optimizationNoteEn:
      'Displayed pairs maximize achievements unlocked in the fewest breeding cycles.',
    targetSelector: '[data-tutorial="mating-first-group"]',
    requiredSelectors: ['[data-tutorial="mating-first-group"]'],
    requiredWorkspace: 'elevage',
    requiredTab: 'mating',
    blockTargetClick: true,
  },
  {
    id: 'cloning',
    title: '4. Cloner — Extraire & cloner',
    titleEn: '4. Clone — Extract & clone',
    body: 'Après accouplement, tes parents deviennent Stériles. Extrais d’abord le bloc « À extraire », puis clone le bloc vert « Paires à cloner ».',
    bodyEn:
      'After mating, both parents become Sterile. Clear the "To extract" block first, then clone the green "Pairs to clone" block.',
    optimizationNote:
      'Aucune couleur utile supprimée : chaque monture est vérifiée sur l’ensemble des croisements des générations suivantes — seuls les surplus stériles et les couleurs qui ne servent plus à aucun succès partent à l’extraction.',
    optimizationNoteEn:
      'No useful color is ever discarded: every mount is checked against all recipes in later generations — only sterile surpluses and finished colors go to extraction.',
    targetSelector: '[data-tour="cloning-destroy-block"], [data-tour="cloning-pairs-block"]',
    requiredSelectors: ['[data-tour="cloning-destroy-block"]', '[data-tour="cloning-pairs-block"]'],
    fallbackTargetSelector: '[data-tour="cloning-header"]',
    multiCutout: true,
    requiredWorkspace: 'elevage',
    requiredTab: 'cloning',
    blockTargetClick: true,
  },
  {
    id: 'achievements-tree',
    title: 'Succès & Arbre généalogique',
    titleEn: 'Achievements & Lineage Tree',
    body: 'Suis ta progression G1–G10 dans « Succès » (avec ciblage d’une monture précise) et explore les recettes parents/descendants optimales dans « Arbre ».',
    bodyEn:
      'Track your G1–G10 progress in "Achievements" (including focusing a specific mount) and explore optimal parent/offspring recipes in "Tree".',
    targetSelector: '[data-tutorial="nav-achievements"], [data-tutorial="nav-tree"]',
    requiredSelectors: ['[data-tutorial="nav-achievements"]', '[data-tutorial="nav-tree"]'],
    requiredWorkspace: 'elevage',
    requiredTab: 'cloning',
    blockTargetClick: true,
  },
  {
    id: 'enclos-timers',
    title: 'Enclos & Timers',
    titleEn: 'Paddocks & Timers',
    body: 'Bascule ici pour suivre tes 6 enclos en direct : jauges, paliers de carburants, vagues de sérénité et alarmes sonores de fin de timer.',
    bodyEn:
      'Switch here to track all 6 paddocks live: gauges, fuel tiers, serenity waves, and audio alarms when timers end.',
    targetSelector: '[data-tutorial="workspace-mode-enclos"]',
    requiredSelectors: ['[data-tutorial="workspace-mode-enclos"]'],
    requiredWorkspace: 'elevage',
    requiredTab: 'cloning',
    blockTargetClick: true,
  },
];

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface DisplayedTourState {
  stepIndex: number;
  targetRects: SpotlightRect[];
  navTabRect: SpotlightRect | null;
  targetInteractive: boolean;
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
  onChooseStartChecklist: (initialSpecies?: SpeciesId) => void;
  onChooseReset: (initialSpecies?: SpeciesId) => void;
  onChooseKeepDemo: () => void;
  onChooseRestoreBackup: () => void;
}

const SPOTLIGHT_PAD = 7;
const DOCK_RESERVE_PX = 210;
const NAV_GUARD_SELECTOR =
  '[data-tutorial="stable-import-btn"], [data-tutorial="stable-go-mating"], [data-tutorial="mating-go-cloning"], [data-tutorial="cloning-go-enclosure"], [data-tutorial="enclosure-promote-btn"], header nav button';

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
  onChooseStartChecklist,
  onChooseReset,
  onChooseKeepDemo,
  onChooseRestoreBackup,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const step = TUTORIAL_STEPS[stepIndex] ?? TUTORIAL_STEPS[0];
  const maskId = useId();
  const [displayed, setDisplayed] = useState<DisplayedTourState | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const choicePanelRef = useRef<HTMLDivElement>(null);
  const welcomePanelRef = useRef<HTMLDivElement>(null);
  const lastScrolledStepRef = useRef<number | null>(null);

  const expectedSubTab =
    step.requiredTab === 'stable' ? step.requiredStableSubTab ?? 'fecond' : undefined;
  const isRouteReady =
    workspaceMode === step.requiredWorkspace &&
    activeTab === step.requiredTab &&
    (!expectedSubTab || stableSubTab === expectedSubTab);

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

  const computeStepMeasurement = useCallback(
    (targetStep: TutorialStepDef, allowFallback: boolean): Omit<DisplayedTourState, 'stepIndex'> | null => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      const isVisibleRect = (r: DOMRect) => r.width > 0 && r.height > 0;

      // Ensure ALL required selectors for this step are mounted & measurable before flipping UI
      if (!allowFallback && targetStep.requiredSelectors && targetStep.requiredSelectors.length > 0) {
        const allPresent = targetStep.requiredSelectors.every((sel) => {
          const el = document.querySelector(sel) as HTMLElement | null;
          return Boolean(el && isVisibleRect(el.getBoundingClientRect()));
        });
        if (!allPresent) return null;
      }

      const activeSelector =
        vw < 640 && targetStep.mobileTargetSelector
          ? targetStep.mobileTargetSelector
          : targetStep.targetSelector;

      let elements = Array.from(document.querySelectorAll(activeSelector)) as HTMLElement[];
      let visibleItems = elements
        .map((el) => ({ el, rect: el.getBoundingClientRect() }))
        .filter(({ rect }) => isVisibleRect(rect));

      if (visibleItems.length === 0 && allowFallback && targetStep.fallbackTargetSelector) {
        elements = Array.from(
          document.querySelectorAll(targetStep.fallbackTargetSelector)
        ) as HTMLElement[];
        visibleItems = elements
          .map((el) => ({ el, rect: el.getBoundingClientRect() }))
          .filter(({ rect }) => isVisibleRect(rect));
      }

      if (visibleItems.length === 0) return null;

      const targetInteractive = visibleItems.some(
        ({ el }) => !el.matches(':disabled') && el.getAttribute('aria-disabled') !== 'true'
      );

      // Exact getBoundingClientRect() + uniform padding (zero artificial slicing)
      let targetRects: SpotlightRect[];
      if (targetStep.multiCutout) {
        targetRects = visibleItems.map(({ rect }) => ({
          top: rect.top - SPOTLIGHT_PAD,
          left: rect.left - SPOTLIGHT_PAD,
          width: rect.width + SPOTLIGHT_PAD * 2,
          height: rect.height + SPOTLIGHT_PAD * 2,
        }));
      } else {
        const unionLeft = Math.min(...visibleItems.map(({ rect }) => rect.left));
        const unionTop = Math.min(...visibleItems.map(({ rect }) => rect.top));
        const unionRight = Math.max(...visibleItems.map(({ rect }) => rect.right));
        const unionBottom = Math.max(...visibleItems.map(({ rect }) => rect.bottom));
        targetRects = [
          {
            top: unionTop - SPOTLIGHT_PAD,
            left: unionLeft - SPOTLIGHT_PAD,
            width: unionRight - unionLeft + SPOTLIGHT_PAD * 2,
            height: unionBottom - unionTop + SPOTLIGHT_PAD * 2,
          },
        ];
      }

      // For step 3/8 (Captures G1), also spotlight the "Captures G1" sub-tab separately
      if (targetStep.id === 'stable-captures') {
        const subTabEl = document.querySelector(
          '[data-tutorial="stable-captures-tab"]'
        ) as HTMLElement | null;
        if (subTabEl) {
          const sr = subTabEl.getBoundingClientRect();
          if (isVisibleRect(sr)) {
            targetRects.unshift({
              top: sr.top - 4,
              left: sr.left - 4,
              width: sr.width + 8,
              height: sr.height + 8,
            });
          }
        }
      }

      // For step 6/8 (Cloning), include the "2. Paires à cloner" heading inside the 2nd cutout
      if (targetStep.id === 'cloning') {
        const destroyEl = document.querySelector(
          '[data-tour="cloning-destroy-block"]'
        ) as HTMLElement | null;
        const pairsHeadingEl = document.querySelector(
          '[data-tour="cloning-pairs-heading"]'
        ) as HTMLElement | null;
        const pairsBlockEl = document.querySelector(
          '[data-tour="cloning-pairs-block"]'
        ) as HTMLElement | null;
        const cloningRects: SpotlightRect[] = [];
        if (destroyEl && isVisibleRect(destroyEl.getBoundingClientRect())) {
          const dr = destroyEl.getBoundingClientRect();
          cloningRects.push({
            top: dr.top - SPOTLIGHT_PAD,
            left: dr.left - SPOTLIGHT_PAD,
            width: dr.width + SPOTLIGHT_PAD * 2,
            height: dr.height + SPOTLIGHT_PAD * 2,
          });
        }
        if (pairsBlockEl && isVisibleRect(pairsBlockEl.getBoundingClientRect())) {
          const pr = pairsBlockEl.getBoundingClientRect();
          const hr =
            pairsHeadingEl && isVisibleRect(pairsHeadingEl.getBoundingClientRect())
              ? pairsHeadingEl.getBoundingClientRect()
              : null;
          const uLeft = hr ? Math.min(hr.left, pr.left) : pr.left;
          const uTop = hr ? Math.min(hr.top, pr.top) : pr.top;
          const uRight = hr ? Math.max(hr.right, pr.right) : pr.right;
          const uBottom = hr ? Math.max(hr.bottom, pr.bottom) : pr.bottom;
          cloningRects.push({
            top: uTop - SPOTLIGHT_PAD,
            left: uLeft - SPOTLIGHT_PAD,
            width: uRight - uLeft + SPOTLIGHT_PAD * 2,
            height: uBottom - uTop + SPOTLIGHT_PAD * 2,
          });
        }
        if (cloningRects.length > 0) {
          targetRects = cloningRects;
        }
      }

      // Measure current active menu tab in header so it stays lightly highlighted
      let navTabRect: SpotlightRect | null = null;
      if (
        targetStep.id !== 'species' &&
        targetStep.id !== 'achievements-tree' &&
        targetStep.id !== 'enclos-timers' &&
        targetStep.requiredWorkspace === 'elevage'
      ) {
        const navEl = document.querySelector(
          `[data-tutorial="nav-${targetStep.requiredTab}"]`
        ) as HTMLElement | null;
        if (navEl) {
          const nr = navEl.getBoundingClientRect();
          if (nr.width > 0 && nr.height > 0 && nr.bottom > 0 && nr.top < vh) {
            navTabRect = {
              top: nr.top - 3,
              left: nr.left - 3,
              width: nr.width + 6,
              height: nr.height + 6,
            };
          }
        }
      }

      return { targetRects, navTabRect, targetInteractive };
    },
    []
  );

  // Atomically commit new step text + spotlights ONLY once all selectors are mounted & measured
  useLayoutEffect(() => {
    if (phase !== 'tour') {
      lastScrolledStepRef.current = null;
      setDisplayed(null);
      return;
    }

    if (!isRouteReady) {
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let raf2Id = 0;
    let attemptCount = 0;

    const tryCommit = (allowFallback: boolean, checkScroll: boolean) => {
      if (cancelled) return false;
      const measured = computeStepMeasurement(step, allowFallback);
      if (!measured) return false;

      if (checkScroll && lastScrolledStepRef.current !== stepIndex) {
        lastScrolledStepRef.current = stepIndex;
        const firstTop = Math.min(...measured.targetRects.map((r) => r.top));
        const maxBottom = Math.max(...measured.targetRects.map((r) => r.top + r.height));
        const vh = window.innerHeight;
        const isInHeader = step.id === 'species' || step.id === 'achievements-tree' || step.id === 'enclos-timers';

        if (isInHeader) {
          if (window.scrollY > 0) {
            window.scrollTo({ top: 0, behavior: 'auto' });
            return false; // Re-measure on next frame after scroll
          }
        } else if (maxBottom > vh - DOCK_RESERVE_PX && firstTop > 130) {
          const neededScroll = Math.min(maxBottom - (vh - DOCK_RESERVE_PX), firstTop - 110);
          if (neededScroll > 8) {
            window.scrollTo({ top: Math.max(0, window.scrollY + neededScroll), behavior: 'auto' });
            return false; // Re-measure on next frame after scroll
          }
        } else if (firstTop < 90 && window.scrollY > 0) {
          window.scrollTo({ top: Math.max(0, window.scrollY + firstTop - 110), behavior: 'auto' });
          return false;
        }
      }

      setDisplayed({ stepIndex, ...measured });
      return true;
    };

    const poll = () => {
      if (cancelled) return;
      attemptCount += 1;
      const allowFallback = attemptCount >= 20;
      const committed = tryCommit(allowFallback, true);
      if (!committed && attemptCount < 40) {
        rafId = window.requestAnimationFrame(poll);
      } else if (committed) {
        // One extra rAF settle after route switch / layout flush
        raf2Id = window.requestAnimationFrame(() => {
          if (!cancelled) {
            tryCommit(true, false);
          }
        });
      }
    };

    rafId = window.requestAnimationFrame(poll);

    const onViewportChange = () => {
      if (!cancelled) {
        tryCommit(true, false);
      }
    };
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);

    const observer = new MutationObserver(() => {
      if (!cancelled) {
        tryCommit(false, false);
      }
    });
    const rootEl = document.getElementById('root') ?? document.body;
    observer.observe(rootEl, {
      childList: true,
      subtree: true,
    });

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (raf2Id) window.cancelAnimationFrame(raf2Id);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
      observer.disconnect();
    };
  }, [phase, stepIndex, step, isRouteReady, computeStepMeasurement]);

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

  // Keyboard navigation during the tour: Escape exits to choice, Left/Right/Enter moves between steps
  useEffect(() => {
    if (phase !== 'tour') return;
    const isNextLocked = Boolean(
      step.advanceOnClickTarget && displayed?.targetRects.length && displayed?.targetInteractive
    );

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onSkipToChoice();
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'Enter' && tag === 'button') return;

      if (e.key === 'ArrowLeft' && stepIndex > 0) {
        e.preventDefault();
        onStepChange(stepIndex - 1);
      } else if ((e.key === 'ArrowRight' || e.key === 'Enter') && !isNextLocked) {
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
    displayed,
    stepIndex,
    onStepChange,
    onSkipToChoice,
  ]);

  if (showWelcomeSelector) {
    const welcomeChoices = [
      {
        id: 'beginner',
        title: isEn ? 'Start breeding' : "Débuter l'élevage",
        meta: isEn ? 'Guide + checklist' : 'Guide + checklist',
        description: isEn
          ? 'I am new to breeding or starting from scratch: 3 interactive guide chapters, then a guided tour or step-by-step checklist alongside the game.'
          : "Je découvre l'élevage ou je pars de zéro : bases interactives en 3 chapitres, puis visite guidée ou checklist en parallèle du jeu.",
        icon: <Compass className="h-4 w-4 shrink-0 text-[#f5b82e]" aria-hidden="true" />,
        onSelect: onStartBeginnerGuide,
      },
      {
        id: 'tour',
        title: isEn ? 'Discover the tool' : "Découvrir l'outil",
        meta: isEn ? '~1 min · guided tour' : '~1 min · visite guidée',
        description: isEn
          ? 'I already know breeding — walk me click by click through a pre-filled demo stable.'
          : "Je connais l'élevage, guide-moi clic par clic sur un élevage démo pré-rempli.",
        icon: <Play className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />,
        onSelect: onStartToolTour,
      },
      {
        id: 'direct',
        title: isEn ? 'Go straight to the tool' : "Accéder directement à l'outil",
        meta: isEn ? 'instant' : 'immédiat',
        description: isEn
          ? 'I already have my mounts — open an empty stable to import or enter my stock.'
          : "J'ai déjà mes montures, j'ouvre une étable vierge pour importer ou saisir mon stock.",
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
                  {isEn ? 'Welcome to Élevage.opti' : 'Bienvenue sur Élevage.opti'}
                </h2>
                <p className="mt-0.5 text-xs text-[#a1a1aa]">
                  {isEn
                    ? 'Choose your starting point for Dofus breeding.'
                    : "Choisis ton point de départ pour l'élevage Dofus."}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onDismissOnboarding}
              aria-label={
                isEn
                  ? 'Close and go straight to the tool'
                  : "Fermer et accéder directement à l'outil"
              }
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
              {isEn
                ? 'Or freely explore the demo stable without a tutorial'
                : "Ou explorer librement l'élevage démo sans tutoriel"}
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
                {isEn ? 'Tour finished' : 'Visite terminée'}
              </h2>
            </div>

            <button
              type="button"
              onClick={onRestartTour}
              className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#1a1d24] px-2.5 py-1 text-[0.7rem] font-semibold text-zinc-300 transition hover:border-white/25 hover:text-white"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              {isEn ? 'Replay' : 'Revoir'}
            </button>
          </div>

          <p className="text-xs leading-relaxed text-zinc-300">
            {isBackupReplay
              ? isEn
                ? 'Your personal data was safely backed up during the tour. Restore it now or start fresh.'
                : 'Tes données personnelles ont été mises de côté pendant la visite. Tu peux les restaurer maintenant ou repartir à zéro.'
              : isEn
              ? 'The Seemyool data shown is sample data. Choose whether to start from an empty stable with your own mounts or keep exploring this demo.'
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
                    <span>{isEn ? 'Restore my data' : 'Revenir à mes données'}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onChooseStartChecklist('dragodinde')}
                  className="flex w-full items-center justify-between gap-3 rounded-md border border-white/15 bg-[#1a1d24] px-3.5 py-2.5 text-left text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:bg-[#27272a]"
                >
                  <span>
                    {isEn
                      ? 'Start my first loop (empty stable + Checklist)'
                      : 'Lancer ma 1re boucle (étable vierge + Checklist)'}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onChooseReset('dragodinde')}
                  className="flex w-full items-center justify-between gap-3 rounded-md border border-white/15 bg-[#1a1d24] px-3.5 py-2.5 text-left text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:bg-[#27272a]"
                >
                  <span>
                    {isEn
                      ? 'Empty stable without checklist'
                      : 'Étable vierge sans checklist'}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onChooseStartChecklist()}
                  className="flex w-full items-center justify-between gap-3 rounded-md bg-[#f5b82e] px-3.5 py-2.5 text-left text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {isEn
                        ? 'Start my first loop (empty stable + Checklist)'
                        : 'Lancer ma 1re boucle (étable vierge + Checklist)'}
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => onChooseReset()}
                  className="flex w-full items-center justify-between gap-3 rounded-md border border-white/15 bg-[#1a1d24] px-3.5 py-2.5 text-left text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:bg-[#27272a]"
                >
                  <span className="inline-flex items-center gap-2">
                    <RotateCcw className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                    <span>
                      {isEn
                        ? 'Empty stable without checklist'
                        : 'Étable vierge sans checklist'}
                    </span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={onChooseKeepDemo}
                  className="flex w-full items-center justify-between gap-3 rounded-md border border-white/15 bg-[#1a1d24] px-3.5 py-2.5 text-left text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:bg-[#27272a]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Play className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                    <span>
                      {isEn
                        ? 'Continue with demo data'
                        : 'Continuer sur les données démo'}
                    </span>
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

  // Render the atomically committed step so text and spotlight NEVER desync or flash black
  if (!displayed) {
    return null;
  }

  const shownStepIndex = displayed.stepIndex;
  const shownStep = TUTORIAL_STEPS[shownStepIndex] ?? TUTORIAL_STEPS[0];
  const shownRects = displayed.targetRects;
  const shownNavRect = displayed.navTabRect;
  const isFirstStep = shownStepIndex === 0;
  const isLastStep = shownStepIndex === TUTORIAL_STEPS.length - 1;
  const isNextLocked = Boolean(
    shownStep.advanceOnClickTarget && shownRects.length > 0 && displayed.targetInteractive
  );

  return (
    <>
      {/* Dimming scrim with SVG mask leaving spotlight cutouts + active nav tab un-dimmed */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[60] h-full w-full"
      >
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {shownRects.map((sr, srIdx) => (
              <rect
                key={`mask-${shownStepIndex}-${srIdx}`}
                x={sr.left}
                y={sr.top}
                width={sr.width}
                height={sr.height}
                rx={10}
                fill="black"
              />
            ))}
            {shownNavRect && (
              <rect
                x={shownNavRect.left}
                y={shownNavRect.top}
                width={shownNavRect.width}
                height={shownNavRect.height}
                rx={6}
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="rgba(5, 6, 8, 0.72)"
          mask={`url(#${maskId})`}
        />
      </svg>

      {/* Click blocker during informational tour steps */}
      <div aria-hidden="true" className="fixed inset-0 z-[60]" />

      {/* Spotlight Frame(s) */}
      {shownRects.map((sr, srIdx) => (
        <div
          key={`frame-${shownStepIndex}-${srIdx}`}
          aria-hidden="true"
          className="pointer-events-none fixed z-[61] rounded-[10px] border-2 border-white/55 shadow-[0_0_0_1px_rgba(12,13,16,0.9),0_12px_32px_rgba(0,0,0,0.65)]"
          style={{
            top: sr.top,
            left: sr.left,
            width: sr.width,
            height: sr.height,
          }}
        />
      ))}

      {/* Subtle Active Menu Tab Highlight */}
      {shownNavRect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[61] rounded-md border border-white/40"
          style={{
            top: shownNavRect.top,
            left: shownNavRect.left,
            width: shownNavRect.width,
            height: shownNavRect.height,
          }}
        />
      )}

      {/* Fixed Bottom-Center Docked Card (Suivant → always stays under cursor) */}
      <div
        ref={boxRef}
        data-tutorial-overlay="true"
        role="dialog"
        aria-modal="false"
        aria-labelledby="tutorial-step-title"
        className="fixed bottom-4 left-1/2 z-[62] w-[min(92vw,560px)] -translate-x-1/2 max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl border border-white/20 bg-[#13151a]/95 px-4 py-3 text-[#f4f4f5] shadow-[0_20px_60px_rgba(0,0,0,0.88)] backdrop-blur-md"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-[#f5b82e]" aria-hidden="true" />
            <h2
              id="tutorial-step-title"
              className="text-sm font-bold leading-snug text-[#f4f4f5]"
            >
              {renderWithPhaseTags(isEn ? shownStep.titleEn : shownStep.title, 'bare')}
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-[0.6875rem] font-bold text-zinc-300 tabular-nums">
              {shownStepIndex + 1}/{TUTORIAL_STEPS.length}
            </span>
            <button
              type="button"
              onClick={onSkipToChoice}
              aria-label={isEn ? 'Skip tutorial' : 'Passer le tutoriel'}
              title={isEn ? 'Skip tutorial (Esc)' : 'Passer le tutoriel (Échap)'}
              className="rounded p-1 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">
          {renderWithPhaseTags(isEn ? shownStep.bodyEn : shownStep.body)}
        </p>

        {shownStep.legend && (
          <ul className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {shownStep.legend.map((item) => {
              const badge = URGENCY_BADGE_CONFIG[item.urgency];
              return (
                <li
                  key={item.urgency}
                  className="inline-flex items-center gap-1.5 text-[0.6875rem] leading-snug text-zinc-300"
                >
                  <span className={`${badge.className} shrink-0 whitespace-nowrap`}>
                    {badge.dotClassName && (
                      <span className={badge.dotClassName} aria-hidden="true" />
                    )}
                    <span>{isEn ? item.labelEn : item.label}</span>
                  </span>
                  <span className="text-zinc-400">
                    {isEn ? item.descriptionEn : item.description}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {shownStep.optimizationNote && (
          <p className="mt-1.5 flex items-start gap-1.5 rounded-md border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-[0.6875rem] leading-snug text-emerald-200">
            <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" aria-hidden="true" />
            <span>
              {renderWithPhaseTags(
                isEn
                  ? shownStep.optimizationNoteEn ?? shownStep.optimizationNote
                  : shownStep.optimizationNote
              )}
            </span>
          </p>
        )}

        <div className="mt-2.5 flex items-center justify-end gap-2 border-t border-white/10 pt-2">
          {!isFirstStep && (
            <button
              type="button"
              onClick={() => onStepChange(shownStepIndex - 1)}
              aria-label={isEn ? 'Previous step' : 'Étape précédente'}
              className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#1a1d24] px-2.5 py-1.5 text-xs font-semibold text-zinc-300 transition hover:border-white/25 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isEn ? 'Previous' : 'Précédent'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onSkipToChoice}
            className="rounded-md px-2.5 py-1.5 text-xs font-medium text-zinc-400 transition hover:bg-white/5 hover:text-zinc-200"
          >
            {isEn ? 'Skip' : 'Passer'}
          </button>
          <button
            type="button"
            disabled={isNextLocked}
            title={
              isNextLocked
                ? isEn
                  ? 'Click the highlighted button to continue'
                  : 'Clique sur le bouton surligné pour continuer'
                : undefined
            }
            onClick={() => {
              if (isNextLocked) return;
              if (isLastStep) {
                onSkipToChoice();
              } else {
                onStepChange(shownStepIndex + 1);
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-bold transition ${
              isNextLocked
                ? 'cursor-not-allowed border border-white/10 bg-[#1a1d24]/60 text-zinc-500 opacity-60'
                : 'bg-[#f5b82e] text-[#0c0d10] hover:bg-[#f7c54d]'
            }`}
          >
            <span>
              {isLastStep
                ? isEn
                  ? 'Finish'
                  : 'Terminer'
                : isEn
                ? 'Next'
                : 'Suivant'}
            </span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </>
  );
};
