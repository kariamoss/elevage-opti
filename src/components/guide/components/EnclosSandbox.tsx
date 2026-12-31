import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Droplets,
  Frown,
  Heart,
  Meh,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Smile,
  Sparkles,
  Zap,
} from 'lucide-react';
import { GaugeKey } from '../../../engine/enclosTimers';
import { formatNumber, useI18n } from '../../../i18n';
import type { Locale } from '../../../i18n/types';
import { DofusAssetIcon } from '../../common/DofusAssetIcon';
import { SexIcon } from '../../common/SexIcon';
import { GAUGE_UI_ASSET_BY_KEY } from '../../enclos/EnclosGaugeCard';

interface SimState {
  serenity: number;
  endu: number;
  matu: number;
  amour: number;
  level: number;
  xpPct: number;
}

interface SandboxMission {
  id: string;
  labelFr: string;
  labelEn: string;
  goalFr: string;
  goalEn: string;
  initial: SimState;
  suggestedGauges: GaugeKey[];
  isCompleted: (s: SimState) => boolean;
}

const MAX_STAT = 20_000;

const MISSIONS: readonly SandboxMission[] = [
  {
    id: 'sweet-spot',
    labelFr: 'Mission 1 : Zone double',
    labelEn: 'Mission 1: Double zone',
    goalFr:
      'Ta monture est à −3 500 : active Gain de sérénité (+) et Endurance pour rejoindre −2 000 sans perdre de temps.',
    goalEn:
      'Your mount is at −3,500: enable Serenity Gain (+) and Stamina to reach −2,000 without wasting time.',
    initial: { serenity: -3500, endu: 6000, matu: 4000, amour: 0, level: 1, xpPct: 0 },
    suggestedGauges: ['serPos', 'endu'],
    isCompleted: (s) => s.serenity >= -2000 && s.serenity <= 2000 && s.endu >= 8000,
  },
  {
    id: 'finish-matu',
    labelFr: 'Mission 2 : Débloquer la Maturité',
    labelEn: 'Mission 2: Unlock Maturity',
    goalFr:
      'Endu et Amour sont à 20 000, mais la sérénité (+3 500) bloque la Maturité. Fais-la redescendre pour passer Féconde !',
    goalEn:
      'Stamina and Love are at 20,000, but Serenity (+3,500) blocks Maturity. Bring it down to become Breedable!',
    initial: { serenity: 3500, endu: 20_000, matu: 14_000, amour: 20_000, level: 20, xpPct: 40 },
    suggestedGauges: ['serNeg', 'matu'],
    isCompleted: (s) => s.endu >= MAX_STAT && s.matu >= MAX_STAT && s.amour >= MAX_STAT,
  },
  {
    id: 'free-xp',
    labelFr: 'Mission 3 : XP gratuite',
    labelEn: 'Mission 3: Free XP',
    goalFr:
      'Il ne manque que l’Amour : couple Amour + XP pour rendre la monture féconde tout en gagnant des niveaux.',
    goalEn:
      'Only Love is left: pair Love + XP to make the mount Breedable while gaining levels.',
    initial: { serenity: 1500, endu: 20_000, matu: 20_000, amour: 12_000, level: 1, xpPct: 0 },
    suggestedGauges: ['amour', 'xp'],
    isCompleted: (s) => s.amour >= MAX_STAT && s.level >= 10,
  },
];

interface InGameGaugeMeta {
  key: GaugeKey;
  labelFr: string;
  labelEn: string;
  shortLabelFr: string;
  shortLabelEn: string;
  descriptionFr: string;
  descriptionEn: string;
  color: string;
  fillPct: number;
  textClass: string;
}

