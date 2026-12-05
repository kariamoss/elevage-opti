import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Check,
  Clock,
  Compass,
  Droplets,
  Fence,
  Hammer,
  Heart,
  HeartHandshake,
  HelpCircle,
  Keyboard,
  MapPin,
  Minus,
  Pause,
  Percent,
  Play,
  Plus,
  Recycle,
  Repeat,
  RotateCcw,
  Sparkles,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import { SPECIES_LIST, SPECIES_REGISTRY } from '../../data';
import { GaugeKey, TIERS } from '../../engine/enclosTimers';
import { computeTargetGenRate } from '../../engine/probabilities';
import { ActiveTab, useBreedingStore } from '../../store/useBreedingStore';
import { CaptureTravelCommand } from '../common/CaptureTravelCommand';
import { DofusAssetIcon } from '../common/DofusAssetIcon';
import { MountBadge } from '../common/MountBadge';

export type GuideTab = 'debuter' | 'enclos' | 'reproduction';

interface GuideViewProps {
  initialTab?: GuideTab;
}

const GUIDE_LAST_TAB_KEY = 'dofus_elevage_guide_subtab_v1';

function readLastGuideTab(): GuideTab | null {
  try {
    const raw = window.localStorage.getItem(GUIDE_LAST_TAB_KEY);
    if (raw === 'debuter' || raw === 'enclos' || raw === 'reproduction') {
      return raw;
    }
  } catch {
    // ignore
  }
  return null;
}

function saveLastGuideTab(tab: GuideTab): void {
  try {
    window.localStorage.setItem(GUIDE_LAST_TAB_KEY, tab);
  } catch {
    // ignore
  }
}

const TIER_DRAIN_ROWS = [
  {
    tierIdx: 0,
    rate: '10 / 10s',
    duration: '22h 13m 20s',
    range: '0 → 80k',
    icon: '/assets/dofus/carburant-extrait.png',
  },
  {
    tierIdx: 1,
    rate: '20 / 10s',
    duration: '8h 20m',
    range: '80k → 140k',
    icon: '/assets/dofus/carburant-philtre.png',
  },
  {
    tierIdx: 2,
    rate: '30 / 10s',
    duration: '3h 42m 13s',
    range: '140k → 180k',
    icon: '/assets/dofus/carburant-potion.png',
  },
  {
    tierIdx: 3,
    rate: '40 / 10s',
    duration: '1h 23m 20s',
    range: '180k → 200k',
    icon: '/assets/dofus/carburant-elixir.png',
  },
] as const;

const SPECIES_MOUNT_ASSETS: Record<string, string> = {
  dragodinde: '/assets/dofus/mount-dragodinde.png',
  muldo: '/assets/dofus/mount-muldo.png',
  volkorne: '/assets/dofus/mount-volkorne.png',
};

interface GuideGaugeInfo {
  key: GaugeKey;
  label: string;
  shortLabel: string;
  description: string;
  color: string;
  fillPct: number;
  textClass: string;
}

const ENCLOS_GAUGES: readonly GuideGaugeInfo[] = [
  {
    key: 'serNeg',
    label: 'Perte de sérénité',
    shortLabel: 'Sér. −',
    description: 'Fait baisser la sérénité (incompatible avec +).',
    color: '#c084fc',
    fillPct: 76,
    textClass: 'text-purple-300',
  },
  {
    key: 'serPos',
    label: 'Gain de sérénité',
    shortLabel: 'Sér. +',
    description: 'Fait monter la sérénité (incompatible avec −).',
    color: '#e879f9',
    fillPct: 38,
    textClass: 'text-fuchsia-300',
  },
  {
    key: 'endu',
    label: 'Endurance',
    shortLabel: 'Endurance',
    description: 'Monte tant que la sérénité est négative (−5 000 à −1).',
    color: '#fde047',
    fillPct: 50,
    textClass: 'text-yellow-300',
  },
  {
    key: 'matu',
    label: 'Maturité',
    shortLabel: 'Maturité',
    description: 'Monte tant que la sérénité est entre −2 000 et +2 000.',
    color: '#38bdf8',
    fillPct: 74,
    textClass: 'text-sky-300',
  },
  {
    key: 'amour',
    label: 'Amour',
    shortLabel: 'Amour',
    description: 'Monte tant que la sérénité est positive (0 à +5 000).',
    color: '#fb7185',
    fillPct: 64,
    textClass: 'text-rose-300',
  },
  {
    key: 'xp',
    label: 'Expérience',
    shortLabel: 'XP',
    description: 'Fait progresser le niveau de la monture en parallèle.',
    color: '#4ade80',
    fillPct: 82,
    textClass: 'text-emerald-300',
  },
];

const BREEDER_WORKSHOPS = [
  { city: 'Village Éleveurs', coords: '/travel -20,1' },
  { city: 'Bonta', coords: '/travel -30,-58' },
  { city: 'Brâkmar', coords: '/travel -25,38' },
  { city: 'Sufokia', coords: '/travel 19,23' },
] as const;

const CAPTURE_STEPS = [
  {
    step: '1',
    title: 'Équiper le filet',
    detail: (
      <>
        Dans l&apos;emplacement consommables de combat (<em>pierres d&apos;âme</em>).
      </>
    ),
  },
  {
    step: '2',
    title: 'Sort temporaire',
    detail: (
      <>
        <strong className="font-semibold text-[#f4f4f5]">
          Apprivoisement de monture
        </strong>{' '}
        apparaît (<span className="font-mono tabular-nums">1 PA · 1–7 PO</span> · sans LdV · 1×/combat).
      </>
    ),
  },
  {
    step: '3',
    title: 'Lancer en combat',
    detail: 'Cible la monture sauvage (zone 3 PO dès le filet niv. 150).',
  },
  {
    step: '4',
    title: 'Gagner le combat',
    detail: (
      <>
        <strong className="font-semibold text-emerald-300 font-mono tabular-nums">
          100 %
        </strong>{' '}
        de capture garantie à la victoire.
      </>
    ),
  },
] as const;

const NET_TIERS = [
  {
    level: 'Niv. 1',
    name: 'Universel',
    effect: 'Capture standard (monocible)',
    icon: '/assets/dofus/filet-universel.png',
  },
  {
    level: 'Niv. 100',
    name: 'Multiplicateur (×2)',
    effect: 'Double la monture capturée',
    icon: '/assets/dofus/filet-multiplicateur.png',
  },
  {
    level: 'Niv. 150',
    name: 'Renforcé',
    effect: 'Zone d’effet 3 PO',
    icon: '/assets/dofus/filet-renforce.png',
  },
  {
    level: 'Niv. 200',
    name: 'Multiplicateur renforcé',
    effect: 'Zone 3 PO + ×2',
    icon: '/assets/dofus/filet-multiplicateur-renforce.png',
  },
] as const;

const CAPTURE_FAQ = [
  {
    question: 'Sort du donjon Koulosse ?',
    answerPrefix: 'Non.',
    answerRest: 'Le sort s’obtient uniquement en équipant un filet.',
  },
  {
    question: 'Emplacement monture libre requis ?',
    answerPrefix: 'Non.',
    answerRest: 'Tu peux garder ta monture équipée pour capturer.',
  },
  {
    question: 'Capturer à plusieurs dans le même combat ?',
    answerPrefix: 'Oui,',
    answerRest: 'mais pas sur la même monture.',
  },
  {
    question: 'Monture dupliquée = même sexe ?',
    answerPrefix: 'Non.',
    answerRest: 'Un filet multiplicateur peut donner des sexes différents.',
  },
] as const;

interface BreedingStepItem {
  id: 'capture' | 'enclos' | 'mating' | 'cloning';
  step: string;
  title: string;
  statusBadge: string;
  statusClass: string;
  action: string;
  targetTab: ActiveTab;
  tabLabel: string;
  ctaLabel?: string;
  ingameHint: string;
}

const BREEDING_LOOP_STEPS: readonly BreedingStepItem[] = [
  {
    id: 'capture',
    step: '1',
    title: 'Capturer G1',
    statusBadge: 'Non féconde',
    statusClass: 'border-sky-400/30 bg-[#1a1d24] text-sky-300',
    action: 'Capture les sauvages G1 conseillées pour amorcer tes couples.',
    targetTab: 'enclosure',
    tabLabel: '4 Enclos · ou 1 Étable (Import)',
    ctaLabel: '4 Enclos',
    ingameHint:
      'Saisis tes captures G1 dès le retour en étable ou passe-les directement en enclos.',
  },
  {
    id: 'enclos',
    step: '2',
    title: 'Monter en enclos',
    statusBadge: 'Non féconde',
    statusClass: 'border-sky-400/30 bg-[#1a1d24] text-sky-300',
    action: 'Active jusqu’à 2 jauges d’enclos pour remplir Endu, Matu et Amour.',
    targetTab: 'enclosure',
    tabLabel: '4 Enclos',
    ingameHint:
      'Filtre « Non féconde » en jeu : monte uniquement les montures encore utiles au plan.',
  },
  {
    id: 'mating',
    step: '3',
    title: 'Accoupler',
    statusBadge: 'Féconde',
    statusClass: 'border-emerald-400/30 bg-[#1a1d24] text-emerald-300',
    action: 'Croise les paires prioritaires ; les parents deviennent Stériles.',
    targetTab: 'mating',
    tabLabel: '2 Accoupler',
    ingameHint:
      'Filtre « Féconde » en jeu : accouple et note +1 ♂, +1 ♀ ou +1 Échec.',
  },
  {
    id: 'cloning',
    step: '4',
    title: 'Cloner & Extraire',
    statusBadge: 'Stérile',
    statusClass: 'border-rose-400/30 bg-[#1a1d24] text-rose-300',
    action: 'Extrais les inutiles en carburants, puis clone les paires gardées.',
    targetTab: 'cloning',
    tabLabel: '3 Cloner',
    ingameHint:
      'Filtre « Stérile » en jeu : purge d’abord la section À détruire, puis clone 2 → 1.',
  },
];

