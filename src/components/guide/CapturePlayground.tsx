import React, { useEffect, useRef, useState } from 'react';
import { Check, RotateCcw, Zap } from 'lucide-react';
import { useI18n } from '../../i18n';
import { DofusAssetIcon } from '../common/DofusAssetIcon';
import { SexIcon } from '../common/SexIcon';

interface NetOption {
  id: string;
  levelFr: string;
  levelEn: string;
  nameFr: string;
  nameEn: string;
  effectFr: string;
  effectEn: string;
  multiplier: 1 | 2;
  aoe: boolean;
  icon: string;
}

const NET_OPTIONS: readonly NetOption[] = [
  {
    id: 'universel',
    levelFr: 'Niv. 1',
    levelEn: 'Lv. 1',
    nameFr: 'Universel',
    nameEn: 'Universal',
    effectFr: 'Monocible · 1 monture',
    effectEn: 'Single-target · 1 mount',
    multiplier: 1,
    aoe: false,
    icon: '/assets/dofus/filet-universel.png',
  },
  {
    id: 'multi',
    levelFr: 'Niv. 100',
    levelEn: 'Lv. 100',
    nameFr: 'Multiplicateur',
    nameEn: 'Multiplying',
    effectFr: 'Monocible · ×2 montures',
    effectEn: 'Single-target · ×2 mounts',
    multiplier: 2,
    aoe: false,
    icon: '/assets/dofus/filet-multiplicateur.png',
  },
  {
    id: 'renforce',
    levelFr: 'Niv. 150',
    levelEn: 'Lv. 150',
    nameFr: 'Renforcé',
    nameEn: 'Reinforced',
    effectFr: 'Zone 3 PO · 1× / cible',
    effectEn: '3-range AoE · 1× / target',
    multiplier: 1,
    aoe: true,
    icon: '/assets/dofus/filet-renforce.png',
  },
  {
    id: 'multi-renforce',
    levelFr: 'Niv. 200',
    levelEn: 'Lv. 200',
    nameFr: 'Multi. renforcé',
    nameEn: 'Reinf. Multiplying',
    effectFr: 'Zone 3 PO · ×2 / cible',
    effectEn: '3-range AoE · ×2 / target',
    multiplier: 2,
    aoe: true,
    icon: '/assets/dofus/filet-multiplicateur-renforce.png',
  },
];

type CaptureStage = 'ready' | 'casting' | 'captured';

interface CapturedResult {
  id: number;
  sex: 'M' | 'F';
}