const INGAME_GAUGES: readonly InGameGaugeMeta[] = [
  {
    key: 'serNeg',
    labelFr: 'Perte de sérénité',
    labelEn: 'Serenity Loss',
    shortLabelFr: 'Sér. −',
    shortLabelEn: 'Ser. −',
    descriptionFr: 'Diminue la sérénité (−500 / cycle). Incompatible avec +.',
    descriptionEn: 'Lowers serenity (−500 / cycle). Cannot pair with +.',
    color: '#d946ef',
    fillPct: 78,
    textClass: 'text-fuchsia-300',
  },
  {
    key: 'serPos',
    labelFr: 'Gain de sérénité',
    labelEn: 'Serenity Gain',
    shortLabelFr: 'Sér. +',
    shortLabelEn: 'Ser. +',
    descriptionFr: 'Augmente la sérénité (+500 / cycle). Incompatible avec −.',
    descriptionEn: 'Raises serenity (+500 / cycle). Cannot pair with −.',
    color: '#e879f9',
    fillPct: 44,
    textClass: 'text-pink-300',
  },
  {
    key: 'endu',
    labelFr: 'Endurance',
    labelEn: 'Stamina',
    shortLabelFr: 'Endu',
    shortLabelEn: 'Stam',
    descriptionFr: 'Monte tant que la sérénité est négative (−5 000 à −1).',
    descriptionEn: 'Rises while serenity is negative (−5,000 to −1).',
    color: '#facc15',
    fillPct: 54,
    textClass: 'text-yellow-300',
  },
  {
    key: 'matu',
    labelFr: 'Maturité',
    labelEn: 'Maturity',
    shortLabelFr: 'Matu',
    shortLabelEn: 'Matu',
    descriptionFr: 'Monte tant que la sérénité est entre −2 000 et 2 000.',
    descriptionEn: 'Rises while serenity is between −2,000 and 2,000.',
    color: '#38bdf8',
    fillPct: 76,
    textClass: 'text-sky-300',
  },
  {
    key: 'amour',
    labelFr: 'Amour',
    labelEn: 'Love',
    shortLabelFr: 'Amour',
    shortLabelEn: 'Love',
    descriptionFr: 'Monte tant que la sérénité est positive (0 à 5 000).',
    descriptionEn: 'Rises while serenity is positive (0 to 5,000).',
    color: '#fb7185',
    fillPct: 70,
    textClass: 'text-rose-300',
  },
  {
    key: 'xp',
    labelFr: 'Expérience',
    labelEn: 'Experience',
    shortLabelFr: 'XP',
    shortLabelEn: 'XP',
    descriptionFr: 'Fait monter le niveau de la monture en parallèle.',
    descriptionEn: 'Levels up the mount in parallel.',
    color: '#a3e635',
    fillPct: 82,
    textClass: 'text-lime-300',
  },
];

const AXIS_TICKS = [
  { value: -5000, pct: 0, labelFr: '−5 000', labelEn: '−5,000' },
  { value: -2000, pct: 30, labelFr: '−2 000', labelEn: '−2,000' },
  { value: 0, pct: 50, labelFr: '0', labelEn: '0' },
  { value: 2000, pct: 70, labelFr: '2 000', labelEn: '2,000' },
  { value: 5000, pct: 100, labelFr: '5 000', labelEn: '5,000' },
] as const;

function formatNum(v: number, locale: Locale): string {
  return formatNumber(v, locale);
}

function formatSerenity(v: number, locale: Locale): string {
  if (v === 0) return '0';
  return v < 0
    ? `−${formatNumber(Math.abs(v), locale)}`
    : formatNumber(v, locale);
}

function renderGaugeIcon(key: GaugeKey, className = 'h-4 w-4', size = 18) {
  const fallback = (() => {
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
          <span className="font-mono text-[0.6875rem] font-black leading-none tracking-tight">
            XP
          </span>
        );
    }
  })();

  return (
    <DofusAssetIcon
      src={GAUGE_UI_ASSET_BY_KEY[key]}
      alt=""
      size={size}
      className={className}
      fallback={fallback}
    />
  );
}

function getBlockedReason(key: GaugeKey, serenity: number, isEn: boolean): string | null {
  if (key === 'endu' && serenity >= 0) {
    return isEn
      ? 'Blocked: requires negative serenity (< 0)'
      : 'Bloquée : nécessite sérénité négative (< 0)';
  }
  if (key === 'matu' && (serenity < -2000 || serenity > 2000)) {
    return isEn
      ? 'Blocked: outside −2,000 to 2,000 range'
      : 'Bloquée : hors plage −2 000 à 2 000';
  }
  if (key === 'amour' && serenity < 0) {
    return isEn
      ? 'Blocked: requires positive serenity (≥ 0)'
      : 'Bloquée : nécessite sérénité positive (≥ 0)';
  }
  return null;
}

function computeNextTick(prev: SimState, active: GaugeKey[]): SimState {
  let serenity = prev.serenity;
  if (active.includes('serNeg')) serenity = Math.max(-5000, serenity - 500);
  if (active.includes('serPos')) serenity = Math.min(5000, serenity + 500);

  const endu =
    active.includes('endu') && serenity < 0
      ? Math.min(MAX_STAT, prev.endu + 2000)
      : prev.endu;
  const matu =
    active.includes('matu') && serenity >= -2000 && serenity <= 2000
      ? Math.min(MAX_STAT, prev.matu + 2000)
      : prev.matu;
  const amour =
    active.includes('amour') && serenity >= 0
      ? Math.min(MAX_STAT, prev.amour + 2000)
      : prev.amour;

  let level = prev.level;
  let xpPct = prev.xpPct;
  if (active.includes('xp')) {
    level = Math.min(200, prev.level + 3);
    xpPct = (prev.xpPct + 35) % 100;
  }

  return { serenity, endu, matu, amour, level, xpPct };
}