const LEVEL_PRESETS = [35, 50, 67, 100, 167, 200] as const;

const SERENITY_AXIS_TICKS = [
  { value: -5000, pct: 0, label: '−5 000' },
  { value: -2000, pct: 30, label: '−2 000' },
  { value: 0, pct: 50, label: '0' },
  { value: 2000, pct: 70, label: '+2 000' },
  { value: 5000, pct: 100, label: '+5 000' },
] as const;

function formatSerenity(value: number): string {
  if (value === 0) return '0';
  const formatted = Math.abs(value).toLocaleString('fr-FR');
  return value < 0 ? `−${formatted}` : `+${formatted}`;
}

function getSerenityTip(serenity: number): string {
  if (serenity >= -2000 && serenity < 0) {
    return 'Zone idéale (−2 000 à −1) : Endurance et Maturité montent en parallèle à chaque cycle.';
  }
  if (serenity === 0) {
    return 'Point pivot (0) : Maturité et Amour montent ensemble. Utilise la jauge + pour rester positif.';
  }
  if (serenity > 0 && serenity <= 2000) {
    return 'Zone idéale (0 à +2 000) : Maturité et Amour progressent ensemble — deux jauges montent à la fois.';
  }
  if (serenity < -2000) {
    return 'Sérénité très négative : seule l’Endurance progresse. Active Gain de sérénité (+) pour rejoindre le sweet spot −2 000 à +2 000.';
  }
  return 'Sérénité très positive : seul l’Amour progresse. Active Perte de sérénité (−) pour rejoindre le sweet spot −2 000 à +2 000.';
}

function getRentabilityHint(
  level: number,
  rate: number,
  useOptimakina: boolean
): string {
  if (rate >= 100) {
    return useOptimakina
      ? 'Cap 100 % atteint avec Optimakina'
      : 'Cap 100 % atteint sans Optimakina';
  }
  if (level <= 35) return 'Gratuit en parallèle des stats d’enclos';
  if (level <= 55) return 'Bon compromis quotidien';
  if (level <= 75) return 'Cap 50/50 · tient dans 1 jauge T1 (Extrait)';
  if (level <= 115) return 'Plafond rentable sur G8–G10';
  if (level >= 167 && useOptimakina) return 'Cap 100 % avec Optimakina (coût XP élevé)';
  return 'Coût XP élevé · utile en fin de lignée G9–G10';
}

function renderGaugeGlyph(key: GaugeKey, className = 'h-4 w-4') {
  switch (key) {
    case 'serNeg':
      return <Minus className={className} aria-hidden="true" />;
    case 'serPos':
      return <Plus className={className} aria-hidden="true" />;
    case 'endu':
      return <Zap className={className} aria-hidden="true" />;
    case 'matu':
      return <Droplets className={className} aria-hidden="true" />;
    case 'amour':
      return <Heart className={className} aria-hidden="true" />;
    case 'xp':
      return (
        <span className="font-mono text-[0.6875rem] font-extrabold leading-none tracking-tight">
          XP
        </span>
      );
  }
}

interface StatRingProps {
  label: string;
  pct: number;
  color: string;
  isInRange: boolean;
  icon: React.ReactNode;
}

const StatRing: React.FC<StatRingProps> = ({
  label,
  pct,
  color,
  isInRange,
  icon,
}) => {
  const radius = 21;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.max(0, Math.min(100, pct)) / 100);

  return (
    <div
      className={`flex flex-col items-center gap-1 rounded-lg border px-2 py-2.5 transition duration-200 ${
        isInRange
          ? 'border-white/30 bg-[#1a1d24]'
          : 'border-white/10 bg-[#13151a] opacity-40'
      }`}
      style={isInRange ? { boxShadow: `0 0 14px ${color}22` } : undefined}
    >
      <div className="relative flex h-13 w-13 items-center justify-center">
        <svg viewBox="0 0 52 52" className="h-13 w-13 -rotate-90" aria-hidden="true">
          <circle
            cx="26"
            cy="26"
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.1)"
            strokeWidth="4"
          />
          <circle
            cx="26"
            cy="26"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-[stroke-dashoffset] duration-300 ease-out"
          />
        </svg>
        <span
          className="absolute inset-0 flex items-center justify-center"
          style={{ color }}
        >
          {icon}
        </span>
      </div>
      <span className="text-[0.6875rem] font-semibold text-zinc-300">{label}</span>
      <span
        className={`font-mono text-xs font-bold tabular-nums ${
          pct >= 100
            ? 'text-emerald-300'
            : isInRange
            ? 'text-[#f4f4f5]'
            : 'text-[#a1a1aa]'
        }`}
      >
        {pct}%
      </span>
    </div>
  );
};

