import React, { useState } from 'react';
import { Dices, Heart, RotateCcw, Sparkles } from 'lucide-react';
import { computeTargetGenRate } from '../../engine/probabilities';
import { formatDecimal, useI18n } from '../../i18n';
import { DofusAssetIcon } from '../common/DofusAssetIcon';

const QUICK_LEVELS = [1, 100, 200] as const;

interface MatingChanceLabProps {
  initialLevel?: number;
  initialAlmanax?: boolean;
}

export const MatingChanceLab: React.FC<MatingChanceLabProps> = ({
  initialLevel = 100,
  initialAlmanax = false,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [level1, setLevel1] = useState<number>(initialLevel);
  const [level2, setLevel2] = useState<number>(Math.max(1, Math.min(200, Math.round(initialLevel * 0.6))));
  const [optimakina, setOptimakina] = useState<boolean>(false);
  const [almanax, setAlmanax] = useState<boolean>(initialAlmanax);
  const [stats, setStats] = useState({ attempts: 0, successes: 0 });
  const [lastOutcome, setLastOutcome] = useState<{
    id: number;
    success: boolean;
    roll: number;
  } | null>(null);

  const totalRate = computeTargetGenRate(level1, level2, optimakina, almanax);

  // Décomposition exacte de chaque bonus (cap 100 %)
  const basePct = 30;
  const p1Raw = Math.round(level1 * 0.15 * 10) / 10;
  const p2Raw = Math.round(level2 * 0.15 * 10) / 10;
  const optiRaw = optimakina ? 20 : 0;
  const almaRaw = almanax ? 20 : 0;

  // Segments du donut plafonnés à 100 %
  let remaining = 100;
  const take = (val: number) => {
    const used = Math.max(0, Math.min(remaining, val));
    remaining -= used;
    return used;
  };

  const segBase = take(basePct);
  const segP1 = take(p1Raw);
  const segP2 = take(p2Raw);
  const segOpti = take(optiRaw);
  const segAlma = take(almaRaw);

  const segments = [
    { key: 'base', pct: segBase, color: '#a3e635' },
    { key: 'p1', pct: segP1, color: '#38bdf8' },
    { key: 'p2', pct: segP2, color: '#e879f9' },
    { key: 'opti', pct: segOpti, color: '#f5b82e' },
    { key: 'alma', pct: segAlma, color: '#a78bfa' },
  ];

  // Paramètres SVG du donut
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  let cumulativePct = 0;

  const tryMating = () => {
    const roll = Math.floor(Math.random() * 100) + 1;
    const success = roll <= totalRate;
    setStats((prev) => ({
      attempts: prev.attempts + 1,
      successes: prev.successes + (success ? 1 : 0),
    }));
    setLastOutcome({ id: Date.now(), success, roll });
  };

  const fmtPct = (v: number) =>
    Number.isInteger(v) ? `${v}${isEn ? '%' : ' %'}` : `${formatDecimal(v, 1, locale)}${isEn ? '%' : ' %'}`;
  const ivoryLabel = isEn ? 'Ivory' : 'Ivoire';
  const ebonyLabel = isEn ? 'Ebony' : 'Ébène';

  return (
    <div className="space-y-5 rounded-xl border border-white/10 bg-[#0c0d10] p-5">
      <div className="space-y-1 text-center">
        <h3 className="text-base font-bold text-[#f4f4f5]">
          {isEn ? 'Calculate your odds' : 'Calcule ta chance'}
        </h3>
        <p className="text-xs text-[#a1a1aa]">
          {isEn
            ? 'Adjust both parent levels and click the center slot to add an Optimakina.'
            : 'Ajuste le niveau des deux parents et clique au centre pour ajouter une Optimakina.'}
        </p>
      </div>

      {/* Schéma 3 nœuds : Parent 1 — Optimakina — Parent 2 */}
      <div className="grid grid-cols-1 items-center gap-4 md:grid-cols-[1fr_auto_1fr]">
        {/* Parent 1 : Ivoire */}
        <div className="flex flex-col items-center gap-2.5">
          <div className="flex w-36 flex-col items-center rounded-xl border border-white/15 bg-[#151820] px-3 py-3 text-center">
            <DofusAssetIcon
              src="/assets/dofus/mounts/dragodinde/ivoire.png"
              alt={isEn ? 'Ivory Dragoturkey' : 'Dragodinde Ivoire'}
              size={54}
              className="h-14 w-14"
              fallback={
                <DofusAssetIcon
                  src="/assets/dofus/mount-dragodinde.png"
                  alt="Parent 1"
                  size={48}
                  className="h-12 w-12"
                />
              }
            />
            <span className="mt-1 text-xs font-bold text-[#f4f4f5]">{ivoryLabel}</span>
            <span className="text-[0.6875rem] text-[#a1a1aa] tabular-nums">
              {isEn ? 'Level ' : 'Niveau '}
              <strong className="text-[#f4f4f5]">{level1}</strong>
            </span>
          </div>

          <input
            type="range"
            min={1}
            max={200}
            value={level1}
            onChange={(e) => setLevel1(Number(e.target.value))}
            aria-label={isEn ? 'Parent 1 level' : 'Niveau du parent 1'}
            className="dofus-slider w-44"
            style={
              {
                '--thumb-color': '#38bdf8',
                '--pct': `${((level1 - 1) / 199) * 100}%`,
              } as React.CSSProperties
            }
          />

          <div className="flex items-center gap-1.5">
            {QUICK_LEVELS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevel1(lvl)}
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[0.6875rem] tabular-nums transition ${
                  level1 === lvl
                    ? 'border-white/[0.28] bg-[#27272a] font-bold text-[#f4f4f5]'
                    : 'border-white/10 bg-[#151820] text-zinc-400 hover:text-[#f4f4f5]'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>

          <span className="font-mono text-xs font-bold text-sky-300 tabular-nums">
            +{fmtPct(p1Raw)}
          </span>
        </div>

        {/* Connecteur central + Slot Optimakina cliquable */}
        <div className="flex flex-col items-center gap-2">
          <div className="flex items-center gap-3">
            <span className="hidden h-px w-10 bg-white/20 md:block" aria-hidden="true" />
            <button
              type="button"
              aria-pressed={optimakina}
              onClick={() => setOptimakina((v) => !v)}
              className={`group flex h-16 w-16 items-center justify-center rounded-xl border transition ${
                optimakina
                  ? 'border-[#f5b82e] bg-[#27272a]'
                  : 'border-dashed border-[#f5b82e]/60 bg-[#151820] hover:border-[#f5b82e]'
              }`}
            >
              <DofusAssetIcon
                src="/assets/dofus/optimakina.png"
                alt="Optimakina"
                size={38}
                className={`h-9 w-9 transition ${
                  optimakina ? 'scale-105 opacity-100' : 'opacity-35 grayscale group-hover:opacity-70'
                }`}
              />
            </button>
            <span className="hidden h-px w-10 bg-white/20 md:block" aria-hidden="true" />
          </div>

          <span className="text-[0.6875rem] text-[#a1a1aa]">
            {optimakina
              ? isEn
                ? 'Optimakina equipped'
                : 'Optimakina équipée'
              : isEn
              ? 'Click to add'
              : 'Clique pour ajouter'}
          </span>
          <span
            className={`font-mono text-xs font-bold tabular-nums ${
              optimakina ? 'text-[#f5b82e]' : 'text-zinc-400'
            }`}
          >
            +{fmtPct(optiRaw)}
          </span>

          <label className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/10 bg-[#151820] px-2.5 py-1 text-[0.6875rem] text-zinc-300 hover:border-white/25">
            <input
              type="checkbox"
              checked={almanax}
              onChange={(e) => setAlmanax(e.target.checked)}
              className="rounded accent-violet-400"
            />
            <span>{isEn ? 'Almanax (+20%)' : 'Almanax (+20 %)'}</span>
          </label>
        </div>

        {/* Parent 2 : Ébène */}
        <div className="flex flex-col items-center gap-2.5">
          <div className="flex w-36 flex-col items-center rounded-xl border border-white/15 bg-[#151820] px-3 py-3 text-center">
            <DofusAssetIcon
              src="/assets/dofus/mounts/dragodinde/ebene.png"
              alt={isEn ? 'Ebony Dragoturkey' : 'Dragodinde Ébène'}
              size={54}
              className="h-14 w-14"
              fallback={
                <DofusAssetIcon
                  src="/assets/dofus/mount-dragodinde.png"
                  alt="Parent 2"
                  size={48}
                  className="h-12 w-12"
                />
              }
            />
            <span className="mt-1 text-xs font-bold text-[#f4f4f5]">{ebonyLabel}</span>
            <span className="text-[0.6875rem] text-[#a1a1aa] tabular-nums">
              {isEn ? 'Level ' : 'Niveau '}
              <strong className="text-[#f4f4f5]">{level2}</strong>
            </span>
          </div>

          <input
            type="range"
            min={1}
            max={200}
            value={level2}
            onChange={(e) => setLevel2(Number(e.target.value))}
            aria-label={isEn ? 'Parent 2 level' : 'Niveau du parent 2'}
            className="dofus-slider w-44"
            style={
              {
                '--thumb-color': '#e879f9',
                '--pct': `${((level2 - 1) / 199) * 100}%`,
              } as React.CSSProperties
            }
          />

          <div className="flex items-center gap-1.5">
            {QUICK_LEVELS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevel2(lvl)}
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[0.6875rem] tabular-nums transition ${
                  level2 === lvl
                    ? 'border-white/[0.28] bg-[#27272a] font-bold text-[#f4f4f5]'
                    : 'border-white/10 bg-[#151820] text-zinc-400 hover:text-[#f4f4f5]'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>

          <span className="font-mono text-xs font-bold text-fuchsia-300 tabular-nums">
            +{fmtPct(p2Raw)}
          </span>
        </div>
      </div>

      {/* Trait de liaison vertical vers la carte résultat */}
      <div className="flex justify-center" aria-hidden="true">
        <span className="h-5 w-px bg-white/25" />
      </div>

      {/* Carte résultat avec Donut multi-segments + bouton de tirage */}
      <div className="mx-auto max-w-xl space-y-4 rounded-xl border border-white/15 bg-[#13161b] p-4 sm:p-5">
        <div className="flex flex-col items-center gap-5 sm:flex-row">
          {/* Donut SVG multi-couleurs */}
          <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
            <svg viewBox="0 0 108 108" className="h-28 w-28 -rotate-90" aria-hidden="true">
              <circle
                cx="54"
                cy="54"
                r={radius}
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="10"
              />
              {segments.map((seg) => {
                if (seg.pct <= 0) return null;
                const length = (seg.pct / 100) * circumference;
                const offset = -((cumulativePct / 100) * circumference);
                cumulativePct += seg.pct;
                return (
                  <circle
                    key={seg.key}
                    cx="54"
                    cy="54"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="10"
                    strokeDasharray={`${length} ${circumference}`}
                    strokeDashoffset={offset}
                    className="transition-all duration-300 ease-out"
                  />
                );
              })}
            </svg>
            <DofusAssetIcon
              src="/assets/dofus/almanax.png"
              alt="Dolmanax"
              size={40}
              className="absolute h-10 w-10"
              fallback={
                <Sparkles className="absolute h-7 w-7 text-[#f5b82e]" aria-hidden="true" />
              }
            />
          </div>

          {/* Pourcentage & légende détaillée */}
          <div className="flex-1 space-y-2.5 text-center sm:text-left">
            <div>
              <p className="text-xs text-[#a1a1aa]">
                {isEn
                  ? 'Chance of getting the target generation'
                  : "Chance d'obtenir la génération cible"}
              </p>
              <div className="flex flex-wrap items-baseline justify-center gap-2.5 sm:justify-start">
                <span className="font-mono text-3xl font-extrabold text-lime-300 tabular-nums">
                  {fmtPct(totalRate)}
                </span>
                <span className="font-mono text-xs text-zinc-400 tabular-nums">
                  {isEn
                    ? `(~${formatDecimal(100 / totalRate, 1, locale)} tries on average)`
                    : `(~${formatDecimal(100 / totalRate, 1, locale)} essais en moyenne)`}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[0.75rem] tabular-nums sm:justify-start">
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <span className="h-2 w-2 rounded-sm bg-lime-400" />
                Base {fmtPct(basePct)}
              </span>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <span className="h-2 w-2 rounded-sm bg-sky-400" />
                {ivoryLabel} {fmtPct(p1Raw)}
              </span>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <span className="h-2 w-2 rounded-sm bg-fuchsia-400" />
                {ebonyLabel} {fmtPct(p2Raw)}
              </span>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <span className="h-2 w-2 rounded-sm bg-[#f5b82e]" />
                Optimakina {fmtPct(optiRaw)}
              </span>
              {almanax && (
                <span className="inline-flex items-center gap-1.5 text-zinc-300">
                  <span className="h-2 w-2 rounded-sm bg-violet-400" />
                  Almanax {fmtPct(almaRaw)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Bouton test interactif */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
          <button
            type="button"
            onClick={tryMating}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#f5b82e] px-3.5 py-1.5 text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d]"
          >
            <Dices className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isEn ? 'Test this mating' : 'Tester cet accouplement'}</span>
          </button>

          {stats.attempts > 0 && (
            <div className="flex items-center gap-2 text-xs">
              <span className="font-mono text-zinc-400 tabular-nums">
                {isEn
                  ? `${stats.successes} / ${stats.attempts} success${stats.successes > 1 ? 'es' : ''}`
                  : `${stats.successes} / ${stats.attempts} réussite${stats.successes > 1 ? 's' : ''}`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setStats({ attempts: 0, successes: 0 });
                  setLastOutcome(null);
                }}
                aria-label={isEn ? 'Reset attempts' : 'Réinitialiser les essais'}
                className="rounded border border-white/10 bg-[#1a1d24] p-1 text-zinc-400 hover:text-[#f4f4f5]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {lastOutcome && (
          <div
            key={lastOutcome.id}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
              lastOutcome.success
                ? 'animate-guide-pop border-emerald-400/40 bg-emerald-500/12 text-emerald-200'
                : 'animate-guide-shake border-rose-400/35 bg-rose-500/10 text-rose-200'
            }`}
          >
            {lastOutcome.success ? (
              <>
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                <span>
                  {isEn ? (
                    <>
                      <strong>Success!</strong> Higher generation obtained (roll {lastOutcome.roll} ≤{' '}
                      {totalRate}).
                    </>
                  ) : (
                    <>
                      <strong>Réussi !</strong> Génération supérieure obtenue (jet {lastOutcome.roll}{' '}
                      ≤ {totalRate}).
                    </>
                  )}
                </span>
              </>
            ) : (
              <>
                <Heart className="h-3.5 w-3.5 shrink-0 text-rose-300" />
                <span>
                  {isEn ? (
                    <>
                      <strong>Failed</strong> (roll {lastOutcome.roll} &gt; {totalRate}) — you get a
                      parent color and both parents head to cloning.
                    </>
                  ) : (
                    <>
                      <strong>Raté</strong> (jet {lastOutcome.roll} &gt; {totalRate}) — tu récupères
                      une couleur parente et tes parents partent au clonage.
                    </>
                  )}
                </span>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};