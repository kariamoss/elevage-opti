import React, { useState } from 'react';
import { Flame, RotateCcw } from 'lucide-react';
import { TIERS } from '../../engine/enclosTimers';
import { DofusAssetIcon } from '../common/DofusAssetIcon';

const MAX_FUEL = 200_000;

const FUEL_ITEMS = [
  { tierIdx: 0, add: 20_000, icon: '/assets/dofus/carburant-extrait.png', ratePer10s: 10 },
  { tierIdx: 1, add: 20_000, icon: '/assets/dofus/carburant-philtre.png', ratePer10s: 20 },
  { tierIdx: 2, add: 20_000, icon: '/assets/dofus/carburant-potion.png', ratePer10s: 30 },
  { tierIdx: 3, add: 20_000, icon: '/assets/dofus/carburant-elixir.png', ratePer10s: 40 },
] as const;

const TIER_BOUNDS = [
  { start: 0, end: 80_000, rate: 10 },
  { start: 80_000, end: 140_000, rate: 20 },
  { start: 140_000, end: 180_000, rate: 30 },
  { start: 180_000, end: 200_000, rate: 40 },
] as const;

function computeDrainSeconds(fuel: number): number {
  let seconds = 0;
  for (const b of TIER_BOUNDS) {
    const inside = Math.max(0, Math.min(fuel, b.end) - b.start);
    if (inside > 0) {
      seconds += (inside / b.rate) * 10;
    }
  }
  return Math.round(seconds);
}

function formatDuration(totalSec: number): string {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

function getCurrentTierIndex(fuel: number): number {
  if (fuel > 180_000) return 3;
  if (fuel > 140_000) return 2;
  if (fuel > 80_000) return 1;
  return 0;
}

export const FuelTankLab: React.FC = () => {
  const [fuel, setFuel] = useState<number>(80_000);

  const currentTierIdx = getCurrentTierIndex(fuel);
  const currentTier = TIERS[currentTierIdx];
  const speedMult = currentTierIdx + 1;
  const totalSec = computeDrainSeconds(fuel);
  const fillPct = (fuel / MAX_FUEL) * 100;

  return (
    <section className="space-y-4 rounded-xl border border-white/10 bg-[#13151a] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-[#f4f4f5]">
            Le piège des carburants : plus tu remplis, plus ça fond vite
          </h2>
          <p className="text-xs sm:text-[0.8125rem] text-[#a1a1aa]">
            Chaque palier double, triple puis quadruple la vitesse de l&apos;enclos — mais aussi sa
            consommation. Verse des doses pour sentir la différence :
          </p>
        </div>
        <button
          type="button"
          onClick={() => setFuel(0)}
          className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#1a1d24] px-2.5 py-1 text-xs font-semibold text-zinc-300 hover:text-[#f4f4f5]"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Vider</span>
        </button>
      </div>

      {/* Cuve animée */}
      <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#0c0d10] p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 tabular-nums">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono text-2xl font-bold text-[#f4f4f5]">
              {(fuel / 1000).toFixed(0)}k
            </span>
            <span className="font-mono text-xs text-[#a1a1aa]">/ 200k</span>
            <span
              className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs font-bold"
              style={{
                borderColor: `${currentTier.color}66`,
                backgroundColor: `${currentTier.color}1a`,
                color: currentTier.color,
              }}
            >
              <Flame className="h-3 w-3" aria-hidden="true" />
              Vitesse ×{speedMult} ({speedMult * 10} / 10s)
            </span>
          </div>
          <span className="font-mono text-xs font-semibold text-zinc-200">
            Autonomie : <strong className="text-[#f5b82e]">{formatDuration(totalSec)}</strong>
          </span>
        </div>

        {/* Barre segmentée avec niveau liquide */}
        <div className="relative h-9 overflow-hidden rounded-lg border border-white/15 bg-[#13151a]">
          <div
            className="guide-liquid-shimmer absolute inset-y-0 left-0 transition-all duration-500 ease-out"
            style={{
              width: `${fillPct}%`,
              backgroundColor: `${currentTier.color}55`,
            }}
          />
          <div className="relative z-10 flex h-full">
            {TIERS.map((tier) => (
              <div
                key={tier.code}
                style={{ width: `${tier.widthPct}%` }}
                className="flex items-center justify-center border-r border-white/15 px-1 font-mono text-[0.6875rem] font-bold text-[#f4f4f5]/90 last:border-r-0"
              >
                <span className="truncate">
                  {tier.code}
                  <span className="hidden sm:inline"> · {tier.name}</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Boutons d'ajout rapide */}
        <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-4">
          {FUEL_ITEMS.map((item) => {
            const tier = TIERS[item.tierIdx];
            const presetTarget = TIER_BOUNDS[item.tierIdx].end;
            return (
              <button
                key={tier.code}
                type="button"
                onClick={() => setFuel(presetTarget)}
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                  fuel === presetTarget
                    ? 'border-white/[0.28] bg-[#27272a]'
                    : 'border-white/10 bg-[#13151a] hover:border-white/25'
                }`}
              >
                <DofusAssetIcon
                  src={item.icon}
                  alt={tier.name}
                  size={24}
                  className="h-6 w-6 shrink-0"
                />
                <div className="min-w-0">
                  <span className="block truncate font-bold text-[#f4f4f5]">
                    Palier {tier.code}
                  </span>
                  <span className="font-mono text-[0.6875rem] text-[#a1a1aa]">
                    → {presetTarget / 1000}k
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Conseil contextuel selon le palier atteint */}
        <p
          key={fuel === 0 ? 'empty' : currentTierIdx}
          className="animate-panel-enter rounded-lg border border-white/10 bg-[#13151a] px-3 py-2 text-xs leading-relaxed text-zinc-300"
        >
          {fuel === 0 && (
            <>
              <strong>À sec :</strong> remplis toujours ton enclos avec 10 montures dedans — 1
              seule monture consomme autant de carburant que 10 !
            </>
          )}
          {fuel > 0 && fuel <= 80_000 && (
            <>
              <strong>Zone économique (T1) :</strong> 22h13 d&apos;autonomie tranquille. Idéal pour
              laisser tourner tes montures toute la nuit sans gaspiller.
            </>
          )}
          {fuel > 80_000 && fuel <= 140_000 && (
            <>
              <strong>Rythme croisière (T2) :</strong> deux fois plus rapide qu&apos;en T1, parfait
              pour enchaîner deux sessions dans la journée.
            </>
          )}
          {fuel > 140_000 && fuel <= 180_000 && (
            <>
              <strong>Sprint (T3) :</strong> tes jauges grimpent à vue d&apos;œil (×3), mais les
              40k de Potion partent en seulement 3h42.
            </>
          )}
          {fuel > 180_000 && (
            <>
              <strong>Turbo Élixir (T4) :</strong> ×4 en vitesse, les 20k d&apos;Élixir brûlent en{' '}
              <span className="font-mono font-bold text-rose-300">1h23</span> ! Garde-le pour
              débloquer un rush G9–G10 ou un bonus Almanax.
            </>
          )}
        </p>
      </div>
    </section>
  );
};