export const GuideView: React.FC<GuideViewProps> = ({ initialTab }) => {
  const {
    state,
    hasAnyUserProgress,
    guideLaunchNonce,
    setActiveTab: setAppTab,
    startToolTour,
    startBeginnerGuide,
  } = useBreedingStore();

  const isBeginnerActive =
    state.onboarding.status === 'in_progress' &&
    state.onboarding.mode === 'beginner_guide';

  const [activeTab, setActiveTab] = useState<GuideTab>(() => {
    if (initialTab) return initialTab;
    if (isBeginnerActive || !hasAnyUserProgress) return 'debuter';
    return readLastGuideTab() ?? 'debuter';
  });

  const prevGuideNonceRef = useRef(guideLaunchNonce);
  useEffect(() => {
    if (guideLaunchNonce !== prevGuideNonceRef.current) {
      prevGuideNonceRef.current = guideLaunchNonce;
      setActiveTab('debuter');
      saveLastGuideTab('debuter');
    }
  }, [guideLaunchNonce]);

  const handleSelectTab = (tab: GuideTab) => {
    setActiveTab(tab);
    saveLastGuideTab(tab);
  };

  // Bloc 1 (standalone): Les 6 jauges d'un enclos
  const [activeGauges, setActiveGauges] = useState<GaugeKey[]>(['endu', 'matu']);

  // Bloc 2 (standalone): Sérénité & statut de la monture
  const [serenity, setSerenity] = useState<number>(-1000);
  const [enduPct, setEnduPct] = useState<number>(65);
  const [matuPct, setMatuPct] = useState<number>(45);
  const [amourPct, setAmourPct] = useState<number>(20);
  const [isSimPlaying, setIsSimPlaying] = useState<boolean>(false);

  // Escalier de sérénité pointer-drag state
  const stairRef = useRef<HTMLDivElement>(null);
  const isDraggingStairRef = useRef(false);

  // Reproduction tab interactive state
  const [selectedLoopId, setSelectedLoopId] =
    useState<BreedingStepItem['id']>('enclos');
  const [simLevel, setSimLevel] = useState<number>(
    () => state.settings[state.activeSpecies]?.parentLevel ?? 50
  );
  const [simOptimakina, setSimOptimakina] = useState<boolean>(false);
  const [simAlmanax, setSimAlmanax] = useState<boolean>(state.almanaxBonusActive);

  const isMountFeconde = enduPct >= 100 && matuPct >= 100 && amourPct >= 100;

  const toggleSimGauge = (key: GaugeKey) => {
    setActiveGauges((prev) => {
      if (prev.includes(key)) {
        return prev.filter((g) => g !== key);
      }
      let next = [...prev];
      if (key === 'serNeg') {
        next = next.filter((g) => g !== 'serPos');
      } else if (key === 'serPos') {
        next = next.filter((g) => g !== 'serNeg');
      }
      if (next.length >= 2) {
        next = next.slice(1);
      }
      return [...next, key];
    });
  };

  const stepSimulation = () => {
    if (serenity < 0) {
      setEnduPct((p) => Math.min(100, p + 10));
    }
    if (serenity >= -2000 && serenity <= 2000) {
      setMatuPct((p) => Math.min(100, p + 10));
    }
    if (serenity >= 0) {
      setAmourPct((p) => Math.min(100, p + 10));
    }
  };

  const resetSimulation = () => {
    setIsSimPlaying(false);
    setSerenity(-1000);
    setEnduPct(65);
    setMatuPct(45);
    setAmourPct(20);
  };

  const stepSimulationRef = useRef<() => void>(() => {});
  stepSimulationRef.current = stepSimulation;

  useEffect(() => {
    if (!isSimPlaying || activeTab !== 'enclos') return;
    const timer = window.setInterval(() => {
      stepSimulationRef.current();
    }, 550);
    return () => window.clearInterval(timer);
  }, [isSimPlaying, activeTab]);

  useEffect(() => {
    if (isSimPlaying && isMountFeconde) {
      setIsSimPlaying(false);
    }
  }, [isSimPlaying, isMountFeconde]);

  const updateSerenityFromPointer = (clientX: number) => {
    const el = stairRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const raw = -5000 + ratio * 10000;
    const snapped = Math.round(raw / 250) * 250;
    setSerenity(Math.max(-5000, Math.min(5000, snapped)));
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!isDraggingStairRef.current) return;
      updateSerenityFromPointer(e.clientX);
    };
    const onPointerUp = () => {
      isDraggingStairRef.current = false;
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const enduZoneActive = serenity < 0;
  const matuZoneActive = serenity >= -2000 && serenity <= 2000;
  const amourZoneActive = serenity >= 0;
  const serenityPct = ((serenity + 5000) / 10000) * 100;
  const bipolarLeftPct = serenity < 0 ? serenityPct : 50;
  const bipolarWidthPct = Math.abs(serenityPct - 50);

  // Reproduction tab simulator math
  const baseRate = computeTargetGenRate(simLevel, simLevel, false, false);
  const simRate = computeTargetGenRate(simLevel, simLevel, simOptimakina, simAlmanax);
  const optiDelta = simOptimakina ? Math.max(0, Math.min(20, 100 - baseRate)) : 0;
  const almaDelta = simAlmanax
    ? Math.max(0, Math.min(20, 100 - baseRate - optiDelta))
    : 0;
  const simAvgAttempts = (100 / simRate).toFixed(1);
  const simLevelPct = ((simLevel - 1) / 199) * 100;

  const amandeNode = SPECIES_REGISTRY.dragodinde.byId['amande'];
  const doreeNode = SPECIES_REGISTRY.dragodinde.byId['doree'];
  const rousseNode = SPECIES_REGISTRY.dragodinde.byId['rousse'];
  const selectedLoopStep =
    BREEDING_LOOP_STEPS.find((s) => s.id === selectedLoopId) ?? BREEDING_LOOP_STEPS[1];

  const tabs: { id: GuideTab; label: string; icon: React.ReactNode }[] = [
    {
      id: 'debuter',
      label: 'Débuter & Capture',
      icon: <Compass className="h-3.5 w-3.5 shrink-0" />,
    },
    {
      id: 'enclos',
      label: 'Enclos & Sérénité',
      icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
    },
    {
      id: 'reproduction',
      label: 'Reproduction & Clonage',
      icon: <Repeat className="h-3.5 w-3.5 shrink-0" />,
    },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Top Bar: Title + Replay Controls + Chronological 3-Tab Navigation */}
      <section
        className="space-y-3 rounded-xl border border-white/10 bg-[#13151a] p-4"
        aria-label="Navigation du guide"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <BookOpen className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
            <h1 className="text-base font-bold text-[#f4f4f5]">
              Guide &amp; Aide-mémoire
            </h1>
            {isBeginnerActive && (
              <span className="rounded border border-white/[0.28] bg-[#27272a] px-2 py-0.5 text-[0.6875rem] font-semibold text-[#f4f4f5]">
                Parcours débutant actif
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={startToolTour}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-[#f4f4f5] transition hover:border-white/[0.28] hover:bg-[#27272a]"
            >
              <Play className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
              <span>Lancer le tour de l&apos;outil (démo)</span>
            </button>

            <button
              type="button"
              onClick={startBeginnerGuide}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-3 py-1.5 text-xs font-semibold text-[#f4f4f5] transition hover:border-white/[0.28] hover:bg-[#27272a]"
            >
              <Compass className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
              <span>Guide débutant 3.7</span>
            </button>
          </div>
        </div>

        <div className="border-t border-white/10 pt-3">
          <div
            role="tablist"
            aria-label="Étapes du guide"
            className="grid grid-cols-1 gap-1 rounded-lg border border-white/10 bg-[#0c0d10] p-1 text-xs sm:inline-grid sm:grid-cols-3"
          >
            {tabs.map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  id={`guide-tab-${tab.id}`}
                  aria-selected={isSelected}
                  aria-controls={`guide-panel-${tab.id}`}
                  onClick={() => handleSelectTab(tab.id)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 whitespace-nowrap transition ${
                    isSelected
                      ? 'border-white/[0.28] bg-[#27272a] font-semibold text-[#f4f4f5]'
                      : 'border-transparent font-medium text-[#a1a1aa] hover:bg-[#1a1d24] hover:text-[#f4f4f5]'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* =====================================================================
          SOUS-ONGLET 1 — DÉBUTER & CAPTURE
          ===================================================================== */}
      {activeTab === 'debuter' && (
        <div
          role="tabpanel"
          id="guide-panel-debuter"
          aria-labelledby="guide-tab-debuter"
          className="space-y-6"
        >
          {/* BLOC A — Les 3 familles & le métier Éleveur */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Gauche: Les 3 familles de montures */}
            <section className="flex flex-col justify-between space-y-4 rounded-xl border border-white/10 bg-[#13151a] p-5">
              <div className="space-y-3">
                <h2 className="flex items-center gap-2 text-base font-bold text-[#f4f4f5]">
                  <Sparkles className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                  <span>Les 3 familles de montures</span>
                </h2>

                <div className="space-y-2">
                  {SPECIES_LIST.map((spId) => {
                    const m = SPECIES_REGISTRY[spId];
                    const sampleNode = m.nodes[0];
                    const mountAsset = SPECIES_MOUNT_ASSETS[spId];
                    return (
                      <div
                        key={spId}
                        className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-2 text-xs"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#13151a] p-0.5">
                            <DofusAssetIcon
                              src={mountAsset}
                              alt={m.labelPlural}
                              size={36}
                              className="h-9 w-9"
                              fallback={
                                <span
                                  className="h-4 w-4 rounded-full ring-1 ring-white/25"
                                  style={{
                                    backgroundColor: sampleNode?.colors[0] ?? '#a1a1aa',
                                  }}
                                  aria-hidden="true"
                                />
                              }
                            />
                          </div>
                          <span className="font-bold text-[#f4f4f5]">{m.labelPlural}</span>
                        </div>
                        <div className="flex items-center gap-2 font-mono tabular-nums">
                          <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 text-[0.6875rem] font-semibold text-zinc-200">
                            {m.baseBonus}
                          </span>
                          <span className="text-[0.6875rem] text-[#a1a1aa]">
                            {m.nodes.length} couleurs
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <p className="rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-2 font-mono text-xs text-zinc-300 tabular-nums">
                Niv. 1 → 200 · S&apos;équipe dès le niv. 60 (abonné).
              </p>
            </section>

            {/* Droite: Monter le métier Éleveur sans se ruiner */}
            <section className="space-y-3.5 rounded-xl border border-white/10 bg-[#13151a] p-5">
              <div className="space-y-1">
                <h2 className="flex items-center gap-2 text-base font-bold text-[#f4f4f5]">
                  <Hammer className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                  <span>Monter le métier Éleveur sans se ruiner</span>
                </h2>
                <p className="text-xs text-[#a1a1aa]">
                  Ne craft pas en boucle : l&apos;élevage actif fournit l&apos;essentiel de
                  l&apos;XP métier.
                </p>
              </div>

              <ol className="space-y-1.5 rounded-lg border border-white/10 bg-[#0c0d10] p-3 text-xs text-zinc-300 tabular-nums">
                <li>
                  <strong className="font-semibold text-[#f4f4f5]">1. Captures :</strong>{' '}
                  <span className="font-mono text-zinc-200">30 XP</span> / monture
                </li>
                <li>
                  <strong className="font-semibold text-[#f4f4f5]">2. Naissances :</strong>{' '}
                  XP croissante selon la génération
                </li>
                <li>
                  <strong className="font-semibold text-[#f4f4f5]">3. Craft utile :</strong>{' '}
                  filets, carburants, makinas
                </li>
              </ol>

              <div className="space-y-1.5">
                <span className="block text-[0.6875rem] font-semibold text-[#a1a1aa]">
                  Ateliers des éleveurs
                </span>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {BREEDER_WORKSHOPS.map((w) => (
                    <div
                      key={w.city}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0c0d10] px-2.5 py-1.5 text-xs"
                    >
                      <span className="truncate font-semibold text-zinc-200">{w.city}</span>
                      <div className="shrink-0">
                        <CaptureTravelCommand
                          travel={{ display: w.coords, copy: w.coords }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>

          {/* BLOC B — Capturer une monture en 4 étapes */}
          <section className="space-y-4 rounded-xl border border-white/10 bg-[#13151a] p-5 sm:p-6">
            <h2 className="text-base font-bold text-[#f4f4f5]">
              Capturer une monture en 4 étapes
            </h2>

            <div className="grid grid-cols-1 items-stretch gap-2.5 md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]">
              {CAPTURE_STEPS.map((item, idx) => (
                <React.Fragment key={item.step}>
                  <div className="flex flex-col justify-between gap-2 rounded-xl border border-white/10 bg-[#0c0d10] p-3.5">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#f4f4f5]">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-white/10 bg-[#1a1d24] font-mono text-[0.6875rem] font-bold text-zinc-200 tabular-nums">
                          {item.step}
                        </span>
                        <span>{item.title}</span>
                      </div>
                      <p className="text-xs leading-relaxed text-zinc-300">{item.detail}</p>
                    </div>
                  </div>
                  {idx < CAPTURE_STEPS.length - 1 && (
                    <div
                      aria-hidden="true"
                      className="hidden items-center justify-center md:flex"
                    >
                      <ArrowRight className="h-4 w-4 text-zinc-500" />
                    </div>
                  )}
                </React.Fragment>
              ))}
            </div>

            <div className="space-y-2 border-t border-white/10 pt-4">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {NET_TIERS.map((net) => (
                  <div
                    key={net.level}
                    className="flex items-start gap-2.5 rounded-lg border border-white/10 bg-[#0c0d10] px-3 py-2.5 text-xs tabular-nums"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-white/10 bg-[#13151a] p-1">
                      <DofusAssetIcon
                        src={net.icon}
                        alt={`Filet ${net.name}`}
                        size={28}
                        className="h-7 w-7"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold leading-snug text-[#f4f4f5]">
                          {net.name}
                        </span>
                        <span className="shrink-0 whitespace-nowrap rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold text-zinc-300">
                          {net.level}
                        </span>
                      </div>
                      <p className="mt-1 text-[#a1a1aa]">{net.effect}</p>
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[0.75rem] text-[#a1a1aa]">
                Les filets <span className="font-mono text-zinc-300">Niv. 100+</span> exigent
                à la fois le niveau de personnage <strong className="text-zinc-200">et</strong>{' '}
                le niveau de métier Éleveur.
              </p>
            </div>
          </section>

          {/* BLOC C — Zones de capture G1 */}
          <section className="space-y-3 rounded-xl border border-white/10 bg-[#13151a] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold text-[#f4f4f5]">
                <MapPin className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                <span>Zones de capture G1</span>
              </h2>
              <span className="text-xs text-[#a1a1aa]">
                Clic pour copier /zaap + /travel
              </span>
            </div>

            <div className="space-y-2">
              {SPECIES_LIST.map((spId) => {
                const m = SPECIES_REGISTRY[spId];
                const zoneLabel =
                  spId === 'dragodinde' ? 'Territoire sauvage' : m.captureZone;
                return (
                  <div
                    key={spId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-2 text-xs sm:flex-nowrap"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="w-24 shrink-0 font-semibold text-[#f4f4f5]">
                        {m.labelPlural}
                      </span>
                      <span className="truncate text-[#a1a1aa]">{zoneLabel}</span>
                    </div>
                    <div className="shrink-0">
                      <CaptureTravelCommand travel={m.captureTravel} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* BLOC D — Pièges 3.7 / Questions fréquentes */}
          <section className="space-y-3 rounded-xl border border-white/10 bg-[#13151a] p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-base font-bold text-[#f4f4f5]">
              <HelpCircle className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
              <span>Pièges 3.7 &amp; Questions fréquentes</span>
            </h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {CAPTURE_FAQ.map((faq) => (
                <div
                  key={faq.question}
                  className="rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-2.5 text-xs leading-relaxed"
                >
                  <p className="font-semibold text-[#f4f4f5]">{faq.question}</p>
                  <p className="mt-0.5 text-zinc-300">
                    <strong className="font-bold text-[#f4f4f5]">
                      {faq.answerPrefix}
                    </strong>{' '}
                    {faq.answerRest}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* =====================================================================
          SOUS-ONGLET 2 — ENCLOS & SÉRÉNITÉ
          ===================================================================== */}
      {activeTab === 'enclos' && (
        <div
          role="tabpanel"
          id="guide-panel-enclos"
          aria-labelledby="guide-tab-enclos"
          className="space-y-6"
        >
          {/* Bandeau synthétique 3.7 */}
          <section
            aria-label="Règles des enclos 3.7"
            className="space-y-2.5 rounded-xl border border-white/10 bg-[#13151a] p-4 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 tabular-nums">
                <span className="rounded-md border border-white/10 bg-[#0c0d10] px-2.5 py-1 font-medium text-zinc-200">
                  Village des Éleveurs (fini les enclos privés)
                </span>
                <span className="rounded-md border border-white/10 bg-[#0c0d10] px-2.5 py-1 font-medium text-zinc-200">
                  6 enclos (+1 tous les 40 niv. métier)
                </span>
                <span className="rounded-md border border-white/10 bg-[#0c0d10] px-2.5 py-1 font-medium text-zinc-200">
                  10 montures / enclos · 500 en étable
                </span>
                <span className="rounded-md border border-white/10 bg-[#0c0d10] px-2.5 py-1 font-medium text-zinc-200">
                  Métier lié au compte
                </span>
              </div>
              <div className="shrink-0">
                <CaptureTravelCommand travel={{ display: '/zaap -16,1', copy: '/zaap -16,1' }} />
              </div>
            </div>

            <div className="inline-flex flex-wrap items-center gap-2 rounded-md border border-white/10 bg-[#0c0d10] px-2.5 py-1 text-zinc-300">
              <kbd className="rounded border border-white/15 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[0.6875rem] font-bold text-[#f4f4f5]">
                D
              </kbd>
              <span>
                Touche D : ajoute des carburants à distance depuis n&apos;importe où
              </span>
            </div>
          </section>

          {/* SECTION A — Les 6 jauges d'un enclos (100% autonome) */}
          <section className="space-y-4 rounded-xl border border-white/10 bg-[#13151a] p-5 sm:p-6">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[#f4f4f5]">
                Les 6 jauges d&apos;un enclos
              </h2>
              <p className="text-xs sm:text-[0.8125rem] text-[#a1a1aa]">
                Un enclos Dofus 3.7 possède 6 jauges et tu peux en activer jusqu&apos;à{' '}
                <strong className="font-semibold text-[#f4f4f5]">2 en même temps</strong> (Perte et
                Gain de sérénité sont mutuellement exclusives).
              </p>
            </div>

            <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-[1.05fr_1fr]">
              {/* Left: Mini-panneau Enclos mimétique */}
              <div className="rounded-xl border border-white/15 bg-[#0c0d10] p-4 sm:p-5">
                <div className="flex items-center gap-3 pb-4">
                  <span className="h-px flex-1 bg-white/10" aria-hidden="true" />
                  <span className="rounded-md border border-white/10 bg-[#13151a] px-3 py-0.5 text-xs font-bold tracking-wide text-[#f4f4f5]">
                    Enclos
                  </span>
                  <span className="h-px flex-1 bg-white/10" aria-hidden="true" />
                </div>

                <div className="grid grid-cols-6 gap-2 sm:gap-3">
                  {ENCLOS_GAUGES.map((g) => {
                    const isActive = activeGauges.includes(g.key);
                    return (
                      <button
                        key={g.key}
                        type="button"
                        aria-pressed={isActive}
                        aria-label={`${g.label} (${isActive ? 'activée' : 'inactive'})`}
                        onClick={() => toggleSimGauge(g.key)}
                        className="group flex flex-col items-center focus:outline-none"
                      >
                        <span
                          className={`relative flex h-40 w-7 sm:w-8 flex-col justify-end rounded-md border p-1 transition ${
                            isActive
                              ? 'border-white/55 bg-[#1a1d24] ring-1 ring-white/30'
                              : 'border-white/10 bg-[#13151a] opacity-30 group-hover:border-white/25 group-hover:opacity-75'
                          }`}
                          style={
                            isActive ? { boxShadow: `0 0 14px ${g.color}38` } : undefined
                          }
                        >
                          {isActive && (
                            <span
                              className="absolute -top-2 left-1/2 -translate-x-1/2 rounded border border-white/30 bg-[#27272a] px-1 py-px font-mono text-[0.5625rem] font-bold leading-none text-[#f4f4f5]"
                              aria-hidden="true"
                            >
                              ON
                            </span>
                          )}
                          <span
                            className="w-full rounded-[3px] transition-all duration-300"
                            style={{
                              height: `${g.fillPct}%`,
                              backgroundColor: g.color,
                              opacity: isActive ? 1 : 0.45,
                            }}
                          />
                        </span>

                        <span
                          className={`mt-2.5 flex h-8 w-8 items-center justify-center rounded-full border transition ${
                            isActive
                              ? 'border-white/45 bg-[#27272a]'
                              : 'border-white/10 bg-[#13151a] opacity-35 group-hover:border-white/30 group-hover:opacity-80'
                          }`}
                          style={{ color: g.color }}
                        >
                          {renderGaugeGlyph(g.key, 'h-4 w-4')}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Accolade "ou" reliant exactement le centre des icônes - et + */}
                <div className="mt-1.5 grid grid-cols-6 gap-2 sm:gap-3">
                  <div className="col-span-2 flex flex-col items-center">
                    <div className="h-2.5 w-1/2 rounded-b-sm border-b border-l border-r border-white/30" />
                    <span className="-mt-2 bg-[#0c0d10] px-1.5 font-mono text-[0.6875rem] font-semibold text-zinc-300">
                      ou
                    </span>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs">
                  <span className="text-[#a1a1aa]">Clique pour activer</span>
                  <span className="font-mono font-bold text-[#f4f4f5] tabular-nums">
                    {activeGauges.length} / 2 jauges activées
                  </span>
                </div>
              </div>

              {/* Right: Légende vivante des 6 jauges */}
              <div className="space-y-2">
                {ENCLOS_GAUGES.map((g) => {
                  const isActive = activeGauges.includes(g.key);
                  return (
                    <button
                      key={g.key}
                      type="button"
                      onClick={() => toggleSimGauge(g.key)}
                      className={`flex w-full items-start gap-3 rounded-lg border px-3 py-2 text-left transition ${
                        isActive
                          ? 'border-white/[0.28] bg-[#1a1d24]'
                          : 'border-white/[0.06] bg-[#0c0d10]/70 opacity-65 hover:border-white/15 hover:opacity-95'
                      }`}
                    >
                      <span
                        className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/15 bg-[#13151a]"
                        style={{ color: g.color }}
                      >
                        {renderGaugeGlyph(g.key, 'h-3.5 w-3.5')}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs font-bold ${g.textClass}`}>
                            {g.label}
                          </span>
                          {isActive && (
                            <span className="rounded border border-white/15 bg-[#27272a] px-1.5 py-0.5 font-mono text-[0.625rem] font-semibold text-[#f4f4f5]">
                              Active
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-zinc-300">{g.description}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* SECTION B — Sérénité & statut de la monture (100% autonome) */}
          <section className="space-y-4 rounded-xl border border-white/10 bg-[#13151a] p-5 sm:p-6">
            <div className="space-y-2.5">
              <h2 className="text-base font-bold text-[#f4f4f5]">
                Sérénité &amp; statut de la monture
              </h2>

              {/* Équation visuelle 20 000 + 20 000 + 20 000 = Monture féconde */}
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-2 text-xs font-semibold tabular-nums">
                <span className="inline-flex items-center gap-1 text-yellow-300">
                  <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Endurance</span>
                  <span className="font-mono">20 000</span>
                </span>
                <span className="font-mono text-zinc-500">+</span>
                <span className="inline-flex items-center gap-1 text-sky-300">
                  <Droplets className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Maturité</span>
                  <span className="font-mono">20 000</span>
                </span>
                <span className="font-mono text-zinc-500">+</span>
                <span className="inline-flex items-center gap-1 text-rose-300">
                  <Heart className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Amour</span>
                  <span className="font-mono">20 000</span>
                </span>
                <span className="font-mono text-zinc-500">=</span>
                <span className="inline-flex items-center gap-1 rounded border border-emerald-400/35 bg-emerald-500/10 px-2 py-0.5 font-bold text-emerald-300">
                  <Check className="h-3 w-3" aria-hidden="true" />
                  <span>Monture féconde</span>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[340px_1fr]">
              {/* Left: Fiche Monture factice */}
              <div className="space-y-3.5 rounded-xl border border-white/15 bg-[#0c0d10] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1.5">
                    {rousseNode ? (
                      <MountBadge node={rousseNode} sex="M" compact />
                    ) : (
                      <span className="text-sm font-bold text-[#f4f4f5]">
                        Dragodinde Rousse · Gén. 1 · ♂
                      </span>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-mono text-[0.6875rem] text-[#a1a1aa] tabular-nums whitespace-nowrap">
                        Dragodinde · Niv. 1
                      </p>
                      <span
                        className={`shrink-0 rounded border px-2 py-0.5 text-[0.6875rem] font-bold ${
                          isMountFeconde
                            ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300'
                            : 'border-sky-400/30 bg-[#1a1d24] text-sky-300'
                        }`}
                      >
                        {isMountFeconde ? '✓ Féconde' : 'Non féconde'}
                      </span>
                    </div>
                  </div>
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#13151a] p-0.5">
                    <DofusAssetIcon
                      src="/assets/dofus/mount-dragodinde.png"
                      alt="Dragodinde Rousse"
                      size={44}
                      className="h-11 w-11"
                    />
                  </div>
                </div>

                {/* 3 SVG progress rings highlighted directly by the serenity band */}
                <div className="grid grid-cols-3 gap-2">
                  <StatRing
                    label="Endurance"
                    pct={enduPct}
                    color="#fde047"
                    isInRange={enduZoneActive}
                    icon={<Zap className="h-4 w-4" aria-hidden="true" />}
                  />
                  <StatRing
                    label="Maturité"
                    pct={matuPct}
                    color="#38bdf8"
                    isInRange={matuZoneActive}
                    icon={<Droplets className="h-4 w-4" aria-hidden="true" />}
                  />
                  <StatRing
                    label="Amour"
                    pct={amourPct}
                    color="#fb7185"
                    isInRange={amourZoneActive}
                    icon={<Heart className="h-4 w-4" aria-hidden="true" />}
                  />
                </div>

                {/* Bipolar horizontal serenity bar centered at 0 */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-300">Sérénité</span>
                    <span className="font-mono font-bold text-[#f4f4f5] tabular-nums">
                      {formatSerenity(serenity)}
                    </span>
                  </div>
                  <div className="relative h-2.5 overflow-hidden rounded-full border border-white/10 bg-[#13151a]">
                    {bipolarWidthPct > 0 && (
                      <div
                        className={`absolute inset-y-0 transition-all duration-200 ${
                          serenity < 0
                            ? 'bg-gradient-to-l from-purple-500/80 to-amber-300/80'
                            : 'bg-gradient-to-r from-pink-400/80 to-rose-500/85'
                        }`}
                        style={{
                          left: `${bipolarLeftPct}%`,
                          width: `${bipolarWidthPct}%`,
                        }}
                      />
                    )}
                    <span
                      className="absolute inset-y-0 w-px bg-white/45"
                      style={{ left: '50%' }}
                      aria-hidden="true"
                    />
                    <span
                      className="absolute top-0 bottom-0 w-1 rounded-full bg-[#f4f4f5]"
                      style={{
                        left: `clamp(0px, calc(${serenityPct}% - 2px), calc(100% - 4px))`,
                      }}
                      aria-hidden="true"
                    />
                  </div>
                </div>

                {/* Simuler / +1 étape / Réinitialiser controls */}
                <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={() => setIsSimPlaying((p) => !p)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#f5b82e] px-2.5 py-1.5 text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
                  >
                    {isSimPlaying ? (
                      <>
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Simuler</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={stepSimulation}
                    className="rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1.5 font-mono text-xs font-semibold text-[#f4f4f5] transition hover:border-white/[0.28] hover:bg-[#27272a]"
                  >
                    +1 étape
                  </button>
                  <button
                    type="button"
                    onClick={resetSimulation}
                    aria-label="Réinitialiser la monture de test"
                    title="Réinitialiser"
                    className="rounded-md border border-white/10 bg-[#1a1d24] p-1.5 text-zinc-300 transition hover:border-white/25 hover:bg-[#27272a] hover:text-[#f4f4f5]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Right: Escalier de sérénité (3 staggered bands) */}
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <label
                      htmlFor="guide-stair-range"
                      className="font-semibold text-zinc-300"
                    >
                      Plages de sérénité (clique ou glisse sur le diagramme)
                    </label>
                    <span className="font-mono text-[0.6875rem] text-[#a1a1aa] tabular-nums">
                      −5 000 à +5 000
                    </span>
                  </div>

                  <div
                    ref={stairRef}
                    onPointerDown={(e) => {
                      isDraggingStairRef.current = true;
                      updateSerenityFromPointer(e.clientX);
                    }}
                    className="relative cursor-ew-resize select-none rounded-xl border border-white/10 bg-[#0c0d10] px-3 pb-3 pt-8 transition focus-within:ring-2 focus-within:ring-[#f5b82e]/75"
                  >
                    <input
                      id="guide-stair-range"
                      type="range"
                      min={-5000}
                      max={5000}
                      step={250}
                      value={serenity}
                      onChange={(e) => setSerenity(Number(e.target.value))}
                      className="sr-only"
                    />
                    {/* Floating serenity value pill aligned to cursor */}
                    <div
                      className="pointer-events-none absolute top-1.5 z-20 -translate-x-1/2 rounded border border-white/25 bg-[#27272a] px-2 py-0.5 font-mono text-[0.6875rem] font-bold text-[#f4f4f5] tabular-nums shadow"
                      style={{
                        left: `clamp(2.25rem, ${serenityPct}%, calc(100% - 2.25rem))`,
                      }}
                    >
                      {formatSerenity(serenity)}
                    </div>

                    <div className="relative space-y-2.5">
                      {SERENITY_AXIS_TICKS.slice(1, -1).map((tick) => (
                        <div
                          key={tick.value}
                          aria-hidden="true"
                          className="pointer-events-none absolute bottom-0 top-0 border-l border-dashed border-white/10"
                          style={{ left: `${tick.pct}%` }}
                        />
                      ))}

                      {/* Vertical active cursor line crossing the 3 bands (behind labels z-10 vs z-20) */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -top-2 bottom-0 z-10 w-0.5 cursor-ew-resize bg-[#f4f4f5] shadow-[0_0_8px_rgba(244,244,245,0.75)]"
                        style={{
                          left: `clamp(0px, calc(${serenityPct}% - 1px), calc(100% - 2px))`,
                        }}
                      >
                        <span className="absolute left-1/2 top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize rounded-full border-2 border-[#0c0d10] bg-[#f4f4f5] shadow-[0_0_8px_rgba(0,0,0,0.8)]" />
                      </div>

                      {/* Band 1: Endurance (0% -> 50%) */}
                      <div className="relative h-12 rounded-lg border border-white/[0.06] bg-[#13151a]/60">
                        <div
                          className={`absolute inset-y-0 left-0 flex w-1/2 flex-col justify-center rounded-lg border px-2.5 transition ${
                            enduZoneActive
                              ? 'border-yellow-400/60 bg-yellow-400/12 text-[#f4f4f5]'
                              : 'border-white/10 bg-[#13151a] text-zinc-500'
                          }`}
                        >
                          <div className="relative z-20 inline-flex w-fit max-w-full items-center gap-1.5 rounded bg-[#0c0d10]/75 px-1 text-[0.6875rem] font-bold tracking-wide">
                            <Zap
                              className={`h-3 w-3 shrink-0 ${
                                enduZoneActive ? 'text-yellow-300' : 'text-zinc-500'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="truncate">ENDURANCE</span>
                          </div>
                          <span className="relative z-20 w-fit max-w-full truncate rounded bg-[#0c0d10]/65 px-1 text-[0.6875rem] opacity-90">
                            Sérénité négative
                          </span>
                        </div>
                      </div>

                      {/* Band 2: Maturité (30% -> 70%) */}
                      <div className="relative h-12 rounded-lg border border-white/[0.06] bg-[#13151a]/60">
                        <div
                          className={`absolute inset-y-0 flex flex-col justify-center rounded-lg border px-2.5 transition ${
                            matuZoneActive
                              ? 'border-sky-400/65 bg-sky-400/12 text-[#f4f4f5]'
                              : 'border-white/10 bg-[#13151a] text-zinc-500'
                          }`}
                          style={{ left: '30%', width: '40%' }}
                        >
                          <div className="relative z-20 inline-flex w-fit max-w-full items-center gap-1.5 rounded bg-[#0c0d10]/75 px-1 text-[0.6875rem] font-bold tracking-wide">
                            <Droplets
                              className={`h-3 w-3 shrink-0 ${
                                matuZoneActive ? 'text-sky-300' : 'text-zinc-500'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="truncate">MATURITÉ</span>
                          </div>
                          <span className="relative z-20 w-fit max-w-full truncate rounded bg-[#0c0d10]/65 px-1 font-mono text-[0.6875rem] opacity-90 tabular-nums">
                            −2 000 à +2 000
                          </span>
                        </div>
                      </div>

                      {/* Band 3: Amour (50% -> 100%) */}
                      <div className="relative h-12 rounded-lg border border-white/[0.06] bg-[#13151a]/60">
                        <div
                          className={`absolute inset-y-0 right-0 flex w-1/2 flex-col justify-center rounded-lg border px-2.5 transition ${
                            amourZoneActive
                              ? 'border-rose-400/65 bg-rose-400/12 text-[#f4f4f5]'
                              : 'border-white/10 bg-[#13151a] text-zinc-500'
                          }`}
                        >
                          <div className="relative z-20 inline-flex w-fit max-w-full items-center gap-1.5 rounded bg-[#0c0d10]/75 px-1 text-[0.6875rem] font-bold tracking-wide">
                            <Heart
                              className={`h-3 w-3 shrink-0 ${
                                amourZoneActive ? 'text-rose-300' : 'text-zinc-500'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="truncate">AMOUR</span>
                          </div>
                          <span className="relative z-20 w-fit max-w-full truncate rounded bg-[#0c0d10]/65 px-1 text-[0.6875rem] opacity-90">
                            Sérénité positive
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Interactive axis quick-tick buttons */}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-1.5 border-t border-white/10 pt-2.5">
                      {SERENITY_AXIS_TICKS.map((tick) => {
                        const active = serenity === tick.value;
                        return (
                          <button
                            key={tick.value}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSerenity(tick.value);
                            }}
                            className={`rounded border px-2 py-0.5 font-mono text-[0.6875rem] tabular-nums transition ${
                              active
                                ? 'border-white/[0.28] bg-[#27272a] font-bold text-[#f4f4f5]'
                                : 'border-white/10 bg-[#13151a] text-[#a1a1aa] hover:border-white/25 hover:text-[#f4f4f5]'
                            }`}
                          >
                            {tick.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Adaptive Astuce box */}
                <div className="space-y-1.5 rounded-lg border border-white/10 bg-[#0c0d10] p-3.5 text-xs leading-relaxed">
                  <span className="inline-block rounded border border-white/15 bg-[#1a1d24] px-2 py-0.5 font-mono text-[0.6875rem] font-bold text-emerald-300">
                    ASTUCE
                  </span>
                  <p className="text-zinc-200">{getSerenityTip(serenity)}</p>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION C — Carburants d'enclos (200k max) */}
          <section className="space-y-4 rounded-xl border border-white/10 bg-[#13151a] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#f4f4f5]">
                Carburants d&apos;enclos (200k max)
              </h2>
              <span className="rounded border border-white/10 bg-[#0c0d10] px-2.5 py-1 font-mono text-xs font-semibold text-zinc-200 tabular-nums">
                Vidange totale 200k → 0 : 35h 38m 53s
              </span>
            </div>

            <div className="space-y-2">
              <div className="flex h-8 overflow-hidden rounded-lg border border-white/15 bg-[#0c0d10]">
                {TIERS.map((tier) => (
                  <div
                    key={tier.code}
                    style={{
                      width: `${tier.widthPct}%`,
                      backgroundColor: `${tier.color}22`,
                    }}
                    className="flex items-center justify-center border-r border-white/10 px-1 font-mono text-xs font-bold text-[#f4f4f5] tabular-nums last:border-r-0"
                  >
                    <span className="truncate">
                      {tier.code}
                      <span className="hidden sm:inline"> · {tier.name}</span>
                    </span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {TIER_DRAIN_ROWS.map((row) => {
                  const tier = TIERS[row.tierIdx];
                  return (
                    <div
                      key={tier.code}
                      className="flex items-start gap-2.5 rounded-lg border border-white/10 bg-[#0c0d10] px-3 py-2 text-xs tabular-nums"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/10 bg-[#13151a] p-0.5">
                        <DofusAssetIcon
                          src={row.icon}
                          alt={`${tier.code} ${tier.name}`}
                          size={28}
                          className="h-7 w-7"
                          fallback={
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: tier.color }}
                              aria-hidden="true"
                            />
                          }
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 font-bold text-[#f4f4f5]">
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: tier.color }}
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            {tier.code} {tier.name}
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono text-[0.6875rem] text-[#a1a1aa]">
                          {row.range}
                        </p>
                        <p className="mt-0.5 font-mono text-xs font-semibold text-zinc-200">
                          {row.rate} · {row.duration}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-white/10 bg-[#0c0d10] p-3 text-xs leading-relaxed text-zinc-300">
                <strong className="font-semibold text-[#f4f4f5]">
                  Consommation fixe :
                </strong>{' '}
                <span className="font-mono font-semibold text-[#f4f4f5] tabular-nums">
                  1 monture = 10 montures
                </span>{' '}
                en consommation de carburant → remplis toujours l&apos;enclos avant
                d&apos;activer tes jauges.
              </div>
              <div className="rounded-lg border border-white/10 bg-[#0c0d10] p-3 text-xs leading-relaxed text-zinc-300">
                <strong className="font-semibold text-[#f4f4f5]">
                  Origine des carburants :
                </strong>{' '}
                Extraits, Philtres, Potions et Élixirs sont craftés à partir des ressources
                extraites de tes montures stériles ou terminées.
              </div>
            </div>
          </section>

          {/* SECTION D — Pied de page compact */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <section className="space-y-3 rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                <TrendingUp className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                <span>Paliers XP conseillés</span>
              </h2>
              <ul className="space-y-2 text-xs sm:text-[0.8125rem] leading-relaxed text-zinc-300 tabular-nums">
                <li>
                  <strong className="font-semibold text-[#f4f4f5]">
                    Gén. 1–4 → Nv. 35 (~20k XP) :
                  </strong>{' '}
                  gratuit en parallèle de tes jauges d&apos;Amour ou d&apos;Endurance.
                </li>
                <li>
                  <strong className="font-semibold text-[#f4f4f5]">
                    Gén. 4–7 → Nv. 50 (~42k XP) :
                  </strong>{' '}
                  meilleur compromis quotidien (45 % / 65 % Opti).
                </li>
                <li>
                  <strong className="font-semibold text-[#f4f4f5]">
                    Gén. 6–8 → Nv. 67 (~77k XP) :
                  </strong>{' '}
                  cap 50/50 (70,1 % Opti), tient dans 1 jauge T1.
                </li>
                <li>
                  <strong className="font-semibold text-[#f4f4f5]">
                    Gén. 8–10 → Nv. 100 (172 668 XP) :
                  </strong>{' '}
                  plafond rentable (60 % / 80 % Opti).
                </li>
                <li>
                  <strong className="font-semibold text-[#f4f4f5]">
                    Nv. 167 (~555k XP) :
                  </strong>{' '}
                  100 % avec Optimakina, très coûteux.
                </li>
              </ul>
            </section>

            <section className="space-y-3 rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                <Fence className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                <span>Enclos 1–6 (positions &amp; métier)</span>
              </h2>
              <table className="w-full border-collapse text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-white/10 text-[#a1a1aa]">
                    <th className="py-1.5 text-left font-medium">#</th>
                    <th className="py-1.5 text-left font-medium">Enclos</th>
                    <th className="py-1.5 text-left font-medium">Position</th>
                    <th className="py-1.5 text-right font-medium">Métier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-zinc-200">
                  {[
                    [1, 'Débutant', '[-18, 0]', 'Niv. 1'],
                    [2, 'Novice', '[-19, 0]', 'Niv. 40'],
                    [3, 'Apprenti', '[-20, 0]', 'Niv. 80'],
                    [4, 'Initié', '[-20, 2]', 'Niv. 120'],
                    [5, 'Vétéran', '[-19, 2]', 'Niv. 160'],
                    [6, 'Maître', '[-18, 2]', 'Niv. 200'],
                  ].map(([n, name, pos, lvl]) => (
                    <tr key={n}>
                      <td className="py-1.5 font-mono font-bold text-[#f4f4f5]">{n}</td>
                      <td className="py-1.5 font-semibold">{name}</td>
                      <td className="py-1.5 font-mono text-[#a1a1aa]">{pos}</td>
                      <td className="py-1.5 text-right font-mono text-zinc-300">{lvl}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        </div>
      )}

      {/* =====================================================================
          SOUS-ONGLET 3 — REPRODUCTION & CLONAGE
          ===================================================================== */}
      {activeTab === 'reproduction' && (
        <div
          role="tabpanel"
          id="guide-panel-reproduction"
          aria-labelledby="guide-tab-reproduction"
          className="space-y-6"
        >
          {/* SECTION A — La boucle d'élevage 3.7 (frise 4 étapes) */}
          <section className="space-y-4 rounded-xl border border-white/10 bg-[#13151a] p-5 sm:p-6">
            <div className="space-y-1">
              <h2 className="flex items-center gap-2 text-base font-bold text-[#f4f4f5]">
                <Repeat className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                <span>La boucle d&apos;élevage 3.7</span>
              </h2>
              <p className="text-xs sm:text-[0.8125rem] text-[#a1a1aa]">
                4 étapes en boucle calquées sur les filtres de ton étable en jeu. Clique sur une
                étape pour voir le détail.
              </p>
            </div>

            <div className="grid grid-cols-1 items-stretch gap-2.5 md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]">
              {BREEDING_LOOP_STEPS.map((item, idx) => {
                const selected = selectedLoopId === item.id;
                return (
                  <React.Fragment key={item.id}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setSelectedLoopId(item.id)}
                      className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3.5 text-left transition ${
                        selected
                          ? 'border-white/[0.28] bg-[#27272a]'
                          : 'border-white/10 bg-[#0c0d10] hover:border-white/25 hover:bg-[#1a1d24]'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#f4f4f5]">
                            <span className="flex h-5 w-5 items-center justify-center rounded border border-white/10 bg-[#1a1d24] font-mono text-[0.6875rem] font-bold text-zinc-200">
                              {item.step}
                            </span>
                            <span>{item.title}</span>
                          </span>
                        </div>
                        <span
                          className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold ${item.statusClass}`}
                        >
                          {item.statusBadge}
                        </span>
                        <p className="text-xs leading-relaxed text-zinc-300">
                          {item.action}
                        </p>
                      </div>
                      <span className="font-mono text-[0.6875rem] font-semibold text-[#a1a1aa]">
                        Onglet {item.tabLabel}
                      </span>
                    </button>

                    {idx < BREEDING_LOOP_STEPS.length - 1 && (
                      <div
                        aria-hidden="true"
                        className="hidden items-center justify-center md:flex"
                      >
                        <ArrowRight className="h-4 w-4 text-zinc-500" />
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-2.5 text-xs">
              <p className="text-zinc-200">{selectedLoopStep.ingameHint}</p>
              <button
                type="button"
                onClick={() => setAppTab(selectedLoopStep.targetTab)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1 font-semibold text-[#f4f4f5] transition hover:border-white/[0.28] hover:bg-[#27272a]"
              >
                <span>Aller à {selectedLoopStep.ctaLabel ?? selectedLoopStep.tabLabel}</span>
                <ArrowRight className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
              </button>
            </div>
          </section>

          {/* SECTION B — Clonage 2 -> 1 & Extraction */}
          <section className="space-y-4 rounded-xl border border-white/10 bg-[#13151a] p-5 sm:p-6">
            <div className="space-y-1">
              <h2 className="flex items-center gap-2 text-base font-bold text-[#f4f4f5]">
                <Recycle className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                <span>Clonage 2 → 1 &amp; Extraction</span>
              </h2>
              <p className="text-xs sm:text-[0.8125rem] text-[#a1a1aa]">
                Le clonage fusionne 2 montures Stériles de même génération en 1 Non féconde.
              </p>
            </div>

            {amandeNode && doreeNode && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded border border-emerald-400/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[0.6875rem] font-bold text-emerald-300 tabular-nums">
                      <Check className="h-3 w-3" aria-hidden="true" />
                      100 %
                    </span>
                    <MountBadge node={amandeNode} sex="M" compact />
                    <span className="font-mono text-zinc-400">+</span>
                    <MountBadge node={amandeNode} sex="M" compact />
                    <ArrowRight className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                    <MountBadge node={amandeNode} sex="M" compact />
                  </div>
                  <span className="text-[#a1a1aa]">
                    Même couleur &amp; même sexe : résultat garanti
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded border border-white/15 bg-[#1a1d24] px-2 py-0.5 font-mono text-[0.6875rem] font-bold text-zinc-200 tabular-nums">
                      50 / 50
                    </span>
                    <MountBadge node={amandeNode} sex="M" compact />
                    <span className="font-mono text-zinc-400">+</span>
                    <MountBadge node={amandeNode} sex="F" compact />
                    <ArrowRight className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                    <MountBadge node={amandeNode} compact />
                    <span className="font-mono font-semibold text-zinc-200">♂ ou ♀</span>
                  </div>
                  <span className="text-[#a1a1aa]">
                    Même couleur, sexes opposés : 1 chance sur 2 par sexe
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0c0d10] px-3.5 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded border border-white/15 bg-[#1a1d24] px-2 py-0.5 font-mono text-[0.6875rem] font-bold text-zinc-200 tabular-nums">
                      50 / 50
                    </span>
                    <MountBadge node={amandeNode} sex="M" compact />
                    <span className="font-mono text-zinc-400">+</span>
                    <MountBadge node={doreeNode} sex="M" compact />
                    <ArrowRight className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                    <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-medium text-zinc-200">
                      Couleur aléatoire (l&apos;un des 2 parents)
                    </span>
                  </div>
                  <span className="text-[#a1a1aa]">
                    Couleurs différentes : hasard entre les deux
                  </span>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/20 bg-[#0c0d10] px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border border-rose-400/35 bg-rose-500/10 px-2 py-0.5 font-mono text-[0.6875rem] font-bold text-rose-300">
                  À détruire / Extraire
                </span>
                <span className="font-semibold text-[#f4f4f5]">
                  Branche terminée / G10
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                <span className="text-zinc-300">
                  Ressources d&apos;espèce (Neurones, Ambres, Cornes)
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                <span className="font-semibold text-emerald-300">
                  Carburants d&apos;enclos (Extrait → Élixir)
                </span>
              </div>
              <span className="text-[#a1a1aa]">
                Purge toujours À détruire avant de cloner
              </span>
            </div>
          </section>

          {/* SECTION C — Accouplement, probabilités & Makinas */}
          <section className="space-y-4 rounded-xl border border-white/10 bg-[#13151a] p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-base font-bold text-[#f4f4f5]">
              <Percent className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
              <span>Accouplement, probabilités &amp; Makinas</span>
            </h2>

            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.1fr_0.9fr]">
              {/* Left: Visual Rate Simulator */}
              <div className="space-y-4 rounded-xl border border-white/10 bg-[#0c0d10] p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-3 tabular-nums">
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-3xl font-bold text-[#f4f4f5]">
                      {simRate}%
                    </span>
                    <span className="font-mono text-xs font-semibold text-zinc-300">
                      {simAvgAttempts} essais / naissance
                    </span>
                  </div>
                  <span className="text-xs font-medium text-emerald-300">
                    {getRentabilityHint(simLevel, simRate, simOptimakina)}
                  </span>
                </div>

                {/* Segmented Progress Bar 0 -> 100% */}
                <div className="space-y-1.5">
                  <div className="flex h-3.5 overflow-hidden rounded-full border border-white/10 bg-[#13151a]">
                    <div
                      className="bg-zinc-200 transition-all duration-200"
                      style={{ width: `${Math.min(100, baseRate)}%` }}
                      title={`Base niveaux : ${baseRate}%`}
                    />
                    {optiDelta > 0 && (
                      <div
                        className="bg-sky-400 transition-all duration-200"
                        style={{ width: `${optiDelta}%` }}
                        title={`Optimakina : +${optiDelta}%`}
                      />
                    )}
                    {almaDelta > 0 && (
                      <div
                        className="bg-violet-400 transition-all duration-200"
                        style={{ width: `${almaDelta}%` }}
                        title={`Almanax : +${almaDelta}%`}
                      />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-mono text-[0.6875rem] text-[#a1a1aa] tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-zinc-200" />
                      Base {baseRate}%
                    </span>
                    {simOptimakina && (
                      <span className="inline-flex items-center gap-1.5 text-sky-300">
                        <span className="h-2 w-2 rounded-full bg-sky-400" />
                        Optimakina +{optiDelta}%
                      </span>
                    )}
                    {simAlmanax && (
                      <span className="inline-flex items-center gap-1.5 text-violet-300">
                        <span className="h-2 w-2 rounded-full bg-violet-400" />
                        Almanax +{almaDelta}%
                      </span>
                    )}
                  </div>
                </div>

                {/* Level Slider + Presets */}
                <div className="space-y-2 border-t border-white/10 pt-3">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="guide-sim-level" className="text-[#a1a1aa]">
                      Niveau moyen des parents
                    </label>
                    <span className="rounded border border-white/15 bg-[#1a1d24] px-2 py-0.5 font-mono font-bold text-[#f4f4f5] tabular-nums">
                      Niv. {simLevel}
                    </span>
                  </div>
                  <input
                    id="guide-sim-level"
                    type="range"
                    min={1}
                    max={200}
                    value={simLevel}
                    onChange={(e) => setSimLevel(Number(e.target.value))}
                    className="dofus-slider"
                    style={
                      {
                        '--thumb-color': '#e4e4e7',
                        '--pct': `${simLevelPct}%`,
                      } as React.CSSProperties
                    }
                  />
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {LEVEL_PRESETS.map((preset) => {
                      const active = simLevel === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSimLevel(preset)}
                          className={`rounded-md border px-2 py-1 font-mono text-xs tabular-nums transition ${
                            active
                              ? 'border-white/[0.28] bg-[#27272a] font-semibold text-[#f4f4f5]'
                              : 'border-white/10 bg-[#1a1d24] text-zinc-300 hover:border-white/25 hover:text-[#f4f4f5]'
                          }`}
                        >
                          Niv. {preset}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 text-xs text-zinc-300">
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={simOptimakina}
                      onChange={(e) => setSimOptimakina(e.target.checked)}
                      className="rounded accent-zinc-300"
                    />
                    <span>Optimakina (+20%)</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={simAlmanax}
                      onChange={(e) => setSimAlmanax(e.target.checked)}
                      className="rounded accent-zinc-300"
                    />
                    <span>Almanax (+20%)</span>
                  </label>
                </div>
              </div>

              {/* Right: 3 micro-fiches Makinas */}
              <div className="space-y-2.5">
                <div className="rounded-lg border border-white/10 bg-[#0c0d10] p-3.5 text-xs">
                  <div className="flex items-center gap-2 font-bold text-[#f4f4f5]">
                    <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    <span>Succès manquant</span>
                  </div>
                  <p className="mt-1 text-zinc-300">
                    La naissance attendue valide directement un succès G2–G10 encore
                    manquant (ou <strong className="text-[#f4f4f5]">Pour G3 Amande</strong>{' '}
                    si elle sert de parent pour la suite).
                  </p>
                </div>

                <div className="flex items-start gap-3 rounded-lg border border-white/10 bg-[#0c0d10] p-3.5 text-xs">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-white/10 bg-[#13151a] p-1">
                    <DofusAssetIcon
                      src="/assets/dofus/optimakina.png"
                      alt="Optimakina"
                      size={28}
                      className="h-7 w-7"
                      fallback={
                        <Percent className="h-4 w-4 text-sky-300" aria-hidden="true" />
                      }
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-[#f4f4f5]">Optimakina (+20 %)</div>
                    <p className="mt-1 text-zinc-300">
                      Sécurise les générations élevées (dès G7+ dans <em>Réglages</em>). Les
                      Makinas permettent aussi d&apos;obtenir des{' '}
                      <strong className="text-[#f4f4f5]">capacités spéciales</strong> sur les
                      naissances.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-lg border border-white/10 bg-[#0c0d10] p-3.5 text-xs">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-white/10 bg-[#13151a] p-1">
                    <DofusAssetIcon
                      src="/assets/dofus/animakina.png"
                      alt="Animakina"
                      size={28}
                      className="h-7 w-7"
                      fallback={
                        <HeartHandshake className="h-4 w-4 text-pink-300" aria-hidden="true" />
                      }
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-[#f4f4f5]">
                      Animakina (<span className="text-sky-300">♂</span> /{' '}
                      <span className="text-pink-300">♀</span>)
                    </div>
                    <p className="mt-1 text-zinc-300">
                      Force le sexe sur un blocage critique de paire (jamais utile en G10) et
                      ouvre l&apos;accès aux capacités spéciales liées aux Makinas.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION D — Pied de page compact : Récompenses & Succès + Raccourcis clavier */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <section className="space-y-3 rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                <Trophy className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                <span>Récompenses &amp; Succès</span>
              </h2>
              <ul className="space-y-2.5 text-xs sm:text-[0.8125rem] leading-relaxed text-zinc-300 tabular-nums">
                <li className="flex items-start gap-2.5">
                  <Award
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="font-semibold text-[#f4f4f5]">Succès :</strong>{' '}
                    jusqu&apos;à{' '}
                    <strong className="font-mono text-[#f4f4f5]">1 211 points</strong> sur les
                    naissances G1–G10.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Recycle
                    className="mt-0.5 h-4 w-4 shrink-0 text-sky-300"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="font-semibold text-[#f4f4f5]">Extraction :</strong>{' '}
                    transforme les montures stériles/terminées en ressources pour crafter les
                    carburants.
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <DofusAssetIcon
                    src="/assets/dofus/geneton.png"
                    alt="Généton"
                    size={24}
                    className="h-6 w-6"
                    fallback={
                      <Sparkles className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                    }
                  />
                  <span>
                    <strong className="font-semibold text-[#f4f4f5]">Génétons :</strong>{' '}
                    monnaie gagnée via l&apos;élevage pour les récompenses dédiées.
                  </span>
                </li>
              </ul>
            </section>

            <section className="space-y-3 rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#f4f4f5]">
                <Keyboard className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                <span>Raccourcis clavier</span>
              </h2>
              <ul className="space-y-2 text-xs sm:text-[0.8125rem] leading-relaxed text-zinc-300">
                <li>
                  <code className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-sky-300">
                    1
                  </code>{' '}
                  Cible ♂ ·{' '}
                  <code className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-pink-300">
                    2
                  </code>{' '}
                  Cible ♀ ·{' '}
                  <code className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[#f4f4f5]">
                    3
                  </code>{' '}
                  Échec (dans <em>Accoupler</em>, sur la ligne ciblée).
                </li>
                <li>
                  <code className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[#f4f4f5]">
                    ↑
                  </code>{' '}
                  /{' '}
                  <code className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[#f4f4f5]">
                    ↓
                  </code>{' '}
                  : déplace la cible clavier entre les couples prêts dans <em>Accoupler</em>.
                </li>
                <li>
                  <code className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[#f4f4f5]">
                    Ctrl+Z
                  </code>{' '}
                  : annule la dernière action (35 niveaux) dans l&apos;espace actif.
                </li>
                <li>
                  <code className="rounded border border-white/10 bg-[#1a1d24] px-1.5 py-0.5 font-mono text-[#f4f4f5]">
                    Échap
                  </code>{' '}
                  : referme les tiroirs, modales et confirmations armées.
                </li>
              </ul>
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