function getSerenityTip(serenity: number, isEn: boolean): string {
  if (serenity >= -2000 && serenity <= 2000) {
    return isEn
      ? 'Ideally keep serenity between −2,000 and 2,000: Maturity rises alongside Stamina (negative) or Love (positive) — two stats progress at once.'
      : 'Garde idéalement la sérénité entre −2 000 et 2 000 : la maturité monte en même temps que l’endurance (négatif) ou l’amour (positif) — deux valeurs progressent à la fois.';
  }
  if (serenity < -2000) {
    return isEn
      ? 'Serenity too low: only Stamina can rise. Enable Serenity Gain (+) to return between −2,000 and 0 and raise Maturity in parallel.'
      : 'Sérénité trop basse : seule l’Endurance peut monter. Active Gain de sérénité (+) pour revenir entre −2 000 et 0 et monter la Maturité en parallèle.';
  }
  return isEn
    ? 'Serenity too high: only Love can rise. Enable Serenity Loss (−) to return between 0 and 2,000 and raise Maturity in parallel.'
    : 'Sérénité trop haute : seul l’Amour peut monter. Active Perte de sérénité (−) pour revenir entre 0 et 2 000 et monter la Maturité en parallèle.';
}

interface MiniRingProps {
  value: number;
  color: string;
  active: boolean;
  icon: React.ReactNode;
  size?: 'sm' | 'md';
}