export const CapturePlayground: React.FC = () => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [selectedNetId, setSelectedNetId] = useState<string>('universel');
  const [stage, setStage] = useState<CaptureStage>('ready');
  const [results, setResults] = useState<CapturedResult[]>([]);
  const timerRef = useRef<number | null>(null);

  const net = NET_OPTIONS.find((n) => n.id === selectedNetId) ?? NET_OPTIONS[0];

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const selectNet = (id: string) => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    setSelectedNetId(id);
    setStage('ready');
    setResults([]);
  };

  const castCapture = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    setStage('casting');
    setResults([]);

    timerRef.current = window.setTimeout(() => {
      const targetCount = net.aoe ? 2 : 1;
      const total = targetCount * net.multiplier;
      const rolled: CapturedResult[] = Array.from({ length: total }, (_, idx) => ({
        id: idx,
        sex: Math.random() < 0.5 ? 'M' : 'F',
      }));
      setResults(rolled);
      setStage('captured');
    }, 620);
  };

  const netName = isEn ? net.nameEn : net.nameFr;

  return (
    <section className="space-y-4 rounded-xl border border-white/10 bg-[#13151a] p-5 sm:p-6">
      <div className="space-y-1">
        <h2 className="text-base font-bold text-[#f4f4f5]">
          {isEn ? 'How does capturing work?' : 'Comment fonctionne une capture ?'}
        </h2>
        <p className="text-xs sm:text-[0.8125rem] leading-relaxed text-[#a1a1aa]">
          {isEn ? (
            <>
              Forget the Koolich dungeon: as soon as you equip a net in your combat consumable slot,
              the spell <strong className="text-[#f4f4f5]">Mount Taming</strong> (1 AP, no line of
              sight) unlocks automatically. Pick a net and test a fight:
            </>
          ) : (
            <>
              Oublie le donjon Koulosse : dès que tu équipes un filet dans ton emplacement de
              consommables de combat, le sort{' '}
              <strong className="text-[#f4f4f5]">Apprivoisement de monture</strong> (1 PA, sans
              ligne de vue) apparaît tout seul. Choisis un filet et teste un combat :
            </>
          )}
        </p>
      </div>

      {/* Sélecteur de filet */}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {NET_OPTIONS.map((item) => {
          const active = item.id === net.id;
          const itemName = isEn ? item.nameEn : item.nameFr;
          const itemLevel = isEn ? item.levelEn : item.levelFr;
          const itemEffect = isEn ? item.effectEn : item.effectFr;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectNet(item.id)}
              className={`flex items-center gap-2.5 rounded-lg border p-2.5 text-left transition ${
                active
                  ? 'border-white/[0.28] bg-[#27272a]'
                  : 'border-white/10 bg-[#0c0d10] hover:border-white/25'
              }`}
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-white/10 bg-[#13151a] p-1">
                <DofusAssetIcon src={item.icon} alt={itemName} size={28} className="h-7 w-7" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs font-bold text-[#f4f4f5]">{itemName}</span>
                  <span className="shrink-0 font-mono text-[0.625rem] text-zinc-400">
                    {itemLevel}
                  </span>
                </div>
                <p className="truncate text-[0.6875rem] text-[#a1a1aa]">{itemEffect}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Mini-arène animée */}
      <div className="relative overflow-hidden rounded-xl border border-white/10 bg-[#0c0d10] p-5">
        <div className="grid grid-cols-1 items-center gap-5 md:grid-cols-[1fr_auto_1fr]">
          {/* Côté joueur */}
          <div className="flex flex-col items-center gap-2.5 text-center">
            <div className="relative flex h-16 w-16 items-center justify-center rounded-xl border border-white/15 bg-[#13151a]">
              <DofusAssetIcon src={net.icon} alt={netName} size={44} className="h-11 w-11" />
              <span className="absolute -bottom-2 rounded border border-white/15 bg-[#27272a] px-1.5 py-px font-mono text-[0.625rem] font-bold text-[#f4f4f5]">
                {isEn ? '1 AP' : '1 PA'}
              </span>
            </div>
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-[#f4f4f5]">
                {isEn ? `${netName} Net` : `Filet ${netName}`}
              </p>
              <p className="text-[0.6875rem] text-[#a1a1aa]">
                {isEn
                  ? 'You can keep your mount equipped!'
                  : 'Ta monture équipée peut rester sur toi !'}
              </p>
            </div>
          </div>

          {/* Bouton d'action central */}
          <div className="flex flex-col items-center gap-2">
            {stage !== 'captured' ? (
              <button
                type="button"
                disabled={stage === 'casting'}
                onClick={castCapture}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#f5b82e] px-4 py-2 text-xs font-bold text-[#0c0d10] transition hover:bg-[#f7c54d] disabled:opacity-60"
              >
                <DofusAssetIcon
                  src="/assets/dofus/spell-apprivoisement.png"
                  alt=""
                  size={16}
                  className="h-4 w-4 rounded-sm"
                  fallback={<Zap className="h-3.5 w-3.5" aria-hidden="true" />}
                />
                <span>
                  {stage === 'casting'
                    ? isEn
                      ? 'Capturing…'
                      : 'Capture en cours…'
                    : isEn
                    ? 'Cast Mount Taming'
                    : 'Lancer Apprivoisement'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={castCapture}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1a1d24] px-3.5 py-2 text-xs font-semibold text-[#f4f4f5] transition hover:bg-[#27272a]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isEn ? 'Replay fight' : 'Rejouer le combat'}</span>
              </button>
            )}
            <span className="font-mono text-[0.6875rem] text-emerald-300">
              {isEn ? '100% guaranteed on win' : '100 % garanti à la victoire'}
            </span>
          </div>

          {/* Côté monture(s) sauvage(s) */}
          <div className="flex flex-col items-center gap-2.5 text-center">
            <div className="relative flex min-h-[72px] items-center justify-center gap-3">
              {/* Cercle de zone 3 PO */}
              {net.aoe && (
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 -m-3 rounded-full border border-dashed transition duration-300 ${
                    stage === 'casting'
                      ? 'scale-110 border-[#f5b82e]/80 bg-[#f5b82e]/10'
                      : 'border-sky-400/35 bg-sky-400/5'
                  }`}
                />
              )}

              {/* Halo de capture */}
              {stage === 'casting' && (
                <span
                  aria-hidden="true"
                  className="animate-guide-ring pointer-events-none absolute h-16 w-16 rounded-full border-2 border-[#f5b82e]"
                />
              )}

              {/* 1 ou 2 sauvages visibles selon la zone */}
              {Array.from({ length: net.aoe ? 2 : 1 }).map((_, idx) => (
                <div
                  key={idx}
                  className={`relative flex h-14 w-14 items-center justify-center rounded-xl border bg-[#13151a] transition duration-300 ${
                    stage === 'captured'
                      ? 'scale-95 border-emerald-400/50 bg-emerald-500/10'
                      : 'animate-guide-float border-white/15'
                  }`}
                  style={{ animationDelay: `${idx * 0.35}s` }}
                >
                  <DofusAssetIcon
                    src="/assets/dofus/mount-dragodinde.png"
                    alt={isEn ? 'Wild mount' : 'Monture sauvage'}
                    size={40}
                    className="h-10 w-10"
                  />
                  {stage === 'casting' && (
                    <div className="animate-guide-net absolute inset-0 flex items-center justify-center">
                      <DofusAssetIcon src={net.icon} alt="" size={30} className="h-7 w-7" />
                    </div>
                  )}
                </div>
              ))}
            </div>

            {stage === 'captured' ? (
              <div
                key={`captured-${results.length}-${results.map((r) => r.sex).join('')}`}
                className="animate-panel-enter flex flex-wrap items-center justify-center gap-1.5"
              >
                {results.map((r) => (
                  <span
                    key={r.id}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs font-bold ${
                      r.sex === 'M'
                        ? 'border-sky-400/40 bg-sky-500/15 text-sky-300'
                        : 'border-pink-400/40 bg-pink-500/15 text-pink-300'
                    }`}
                  >
                    <Check className="h-3 w-3" aria-hidden="true" />
                    <SexIcon sex={r.sex} className="h-3 w-3" />
                    <span>{r.sex === 'M' ? (isEn ? 'Male' : 'Mâle') : isEn ? 'Female' : 'Femelle'}</span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-[0.6875rem] text-[#a1a1aa]">
                {net.aoe
                  ? isEn
                    ? '3-range AoE: 2 nearby mounts captured in a single cast!'
                    : 'Zone 3 PO : 2 montures proches capturées en un seul lancer !'
                  : isEn
                  ? 'Wild mount ready to be targeted.'
                  : 'Monture sauvage prête à être ciblée.'}
              </p>
            )}
          </div>
        </div>

        {stage === 'captured' && (
          <p className="animate-guide-pop mt-4 rounded-lg border border-sky-400/25 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
            <strong>{isEn ? 'Notice that?' : 'Tu as remarqué ?'}</strong>{' '}
            {net.id === 'multi-renforce' ? (
              isEn ? (
                <>
                  With a <strong>{netName}</strong> net (3-range AoE · ×2), every mount in range is
                  duplicated and each copy rolls its sex independently — replay the fight to see a
                  ♂ / ♀ mix drop at once!
                </>
              ) : (
                <>
                  Avec un filet <strong>{netName}</strong> (zone 3 PO · ×2), chaque monture de la
                  zone est dupliquée et chaque copie tire son sexe indépendamment — relance le combat
                  pour voir un mix ♂ / ♀ tomber d&apos;un seul coup !
                </>
              )
            ) : net.id === 'multi' ? (
              isEn ? (
                <>
                  With a <strong>{netName}</strong> net (×2), each copy rolls its sex independently
                  — replay the fight to see a ♂ + ♀ pair drop at once!
                </>
              ) : (
                <>
                  Avec un filet <strong>{netName}</strong> (×2), chaque copie tire son sexe
                  indépendamment — relance le combat pour voir un couple ♂ + ♀ tomber d&apos;un seul
                  coup !
                </>
              )
            ) : net.id === 'renforce' ? (
              isEn ? (
                <>
                  With a <strong>{netName}</strong> net (3-range AoE), you capture all nearby wild
                  mounts in a single cast, each with its own sex roll.
                </>
              ) : (
                <>
                  Avec un filet <strong>{netName}</strong> (zone 3 PO), tu captures toutes les
                  montures sauvages proches en un seul lancer, chacune avec son propre tirage de
                  sexe.
                </>
              )
            ) : isEn ? (
              <>
                With a <strong>{netName}</strong> net, you capture 1 wild mount per fight with a
                50% ♂ / 50% ♀ roll.
              </>
            ) : (
              <>
                Avec un filet <strong>{netName}</strong>, tu captures 1 monture sauvage par combat
                avec un tirage 50 % ♂ / 50 % ♀.
              </>
            )}
          </p>
        )}
      </div>
    </section>
  );
};