const StatCircleRing: React.FC<MiniRingProps> = ({
  value,
  color,
  active,
  icon,
  size = 'sm',
}) => {
  const pct = Math.max(0, Math.min(100, (value / MAX_STAT) * 100));
  const dim = size === 'md' ? 48 : 44;
  const r = size === 'md' ? 20 : 18;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - pct / 100);

  return (
    <div
      className={`relative flex items-center justify-center rounded-full transition duration-300 ${
        active ? 'opacity-100' : 'opacity-45'
      }`}
      style={{
        width: dim,
        height: dim,
      }}
    >
      <svg
        width={dim}
        height={dim}
        viewBox={`0 0 ${dim} ${dim}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={dim / 2}
          cy={dim / 2}
          r={r}
          fill="#13151a"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="3.5"
        />
        <circle
          cx={dim / 2}
          cy={dim / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={c}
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
  );
};

export const EnclosSandbox: React.FC = () => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [missionId, setMissionId] = useState<string>(MISSIONS[0].id);
  const [sim, setSim] = useState<SimState>(MISSIONS[0].initial);
  const [activeGauges, setActiveGauges] = useState<GaugeKey[]>(MISSIONS[0].suggestedGauges);
  const [hoveredGauge, setHoveredGauge] = useState<GaugeKey | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const stairRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const currentMission = MISSIONS.find((m) => m.id === missionId) ?? MISSIONS[0];
  const missionDone = currentMission.isCompleted(sim);
  const isFeconde = sim.endu >= MAX_STAT && sim.matu >= MAX_STAT && sim.amour >= MAX_STAT;

  const enduZone = sim.serenity < 0;
  const matuZone = sim.serenity >= -2000 && sim.serenity <= 2000;
  const amourZone = sim.serenity >= 0;

  const serenityPct = ((sim.serenity + 5000) / 10000) * 100;
  const bipolarLeft = sim.serenity < 0 ? serenityPct : 50;
  const bipolarWidth = Math.abs(serenityPct - 50);

  const toggleGauge = (key: GaugeKey) => {
    setActiveGauges((prev) => {
      if (prev.includes(key)) return prev.filter((g) => g !== key);
      let next = prev.filter((g) => {
        if (key === 'serNeg') return g !== 'serPos';
        if (key === 'serPos') return g !== 'serNeg';
        return true;
      });
      if (next.length >= 2) next = next.slice(1);
      return [...next, key];
    });
  };

  const loadMission = (m: SandboxMission) => {
    setIsPlaying(false);
    setMissionId(m.id);
    setSim(m.initial);
    setActiveGauges(m.suggestedGauges);
  };

  useEffect(() => {
    if (!isPlaying) return;
    if (missionDone && isFeconde && !activeGauges.includes('xp')) {
      setIsPlaying(false);
      return;
    }
    const id = window.setInterval(() => {
      setSim((prev) => computeNextTick(prev, activeGauges));
    }, 650);
    return () => window.clearInterval(id);
  }, [isPlaying, activeGauges, isFeconde, missionDone]);

  const updateSerenityFromPointer = (clientX: number) => {
    const el = stairRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const snapped = Math.round((-5000 + ratio * 10000) / 250) * 250;
    setSim((prev) => ({
      ...prev,
      serenity: Math.max(-5000, Math.min(5000, snapped)),
    }));
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current) return;
      updateSerenityFromPointer(e.clientX);
    };
    const onUp = () => {
      draggingRef.current = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  const blockedWarnings = activeGauges
    .map((key) => {
      const meta = INGAME_GAUGES.find((g) => g.key === key);
      return {
        key,
        label: meta ? (isEn ? meta.labelEn : meta.labelFr) : key,
        reason: getBlockedReason(key, sim.serenity, isEn),
      };
    })
    .filter((w) => w.reason !== null);

  const inspectedMeta = hoveredGauge
    ? INGAME_GAUGES.find((g) => g.key === hoveredGauge) ?? null
    : null;

  const moodIndex =
    sim.serenity < -2000 ? 0 : sim.serenity < 0 ? 1 : sim.serenity <= 2000 ? 2 : 3;

  return (
    <section className="space-y-3 rounded-xl border border-white/10 bg-[#13151a] p-4 sm:p-5 lg:p-4">
      {/* 1. EN-TÊTE + ÉQUATION OBJECTIF (20 000 x 3 = FÉCONDE) */}
      <div className="space-y-2 lg:flex lg:items-center lg:justify-between lg:gap-4 lg:space-y-0">
        <div className="space-y-0.5 lg:min-w-0">
          <h2 className="text-base font-bold text-[#f4f4f5]">
            {isEn
              ? 'Making a mount Breedable: test your paddock live'
              : 'Rendre une monture féconde : teste ton enclos en direct'}
          </h2>
          <p className="text-xs leading-snug text-[#a1a1aa]">
            {isEn ? (
              <>
                Enable up to <strong className="text-[#f4f4f5]">2 gauges</strong> on the left,
                click <strong className="text-[#f4f4f5]">Simulate</strong>, and watch serenity drive
                all 3 stats to <strong className="text-[#f4f4f5]">20,000</strong>:
              </>
            ) : (
              <>
                Active jusqu&apos;à <strong className="text-[#f4f4f5]">2 jauges</strong> à gauche,
                clique sur <strong className="text-[#f4f4f5]">Simuler</strong> et observe la
                sérénité piloter les 3 stats à <strong className="text-[#f4f4f5]">20 000</strong> :
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#0c0d10] px-3 py-2 sm:gap-3 lg:shrink-0">
          {[
            { label: isEn ? 'Stam' : 'Endu', color: '#facc15', icon: renderGaugeIcon('endu', 'h-3.5 w-3.5', 16) },
            { label: 'Matu', color: '#38bdf8', icon: renderGaugeIcon('matu', 'h-3.5 w-3.5', 16) },
            { label: isEn ? 'Love' : 'Amour', color: '#fb7185', icon: renderGaugeIcon('amour', 'h-3.5 w-3.5', 16) },
          ].map((stat, idx) => (
            <React.Fragment key={stat.label}>
              <div className="flex items-center gap-1.5">
                <StatCircleRing
                  value={MAX_STAT}
                  color={stat.color}
                  active
                  size="sm"
                  icon={stat.icon}
                />
                <div className="leading-tight">
                  <span
                    className="block text-[0.625rem] font-extrabold uppercase tracking-wide"
                    style={{ color: stat.color }}
                  >
                    {stat.label}
                  </span>
                  <span className="font-mono text-[0.6875rem] font-bold text-[#f4f4f5] tabular-nums">
                    {formatNum(MAX_STAT, locale)}
                  </span>
                </div>
              </div>
              {idx < 2 && <span className="font-mono text-sm text-zinc-500">+</span>}
            </React.Fragment>
          ))}

          <span className="font-mono text-sm text-zinc-500">=</span>

          <span className="rounded-full border border-lime-400/40 bg-lime-400/10 px-2.5 py-0.5 text-[0.6875rem] font-bold text-lime-300">
            {isEn ? 'Breedable' : 'Féconde'}
          </span>
        </div>
      </div>

      {/* 2. BARRE DE MISSIONS + CONTRÔLES DE SIMULATION (EN UN SEUL BANDEAU) */}
      <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#0c0d10] px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {MISSIONS.map((m) => {
              const selected = m.id === missionId;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => loadMission(m)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                    selected
                      ? 'border-white/[0.28] bg-[#27272a] text-[#f4f4f5]'
                      : 'border-white/10 bg-[#1a1d24] text-zinc-300 hover:border-white/25 hover:text-[#f4f4f5]'
                  }`}
                >
                  {isEn ? m.labelEn : m.labelFr}
                </button>
              );
            })}

            {missionDone && (
              <span className="animate-guide-pop inline-flex items-center gap-1 rounded-full border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-300">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {isEn ? 'Completed!' : 'Réussie !'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-[#f5b82e] px-3 py-1.5 text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{isPlaying ? 'Pause' : isEn ? 'Simulate' : 'Simuler'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSim((prev) => computeNextTick(prev, activeGauges))}
              className="whitespace-nowrap rounded-md border border-white/15 bg-[#1a1d24] px-2.5 py-1.5 font-mono text-xs font-semibold text-[#f4f4f5] transition hover:bg-[#27272a]"
            >
              +1 cycle
            </button>
            <button
              type="button"
              onClick={() => loadMission(currentMission)}
              aria-label={isEn ? 'Reset mission' : 'Réinitialiser la mission'}
              title={isEn ? 'Reset' : 'Réinitialiser'}
              className="rounded-md border border-white/10 bg-[#1a1d24] p-1.5 text-zinc-300 transition hover:text-[#f4f4f5]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <p
          key={currentMission.id}
          className="animate-panel-enter flex items-start gap-2 text-xs text-zinc-300"
        >
          <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#f5b82e]" aria-hidden="true" />
          <span>{isEn ? currentMission.goalEn : currentMission.goalFr}</span>
        </p>
      </div>

      {/* 3. COCKPIT PRINCIPAL CÔTE À CÔTE : ENCLOS (GAUCHE) → FICHE MONTURE (DROITE) */}
      <div className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-[1.15fr_auto_0.85fr]">
        {/* GAUCHE : Panneau Enclos fidèle au jeu */}
        <div className="flex flex-col justify-between overflow-hidden rounded-xl border border-white/15 bg-[#1b1e26] shadow-lg">
          <div className="flex items-center justify-between border-b border-white/10 bg-gradient-to-b from-[#2b303c] to-[#20242e] px-3.5 py-1.5">
            <span className="text-xs font-bold tracking-wide text-[#f4f4f5]">
              {isEn ? 'Paddock' : 'Enclos'}
            </span>
            <span className="font-mono text-[0.6875rem] font-bold text-zinc-300 tabular-nums">
              {isEn
                ? `${activeGauges.length}/2 gauges active`
                : `${activeGauges.length}/2 jauges activées`}
            </span>
          </div>

          <div className="flex flex-1 flex-col justify-between gap-2 p-3">
            <div className="grid grid-cols-6 gap-1.5 sm:gap-2">
              {INGAME_GAUGES.map((g) => {
                const isActive = activeGauges.includes(g.key);
                const isBlocked = isActive && getBlockedReason(g.key, sim.serenity, isEn) !== null;
                const gLabel = isEn ? g.labelEn : g.labelFr;
                const gShort = isEn ? g.shortLabelEn : g.shortLabelFr;
                return (
                  <button
                    key={g.key}
                    type="button"
                    aria-pressed={isActive}
                    aria-label={
                      isEn
                        ? `${gLabel} (${isActive ? 'active' : 'inactive'})`
                        : `${gLabel} (${isActive ? 'activée' : 'inactive'})`
                    }
                    onClick={() => toggleGauge(g.key)}
                    onMouseEnter={() => setHoveredGauge(g.key)}
                    onMouseLeave={() => setHoveredGauge(null)}
                    onFocus={() => setHoveredGauge(g.key)}
                    onBlur={() => setHoveredGauge(null)}
                    className={`group flex flex-col items-center rounded-lg border px-1 py-1.5 transition ${
                      isActive
                        ? isBlocked
                          ? 'border-amber-400/75 bg-amber-500/10'
                          : 'border-lime-300/70 bg-[#13161d]'
                        : 'border-transparent bg-transparent hover:border-white/15 hover:bg-white/[0.03]'
                    }`}
                  >
                    {/* Tube vertical gradué */}
                    <span className="relative flex h-20 lg:h-[72px] w-5 sm:w-6 flex-col justify-end overflow-hidden rounded-sm border border-white/10 bg-[#0d0f14] p-[2px]">
                      {[25, 50, 75].map((pct) => (
                        <span
                          key={pct}
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-1 z-10 h-px bg-black/45"
                          style={{ bottom: `${pct}%` }}
                        />
                      ))}
                      <span
                        className="w-full rounded-[2px] transition-all duration-300"
                        style={{
                          height: `${g.fillPct}%`,
                          backgroundColor: g.color,
                          opacity: isActive ? 1 : 0.65,
                        }}
                      />
                    </span>

                    {/* Pastille icône */}
                    <span
                      className={`mt-2 flex h-7 w-7 items-center justify-center rounded-full border transition ${
                        isActive
                          ? 'border-white/45 bg-[#272b36]'
                          : 'border-white/10 bg-[#13151a] opacity-75 group-hover:opacity-100'
                      }`}
                      style={{ color: g.color }}
                    >
                      {renderGaugeIcon(g.key, 'h-3.5 w-3.5')}
                    </span>

                    <span className="mt-1 text-[0.625rem] font-semibold text-zinc-300">
                      {gShort}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Accolade "ou" reliant - et + */}
            <div className="grid grid-cols-6 gap-1.5 sm:gap-2 -mt-2">
              <div className="col-span-2 flex flex-col items-center">
                <div className="h-2 w-1/2 rounded-b-sm border-b border-l border-r border-white/30" />
                <span className="-mt-2 bg-[#1b1e26] px-1.5 font-mono text-[0.625rem] font-semibold text-zinc-400">
                  {isEn ? 'or' : 'ou'}
                </span>
              </div>
            </div>

            {/* Légende contextuelle compacte (hauteur stable au survol des jauges) */}
            <div className="space-y-1.5 rounded-lg border border-white/10 bg-[#12141a] px-3 py-2 text-xs">
              <div className="flex min-h-[2.25rem] flex-col justify-center">
                {inspectedMeta ? (
                  <p className="leading-4 text-zinc-300">
                    <strong className={inspectedMeta.textClass}>
                      {isEn ? `${inspectedMeta.labelEn}:` : `${inspectedMeta.labelFr} :`}
                    </strong>{' '}
                    {isEn ? inspectedMeta.descriptionEn : inspectedMeta.descriptionFr}
                  </p>
                ) : activeGauges.length > 0 ? (
                  <div className="space-y-1">
                    {activeGauges.map((key) => {
                      const meta = INGAME_GAUGES.find((g) => g.key === key);
                      if (!meta) return null;
                      return (
                        <p key={key} className="leading-4 text-zinc-300">
                          <strong className={meta.textClass}>
                            {isEn ? `${meta.labelEn}:` : `${meta.labelFr} :`}
                          </strong>{' '}
                          {isEn ? meta.descriptionEn : meta.descriptionFr}
                        </p>
                      );
                    })}
                  </div>
                ) : (
                  <p className="leading-4 text-[#a1a1aa]">
                    {isEn
                      ? 'Click 1 or 2 gauges above to enable them (hover to see their role).'
                      : 'Clique sur 1 ou 2 jauges ci-dessus pour les activer (survole pour voir le rôle).'}
                  </p>
                )}
              </div>

              {blockedWarnings.length > 0 && (
                <div className="space-y-1 border-t border-white/10 pt-1.5 text-[0.6875rem] text-amber-200">
                  {blockedWarnings.map((w) => (
                    <p key={w.key} className="flex items-center gap-1.5">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                      <span>
                        <strong>{w.label}</strong> — {w.reason}
                      </span>
                    </p>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* CONNECTEUR CENTRAL ANIMÉ */}
        <div
          aria-hidden="true"
          className="hidden flex-col items-center justify-center gap-1 lg:flex"
        >
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-full border transition ${
              isPlaying
                ? 'border-white/[0.28] bg-[#27272a] text-[#f5b82e]'
                : 'border-white/10 bg-[#0c0d10] text-zinc-500'
            }`}
          >
            <ArrowRight className="h-4 w-4" />
          </div>
        </div>

        {/* DROITE : Fiche Monture façon infobulle Dofus 3.7 */}
        <div className="flex flex-col justify-between space-y-2.5 rounded-xl border border-white/15 bg-[#151820] p-3 shadow-lg">
          <div className="flex items-start justify-between gap-2.5">
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-[#f4f4f5]">
                {isEn ? 'Ginger Dragoturkey' : 'Dragodinde Rousse'}
              </p>
              <p className="text-xs text-[#a1a1aa]">{isEn ? 'Unnamed' : 'Anonyme'}</p>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="rounded border border-white/15 bg-[#232733] px-1.5 py-0.5 font-mono text-[0.625rem] font-bold text-zinc-200">
                  GEN. 1
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-sky-300">
                  <SexIcon sex="M" className="h-3 w-3" />
                  <span>{isEn ? 'Male' : 'Mâle'}</span>
                </span>
                <span
                  className={`rounded border px-1.5 py-0.5 text-[0.625rem] font-bold ${
                    isFeconde
                      ? 'animate-guide-pop border-lime-400/50 bg-lime-400/15 text-lime-300'
                      : 'border-white/10 bg-[#232733] text-zinc-400'
                  }`}
                >
                  {isFeconde
                    ? isEn
                      ? '✓ Breedable'
                      : '✓ Féconde'
                    : isEn
                    ? 'Fertile'
                    : 'Non féconde'}
                </span>
              </div>
            </div>
            <DofusAssetIcon
              src="/assets/dofus/mounts/dragodinde/rousse.png"
              alt={isEn ? 'Ginger Dragoturkey' : 'Dragodinde Rousse'}
              size={48}
              className="h-12 w-12 shrink-0"
              fallback={
                <DofusAssetIcon
                  src="/assets/dofus/mount-dragodinde.png"
                  alt={isEn ? 'Dragoturkey' : 'Dragodinde'}
                  size={44}
                  className="h-11 w-11"
                />
              }
            />
          </div>

          <div className="space-y-2 border-t border-white/10 pt-2">
            <span className="block font-mono text-[0.625rem] font-bold tracking-widest text-[#a1a1aa]">
              {isEn ? 'LIVE STATUS' : 'STATUT EN DIRECT'}
            </span>

            {/* 3 anneaux + valeurs chiffrées */}
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                { label: isEn ? 'Stam' : 'Endu', val: sim.endu, color: '#facc15', active: enduZone, icon: renderGaugeIcon('endu', 'h-4 w-4', 18) },
                { label: 'Matu', val: sim.matu, color: '#38bdf8', active: matuZone, icon: renderGaugeIcon('matu', 'h-4 w-4', 18) },
                { label: isEn ? 'Love' : 'Amour', val: sim.amour, color: '#fb7185', active: amourZone, icon: renderGaugeIcon('amour', 'h-4 w-4', 18) },
              ].map((st) => (
                <div key={st.label} className="flex flex-col items-center gap-1">
                  <StatCircleRing
                    value={st.val}
                    color={st.color}
                    active={st.active}
                    icon={st.icon}
                  />
                  <span className="font-mono text-[0.6875rem] font-bold text-[#f4f4f5] tabular-nums">
                    {formatNum(st.val, locale)}
                  </span>
                </div>
              ))}
            </div>

            {/* Barre de sérénité rose/violette */}
            <div className="flex items-center gap-2.5 pt-1">
              <span className="w-12 shrink-0 font-mono text-xs font-bold text-[#f4f4f5] tabular-nums">
                {formatSerenity(sim.serenity, locale)}
              </span>
              <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-[#0c0d10]">
                {bipolarWidth > 0 && (
                  <div
                    className="absolute inset-y-0 bg-gradient-to-r from-fuchsia-500 to-pink-400 transition-all duration-200"
                    style={{ left: `${bipolarLeft}%`, width: `${bipolarWidth}%` }}
                  />
                )}
                <span
                  className="absolute inset-y-0 w-px bg-white/40"
                  style={{ left: '50%' }}
                  aria-hidden="true"
                />
                <span
                  className="absolute inset-y-0 w-1 rounded-full bg-white"
                  style={{
                    left: `clamp(0px, calc(${serenityPct}% - 2px), calc(100% - 4px))`,
                  }}
                  aria-hidden="true"
                />
              </div>
            </div>
          </div>

          {/* Niveau & XP façon infobulle */}
          <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-xs tabular-nums">
            <span className="text-[#a1a1aa]">
              {isEn ? 'Level ' : 'Niveau '}
              <strong className="font-semibold text-[#f4f4f5]">{sim.level}</strong>
            </span>
            <span className="font-mono text-zinc-300">XP {sim.xpPct}%</span>
          </div>
        </div>
      </div>

      {/* 4. ESCALIER DE SÉRÉNITÉ PLEINE LARGEUR (JUSTE EN DESSOUS DANS LE MÊME BLOC) */}
      <div className="space-y-2 border-t border-white/10 pt-3">
        <div
          ref={stairRef}
          onPointerDown={(e) => {
            draggingRef.current = true;
            updateSerenityFromPointer(e.clientX);
          }}
          className="relative cursor-ew-resize select-none rounded-xl border border-white/10 bg-[#0c0d10] px-4 pb-2.5 pt-7"
        >
          {/* Pastille magenta flottante */}
          <div
            className="pointer-events-none absolute top-1.5 z-20 -translate-x-1/2 rounded-md bg-fuchsia-500 px-2 py-0.5 font-mono text-[0.6875rem] font-bold text-white tabular-nums shadow"
            style={{
              left: `clamp(2.25rem, ${serenityPct}%, calc(100% - 2.25rem))`,
            }}
          >
            {formatSerenity(sim.serenity, locale)}
          </div>

          <div className="relative space-y-1.5">
            {AXIS_TICKS.slice(1, -1).map((t) => (
              <div
                key={t.value}
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 border-l border-dashed border-white/10"
                style={{ left: `${t.pct}%` }}
              />
            ))}

            {/* Barre verticale blanche du curseur */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-2 bottom-0 z-20 w-0.5 bg-white shadow-[0_0_10px_rgba(255,255,255,0.8)]"
              style={{
                left: `clamp(0px, calc(${serenityPct}% - 1px), calc(100% - 2px))`,
              }}
            />

            {/* Bande 1 : Endurance (0% -> 50%) */}
            <div className="relative h-9 lg:h-8 rounded-lg bg-[#13151a]/70">
              <div
                className={`absolute inset-y-0 left-0 flex w-1/2 flex-col items-start justify-center gap-0.5 rounded-lg border px-2 transition sm:flex-row sm:items-center sm:justify-between sm:gap-2 sm:px-3 ${
                  enduZone
                    ? 'border-yellow-400/65 bg-yellow-400/12 text-[#f4f4f5]'
                    : 'border-white/10 bg-[#13151a] text-zinc-500'
                }`}
              >
                <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                  {renderGaugeIcon('endu', 'h-3.5 w-3.5 shrink-0', 14)}
                  <span className="truncate text-[0.625rem] font-bold leading-none sm:text-[0.6875rem]">
                    {isEn ? 'STAMINA' : 'ENDURANCE'}
                  </span>
                  <span className="hidden text-[0.6875rem] opacity-75 sm:inline">
                    {isEn ? 'Negative serenity' : 'Sérénité négative'}
                  </span>
                </div>
                <span className="font-mono text-[0.6875rem] font-bold leading-none tabular-nums sm:text-xs">
                  {formatNum(sim.endu, locale)}
                </span>
              </div>
            </div>

            {/* Bande 2 : Maturité (30% -> 70%) */}
            <div className="relative h-9 lg:h-8 rounded-lg bg-[#13151a]/70">
              <div
                className={`absolute inset-y-0 flex flex-col items-start justify-center gap-0.5 rounded-lg border px-2 transition sm:flex-row sm:items-center sm:justify-between sm:gap-2 sm:px-3 ${
                  matuZone
                    ? 'border-sky-400/70 bg-sky-400/12 text-[#f4f4f5]'
                    : 'border-white/10 bg-[#13151a] text-zinc-500'
                }`}
                style={{ left: '30%', width: '40%' }}
              >
                <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                  {renderGaugeIcon('matu', 'h-3.5 w-3.5 shrink-0', 14)}
                  <span className="truncate text-[0.625rem] font-bold leading-none sm:text-[0.6875rem]">
                    {isEn ? 'MATURITY' : 'MATURITÉ'}
                  </span>
                  <span className="hidden font-mono text-[0.6875rem] opacity-75 md:inline">
                    {isEn ? '−2,000 to 2,000' : '−2 000 à 2 000'}
                  </span>
                </div>
                <span className="font-mono text-[0.6875rem] font-bold leading-none tabular-nums sm:text-xs">
                  {formatNum(sim.matu, locale)}
                </span>
              </div>
            </div>

            {/* Bande 3 : Amour (50% -> 100%) */}
            <div className="relative h-9 lg:h-8 rounded-lg bg-[#13151a]/70">
              <div
                className={`absolute inset-y-0 right-0 flex w-1/2 flex-col items-start justify-center gap-0.5 rounded-lg border px-2 transition sm:flex-row sm:items-center sm:justify-between sm:gap-2 sm:px-3 ${
                  amourZone
                    ? 'border-rose-400/70 bg-rose-400/12 text-[#f4f4f5]'
                    : 'border-white/10 bg-[#13151a] text-zinc-500'
                }`}
              >
                <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                  {renderGaugeIcon('amour', 'h-3.5 w-3.5 shrink-0', 14)}
                  <span className="truncate text-[0.625rem] font-bold leading-none sm:text-[0.6875rem]">
                    {isEn ? 'LOVE' : 'AMOUR'}
                  </span>
                  <span className="hidden text-[0.6875rem] opacity-75 sm:inline">
                    {isEn ? 'Positive serenity' : 'Sérénité positive'}
                  </span>
                </div>
                <span className="font-mono text-[0.6875rem] font-bold leading-none tabular-nums sm:text-xs">
                  {formatNum(sim.amour, locale)}
                </span>
              </div>
            </div>
          </div>

          {/* Axe cliquable + 4 smileys d'humeur */}
          <div className="mt-1.5 flex items-center justify-between font-mono text-[0.6875rem] text-[#a1a1aa] tabular-nums">
            {AXIS_TICKS.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSim((p) => ({ ...p, serenity: t.value }));
                }}
                className={`rounded px-1.5 py-0.5 transition ${
                  sim.serenity === t.value
                    ? 'bg-white/15 font-bold text-[#f4f4f5]'
                    : 'hover:text-[#f4f4f5]'
                }`}
              >
                {isEn ? t.labelEn : t.labelFr}
              </button>
            ))}
          </div>

          <div className="mt-1.5 grid grid-cols-4 place-items-center gap-2 border-t border-white/10 pt-2">
            {[
              { idx: 0, target: -3500, color: '#f87171', src: '/assets/dofus/ui-serenity-1.png', Icon: Frown },
              { idx: 1, target: -1000, color: '#c084fc', src: '/assets/dofus/ui-serenity-2.png', Icon: Meh },
              { idx: 2, target: 1000, color: '#e879f9', src: '/assets/dofus/ui-serenity-3.png', Icon: Smile },
              { idx: 3, target: 3500, color: '#a3e635', src: '/assets/dofus/ui-serenity-4.png', Icon: Smile },
            ].map(({ idx, target, color, src, Icon }) => {
              const active = moodIndex === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSim((p) => ({ ...p, serenity: target }));
                  }}
                  className={`flex h-8 w-8 items-center justify-center rounded-full border transition ${
                    active
                      ? 'scale-110 border-white/50 bg-white/10'
                      : 'border-transparent opacity-35 hover:opacity-75'
                  }`}
                  style={{
                    color,
                    boxShadow: active ? `0 0 14px ${color}45` : undefined,
                  }}
                  aria-label={
                    isEn ? `Set serenity to ${target}` : `Régler la sérénité à ${target}`
                  }
                >
                  <DofusAssetIcon
                    src={src}
                    alt=""
                    size={22}
                    className="h-5.5 w-5.5"
                    fallback={<Icon className="h-4 w-4" aria-hidden="true" />}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Encart ASTUCE */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-lime-400/20 bg-lime-400/[0.05] px-3 py-1.5 text-xs leading-snug">
          <span className="shrink-0 rounded bg-lime-300 px-2 py-0.5 font-mono text-[0.625rem] font-black tracking-wider text-[#0c0d10]">
            {isEn ? 'TIP' : 'ASTUCE'}
          </span>
          <p className="flex-1 text-zinc-200">{getSerenityTip(sim.serenity, isEn)}</p>
        </div>
      </div>
    </section>
  );
};